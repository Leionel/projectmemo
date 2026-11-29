import type { Metadata } from "next";
import { PublicLegalDocument } from "@/components/PublicLegalDocument";
import document from "@/harmonyos/entry/src/main/resources/rawfile/legal/privacy.json";

export const metadata: Metadata = {
  title: "隐私政策｜忆程 ProjectMemo",
  description: "忆程 ProjectMemo 隐私政策：说明我们收集的信息、使用的系统权限、数据存储与安全措施，以及你查询、导出与注销账号的权利。",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return <PublicLegalDocument document={document} relatedHref="/terms" relatedLabel="用户服务协议" />;
}
