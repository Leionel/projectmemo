import { describe, it, expect } from '@ohos/hypium';
import { mergeVoiceTranscript, voiceStateLabel, voiceErrorMessage } from '../main/ets/common/VoiceInputContract';

export default function voiceInputContractTest() {
  describe('voiceInputContract', () => {
    it('merges_transcript_into_existing_text', 0, () => {
      expect(mergeVoiceTranscript('', '今天补跑了多日对照实验')).assertEqual('今天补跑了多日对照实验');
      expect(mergeVoiceTranscript('已有笔记', '补充一句')).assertEqual('已有笔记\n补充一句');
      expect(mergeVoiceTranscript('已有笔记\n', '补充一句')).assertEqual('已有笔记\n补充一句');
      expect(mergeVoiceTranscript('已有笔记', '   ')).assertEqual('已有笔记');
    });
    it('labels_each_voice_input_state', 0, () => {
      expect(voiceStateLabel('IDLE')).assertEqual('语音输入');
      expect(voiceStateLabel('REQUESTING_PERMISSION')).assertContain('麦克风');
      expect(voiceStateLabel('LISTENING')).assertEqual('正在聆听，点击停止');
      expect(voiceStateLabel('STOPPING')).assertContain('整理');
    });
    it('maps_engine_errors_to_friendly_text', 0, () => {
      expect(voiceErrorMessage(1002200001)).assertContain('暂不可用');
      expect(voiceErrorMessage(201)).assertContain('麦克风');
      expect(voiceErrorMessage(999999)).assertContain('重试');
    });
  });
}
