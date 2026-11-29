export type NativeMaterialFormat = 'TEXT' | 'MARKDOWN' | 'CSV' | 'DOCX' | 'XLSX' | 'PDF' | 'IMAGE' | 'UNSUPPORTED';

export const NATIVE_MATERIAL_MAX_CHARS: number = 20000;
export const NATIVE_TEXT_MAX_BYTES: number = 64 * 1024;
export const NATIVE_DOCX_MAX_BYTES: number = 2 * 1024 * 1024;
export const NATIVE_IMAGE_MAX_BYTES: number = 10 * 1024 * 1024;
export const NATIVE_PDF_MAX_BYTES: number = 20 * 1024 * 1024;

export function nativeMaterialFormat(fileName: string, mimeType: string = ''): NativeMaterialFormat {
  const name = fileName.trim().toLowerCase();
  const mime = mimeType.toLowerCase().split(';')[0].trim();
  if (mime === 'application/pdf') return 'PDF';
  if (mime.startsWith('image/')) return 'IMAGE';
  if (name.endsWith('.docx')) return 'DOCX';
  if (name.endsWith('.xlsx')) return 'XLSX';
  if (name.endsWith('.pdf')) return 'PDF';
  if (name.endsWith('.png') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.webp') || name.endsWith('.gif') || name.endsWith('.bmp')) return 'IMAGE';
  if (name.endsWith('.md') || name.endsWith('.markdown')) return 'MARKDOWN';
  if (name.endsWith('.csv')) return 'CSV';
  if (name.endsWith('.txt')) return 'TEXT';
  return 'UNSUPPORTED';
}

export function nativeMaterialMime(format: NativeMaterialFormat): string {
  if (format === 'DOCX') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (format === 'XLSX') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (format === 'PDF') return 'application/pdf';
  if (format === 'IMAGE') return 'image/*';
  if (format === 'MARKDOWN') return 'text/markdown';
  if (format === 'CSV') return 'text/csv';
  if (format === 'TEXT') return 'text/plain';
  return '';
}

export function nativeMaterialLimit(format: NativeMaterialFormat): number {
  if (format === 'PDF') return NATIVE_PDF_MAX_BYTES;
  if (format === 'IMAGE') return NATIVE_IMAGE_MAX_BYTES;
  return format === 'DOCX' || format === 'XLSX' ? NATIVE_DOCX_MAX_BYTES : NATIVE_TEXT_MAX_BYTES;
}

export function nativeFileDisplayName(uri: string, fallback: string): string {
  const clean = uri.split('?')[0].split('#')[0];
  const raw = clean.split('/').pop() ?? '';
  if (raw === '') return fallback;
  try { return decodeURIComponent(raw); } catch (_e) { return raw; }
}

/** Returns at most one file URI from a share Want. Never resolves arbitrary paths or directory URIs. */
export function nativeShareFileUri(uri: string, parameters: Record<string, Object> | undefined): string {
  const candidates: string[] = [];
  if (typeof uri === 'string' && uri !== '') candidates.push(uri);
  if (parameters !== undefined) {
    const keys: string[] = ['ability.params.stream', 'uris', 'uri', 'fileUri'];
    keys.forEach((key: string) => {
      const value: Object | undefined = parameters[key];
      if (typeof value === 'string') candidates.push(value);
      else if (Array.isArray(value)) {
        (value as Object[]).forEach((item: Object) => { if (typeof item === 'string') candidates.push(item); });
      }
    });
  }
  const files: string[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const value = candidates[i].trim();
    // Only app-readable file URIs are accepted; http(s), content and relative paths are ignored.
    if (value.startsWith('file://') && value.length <= 2048 && !value.endsWith('/') && files.indexOf(value) < 0) files.push(value);
  }
  return files.length === 1 ? files[0] : '';
}

export function nativeDraftError(text: string, format: NativeMaterialFormat, bytes: number): string {
  if (format === 'UNSUPPORTED') return '请选择 TXT、Markdown、CSV、DOCX、XLSX、PDF 或常见图片文件';
  if (bytes <= 0 || bytes > nativeMaterialLimit(format)) {
    if (format === 'DOCX') return 'Word 文件需在 2MB 以内';
    if (format === 'XLSX') return 'Excel 文件需在 2MB 以内';
    if (format === 'PDF') return 'PDF 文件需在 20MB 以内';
    if (format === 'IMAGE') return '图片需在 10MB 以内';
    return '文本材料需在 64KB 以内';
  }
  const binary = format === 'DOCX' || format === 'XLSX' || format === 'PDF' || format === 'IMAGE';
  if (!binary && text.trim() === '') return '文件没有可读正文，请重新选择';
  if (!binary && text.length > NATIVE_MATERIAL_MAX_CHARS) return '正文超过 20,000 字，请拆分后导入';
  return '';
}

/** Stable per-draft request id: a retry after a lost response reuses the same id. */
export function nativeMaterialRequestId(missionId: string, fileName: string, text: string): string {
  let hash = 2166136261;
  const seed = missionId + '|' + fileName + '|' + text.length + '|' + text;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return `harmony-material-${hash.toString(16)}`;
}

export function nativeMaterialPreview(text: string, limit: number = 600): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  return compact.length <= limit ? compact : compact.slice(0, limit) + '…';
}
