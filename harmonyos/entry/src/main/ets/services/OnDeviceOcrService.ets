import { textRecognition } from '@kit.CoreVisionKit';
import { image } from '@kit.ImageKit';
import { fileIo } from '@kit.CoreFileKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { normalizeOcrText } from '../common/OnDeviceOcrContract';

const TAG = 'OnDeviceOcrService';
const DOMAIN = 0x0000;
const OCR_MAX_SIDE = 2400;

export interface OnDeviceOcrResult {
  ok: boolean;
  text: string;
  charCount: number;
  elapsedMs: number;
  originalBytes: number;
  fallbackReason: string;
}

/**
 * 端侧 OCR 预筛：在设备本地识别图片文字，用于省流量的"只存文字"路径。
 * 任何异常（模拟器无 OCR 模型、图片损坏、服务未初始化）都降级为 fallback，
 * 绝不阻塞既有原图上传主链路。
 */
export class OnDeviceOcrService {
  private static busy: boolean = false;
  async recognize(uriOrPath: string): Promise<OnDeviceOcrResult> {
    const startedAt = Date.now();
    if (OnDeviceOcrService.busy) return this.unavailable(startedAt, 0);
    OnDeviceOcrService.busy = true;
    let fileDescriptor: number = -1;
    let imageSource: image.ImageSource | undefined = undefined;
    let pixelMap: image.PixelMap | undefined = undefined;
    let initialized: boolean = false;
    let originalBytes: number = 0;
    try {
      fileDescriptor = fileIo.openSync(uriOrPath, fileIo.OpenMode.READ_ONLY).fd;
      originalBytes = fileIo.statSync(fileDescriptor).size;
      imageSource = image.createImageSource(fileDescriptor);
      const size = imageSource.getImageInfoSync().size;
      if (size.width <= 0 || size.height <= 0 || size.width * size.height > 50_000_000) return this.unavailable(startedAt, originalBytes);
      const scale = Math.min(1, OCR_MAX_SIDE / Math.max(size.width, size.height));
      pixelMap = await imageSource.createPixelMap({
        desiredSize: { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) }
      });
      initialized = await textRecognition.init();
      if (!initialized) return this.unavailable(startedAt, originalBytes);
      const result = await textRecognition.recognizeText({ pixelMap: pixelMap }, { isDirectionDetectionSupported: true });
      const text = normalizeOcrText(result.value);
      if (text === '') return this.unavailable(startedAt, originalBytes);
      return {
        ok: true,
        text,
        charCount: text.length,
        elapsedMs: Date.now() - startedAt,
        originalBytes,
        fallbackReason: '',
      };
    } catch (err) {
      hilog.warn(DOMAIN, TAG, 'On-device OCR unavailable, fallback to upload: %{public}s', JSON.stringify(err));
      return this.unavailable(startedAt, originalBytes);
    } finally {
      // 释放顺序与创建顺序相反；每个释放独立兜底，避免二次异常掩盖原始失败原因。
      if (pixelMap !== undefined) { try { await pixelMap.release(); } catch (_e) {} }
      if (imageSource !== undefined) { try { await imageSource.release(); } catch (_e) {} }
      if (initialized) { try { await textRecognition.release(); } catch (_e) {} }
      if (fileDescriptor >= 0) { try { fileIo.closeSync(fileDescriptor); } catch (_e) {} }
      OnDeviceOcrService.busy = false;
    }
  }

  private unavailable(startedAt: number, originalBytes: number): OnDeviceOcrResult {
    return {
      ok: false,
      text: '',
      charCount: 0,
      elapsedMs: Date.now() - startedAt,
      originalBytes,
      fallbackReason: 'ON_DEVICE_OCR_UNAVAILABLE',
    };
  }
}
