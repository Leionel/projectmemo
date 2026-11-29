import { TextFormatters } from './TextFormatters';
import { ArtifactAuditResponse, ArtifactClaimAuditItem } from '../models/Artifact';

export class ExportFormatter {
  /** 证据附录沿用生成时回执和当前时态证据状态。 */
  static formatProvenanceAppendix(audit: ArtifactAuditResponse): string {
    let doc = '## 附录：证据审计\n\n';
    if (audit.untraceable) {
      doc += `> ${audit.message}\n`;
      return doc;
    }

    doc += `> ${audit.message}\n\n`;
    doc += `### 当前重新检查（截至 ${TextFormatters.shanghaiDate(audit.recheckedAt)}）\n\n`;
    doc += `| 编号 | 证据摘要（生成时快照） | 当前状态 | 取代关系与确认时间 |\n`;
    doc += `| :--- | :--- | :--- | :--- |\n`;

    for (let i = 0; i < audit.recheck.length; i++) {
      const item = audit.recheck[i];
      const index = `AUDIT-${(i + 1).toString().padStart(3, '0')}`;
      const summary = item.summarySnapshot.replace(/\|/g, '／').replace(/\n/g, ' ').substring(0, 60);
      const stateLabel = `${item.statusLabel}`;
      let chain = '—';
      if (item.supersededByTitle !== null) {
        const confirmedAt = item.supersededConfirmedAt !== null && item.supersededConfirmedAt.length >= 10
          ? TextFormatters.shanghaiDate(item.supersededConfirmedAt) : '未知';
        chain = `已被「${item.supersededByTitle}」取代（确认于 ${confirmedAt}）`;
      }
      doc += `| ${index} | ${summary}… | ${stateLabel} | ${chain} |\n`;
    }

    // E3：逐句核验表（仅模板绑定映射；未映射模型成果如实标注语义未核验）
    if (audit.claims.length > 0) {
      doc += `\n### 逐句核验（${audit.claims.length} 条）\n\n`;
      doc += `| 编号 | 句子（正文逐字） | 章节 | 当前状态 |\n`;
      doc += `| :--- | :--- | :--- | :--- |\n`;
      for (let i = 0; i < audit.claims.length; i++) {
        const claim: ArtifactClaimAuditItem = audit.claims[i];
        const cleanText = claim.text.replace(/\|/g, '／').replace(/\n/g, ' ');
        const section = claim.section !== '' ? claim.section : '—';
        doc += `| ${claim.claimId} | ${cleanText} | ${section} | ${claim.stateLabel} |\n`;
      }
    } else if (!audit.untraceable) {
      doc += `\n*本成果没有逐句映射：来源为上下文级引用，语义未核验。*\n`;
    }

    doc += `\n### 生成时回执（${TextFormatters.shanghaiDate(audit.generatedAt)}，共 ${audit.generationRefs.length} 项，此后不随知识库变化）\n\n`;
    for (let i = 0; i < audit.generationRefs.length; i++) {
      const ref = audit.generationRefs[i];
      const observedAt = ref.observedAt.length >= 10 ? TextFormatters.shanghaiDate(ref.observedAt) : '未知';
      const title = ref.titleSnapshot !== '' ? ref.titleSnapshot.replace(/\n/g, ' ') : '（当时记录无标题）';
      doc += `- REF-${(i + 1).toString().padStart(3, '0')}　${title}（观察于 ${observedAt}）\n`;
    }

    doc += `\n---\n*导出时间：${new Date().toISOString()} · 状态以导出时刻时态账本核验为准*\n`;
    return doc;
  }
}
