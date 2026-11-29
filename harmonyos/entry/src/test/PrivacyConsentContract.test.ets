import { describe, it, expect } from '@ohos/hypium';
import { PRIVACY_POLICY_VERSION, needsPrivacyConsent, canInitializeDeviceIdentity,
  shouldLoadAuthCapabilities, deleteAccountConfirmError } from '../main/ets/common/PrivacyConsentContract';

export default function privacyConsentContractTest() {
  describe('privacyConsentContract', () => {
    it('version_gate_requires_current_policy', 0, () => {
      expect(needsPrivacyConsent('')).assertTrue();
      expect(needsPrivacyConsent('2026-01-01')).assertTrue();
      expect(needsPrivacyConsent(PRIVACY_POLICY_VERSION)).assertFalse();
    });
    it('device_identity_and_capabilities_wait_for_consent', 0, () => {
      expect(canInitializeDeviceIdentity(false)).assertFalse();
      expect(canInitializeDeviceIdentity(true)).assertTrue();
      expect(shouldLoadAuthCapabilities(false)).assertFalse();
      expect(shouldLoadAuthCapabilities(true)).assertTrue();
    });
    it('delete_account_confirmation_validates_password_and_text', 0, () => {
      expect(deleteAccountConfirmError('', '确认注销')).assertContain('密码');
      expect(deleteAccountConfirmError('pass1234', '随便写')).assertContain('确认注销');
      expect(deleteAccountConfirmError('pass1234', '确认注销')).assertEqual('');
    });
  });
}
