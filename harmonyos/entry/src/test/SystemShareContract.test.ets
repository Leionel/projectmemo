import { describe, it, expect } from '@ohos/hypium';
import { AI_SHARE_NOTICE, ensureAiShareNotice, sanitizeExportFileName, buildShareSummary } from '../main/ets/common/SystemShareContract';

export default function systemShareContractTest() {
  describe('systemShareContract', () => {
    it('appends_ai_notice_exactly_once', 0, () => {
      const labeled = ensureAiShareNotice('# 阶段汇报\n正文内容');
      expect(labeled).assertContain('由「忆程 ProjectMemo」AI 辅助生成');
      expect(labeled).assertContain('# 阶段汇报');
      expect(labeled).assertContain(AI_SHARE_NOTICE);
      expect(ensureAiShareNotice(labeled)).assertEqual(labeled);
      expect(ensureAiShareNotice('')).assertEqual('');
    });
    it('sanitizes_export_file_name', 0, () => {
      expect(sanitizeExportFileName('论文/初稿:v1?.md')).assertEqual('论文_初稿_v1_.md');
      expect(sanitizeExportFileName('report')).assertEqual('report.md');
      expect(sanitizeExportFileName('  ')).assertEqual('忆程成果.md');
    });
    it('builds_compact_share_summary', 0, () => {
      expect(buildShareSummary('共享单车建模', '已完成多日对比')).assertContain('共享单车建模');
      expect(buildShareSummary('', '已完成多日对比')).assertEqual('已完成多日对比');
    });
  });
}
