import { systemShare } from '@kit.ShareKit';
import { uniformTypeDescriptor as utd } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { fileIo, fileUri } from '@kit.CoreFileKit';
import pasteboard from '@ohos.pasteboard';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { ensureAiShareNotice, sanitizeExportFileName } from '../common/SystemShareContract';

const TAG = 'SystemShareService';
const DOMAIN = 0x0000;

export type SystemShareResult = 'SHARED' | 'COPIED_FALLBACK';

/**
 * 系统级分享（@kit.ShareKit）：把带 AI 显式标识的交付稿交给系统分享面板。
 * 模拟器/特殊设备上 ShareKit 可能不可用，此时回退到系统剪贴板并如实返回，
 * 不抛未捕获异常。
 */
export class SystemShareService {
  async shareText(context: common.UIAbilityContext, title: string, text: string): Promise<SystemShareResult> {
    const content = ensureAiShareNotice(text);
    try {
      const record: systemShare.SharedRecord = {
        utd: utd.UniformDataType.PLAIN_TEXT,
        content: content,
        title: title
      };
      const controller = new systemShare.ShareController(new systemShare.SharedData(record));
      await controller.show(context, {
        selectionMode: systemShare.SelectionMode.SINGLE,
        previewMode: systemShare.SharePreviewMode.DETAIL
      });
      return 'SHARED';
    } catch (err) {
      hilog.warn(DOMAIN, TAG, 'System share unavailable, fallback to clipboard: %{public}s', JSON.stringify(err));
      await this.copyToClipboard(`${title}\n\n${content}`);
      return 'COPIED_FALLBACK';
    }
  }

  async shareMarkdownFile(context: common.UIAbilityContext, fileName: string, markdown: string): Promise<SystemShareResult> {
    const content = ensureAiShareNotice(markdown);
    const safeName = sanitizeExportFileName(fileName);
    try {
      const path = `${context.cacheDir}/${safeName}`;
      const file = fileIo.openSync(path, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC);
      try {
        fileIo.writeSync(file.fd, content);
      } finally {
        fileIo.closeSync(file);
      }
      const record: systemShare.SharedRecord = {
        utd: utd.UniformDataType.PLAIN_TEXT,
        uri: fileUri.getUriFromPath(path),
        title: safeName
      };
      const controller = new systemShare.ShareController(new systemShare.SharedData(record));
      await controller.show(context, {
        selectionMode: systemShare.SelectionMode.SINGLE,
        previewMode: systemShare.SharePreviewMode.DETAIL
      });
      return 'SHARED';
    } catch (err) {
      hilog.warn(DOMAIN, TAG, 'Markdown share unavailable, fallback to clipboard: %{public}s', JSON.stringify(err));
      await this.copyToClipboard(content);
      return 'COPIED_FALLBACK';
    }
  }

  private async copyToClipboard(text: string): Promise<boolean> {
    try {
      const data = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, text);
      await pasteboard.getSystemPasteboard().setData(data);
      return true;
    } catch (err) {
      hilog.error(DOMAIN, TAG, 'Clipboard fallback failed: %{public}s', JSON.stringify(err));
      return false;
    }
  }
}
