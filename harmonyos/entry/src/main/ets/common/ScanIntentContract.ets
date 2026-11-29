/** 扫码结果 → 规范草稿文本的纯函数契约：不依赖 ScanKit 运行时，便于单测覆盖。 */

export type ScanIntentKind = 'DOI' | 'ARXIV' | 'ISBN' | 'PROJECTMEMO_SHARE' | 'URL' | 'TEXT';

export class ScanIntent {
  kind: ScanIntentKind = 'TEXT';
  value: string = '';
  draftText: string = '';
}

const DOI_PATTERN = /10\.\d{4,9}\/[^\s"'<>]+/;
const ARXIV_PATTERN = /arxiv\.org\/(?:abs|pdf)\/([0-9]{4}\.[0-9]{4,5}(?:v[0-9]+)?)/i;
const SHARE_PATTERN = /\/share\/([A-Za-z0-9_-]+)/;
const ISBN_PATTERN = /^(97[89])?\d{9}[\dXx]$/;

/**
 * 识别常见线索：忆程分享码、arXiv、DOI、ISBN、普通 URL，其余按原文回填。
 * 只做格式归类与规范展示，不联网解析 DOI/ISBN 元数据。
 */
export function parseScannedValue(raw: string): ScanIntent {
  const value = raw.trim();
  const intent = new ScanIntent();
  if (value === '') return intent;
  const lower = value.toLowerCase();

  if (SHARE_PATTERN.test(value)) {
    intent.kind = 'PROJECTMEMO_SHARE';
    intent.value = value;
    intent.draftText = `项目进展只读快照：${value}\n链接 7 天内有效。`;
    return intent;
  }

  const arxivMatch = ARXIV_PATTERN.exec(value);
  if (arxivMatch !== null) {
    intent.kind = 'ARXIV';
    intent.value = arxivMatch[1];
    intent.draftText = `arXiv 论文：${value}`;
    return intent;
  }

  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    const doiMatch = DOI_PATTERN.exec(value);
    if (doiMatch !== null) {
      intent.kind = 'DOI';
      intent.value = doiMatch[0];
      intent.draftText = `文献 DOI：${doiMatch[0]}\nhttps://doi.org/${doiMatch[0]}`;
      return intent;
    }
    intent.kind = 'URL';
    intent.value = value;
    intent.draftText = value;
    return intent;
  }

  const bareDoi = DOI_PATTERN.exec(value);
  if (bareDoi !== null) {
    intent.kind = 'DOI';
    intent.value = bareDoi[0];
    intent.draftText = `文献 DOI：${bareDoi[0]}\nhttps://doi.org/${bareDoi[0]}`;
    return intent;
  }

  const digits = value.replace(/[-\s]/g, '');
  if (ISBN_PATTERN.test(digits)) {
    intent.kind = 'ISBN';
    intent.value = digits;
    intent.draftText = `图书 ISBN：${digits}`;
    return intent;
  }

  intent.kind = 'TEXT';
  intent.value = value;
  intent.draftText = value;
  return intent;
}
