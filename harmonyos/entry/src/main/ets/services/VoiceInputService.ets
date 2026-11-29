import { audio } from '@kit.AudioKit';
import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit';
import { speechRecognizer } from '@kit.CoreSpeechKit';
import { BusinessError } from '@kit.BasicServicesKit';
import util from '@ohos.util';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { VoiceInputState, voiceErrorMessage } from '../common/VoiceInputContract';

const TAG = 'VoiceInputService';
const DOMAIN = 0x0000;
const MICROPHONE_PERMISSION: Permissions = 'ohos.permission.MICROPHONE';
/** CoreSpeechKit 要求每次写入 640 或 1280 字节的 PCM 数据。 */
const AUDIO_CHUNK_BYTES: number = 640;
/** 收尾兜底：引擎回调丢失时不能把界面永远卡在"整理中"。 */
const STOP_FALLBACK_MS: number = 5000;

export interface VoiceInputCallbacks {
  onState: (state: VoiceInputState) => void;
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (message: string) => void;
}

/** 识别回调只转交给服务，状态与资源释放统一由服务管理。 */
class VoiceRecognitionListener implements speechRecognizer.RecognitionListener {
  private owner: VoiceInputService;
  constructor(owner: VoiceInputService) {
    this.owner = owner;
  }
  onStart(sessionId: string, eventMessage: string): void {
  }
  onEvent(sessionId: string, eventCode: number, eventMessage: string): void {
  }
  onResult(sessionId: string, result: speechRecognizer.SpeechRecognitionResult): void {
    this.owner.handleTranscript(sessionId, result.result, result.isFinal);
  }
  onComplete(sessionId: string, eventMessage: string): void {
    this.owner.handleCompleted(sessionId);
  }
  onError(sessionId: string, errorCode: number, errorMessage: string): void {
    this.owner.handleEngineError(sessionId, errorCode);
  }
}

/**
 * 端侧语音速记：按需申请麦克风权限，AudioCapturer 采集 PCM 实时写入 CoreSpeechKit，
 * 识别结果通过回调回填调用方草稿（不自动发送）。引擎不可用或用户拒绝授权时只提示，不崩溃。
 */
export class VoiceInputService {
  private engine: speechRecognizer.SpeechRecognitionEngine | undefined = undefined;
  private capturer: audio.AudioCapturer | undefined = undefined;
  private recognizerListener: speechRecognizer.RecognitionListener | undefined = undefined;
  private sessionId: string = '';
  private state: VoiceInputState = 'IDLE';
  private callbacks: VoiceInputCallbacks | undefined = undefined;
  private pendingAudio: Uint8Array = new Uint8Array(0);
  private stopTimer: number = -1;
  private generation: number = 0;

  getState(): VoiceInputState {
    return this.state;
  }

  private setState(state: VoiceInputState): void {
    this.state = state;
    if (this.callbacks !== undefined) this.callbacks.onState(state);
  }

  async start(context: common.UIAbilityContext, callbacks: VoiceInputCallbacks): Promise<void> {
    if (this.state !== 'IDLE') return;
    const generation = ++this.generation;
    this.callbacks = callbacks;
    this.setState('REQUESTING_PERMISSION');
    try {
      const permitted = await this.requestMicrophone(context);
      if (generation !== this.generation) return;
      if (!permitted) {
        this.setState('IDLE');
        callbacks.onError(voiceErrorMessage(201));
        return;
      }
      const engine = await speechRecognizer.createEngine({
        language: 'zh-CN',
        online: 1,
        extraParams: { locate: 'CN', recognizerMode: 'short' }
      });
      if (generation !== this.generation) {
        try { engine.shutdown(); } catch (_error) {}
        return;
      }
      this.engine = engine;
      this.recognizerListener = new VoiceRecognitionListener(this);
      this.engine.setListener(this.recognizerListener);
      const capturer = await this.createCapturer();
      if (generation !== this.generation) {
        await this.releaseCapturer(capturer);
        return;
      }
      this.capturer = capturer;
      this.sessionId = util.generateRandomUUID();
      this.engine.startListening({
        sessionId: this.sessionId,
        audioInfo: { audioType: 'pcm', sampleRate: 16000, soundChannel: 1, sampleBit: 16 }
      });
      capturer.on('readData', (buffer: ArrayBuffer) => {
        if (generation === this.generation) this.writeAudio(buffer);
      });
      await capturer.start();
      if (generation !== this.generation) {
        await this.releaseCapturer(capturer);
        return;
      }
      this.setState('LISTENING');
    } catch (err) {
      if (generation !== this.generation) return;
      hilog.error(DOMAIN, TAG, 'Failed to start voice input: %{public}s', JSON.stringify(err));
      const failure = err as BusinessError;
      const code = typeof failure.code === 'number' ? failure.code : 0;
      await this.dispose();
      callbacks.onError(voiceErrorMessage(code));
    }
  }

  async stop(): Promise<void> {
    if (this.state !== 'LISTENING') return;
    this.setState('STOPPING');
    const sessionId = this.sessionId;
    this.stopTimer = setTimeout(() => {
      this.stopTimer = -1;
      this.handleCompleted(sessionId);
    }, STOP_FALLBACK_MS);
    try {
      if (this.capturer !== undefined) await this.capturer.stop();
    } catch (_e) {
    }
    try {
      if (this.engine !== undefined && this.sessionId === sessionId) this.engine.finish(sessionId);
    } catch (_e) {
      this.handleCompleted(sessionId);
    }
  }

  /** 组件销毁或离开页面时强制释放麦克风与引擎。 */
  async dispose(): Promise<void> {
    if (this.state === 'STOPPING' && this.callbacks === undefined) return;
    ++this.generation;
    const callbacks = this.callbacks;
    this.callbacks = undefined;
    this.state = 'STOPPING';
    if (this.stopTimer !== -1) {
      clearTimeout(this.stopTimer);
      this.stopTimer = -1;
    }
    const engine = this.engine;
    if (engine !== undefined && this.sessionId !== '') {
      try {
        engine.cancel(this.sessionId);
      } catch (_e) {
      }
    }
    await this.shutdown();
    this.state = 'IDLE';
    if (callbacks !== undefined) callbacks.onState('IDLE');
  }

  handleTranscript(sessionId: string, text: string, isFinal: boolean): void {
    if (sessionId !== this.sessionId || this.callbacks === undefined || text.trim() === '') return;
    this.callbacks.onTranscript(text, isFinal);
  }

  handleCompleted(sessionId: string): void {
    if (sessionId !== this.sessionId || sessionId === '') return;
    void this.dispose();
  }

  handleEngineError(sessionId: string, code: number): void {
    if (sessionId !== this.sessionId || sessionId === '') return;
    const callbacks = this.callbacks;
    void this.dispose();
    if (callbacks !== undefined) callbacks.onError(voiceErrorMessage(code));
  }

  private async releaseCapturer(capturer: audio.AudioCapturer): Promise<void> {
    try { await capturer.stop(); } catch (_error) {}
    try { await capturer.release(); } catch (_error) {}
  }

  private async shutdown(): Promise<void> {
    const capturer = this.capturer;
    const engine = this.engine;
    this.capturer = undefined;
    this.engine = undefined;
    this.recognizerListener = undefined;
    this.sessionId = '';
    this.pendingAudio = new Uint8Array(0);
    if (capturer !== undefined) await this.releaseCapturer(capturer);
    if (engine !== undefined) {
      try {
        engine.shutdown();
      } catch (_e) {
      }
    }
  }

  private async requestMicrophone(context: common.UIAbilityContext): Promise<boolean> {
    try {
      const manager = abilityAccessCtrl.createAtManager();
      const result = await manager.requestPermissionsFromUser(context, [MICROPHONE_PERMISSION]);
      return result.authResults.length > 0 && result.authResults[0] === 0;
    } catch (err) {
      hilog.error(DOMAIN, TAG, 'Microphone permission request failed: %{public}s', JSON.stringify(err));
      return false;
    }
  }

  private async createCapturer(): Promise<audio.AudioCapturer> {
    const streamInfo: audio.AudioStreamInfo = {
      samplingRate: audio.AudioSamplingRate.SAMPLE_RATE_16000,
      channels: audio.AudioChannel.CHANNEL_1,
      sampleFormat: audio.AudioSampleFormat.SAMPLE_FORMAT_S16LE,
      encodingType: audio.AudioEncodingType.ENCODING_TYPE_RAW
    };
    const capturerInfo: audio.AudioCapturerInfo = {
      source: audio.SourceType.SOURCE_TYPE_MIC,
      capturerFlags: 0
    };
    const options: audio.AudioCapturerOptions = { streamInfo: streamInfo, capturerInfo: capturerInfo };
    return await audio.createAudioCapturer(options);
  }

  private writeAudio(buffer: ArrayBuffer): void {
    const engine = this.engine;
    if (engine === undefined || this.state !== 'LISTENING' || this.sessionId === '') return;
    try {
      const incoming = new Uint8Array(buffer);
      const merged = new Uint8Array(this.pendingAudio.length + incoming.length);
      merged.set(this.pendingAudio, 0);
      merged.set(incoming, this.pendingAudio.length);
      let offset = 0;
      while (merged.length - offset >= AUDIO_CHUNK_BYTES) {
        engine.writeAudio(this.sessionId, merged.slice(offset, offset + AUDIO_CHUNK_BYTES));
        offset += AUDIO_CHUNK_BYTES;
      }
      this.pendingAudio = merged.slice(offset);
    } catch (err) {
      hilog.warn(DOMAIN, TAG, 'Failed to forward audio frame: %{public}s', JSON.stringify(err));
    }
  }
}
