import preferences from '@ohos.data.preferences';
import { common } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { PRIVACY_POLICY_VERSION, needsPrivacyConsent } from './PrivacyConsentContract';

const TAG = 'PrivacyConsentStore';
const DOMAIN = 0x0000;
export const PRIVACY_STORE_NAME: string = 'projectmemo_privacy';
export const PRIVACY_ACCEPTED_KEY: string = 'pm.privacyAccepted';
export const PRIVACY_READY_KEY: string = 'pm.privacyReady';
const KEY_ACCEPTED_VERSION: string = 'acceptedVersion';

/** 冷启动隐私门禁的本地持久化：只保存已同意的政策版本，不保存其他个人信息。 */
export class PrivacyConsentStore {
  static async loadAcceptedVersion(context: common.Context): Promise<string> {
    try {
      const store: preferences.Preferences = await preferences.getPreferences(context, PRIVACY_STORE_NAME);
      const stored: preferences.ValueType = await store.get(KEY_ACCEPTED_VERSION, '');
      return typeof stored === 'string' ? stored : '';
    } catch (err) {
      hilog.error(DOMAIN, TAG, 'Failed to load accepted version: %{public}s', JSON.stringify(err));
      return '';
    }
  }

  static async hasAccepted(context: common.Context): Promise<boolean> {
    return !needsPrivacyConsent(await PrivacyConsentStore.loadAcceptedVersion(context));
  }

  static async accept(context: common.Context): Promise<void> {
    // 内存态先行放行本次会话；持久化失败最多导致下次启动重新询问，不阻断用户继续使用。
    AppStorage.setOrCreate<boolean>(PRIVACY_ACCEPTED_KEY, true);
    try {
      const store: preferences.Preferences = await preferences.getPreferences(context, PRIVACY_STORE_NAME);
      await store.put(KEY_ACCEPTED_VERSION, PRIVACY_POLICY_VERSION);
      await store.flush();
    } catch (err) {
      hilog.error(DOMAIN, TAG, 'Failed to persist privacy consent: %{public}s', JSON.stringify(err));
    }
  }
}
