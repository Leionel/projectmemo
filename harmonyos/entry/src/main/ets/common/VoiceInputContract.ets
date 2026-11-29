/** 语音速记的界面状态：权限、聆听、收尾三态都由输入法入口驱动。 */
export type VoiceInputState = 'IDLE' | 'REQUESTING_PERMISSION' | 'LISTENING' | 'STOPPING';

/** 把一段识别结果合并进已有草稿：保留用户原文，逐句换行追加。 */
export function mergeVoiceTranscript(existing: string, transcript: string): string {
  const next = transcript.trim();
  if (next === '') return existing;
  const base = existing.trim();
  return base === '' ? next : `${base}\n${next}`;
}

export function voiceStateLabel(state: VoiceInputState): string {
  if (state === 'REQUESTING_PERMISSION') return '正在获取麦克风权限';
  if (state === 'LISTENING') return '正在聆听，点击停止';
  if (state === 'STOPPING') return '正在整理语音…';
  return '语音输入';
}

/** 识别引擎错误码 → 用户可执行的提示；不暴露内部错误码。 */
export function voiceErrorMessage(code: number): string {
  if (code === 201) return '未获得麦克风权限，请在系统设置中允许后重试';
  if (code === 1002200001 || code === 1002200006 || code === 1002200008 || code === 1002200009) {
    return '语音识别暂不可用，请改用文字输入';
  }
  return '语音识别出错，请重试或改用文字输入';
}
