import { describe, it, expect } from '@ohos/hypium';
import { OCR_MIN_OFFER_CHARS, OCR_MAX_DRAFT_CHARS, normalizeOcrText, shouldOfferTextOnlyUpload,
  buildOcrMetricsSummary, formatOcrCaptureDraft } from '../main/ets/common/OnDeviceOcrContract';

export default function onDeviceOcrContractTest() {
  describe('onDeviceOcrContract', () => {
    it('normalizes_windows_newlines_and_blank_runs', 0, () => {
      expect(normalizeOcrText('  第一行 \r\n\n\n  第二行  ')).assertEqual('第一行\n\n第二行');
      expect(normalizeOcrText('a\r\nb')).assertEqual('a\nb');
      expect(normalizeOcrText('  \n\n  ')).assertEqual('');
    });
    it('offers_text_only_upload_only_for_meaningful_text', 0, () => {
      expect(shouldOfferTextOnlyUpload('太短了')).assertFalse();
      expect(shouldOfferTextOnlyUpload('今天组会确认方案B在多日数据下优于方案A，需在周五前补跑消融实验。')).assertTrue();
      expect(OCR_MIN_OFFER_CHARS).assertEqual(20);
    });
    it('summarizes_metrics_with_chars_and_elapsed', 0, () => {
      const summary = buildOcrMetricsSummary(128, 240, 2048000);
      expect(summary).assertContain('128');
      expect(summary).assertContain('240ms');
      expect(summary).assertContain('MB');
    });
    it('formats_capture_draft_with_source_and_text', 0, () => {
      const draft = formatOcrCaptureDraft('board.jpg', '实验参数：lambda=0.35，batch=64，验证集收敛稳定。');
      expect(draft).assertContain('board.jpg');
      expect(draft).assertContain('lambda=0.35');
    });
    it('bounds_normalized_text_for_capture', 0, () => {
      const longText = '实'.repeat(OCR_MAX_DRAFT_CHARS + 500);
      const normalized = normalizeOcrText(longText);
      expect(normalized.length <= OCR_MAX_DRAFT_CHARS + 1).assertTrue();
      expect(normalized.endsWith('…')).assertTrue();
    });
  });
}
