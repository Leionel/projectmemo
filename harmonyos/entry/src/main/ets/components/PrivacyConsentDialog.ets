import { common } from '@kit.AbilityKit';
import { PMColors, PMFontSize, PMRadius, PMSpacing } from '../common/DesignTokens';
import { PrivacyConsentStore } from '../common/PrivacyConsentStore';

/**
 * 冷启动隐私门禁：未同意当前版本政策前覆盖整个界面。
 * 摘要说明收集范围、权限用途与 AI 边界，完整文本位于网页端 /privacy 与 /terms。
 */
@Component
export struct PrivacyConsentDialog {
  onAccepted: () => void = () => {};
  @State private expanded: boolean = false;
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
    Column() {
      Scroll() {
        Column({ space: PMSpacing.MD }) {
          Text('隐私与权限')
            .fontSize(PMFontSize.PAGE_TITLE)
            .fontWeight(FontWeight.Medium)
            .fontColor(PMColors.INK_PRIMARY)

          Text('忆程保存你的账号信息与你主动录入的项目材料，并使用必要权限让项目过程可被记录和找回。')
            .fontSize(PMFontSize.BODY)
            .fontColor(PMColors.INK_SECONDARY)
            .lineHeight(22)

          this.SummaryLine('收集范围', '账号与邮箱、项目材料与附件、设备本地匿名游标')
          this.SummaryLine('权限用途', '网络同步、日历读写、相册相机、端侧 OCR 与麦克风语音速记')
          this.SummaryLine('AI 边界', '生成内容仅作辅助参考，需你确认后才会写入项目事实')

          if (this.expanded) {
            Text('你可以随时查询、导出或注销账号；注销入口在设置-账号内，注销后仅由你持有的项目会被删除。')
              .fontSize(PMFontSize.BODY)
              .fontColor(PMColors.INK_SECONDARY)
              .lineHeight(22)
          }

          Row({ space: PMSpacing.XS }) {
            Text(this.expanded ? '收起详细说明' : '详细说明')
              .fontSize(PMFontSize.SECONDARY)
              .fontColor(PMColors.BRAND)
              .onClick(() => { this.expanded = !this.expanded; })
            Text('完整文本见忆程网页端 /privacy 与 /terms')
              .fontSize(PMFontSize.CAPTION)
              .fontColor(PMColors.INK_TERTIARY)
              .layoutWeight(1)
              .textAlign(TextAlign.End)
          }
          .width('100%')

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

          Button('暂不同意并退出')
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
