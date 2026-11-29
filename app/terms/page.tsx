import type { Metadata } from "next";
import { PublicLegalDocument } from "@/components/PublicLegalDocument";
import document from "@/harmonyos/entry/src/main/resources/rawfile/legal/terms.json";

export const metadata: Metadata = {
  title: "用户服务协议｜忆程 ProjectMemo",
  description: "忆程 ProjectMemo 用户服务协议：服务内容、账号安全、用户内容归属、人工智能生成内容的辅助边界与显式标识提示，以及账号注销方式。",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return <PublicLegalDocument document={document} relatedHref="/privacy" relatedLabel="隐私政策" />;
}
