/**
 * AI 生成合成内容标识（显式 + 隐式）。
 *
 * 对齐《人工智能生成合成内容标识办法》：导出文件在正文顶部给出显式中文提示，
 * 同时在 Markdown YAML Front-Matter / JSON 顶层携带隐式元数据，且重复导出不叠加
 * 双份声明。本模块为纯函数，不读写数据库或文件。
 */

export const AI_EXPLICIT_NOTICE =
  "> 本内容由「忆程 ProjectMemo」人工智能辅助生成与整理，请结合引用原文核验后使用。";

const AIGC_LABEL = "AI_GENERATED";
const AIGC_PRODUCER = "ProjectMemo";

/** 隐式标识元数据：同时供 Front-Matter 与 JSON 导出使用。 */
export interface AiContentMeta {
  Label: string;
  ContentProducer: string;
  ProduceID: string;
  GeneratedAt: string;
  ReservedCode1: string;
}

export interface AiExportArtifact {
  id: string;
  projectId: string;
  artifactType: string;
  content: string;
  createdAt: Date | string;
}

export interface AiExportPayload {
  id: string;
  projectId: string;
  artifactType: string;
  createdAt: string;
  content: string;
  aigcMetadata: {
    Label: string;
    ContentProducer: string;
    ProduceID: string;
    ReservedCode1: string;
  };
}

export function buildAigcMetadata(produceId: string, generatedAt: Date | string): AiContentMeta {
  const generated = typeof generatedAt === "string" ? generatedAt : generatedAt.toISOString();
  return {
    Label: AIGC_LABEL,
    ContentProducer: AIGC_PRODUCER,
    ProduceID: produceId,
    GeneratedAt: generated,
    ReservedCode1: JSON.stringify({ serviceProvider: AIGC_PRODUCER, produceId, generatedAt: generated }),
  };
}

function splitMarkdown(markdown: string) {
  const normalized = markdown.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
  const frontMatter = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(normalized);
  const fields = frontMatter?.[1].split("\n").filter(line =>
    !/^["']?aigc_(?:label|producer|produce_id|generated_at)["']?\s*:/.test(line.trimStart()),
  ) ?? [];
  let body = normalized.slice(frontMatter?.[0].length ?? 0).trimStart();
  while (body === AI_EXPLICIT_NOTICE || body.startsWith(AI_EXPLICIT_NOTICE + "\n")) {
    body = body.slice(AI_EXPLICIT_NOTICE.length).trimStart();
  }
  const originalMetadata = fields.length > 0 ? ["---", ...fields, "---", ""].join("\n") + "\n" : "";
  return originalMetadata + body;
}

export function applyExplicitAiLabel(markdown: string, meta: AiContentMeta): string {
  const body = splitMarkdown(markdown);
  const metadata = [
    "aigc_label: " + JSON.stringify(meta.Label),
    "aigc_producer: " + JSON.stringify(meta.ContentProducer),
    "aigc_produce_id: " + JSON.stringify(meta.ProduceID),
    "aigc_generated_at: " + JSON.stringify(meta.GeneratedAt),
  ];
  return ["---", ...metadata, "---", "", AI_EXPLICIT_NOTICE, "", body, ""].join("\n");
}

export function buildAiExportJson(artifact: AiExportArtifact, meta: AiContentMeta): AiExportPayload {
  const createdAt = typeof artifact.createdAt === "string" ? artifact.createdAt : artifact.createdAt.toISOString();
  return {
    id: artifact.id,
    projectId: artifact.projectId,
    artifactType: artifact.artifactType,
    createdAt,
    content: applyExplicitAiLabel(artifact.content, meta),
    aigcMetadata: {
      Label: meta.Label,
      ContentProducer: meta.ContentProducer,
      ProduceID: meta.ProduceID,
      ReservedCode1: meta.ReservedCode1,
    },
  };
}
