import util from '@ohos.util';
import { common } from '@kit.AbilityKit';
import { PMColors, PMFontSize, PMSpacing } from '../common/DesignTokens';

class LegalBlock {
  kind: string = '';
  text: string = '';
}

class LegalSection {
  id: string = '';
  heading: string = '';
  blocks: LegalBlock[] = [];
}

class LegalDocument {
  title: string = '';
  effectiveDate: string = '';
  sections: LegalSection[] = [];
}

@Component
export struct LegalDocumentView {
  @Prop @Watch('loadDocument') kind: string = 'privacy';
  onClose: () => void = () => {};
  @State private document: LegalDocument = new LegalDocument();
  @State private failed: boolean = false;

  aboutToAppear(): void { this.loadDocument(); }

  private loadDocument(): void {
    try {
      const path = this.kind === 'terms' ? 'legal/terms.json' : 'legal/privacy.json';
      const resource = (getContext(this) as common.UIAbilityContext).resourceManager;
      const bytes = resource.getRawFileContentSync(path);
      this.document = JSON.parse(util.TextDecoder.create('utf-8').decodeToString(bytes)) as LegalDocument;
      this.failed = false;
    } catch (_error) {
      this.document = new LegalDocument();
      this.failed = true;
    }
  }

  build() {
    Column({ space: PMSpacing.MD }) {
      Row() {
        Text(this.document.title || (this.kind === 'terms' ? '用户服务协议' : '隐私政策'))
          .fontSize(PMFontSize.PAGE_TITLE).fontColor(PMColors.INK_PRIMARY).layoutWeight(1)
        Button('返回', { type: ButtonType.Normal }).fontSize(PMFontSize.BUTTON)
          .onClick(() => this.onClose())
      }.width('100%')
      if (this.failed) {
        Text('本地协议暂时无法读取').fontColor(PMColors.RISK)
        Button('重试').onClick(() => this.loadDocument())
      } else {
        Scroll() {
          Column({ space: PMSpacing.LG }) {
            Text('生效日期 ' + this.document.effectiveDate)
              .fontSize(PMFontSize.SECONDARY).fontColor(PMColors.INK_SECONDARY)
            ForEach(this.document.sections, (section: LegalSection) => {
              Column({ space: PMSpacing.SM }) {
                Text(section.heading).fontSize(PMFontSize.BODY).fontWeight(FontWeight.Medium).fontColor(PMColors.INK_PRIMARY)
                ForEach(section.blocks, (block: LegalBlock) => {
                  Text(block.kind === 'bullet' ? '• ' + block.text : block.text)
                    .fontSize(PMFontSize.BODY).fontColor(PMColors.INK_SECONDARY)
                }, (block: LegalBlock) => block.text)
              }.width('100%').alignItems(HorizontalAlign.Start)
            }, (section: LegalSection) => section.id)
          }.width('100%').alignItems(HorizontalAlign.Start)
        }.width('100%').layoutWeight(1)
      }
    }.width('100%').height('100%').alignItems(HorizontalAlign.Start)
    .padding(PMSpacing.LG).backgroundColor(PMColors.BACKGROUND)
  }
}
