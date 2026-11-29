import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "用户服务协议｜忆程 ProjectMemo",
  description: "忆程 ProjectMemo 用户服务协议：服务内容、账号安全、用户内容归属、人工智能生成内容的辅助边界与显式标识提示，以及账号注销方式。",
  alternates: { canonical: "/terms" },
};

const serif = { fontFamily: "var(--font-serif)" } as const;

export default function TermsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 pb-24 pt-10 text-[var(--ink)] sm:px-8">
      <p className="text-xs font-semibold tracking-[0.18em] text-[var(--muted)]">忆程 ProjectMemo</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight" style={serif}>用户服务协议</h1>
      <p className="mt-3 text-sm leading-7 text-[var(--ink-soft)]">
        生效日期：2026 年 11 月 29 日 · 适用于忆程 ProjectMemo 网页端与鸿蒙客户端
      </p>

      <div className="mt-8 space-y-9 text-[15px] leading-7 text-[var(--ink-soft)]">
        <section aria-labelledby="service">
          <h2 id="service" className="text-lg font-semibold text-[var(--ink)]" style={serif}>1. 服务内容</h2>
          <p className="mt-2">
            忆程 ProjectMemo 由武汉大学·万卷siu 团队开发并运营，为你提供项目记忆、状态变化、提醒、行动复盘与 AI 辅助整理等服务。
            部分功能依赖服务端与网络，AI 能力在规则模式下不调用外部模型；具体可用能力以你当前使用的版本为准。
          </p>
        </section>

        <section aria-labelledby="account">
          <h2 id="account" className="text-lg font-semibold text-[var(--ink)]" style={serif}>2. 账号注册与安全</h2>
          <p className="mt-2">
            你应使用真实、有效的邮箱注册账号，并妥善保管密码。账号仅限本人使用，因你主动泄露凭据导致的损失由你自行承担；
            如发现账号异常，请及时修改密码或联系我们。你可以随时在应用内注销账号，注销后账号数据将按《隐私政策》说明清理。
          </p>
        </section>

        <section aria-labelledby="content">
          <h2 id="content" className="text-lg font-semibold text-[var(--ink)]" style={serif}>3. 用户内容与知识产权</h2>
          <p className="mt-2">
            你录入的项目材料、附件与复盘内容归你所有。你授予忆程为提供服务所必需的存储、处理与展示权限，该权限限于实现功能所必需的范围。
            忆程的界面、品牌与程序代码归开发者所有；未经许可，不得复制、出售或用于与本服务无关的用途。
          </p>
        </section>

        <section aria-labelledby="ai-boundary">
          <h2 id="ai-boundary" className="text-lg font-semibold text-[var(--ink)]" style={serif}>4. 人工智能生成内容的辅助边界</h2>
          <p className="mt-2">
            忆程中的人工智能生成内容仅作为辅助参考，不构成事实结论、评审意见或任何形式的保证。AI 输出可能在缺少依据时产生错误，
            应用会在 AI 生成内容处给出生成来源与模型标识等显式标识提示；涉及项目事实、行动完成、对外交付或申报材料的判断，
            必须由你核对原始依据后自行确认。忆程不会在未经你确认的情况下用 AI 输出改写你的业务事实。
          </p>
        </section>

        <section aria-labelledby="prohibited">
          <h2 id="prohibited" className="text-lg font-semibold text-[var(--ink)]" style={serif}>5. 禁止行为</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>不得上传或传播违法违规、侵犯他人知识产权或隐私的内容。</li>
            <li>不得利用本服务发起攻击、批量注册、绕过权限校验或干扰其他用户正常使用。</li>
            <li>不得未经授权访问他人项目、附件或账号数据。</li>
            <li>不得将 AI 生成的虚假信息冒充真实项目记录或提交材料。</li>
          </ul>
        </section>

        <section aria-labelledby="changes">
          <h2 id="changes" className="text-lg font-semibold text-[var(--ink)]" style={serif}>6. 服务变更与注销</h2>
          <p className="mt-2">
            我们可能因功能迭代或合规要求调整服务，并在本页面更新协议。你可以随时停止使用并注销账号：
            鸿蒙客户端在「设置 → 账号与安全 → 注销账号」提供自助入口，输入当前密码并确认后完成注销；
            注销后账号、登录会话与仅由你单人持有的项目将被删除，多人共享项目仅移除你的成员身份。
          </p>
        </section>

        <section aria-labelledby="contact">
          <h2 id="contact" className="text-lg font-semibold text-[var(--ink)]" style={serif}>7. 联系方式</h2>
          <p className="mt-2">
            对本协议或服务有疑问，请联系：sxshaw593730@163.com。
            个人信息处理规则请参阅 <a className="underline decoration-[var(--rule-strong)] underline-offset-4 hover:text-[var(--teal)]" href="/privacy">隐私政策</a>。
          </p>
        </section>
      </div>
    </main>
  );
}
