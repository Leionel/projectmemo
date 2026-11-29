interface LegalDocument {
  title: string;
  effectiveDate: string;
  sections: Array<{ id: string; heading: string; blocks: Array<{ kind: string; text: string }> }>;
}

const serif = { fontFamily: "var(--font-serif)" } as const;

export function PublicLegalDocument({ document, relatedHref, relatedLabel }: {
  document: LegalDocument;
  relatedHref: string;
  relatedLabel: string;
}) {
  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl px-5 pb-24 pt-10 text-[var(--ink)] sm:px-8">
      <p className="text-xs font-semibold tracking-[0.18em] text-[var(--muted)]">忆程 ProjectMemo</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight" style={serif}>{document.title}</h1>
      <p className="mt-3 text-sm leading-7 text-[var(--ink-soft)]">生效日期 {document.effectiveDate} · 网页端与鸿蒙客户端</p>
      <div className="mt-8 space-y-9 text-[15px] leading-7 text-[var(--ink-soft)]">
        {document.sections.map(section => (
          <section key={section.id} aria-labelledby={section.id}>
            <h2 id={section.id} className="text-lg font-semibold text-[var(--ink)]" style={serif}>{section.heading}</h2>
            {section.blocks.map(block => block.kind === "bullet"
              ? <p key={block.text} className="ml-5 mt-1 list-item list-disc">{block.text}</p>
              : <p key={block.text} className="mt-2">{block.text}</p>)}
          </section>
        ))}
        <a href={relatedHref} className="focus-ring underline decoration-[var(--rule-strong)] underline-offset-4">{relatedLabel}</a>
      </div>
    </main>
  );
}
