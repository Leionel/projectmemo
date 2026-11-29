import { common } from '@kit.AbilityKit';
import { PMColors, PMFontSize, PMRadius, PMSpacing } from '../common/DesignTokens';
import { LegalDocumentView } from './LegalDocumentView';
import { PrivacyConsentStore } from '../common/PrivacyConsentStore';

/**
 * 冷启动隐私门禁：未同意当前版本政策前覆盖整个界面。
 * 摘要说明收集范围、权限用途与 AI 边界，完整文本位于网页端 /privacy 与 /terms。
 */
@Component
export struct PrivacyConsentDialog {
  onAccepted: () => void = () => {};
  @State private legalDocument: string = '';
  @State private submitting: boolean = false;

  private async accept(): Promise<void> {
    if (this.submitting) return;
    this.submitting = true;
    try {
      const context = getContext(this) as common.UIAbilityContext;
      await PrivacyConsentStore.accept(context);
      this.onAccepted();
    } finally {
      this.submitting = false;
    }
  }

  private exitApp(): void {
    const context = getContext(this) as common.UIAbilityContext;
    context.terminateSelf().catch(() => {});
  }

  @Builder
  private SummaryLine(label: string, value: string) {
    Column({ space: 3 }) {
      Text(label).fontSize(PMFontSize.CAPTION).fontColor(PMColors.INK_TERTIARY)
      Text(value).fontSize(PMFontSize.BODY).fontColor(PMColors.INK_PRIMARY).lineHeight(21)
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  build() {
    if (this.legalDocument !== '') {
      LegalDocumentView({ kind: this.legalDocument, onClose: () => { this.legalDocument = ''; } })
    } else {
      this.Gate()
    }
  }

  @Builder
  private Gate() {
    Column() {
      Scroll() {
        Column({ space: PMSpacing.MD }) {
          Text('隐私与权限')
            .fontSize(PMFontSize.PAGE_TITLE)
            .fontWeight(FontWeight.Medium)
            .fontColor(PMColors.INK_PRIMARY)

          Text('请先阅读隐私政策和用户服务协议，再决定是否继续。')
            .fontSize(PMFontSize.BODY)
            .fontColor(PMColors.INK_SECONDARY)
            .lineHeight(22)

          this.SummaryLine('保存的信息', '账号信息、你添加的项目资料，以及用于同步提醒的设备标记')
          this.SummaryLine('系统权限', '联网同步项目，按需使用日历、相册、相机和麦克风')
          this.SummaryLine('AI 如何处理材料', '使用云端 AI 功能时，相关材料可能交由模型服务商处理')

          Row({ space: PMSpacing.SM }) {
            Button('隐私政策', { type: ButtonType.Normal })
              .onClick(() => { this.legalDocument = 'privacy'; })
            Button('用户服务协议', { type: ButtonType.Normal })
              .onClick(() => { this.legalDocument = 'terms'; })
          }.width('100%')

          Button(this.submitting ? '正在保存…' : '同意并继续')
            .type(ButtonType.Normal)
            .fontSize(PMFontSize.BUTTON)
            .fontWeight(FontWeight.Medium)
            .fontColor(PMColors.SURFACE)
            .backgroundColor(PMColors.BRAND)
            .borderRadius(PMRadius.SM)
            .height(48)
            .width('100%')
            .margin({ top: PMSpacing.SM })
            .enabled(!this.submitting)
            .onClick(() => { void this.accept(); })

          Button('不同意，退出应用')
            .type(ButtonType.Normal)
            .fontSize(PMFontSize.BODY)
            .fontColor(PMColors.INK_SECONDARY)
            .backgroundColor(PMColors.SURFACE_SUBTLE)
            .borderRadius(PMRadius.SM)
            .height(44)
            .width('100%')
            .enabled(!this.submitting)
            .onClick(() => { this.exitApp(); })
        }
        .width('100%')
        .padding(PMSpacing.LG)
        .alignItems(HorizontalAlign.Start)
      }
      .width('100%')
      .scrollBar(BarState.Off)
      .constraintSize({ maxHeight: '100%' })
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor(PMColors.BACKGROUND)
    .padding({ left: PMSpacing.LG, right: PMSpacing.LG })
  }
}
