import type { Metadata } from "next";
import { readPublicShareSnapshot } from "@/lib/services/projectShareService";

export const metadata: Metadata = {
  title: "项目进展快照｜忆程 ProjectMemo",
  robots: { index: false, follow: false },
};

const serif = { fontFamily: "var(--font-serif)" } as const;

function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function daysLeft(expiresAt: string): number {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 86_400_000));
}

function StatusPage({ title, description }: { title: string; description: string }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 pb-24 pt-16 text-[var(--ink)] sm:px-8">
      <p className="text-xs font-semibold tracking-[0.18em] text-[var(--muted)]">忆程 ProjectMemo</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight" style={serif}>{title}</h1>
      <p className="mt-3 text-sm leading-7 text-[var(--ink-soft)]">{description}</p>
    </main>
  );
}

export default async function ShareSnapshotPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await readPublicShareSnapshot(token);

  if (result.status === "NOT_FOUND") {
    return <StatusPage title="快照不存在" description="这个分享链接不存在或已被移除。" />;
  }
  if (result.status === "REVOKED") {
    return <StatusPage title="分享已撤销" description="项目成员已撤销这份进展快照，链接不再可访问。" />;
  }
  if (result.status === "EXPIRED") {
    return <StatusPage title="分享已过期" description="只读进展快照的有效期为 7 天，这份快照已过期。" />;
  }

  const { snapshot, expiresAt } = result;
  const remainingDays = daysLeft(expiresAt);
  return (
    <main className="mx-auto w-full max-w-3xl px-5 pb-24 pt-10 text-[var(--ink)] sm:px-8">
      <p className="text-xs font-semibold tracking-[0.18em] text-[var(--muted)]">忆程 ProjectMemo · 只读进展快照</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight" style={serif}>{snapshot.project.title}</h1>
      <p className="mt-3 text-[15px] leading-7 text-[var(--ink-soft)]">{snapshot.project.goal}</p>
      <p className="mt-3 text-xs text-[var(--muted)]">
        快照生成于 {formatTime(snapshot.generatedAt)} · 还有 {remainingDays} 天过期
      </p>

      <section className="mt-9" aria-labelledby="current-conclusions">
        <h2 id="current-conclusions" className="text-lg font-semibold" style={serif}>当前有效结论</h2>
        {snapshot.currentCards.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--ink-soft)]">项目还没有形成可展示的当前结论。</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {snapshot.currentCards.map((card) => (
              <li key={`${card.title}-${card.createdAt}`} className="rounded-2xl border border-[var(--rule)] bg-[var(--card-bg)] p-4">
                <p className="text-[15px] font-medium text-[var(--ink)]">{card.title}</p>
                <p className="mt-1 text-sm leading-6 text-[var(--ink-soft)]">{card.summary}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-9" aria-labelledby="action-progress">
        <h2 id="action-progress" className="text-lg font-semibold" style={serif}>行动进度</h2>
        <p className="mt-2 text-sm text-[var(--ink-soft)]">
          开放 {snapshot.actions.open} 项 · 已完成 {snapshot.actions.done} 项
        </p>
        {snapshot.actions.items.length > 0 && (
          <ul className="mt-3 space-y-2">
            {snapshot.actions.items.map((action) => (
              <li key={`${action.title}-${action.status}`} className="flex items-center justify-between gap-4 rounded-xl bg-[var(--card-bg)] px-4 py-3 text-sm">
                <span className="text-[var(--ink)]">{action.title}</span>
                <span className="shrink-0 text-[var(--muted)]">
                  {action.status === "DONE" ? "已完成" : action.status === "BLOCKED" ? "受阻" : action.status === "DOING" ? "进行中" : "待开始"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-12 border-t border-[var(--rule)] pt-4 text-xs leading-6 text-[var(--muted)]">{snapshot.disclosure}</p>
    </main>
  );
}
