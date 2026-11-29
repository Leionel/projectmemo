import { systemShare } from '@kit.ShareKit';
import { uniformTypeDescriptor as utd } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { fileIo, fileUri } from '@kit.CoreFileKit';
import pasteboard from '@ohos.pasteboard';
import util from '@ohos.util';
import { sanitizeExportFileName } from '../common/SystemShareContract';

const CACHE_PREFIX = 'pm-share-';
const CACHE_MAX_AGE_MS = 10 * 60 * 1000;
export type SystemShareResult = 'SHARED' | 'COPIED_FALLBACK' | 'FAILED';

export class SystemShareService {
  async shareText(context: common.UIAbilityContext, title: string, text: string): Promise<SystemShareResult> {
    try {
      const record: systemShare.SharedRecord = { utd: utd.UniformDataType.PLAIN_TEXT, content: text, title: title };
      await this.show(context, new systemShare.ShareController(new systemShare.SharedData(record)));
      return 'SHARED';
    } catch (_error) {
      return await this.copyToClipboard(text);
    }
  }

  async shareMarkdownFile(context: common.UIAbilityContext, fileName: string, markdown: string): Promise<SystemShareResult> {
    const safeName = sanitizeExportFileName(fileName);
    this.pruneCache(context.cacheDir);
    const path = context.cacheDir + '/' + CACHE_PREFIX + util.generateRandomUUID() + '-' + safeName;
    try {
      const file = fileIo.openSync(path, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC);
      try {
        fileIo.writeSync(file.fd, markdown);
      } finally {
        fileIo.closeSync(file);
      }
      const record: systemShare.SharedRecord = {
        utd: utd.getUniformDataTypeByFilenameExtension('.md', utd.UniformDataType.FILE),
        uri: fileUri.getUriFromPath(path),
        title: safeName
      };
      const controller = new systemShare.ShareController(new systemShare.SharedData(record));
      controller.on('dismiss', () => { setTimeout(() => this.removeCacheFile(path), 60 * 1000); });
      await this.show(context, controller);
      return 'SHARED';
    } catch (_error) {
      this.removeCacheFile(path);
      return await this.copyToClipboard(markdown);
    }
  }

  private async show(context: common.UIAbilityContext, controller: systemShare.ShareController): Promise<void> {
    await controller.show(context, {
      selectionMode: systemShare.SelectionMode.SINGLE,
      previewMode: systemShare.SharePreviewMode.DETAIL
    });
  }

  private removeCacheFile(path: string): void {
    try { fileIo.unlinkSync(path); } catch (_error) {}
  }

  private pruneCache(cacheDir: string): void {
    try {
      for (const name of fileIo.listFileSync(cacheDir)) {
        if (!name.startsWith(CACHE_PREFIX)) continue;
        const path = cacheDir + '/' + name;
        try {
          if (Date.now() - fileIo.statSync(path).mtime * 1000 > CACHE_MAX_AGE_MS) this.removeCacheFile(path);
        } catch (_error) {}
      }
    } catch (_error) {}
  }

  private async copyToClipboard(text: string): Promise<SystemShareResult> {
    try {
      const data = pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, text);
      await pasteboard.getSystemPasteboard().setData(data);
      return 'COPIED_FALLBACK';
    } catch (_error) {
      return 'FAILED';
    }
  }
}
