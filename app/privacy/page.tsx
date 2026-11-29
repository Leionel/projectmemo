import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "隐私政策｜忆程 ProjectMemo",
  description: "忆程 ProjectMemo 隐私政策：说明我们收集的信息、使用的系统权限、数据存储与安全措施，以及你查询、导出与注销账号的权利。",
  alternates: { canonical: "/privacy" },
};

const serif = { fontFamily: "var(--font-serif)" } as const;

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 pb-24 pt-10 text-[var(--ink)] sm:px-8">
      <p className="text-xs font-semibold tracking-[0.18em] text-[var(--muted)]">忆程 ProjectMemo</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight" style={serif}>隐私政策</h1>
      <p className="mt-3 text-sm leading-7 text-[var(--ink-soft)]">
        生效日期：2026 年 11 月 29 日 · 适用于忆程 ProjectMemo 网页端与鸿蒙客户端
      </p>

      <div className="mt-8 space-y-9 text-[15px] leading-7 text-[var(--ink-soft)]">
        <section aria-labelledby="developer">
          <h2 id="developer" className="text-lg font-semibold text-[var(--ink)]" style={serif}>1. 开发者与适用范围</h2>
          <p className="mt-2">
            忆程 ProjectMemo（以下简称“忆程”）由武汉大学·万卷siu 团队开发并运营，是一款面向大学生项目学习的个人项目 Agent。
            本政策说明忆程在提供项目记忆、状态变化、提醒与复盘服务时如何处理你的个人信息。
          </p>
        </section>

        <section aria-labelledby="collect">
          <h2 id="collect" className="text-lg font-semibold text-[var(--ink)]" style={serif}>2. 我们收集的信息</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>账号信息：用户名、邮箱，用于注册、登录、邮箱验证与找回密码。</li>
            <li>你主动录入的项目材料与附件：项目描述、目标、记忆、会议记录、行动与复盘文本，以及你上传的文档、图片与 PDF 原件。</li>
            <li>设备本地匿名游标：用于维持登录会话与同步进度的本地标记，不包含通讯录、位置或设备唯一硬件标识。</li>
            <li>运行记录：模型调用的 provider、状态与失败/降级原因，用于排查问题与展示可信回执。</li>
          </ul>
        </section>

        <section aria-labelledby="permissions">
          <h2 id="permissions" className="text-lg font-semibold text-[var(--ink)]" style={serif}>3. 系统权限与用途</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>网络：与忆程服务端同步你的项目数据，并在你允许时调用模型服务。</li>
            <li>日历读写：读取系统日历用于检查日程冲突，只在你确认后写入你的项目安排。</li>
            <li>相册与相机：拍摄或选择图片，作为项目附件保存。</li>
            <li>端侧 OCR：在设备本地识别图片中的文字，识别结果先以预览形式交给你核对。</li>
            <li>麦克风：语音速记，在设备本地将口述内容转为文字草稿，需你核对后才写入项目。</li>
          </ul>
          <p className="mt-2">
            上述敏感权限仅在对应功能被你主动触发时申请；拒绝授权不会影响其他已开启的功能，相关入口会提示改用文字录入。
          </p>
        </section>

        <section aria-labelledby="storage">
          <h2 id="storage" className="text-lg font-semibold text-[var(--ink)]" style={serif}>4. 数据存储与安全</h2>
          <p className="mt-2">
            你的项目数据存储在忆程服务端数据库中，生产环境通过 HTTPS 传输。账号密码仅以哈希形式保存，接口按登录账号与项目归属校验访问权限；
            附件原件与历史快照按你的操作保留，删除与注销在服务端事务内完成。
          </p>
          <p className="mt-2">
            我们不会出售你的个人信息。除为提供功能所必需（如模型服务商处理你提交的材料）或法律法规要求外，不会向第三方提供你的数据。
          </p>
        </section>

        <section aria-labelledby="ai">
          <h2 id="ai" className="text-lg font-semibold text-[var(--ink)]" style={serif}>5. 人工智能生成与处理</h2>
          <p className="mt-2">
            忆程使用大模型辅助整理记忆、起草交付稿与提出下一步行动。在你提交材料并触发 AI 功能时，相关文本可能被发送至模型服务商处理；
            当忆程处于规则模式时不会调用外部模型。AI 输出会标注生成来源，并且只有经你确认后才会写入项目业务事实，模型可能产生错误内容，请自行核对。
          </p>
        </section>

        <section aria-labelledby="rights">
          <h2 id="rights" className="text-lg font-semibold text-[var(--ink)]" style={serif}>6. 你的权利</h2>
          <p className="mt-2">
            你可以查询、更正、导出自己的项目数据，也可以在鸿蒙客户端「设置 → 账号与安全 → 注销账号」或网页端对应入口自助注销账号。
            注销需要输入当前密码并二次确认；完成后账号、登录会话与仅由你单人持有的项目将被删除，多人共享项目只移除你的成员身份。
          </p>
          <p className="mt-2">
            如需撤回授权、删除特定数据或有其他请求，可发送邮件至 sxshaw593730@163.com，我们会在核实身份后处理。
          </p>
        </section>

        <section aria-labelledby="minors">
          <h2 id="minors" className="text-lg font-semibold text-[var(--ink)]" style={serif}>7. 未成年人保护</h2>
          <p className="mt-2">
            忆程面向高校学习场景。未满 14 周岁的用户请在监护人同意与指导下使用；如我们发现在未获同意的情况下收集了未成年人信息，会尽快删除。
          </p>
        </section>

        <section aria-labelledby="contact">
          <h2 id="contact" className="text-lg font-semibold text-[var(--ink)]" style={serif}>8. 政策更新与联系方式</h2>
          <p className="mt-2">
            本政策更新时会在本页面标注新的生效日期。对政策有疑问，或需要行使上述权利，请联系：sxshaw593730@163.com。
          </p>
          <p className="mt-2">
            相关条款请参阅 <a className="underline decoration-[var(--rule-strong)] underline-offset-4 hover:text-[var(--teal)]" href="/terms">用户服务协议</a>。
          </p>
        </section>
      </div>
    </main>
  );
}
