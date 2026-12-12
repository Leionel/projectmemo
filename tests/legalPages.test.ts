import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Home from "@/app/page";
import PrivacyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";

vi.mock("@/lib/auth/serverSession", () => ({ getSessionUser: () => Promise.resolve(null) }));

describe("legal compliance pages", () => {
  it("shows the ICP filing number and MIIT link in the public homepage footer", async () => {
    const html = renderToStaticMarkup(await Home());
    const footer = html.slice(html.lastIndexOf("<footer"), html.lastIndexOf("</footer>"));
    expect(footer).toMatch(/href="https:\/\/beian\.miit\.gov\.cn\/"[^>]*>粤ICP备2026182493号<\/a>/);
  });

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
