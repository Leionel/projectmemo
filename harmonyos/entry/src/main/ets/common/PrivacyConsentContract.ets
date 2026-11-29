/** 隐私门禁策略版本：政策文本更新时递增，旧同意记录自动失效并重新征求同意。 */
export const PRIVACY_POLICY_VERSION: string = '2026-11-29.2';

/** 是否仍需征求隐私同意：只认可与当前版本完全一致的同意记录。 */
export function needsPrivacyConsent(acceptedVersion: string): boolean {
  return acceptedVersion.trim() !== PRIVACY_POLICY_VERSION;
}

/** 设备本地匿名游标必须在隐私同意之后才初始化。 */
export function canInitializeDeviceIdentity(privacyAccepted: boolean): boolean {
  return privacyAccepted;
}

/** 账号服务探测同样等到隐私同意之后，避免冷启动先行访问网络。 */
export function shouldLoadAuthCapabilities(privacyAccepted: boolean): boolean {
  return privacyAccepted;
}

/** 注销账号二次确认：密码与确认文本都满足后才允许提交。 */
export function deleteAccountConfirmError(password: string, confirmText: string): string {
  if (password.trim() === '') return '请输入当前密码';
  if (confirmText.trim() !== '确认注销') return '请输入「确认注销」以继续';
  return '';
}
