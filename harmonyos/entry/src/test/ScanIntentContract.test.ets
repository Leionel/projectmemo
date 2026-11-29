import { describe, it, expect } from '@ohos/hypium';
import { parseScannedValue } from '../main/ets/common/ScanIntentContract';

export default function scanIntentContractTest() {
  describe('scanIntentContract', () => {
    it('parses_doi_into_structured_draft', 0, () => {
      const doi = parseScannedValue('https://doi.org/10.1038/s41586-021-03819-2');
      expect(doi.kind).assertEqual('DOI');
      expect(doi.draftText).assertContain('10.1038/s41586-021-03819-2');
    });
    it('classifies_arxiv_isbn_share_and_plain_text', 0, () => {
      const arxiv = parseScannedValue('https://arxiv.org/abs/2401.12345');
      expect(arxiv.kind).assertEqual('ARXIV');
      const isbn = parseScannedValue('9787111544937');
      expect(isbn.kind).assertEqual('ISBN');
      const share = parseScannedValue('https://project.luojiatutor.xyz/share/abc123');
      expect(share.kind).assertEqual('PROJECTMEMO_SHARE');
      const plain = parseScannedValue('实验室门禁预约编号 A-204');
      expect(plain.kind).assertEqual('TEXT');
      expect(plain.draftText).assertEqual('实验室门禁预约编号 A-204');
    });
    it('keeps_empty_scan_empty', 0, () => {
      expect(parseScannedValue('   ').kind).assertEqual('TEXT');
      expect(parseScannedValue('   ').draftText).assertEqual('');
    });
  });
}
