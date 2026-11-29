/** 系统分享前的纯函数契约：AI 显式提示、文件名净化与分享摘要，均不依赖鸿蒙运行时。 */

export const AI_SHARE_NOTICE: string =
  '> 本内容由「忆程 ProjectMemo」AI 辅助生成与整理，请结合引用原文核验后使用。';

const UNSAFE_FILENAME = /[\\/:*?"<>|]/g;

/** 分享内容必须带显式 AI 标识；已带标识的文本不重复追加。 */
export function ensureAiShareNotice(markdown: string): string {
  if (markdown.trim() === '') return '';
  if (markdown.indexOf(AI_SHARE_NOTICE) >= 0) return markdown;
  return `${markdown.trimEnd()}\n\n${AI_SHARE_NOTICE}`;
}

/** 系统分享文件名净化：替换路径/保留字符，缺省补 .md 扩展名。 */
export function sanitizeExportFileName(fileName: string): string {
  const raw = fileName.trim();
  if (raw === '') return '忆程成果.md';
  const sanitized = raw.replace(UNSAFE_FILENAME, '_').replace(/^\.+/, '_');
  const dot = sanitized.lastIndexOf('.');
  const extensionLength = sanitized.length - dot - 1;
  if (dot > 0 && extensionLength > 0 && extensionLength <= 8) return sanitized;
  return `${sanitized}.md`;
}

/** 系统分享面板的标题行：项目名 + 一句话进展，缺一不可时只显示有的那部分。 */
export function buildShareSummary(title: string, summary: string): string {
  const cleanTitle = title.trim();
  const cleanSummary = summary.trim();
  if (cleanTitle === '') return cleanSummary;
  if (cleanSummary === '') return cleanTitle;
  return `${cleanTitle} · ${cleanSummary}`;
}
