import { describe, it, expect } from '@ohos/hypium';
import { allowedActionTransitions, actionStatusForTransition, validateActionEditInput } from '../main/ets/common/ActionLifecycleContract';
import { SCENARIO_TEMPLATES, VALID_PROJECT_SCENARIOS } from '../main/ets/common/ScenarioTemplates';

export default function actionLifecycleContractTest() {
  describe('actionLifecycleContract', () => {
    it('allows_expected_transitions', 0, () => {
      expect(allowedActionTransitions('TODO').indexOf('IN_PROGRESS') >= 0).assertTrue();
      expect(allowedActionTransitions('TODO').indexOf('BLOCKED') >= 0).assertTrue();
      expect(allowedActionTransitions('TODO').indexOf('CANCELLED') >= 0).assertTrue();
      expect(allowedActionTransitions('BLOCKED').indexOf('IN_PROGRESS') >= 0).assertTrue();
      expect(allowedActionTransitions('BLOCKED').indexOf('TODO') >= 0).assertTrue();
      expect(allowedActionTransitions('BLOCKED').indexOf('CANCELLED') >= 0).assertTrue();
      expect(allowedActionTransitions('DONE').length).assertEqual(0);
      expect(allowedActionTransitions('CANCELLED').length).assertEqual(0);
      expect(allowedActionTransitions('DOING').indexOf('CANCELLED') >= 0).assertTrue();
    });
    it('maps_transitions_to_server_status', 0, () => {
      expect(actionStatusForTransition('IN_PROGRESS')).assertEqual('DOING');
      expect(actionStatusForTransition('BLOCKED')).assertEqual('BLOCKED');
      expect(actionStatusForTransition('TODO')).assertEqual('TODO');
      expect(actionStatusForTransition('CANCELLED')).assertEqual('CANCELLED');
    });
    it('validates_edit_input', 0, () => {
      expect(validateActionEditInput('  ', '')).assertContain('标题');
      expect(validateActionEditInput('补跑对照实验', '')).assertEqual('');
      expect(validateActionEditInput('补跑对照实验', '说'.repeat(2100))).assertContain('2000');
    });
    it('provides_six_scenario_templates', 0, () => {
      expect(SCENARIO_TEMPLATES.length).assertEqual(6);
      const ids: string[] = [];
      for (let i = 0; i < SCENARIO_TEMPLATES.length; i++) {
        expect(SCENARIO_TEMPLATES[i].label.trim().length > 0).assertTrue();
        expect(VALID_PROJECT_SCENARIOS.indexOf(SCENARIO_TEMPLATES[i].scenario) >= 0).assertTrue();
        ids.push(SCENARIO_TEMPLATES[i].id);
      }
      expect(ids.length).assertEqual(6);
    });
  });
}
