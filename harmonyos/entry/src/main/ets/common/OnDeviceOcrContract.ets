/** 端侧 OCR 结果达到该字数才建议"只存识别文本"，否则直接回退原图附件上传。 */
export const OCR_MIN_OFFER_CHARS: number = 20;
/** 单次 OCR 草稿的最大字数，超长截断，避免把整页图片文字一次性塞进记录。 */
export const OCR_MAX_DRAFT_CHARS: number = 12000;

/**
 * 统一换行、去掉每行首尾空白、把连续空行压缩为一个，并裁切超长文本。
 * 只做确定性的文本规整，不猜测内容，也不改动原文顺序。
 */
export function normalizeOcrText(raw: string): string {
  if (raw === '') return '';
  const unified = raw.replace(/\r\n?/g, '\n');
  const lines = unified.split('\n');
  const trimmed: string[] = [];
  for (let i = 0; i < lines.length; i++) trimmed.push(lines[i].trim());
  let compact = '';
  let blankRun = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const line = trimmed[i];
    if (line === '') {
      blankRun += 1;
      continue;
    }
    if (compact !== '') compact += blankRun >= 2 ? '\n\n' : '\n';
    compact += line;
    blankRun = 0;
  }
  return compact.length > OCR_MAX_DRAFT_CHARS ? compact.slice(0, OCR_MAX_DRAFT_CHARS) + '…' : compact;
}

/** 去掉空白后的有效字数达到阈值，才值得提示"仅保存识别文本"。 */
export function shouldOfferTextOnlyUpload(text: string): boolean {
  return normalizeOcrText(text).replace(/\s+/g, '').length >= OCR_MIN_OFFER_CHARS;
}

function formatOriginalBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${Math.max(0, bytes)}B`;
}

/** 端侧 OCR 耗时/字数摘要：用于界面提示与人工验收记录，不写入业务事实。 */
export function buildOcrMetricsSummary(charCount: number, elapsedMs: number, originalBytes: number): string {
  return `端侧 OCR 耗时 ${elapsedMs}ms · 提取 ${charCount} 字（原图 ${formatOriginalBytes(originalBytes)}）`;
}

/** OCR 文本入库草稿：带明确的来源标注，正文保持用户可核对的原始顺序。 */
export function formatOcrCaptureDraft(fileName: string, text: string): string {
  const source = fileName.trim() === '' ? '图片' : fileName.trim();
  return `【端侧 OCR · ${source}】\n${normalizeOcrText(text)}`;
}
