import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PrivacyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";

describe("legal compliance pages", () => {
  it("renders public privacy policy with required disclosures", () => {
    const html = renderToStaticMarkup(PrivacyPage());
    expect(html).toContain("隐私政策");
    expect(html).toContain("忆程");
    expect(html).toContain("注销账号");
    expect(html).toContain("sxshaw593730@163.com");
    expect(html).toContain("日历");
    expect(html).toContain("麦克风");
  });

  it("renders public terms of service with AI boundary and contact", () => {
    const html = renderToStaticMarkup(TermsPage());
    expect(html).toContain("用户服务协议");
    expect(html).toContain("人工智能生成内容");
    expect(html).toContain("sxshaw593730@163.com");
  });
});
