import { BusinessError } from '@kit.BasicServicesKit';
import { common } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { scanBarcode, scanCore } from '@kit.ScanKit';
import { parseScannedValue, ScanIntent } from '../common/ScanIntentContract';

const TAG = 'ScanInputService';
const DOMAIN = 0x0000;
const SCAN_CANCELLED = 1000500002;

export interface ScanInputResult {
  ok: boolean;
  intent: ScanIntent;
  reason: string;
}

/**
 * 系统扫码输入（@kit.ScanKit）：由系统扫码面板完成取景与识别，无需申请相机权限。
 * 用户取消、模拟器无扫码能力或任何异常都返回结构化失败，不抛未捕获异常。
 */
export class ScanInputService {
  async scan(context: common.Context): Promise<ScanInputResult> {
    try {
      const result = await scanBarcode.startScanForResult(context, {
        scanTypes: [scanCore.ScanType.ALL],
        enableMultiMode: false,
        enableAlbum: true
      });
      const value = result.originalValue ?? '';
      if (value.trim() === '') {
        return { ok: false, intent: parseScannedValue(''), reason: 'SCAN_EMPTY' };
      }
      return { ok: true, intent: parseScannedValue(value), reason: '' };
    } catch (err) {
      const code = (err as BusinessError).code;
      if (code === SCAN_CANCELLED) return { ok: false, intent: parseScannedValue(''), reason: 'SCAN_CANCELLED' };
      hilog.warn(DOMAIN, TAG, 'Scan unavailable: %{public}d', code);
      return { ok: false, intent: parseScannedValue(''), reason: 'SCAN_UNAVAILABLE' };
    }
  }
}
