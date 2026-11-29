"use client";

import { useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, Clipboard, Code2, Download, Eye, FileOutput, LoaderCircle, Save, ScanSearch, X } from "lucide-react";
import { artifactTypeLabels, artifactTypes, type ArtifactTypeValue } from "@/lib/types";
import { emitWorkspaceChange } from "@/lib/client/workspaceEvents";
import { ArtifactAuditPanel } from "@/components/ArtifactAuditPanel";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

type Artifact = { id: string; artifactType: string; content: string; createdAt: Date | string };

export function ArtifactGenerator({ projectId, initialArtifacts }: { projectId: string; initialArtifacts: Artifact[] }) {
  const search = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const queryType = search.get("type") as ArtifactTypeValue | null;
  const artifactId = search.get("artifact");
  const requested = artifactId ? initialArtifacts.find(item => item.id === artifactId) : null;
  const initialType = requested && artifactTypes.includes(requested.artifactType as ArtifactTypeValue) ? requested.artifactType as ArtifactTypeValue : queryType && artifactTypes.includes(queryType) ? queryType : "weekly_report";
  const [type, setType] = useState<ArtifactTypeValue>(initialType);
  const [artifacts, setArtifacts] = useState(initialArtifacts);
  const [current, setCurrent] = useState<Artifact | null>(artifactId ? requested ?? null : initialArtifacts.find((item) => item.artifactType === initialType) ?? null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [viewMode, setViewMode] = useState<"preview" | "source">("preview");
  const [editContent, setEditContent] = useState("");
  const [auditOpen, setAuditOpen] = useState(false);
  const [error, setError] = useState(artifactId && !requested ? "该成果版本当前不可访问，请从历史版本中选择。" : "");
  const [feedback, setFeedback] = useState("");
  const resultRef = useRef<HTMLElement>(null);
  const history = useMemo(() => artifacts.filter((item) => item.artifactType === type), [artifacts, type]);
  const [exporting, setExporting] = useState(false);
  const busy = loading || saving || exporting;

  function selectType(nextType: ArtifactTypeValue) {
    if (busy || editing) return;
    setType(nextType); setCurrent(artifacts.find((artifact) => artifact.artifactType === nextType) ?? null); setError(""); setFeedback(""); setAuditOpen(false);
    router.replace(`${pathname}?type=${nextType}`, { scroll: false });
  }

  async function generate() {
    const requestedType = type;
    setLoading(true); setError(""); setFeedback("");
    try {
      const response = await fetch(`/api/projects/${projectId}/artifacts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ artifactType: requestedType }) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error?.message ?? "生成失败，请稍后重试");
      if (data.artifact?.artifactType !== requestedType) throw new Error("生成结果类型不一致，请重新生成");
      setArtifacts((old) => [data.artifact, ...old]); setCurrent(data.artifact); setFeedback("新版本已生成");
      emitWorkspaceChange(projectId, ["artifacts", "interventions", "metrics", "projects"]);
      router.refresh();
      window.setTimeout(() => { resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); resultRef.current?.focus({ preventScroll: true }); }, 80);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "生成失败，请稍后重试"); }
    finally { setLoading(false); }
  }

  function startEditing() {
    if (!current || busy) return;
    setEditContent(current.content);
    setEditing(true);
    setViewMode("source");
    setError("");
    setFeedback("");
  }

  function cancelEditing() {
    if (saving) return;
    setEditing(false);
    setViewMode("preview");
    setEditContent(current?.content ?? "");
    setError("");
    setFeedback("已取消编辑，原版本未修改");
  }

  async function saveEditing() {
    if (!current || saving || !editContent.trim()) return;
    const requestedType = current.artifactType as ArtifactTypeValue;
    setSaving(true); setError(""); setFeedback("");
    try {
      const response = await fetch(`/api/projects/${projectId}/artifacts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ artifactType: requestedType, content: editContent }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error?.message ?? "保存失败，请稍后重试");
      if (data.artifact?.artifactType !== requestedType) throw new Error("保存结果类型不一致，请重新保存");
      setArtifacts((old) => [data.artifact, ...old]);
      setCurrent(data.artifact);
      setEditContent(data.artifact.content);
      setEditing(false);
      setViewMode("preview");
      setFeedback("润色内容已保存为新版本");
      emitWorkspaceChange(projectId, ["artifacts", "interventions", "metrics", "projects"]);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存失败，请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  async function exportMarkdown(copy: boolean) {
    if (!current || busy || editing) return;
    const selected = current;
    setExporting(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch("/api/projects/" + projectId + "/artifacts/" + selected.id + "/export");
      if (!response.ok) throw new Error("成果导出暂不可用，请稍后重试");
      const markdown = await response.text();
      if (copy) {
        await navigator.clipboard.writeText(markdown);
        setFeedback("已复制到剪贴板");
        return;
      }
      const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = artifactTypeLabels[selected.artifactType as ArtifactTypeValue] + ".md";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback("已发起 Markdown 下载");
    } catch (reason) {
      setError(reason instanceof Error && reason.name === "Error" ? reason.message : "未能导出成果，请重试");
    } finally {
      setExporting(false);
    }
  }

  return <div className="mt-9 grid min-w-0 items-start gap-6 lg:grid-cols-[268px_minmax(0,1fr)]">
    <aside className="artifact-catalog min-w-0 lg:sticky lg:top-24">
      <p className="archive-label px-2 pb-3">成果目录</p>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2 lg:block lg:space-y-1 lg:overflow-visible">{artifactTypes.map((item) => <button key={item} type="button" aria-pressed={type === item} disabled={busy || editing} onClick={() => selectType(item)} className={`focus-ring flex shrink-0 items-center justify-between gap-3 rounded-lg border-l-2 px-3 py-3 text-left text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-60 lg:w-full ${type === item ? "border-l-[var(--teal-strong)] bg-[var(--teal-pale)] text-[var(--navy)]" : "border-l-transparent bg-[var(--card-bg)] text-[var(--ink-soft)] hover:bg-[var(--paper-strong)]"}`}><span>{artifactTypeLabels[item]}</span><FileOutput size={15} /></button>)}</div>
      <button onClick={generate} disabled={busy || editing} className="focus-ring editorial-button mt-4 w-full disabled:cursor-not-allowed disabled:opacity-60">{loading ? <LoaderCircle className="animate-spin" size={17} /> : <FileOutput size={17} />}{loading ? `正在生成${artifactTypeLabels[type]}…` : "生成新版本"}</button>
      {error && <p role="alert" className="mt-3 rounded-md bg-[var(--brick-pale)] p-3 text-sm text-[var(--brick)]">{error}</p>}
      <details className="mt-5 border-t archive-rule pt-4 lg:open" open><summary className="focus-ring cursor-pointer rounded-md px-2 text-xs font-semibold text-[var(--muted)]">历史版本 · {history.length}</summary><div className="mt-3 max-h-56 space-y-1 overflow-y-auto pr-1">{history.length ? history.map((item, index) => <button key={item.id} type="button" aria-pressed={current?.id === item.id} disabled={busy || editing} onClick={() => { setCurrent(item); setFeedback(""); setError(""); }} className={`focus-ring w-full rounded-lg border px-3 py-2.5 text-left text-xs transition disabled:cursor-not-allowed disabled:opacity-60 ${current?.id === item.id ? "border-[var(--teal)] bg-[var(--teal-pale)] text-[var(--ink)]" : "border-transparent text-[var(--ink-soft)] hover:bg-[var(--paper-strong)]"}`}><span className="font-bold">版本 {history.length - index}</span><br />{new Date(item.createdAt).toLocaleString("zh-CN")}</button>) : <p className="px-2 py-3 text-xs leading-5 text-[var(--muted)]">该类型还没有历史成果。</p>}</div></details>
    </aside>
    <section ref={resultRef} tabIndex={-1} aria-busy={busy} className="card-surface min-h-[560px] min-w-0 scroll-mt-24 rounded-lg p-5 outline-none focus:ring-4 focus:ring-[rgba(45,139,116,.16)] sm:p-8 lg:min-h-[640px]">
      <div className="sr-only" aria-live="polite">{feedback}</div>
      {current ? <>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b archive-rule pb-5">
          <div><p className="archive-label">生成结果</p><h2 className="mt-3 text-xl font-black">{artifactTypeLabels[current.artifactType as ArtifactTypeValue]}</h2><p className="mt-1 text-xs text-[var(--muted)]">{new Date(current.createdAt).toLocaleString("zh-CN")} · 生成稿：引用与数字需经「证据透视」或人工核对，保存版本不等于已核验</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="成果查看模式" className="inline-flex rounded-md border border-[var(--rule-strong)] bg-[var(--paper-strong)] p-1">
              <button type="button" aria-pressed={viewMode === "preview"} onClick={() => setViewMode("preview")} className={`focus-ring inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-black transition ${viewMode === "preview" ? "bg-[var(--card-bg)] text-[var(--teal-strong)] shadow-[var(--shadow-sm)]" : "text-[var(--muted)] hover:text-[var(--navy)]"}`}><Eye size={15} />渲染预览</button>
              <button type="button" aria-pressed={viewMode === "source"} disabled={busy} onClick={() => editing ? setViewMode("source") : startEditing()} className={`focus-ring inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-black transition disabled:cursor-not-allowed disabled:opacity-60 ${viewMode === "source" ? "bg-[var(--navy)] text-white shadow-[var(--shadow-sm)]" : "text-[var(--muted)] hover:text-[var(--navy)]"}`}><Code2 size={15} />Markdown 编辑</button>
            </div>
            <button type="button" onClick={() => setAuditOpen((value) => !value)} disabled={busy || editing} aria-pressed={auditOpen} className="focus-ring editorial-button-secondary disabled:cursor-not-allowed disabled:opacity-60"><ScanSearch size={16} />证据透视</button>
            <button onClick={() => void exportMarkdown(true)} disabled={busy || editing} className="focus-ring editorial-button-secondary disabled:cursor-not-allowed disabled:opacity-60"><Clipboard size={16} />复制文本</button>
            <button onClick={() => void exportMarkdown(false)} disabled={busy || editing} className="focus-ring editorial-button-secondary disabled:cursor-not-allowed disabled:opacity-60"><Download size={16} />导出 .md</button>
          </div>
        </div>
        {auditOpen && !editing && <ArtifactAuditPanel key={current.id} projectId={projectId} artifactId={current.id} onClose={() => setAuditOpen(false)} />}
        {feedback && <p className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[var(--teal-pale)] px-3 py-2 text-sm font-bold text-[var(--teal-strong)]"><Check size={16} />{feedback}</p>}
        <div className="mt-6">
          {editing && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--teal)] bg-[var(--teal-pale)] px-4 py-3"><span className="text-sm font-black text-[var(--teal-strong)]">正在编辑未保存的 Markdown 草稿</span><span className="text-xs text-[var(--ink-soft)]">可切换预览检查排版；保存后新增版本，原版本不变</span></div>}
          {viewMode === "source" && editing
            ? <><label htmlFor="artifact-editor" className="sr-only">Markdown 源码编辑器</label><textarea id="artifact-editor" autoFocus maxLength={50000} spellCheck={false} value={editContent} onChange={(event) => setEditContent(event.target.value)} disabled={saving} className="focus-ring editorial-input min-h-[480px] w-full resize-y p-4 font-mono text-sm leading-7" /></>
            : <MarkdownRenderer projectId={projectId} content={editing ? editContent : current.content} />}
          {editing && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t archive-rule pt-4"><span className="text-xs text-[var(--muted)]">{editContent.length.toLocaleString("zh-CN")} / 50,000 字符{viewMode === "preview" ? " · 正在预览草稿" : ""}</span><div className="flex gap-2"><button type="button" onClick={cancelEditing} disabled={saving} className="focus-ring editorial-button-secondary disabled:cursor-wait disabled:opacity-60"><X size={16} />取消</button><button type="button" onClick={saveEditing} disabled={saving || !editContent.trim()} className="focus-ring editorial-button disabled:cursor-not-allowed disabled:opacity-60">{saving ? <LoaderCircle className="animate-spin" size={16} /> : <Save size={16} />}{saving ? "保存中…" : "保存为新版本"}</button></div></div>}
        </div>
      </> : <div className="grid min-h-[260px] place-items-center text-center"><div><h2 className="majestic-heading text-2xl font-semibold">准备生成{artifactTypeLabels[type]}</h2><p className="mx-auto mt-2 max-w-md leading-7 text-[var(--ink-soft)]">忆程会读取当前项目的知识卡片，整理真实进展、任务、风险和下一步；生成后请用「证据透视」核对引用来源。</p><button onClick={generate} disabled={busy} className="focus-ring editorial-button mt-6">{loading ? <LoaderCircle className="animate-spin" size={17} /> : null}{loading ? "正在生成…" : `生成${artifactTypeLabels[type]}`}</button></div></div>}
    </section>
  </div>;
}
