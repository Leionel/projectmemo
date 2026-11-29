import { inspectMetricTable } from "@/lib/experiments/table";
import {enqueueImpact} from "@/lib/decision/impactJobs";
import { reserveCloudCall } from "@/lib/auth/cloudQuota";
import { db } from "@/lib/db";
import {
  computeFileSha256,
  deleteAttachmentFile,
  readAttachmentFile,
  saveFileToStorage,
} from "@/lib/storage/attachmentStorage";
import { processCapture } from "@/lib/services/captureService";
import { requireProject } from "@/lib/repositories/projects";
import { AppError } from "@/lib/api";
import { structureCaptureWithMeta } from "@/lib/agent";
import { loadRecentCards, saveCaptureResult } from "@/lib/repositories/cards";
import { saveAgentRun } from "@/lib/repositories/agent";
import { captureProcessing } from "@/lib/captureProcessing";
import { ensureCardEmbedding } from "@/lib/repositories/embeddings";
import { KeywordVectorStore } from "@/lib/memory/vectorStore";
import { recordLifecycleEventInTx } from "@/lib/services/memoryLifecycleService";
import { isFeatureEnabled } from "@/lib/config/features";
import { getVisionProviderConfig } from "@/lib/config/provider";
import { refreshProjectStateAfterMutation } from "@/lib/services/projectStateService";
import { spawn } from "node:child_process";
import { pagesFromBbox } from "@/lib/documents/pdfLayout";
import { intactPrefix } from "@/lib/intake/textRange";
import { CAPTURE_MODEL_TEXT_LIMIT } from "@/lib/agent/specialistPrompts";

export interface UploadAttachmentInput {
  projectId: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}
/** 单份 PDF 保留的文字上限（字符）。 */
const PDF_TEXT_LIMIT = 300_000;
const ATTACHMENT_PENDING_STALE_MS = 10 * 60_000;
const INTERRUPTED_EXTRACTION = { extractionStatus: "FAILED", extractionError: "上次处理被中断，原件已保存，可以重新提取" };
/** 附件导入时送去结构化成卡片的上限：卡片只是摘要，全文留在附件上。 */
const ATTACHMENT_CAPTURE_LIMIT = CAPTURE_MODEL_TEXT_LIMIT;

/** 超出上限时明说，模型和用户都要知道后面还有内容。 */
function keepWithin(text: string, maxChars: number) {
  if (text.length <= maxChars) return text;
  const notice = `\n\n【文件过长，这里只保留前 ${maxChars.toLocaleString("zh-CN")} 字，其余内容请查看原件】`;
  return intactPrefix(text, Math.max(0, maxChars - notice.length)) + notice;
}

/**
 * 提取 PDF 文本（支持标准 ASCII 文本块与简单中文流提取）
 *
 * 项目前材料预览复用同一个解析器：不因为还没有 projectId 就换一套实现。
 */
export async function extractPdfText(buffer: Buffer, maxChars = PDF_TEXT_LIMIT): Promise<string | null> {
  const executable = process.env.PDFTOTEXT_PATH || "pdftotext";
  return new Promise((resolve, reject) => {
    const child = spawn(/* turbopackIgnore: true */ executable, ["-bbox", "-enc", "UTF-8", "-", "-"], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    const timeout = setTimeout(() => child.kill(), 15_000);
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    // 提取器可能在读完附件前退出，失败原因由进程的 error/close 统一返回。
    child.stdin.on("error", () => {});
    child.on("error", (error) => {
      clearTimeout(timeout);
      console.warn("PDF extractor unavailable", error);
      reject(new Error("服务器缺少 PDF 文字提取工具，原件已保存，安装后可重新提取"));
    });
    child.on("close", (code) => {
      clearTimeout(timeout);
      if (code !== 0) {
        console.warn("PDF extraction failed", Buffer.concat(stderr).toString("utf8").trim().slice(0, 240) || `exit ${code}`);
        reject(new Error("PDF 文字提取失败，原件已保存，可以重新提取"));
        return;
      }
      const text = pagesFromBbox(Buffer.concat(stdout).toString("utf8")).join("\f").replace(/\u0000/g, "").trim();
      resolve(text.length >= 20 ? keepWithin(text, maxChars) : null);
    });
    child.stdin.end(buffer);
  });
}

/** 视觉提取的体积上限：base64 后约为原始的 1.33 倍，需留在请求体限制之内。 */
const VISION_MAX_BYTES = 5 * 1024 * 1024;

/**
 * 提取图片文本 / 描述。
 * 未配置视觉 provider 时返回 null（调用方记为 NEEDS_OCR）；
 * 已配置但调用失败时抛出，调用方记为 FAILED 并保留真实原因。
 */
export async function extractImageText(mimeType: string, buffer: Buffer, charge: () => Promise<void>): Promise<string | null> {
  const config = getVisionProviderConfig();
  if (!config) {
    return null;
  }

  if (buffer.length >= VISION_MAX_BYTES) {
    throw new Error(`图片超过视觉提取上限 ${Math.round(VISION_MAX_BYTES / 1024 / 1024)}MB`);
  }

  const { baseUrl, apiKey, model } = config;

  try {
    const base64 = buffer.toString("base64");
    const dataUri = `data:${mimeType};base64,${base64}`;

    await charge();
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        max_tokens: 1000,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "请简明提取或总结这张图片中的关键文字与项目核心信息（100字以内）：" },
              { type: "image_url", image_url: { url: dataUri } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const json = await response.json();
    const text = json?.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error("视觉模型返回了空结果");
    }
    return `【图片提取】：${text}`;
  } catch (error) {
    // 已经配置了 provider 却失败，说明是模型名/额度/网络问题，不是"这个文件不支持"。
    // 旧实现把它 console.warn 掉再返回 null，附件就被记成 NEEDS_OCR，真实原因丢失。
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`视觉提取失败（模型 ${model}）：${detail}`);
  }
}

export function inferAndValidateFileType(fileName: string, mimeType: string, buffer: Buffer): "IMAGE" | "PDF" | "CSV" | "JSON" {
  if (buffer.length === 0) {
    throw new AppError("ATTACHMENT_INVALID", "附件内容为空", 400);
  }
  if (buffer.length > 100 * 1024 * 1024) {
    throw new AppError("ATTACHMENT_TOO_LARGE", "附件不能超过 100MB", 400);
  }

  const lowerName = fileName.toLowerCase();
  const isPdf = mimeType === "application/pdf" || lowerName.endsWith(".pdf");
  if (isPdf) {
    if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new AppError("ATTACHMENT_INVALID", "文件内容不是有效的 PDF", 400);
    }
    return "PDF";
  }

  const metricFormat=lowerName.endsWith(".csv")?"CSV":lowerName.endsWith(".json")?"JSON":null;
  if(metricFormat){
    if(!isFeatureEnabled("EXPERIMENT_OBSERVER_ENABLED",false))throw new AppError("EXPERIMENT_OBSERVER_DISABLED","实验指标附件入口当前已关闭",503);
    let text:string;try{text=new TextDecoder("utf-8",{fatal:true}).decode(buffer);}catch{throw new AppError("METRIC_FORMAT_INVALID","指标文件须为UTF-8文本",422);}
    inspectMetricTable(text,metricFormat);if(text.length>12000)throw new AppError("METRIC_INPUT_LIMIT","请提供12000字以内的完整指标副本",422);
    return metricFormat;
  }
  const isImage = mimeType.startsWith("image/") || /\.(png|jpe?g|webp|bmp|gif)$/i.test(fileName);
  if (!isImage) {
    throw new AppError("ATTACHMENT_INVALID", "目前只支持 PDF、图片、CSV 和 JSON 附件", 400);
  }

  const isPng = buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isGif = buffer.length >= 6 && ["GIF87a", "GIF89a"].includes(buffer.subarray(0, 6).toString("ascii"));
  const isBmp = buffer.length >= 2 && buffer.subarray(0, 2).toString("ascii") === "BM";
  const isWebp = buffer.length >= 12
    && buffer.subarray(0, 4).toString("ascii") === "RIFF"
    && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  if (!isPng && !isJpeg && !isGif && !isBmp && !isWebp) {
    throw new AppError("ATTACHMENT_INVALID", "文件内容与支持的图片格式不符", 400);
  }
  return "IMAGE";
}

/** 步骤 3 与提取结果之间崩溃会留下 PENDING；改为可重试的失败，重复上传不再返回卡住的记录。 */
async function settleInterruptedAttachment<T extends { id: string; extractionStatus: string; createdAt: Date }>(row: T) {
  if (row.extractionStatus !== "PENDING" || row.createdAt.getTime() > Date.now() - ATTACHMENT_PENDING_STALE_MS) return row;
  await db.attachment.updateMany({ where: { id: row.id, extractionStatus: "PENDING" }, data: INTERRUPTED_EXTRACTION });
  return { ...row, ...INTERRUPTED_EXTRACTION };
}

export async function processAttachmentUpload(input: UploadAttachmentInput, dependencies: { extractPdf?: typeof extractPdfText;
  beforeWrite?: (tx: import("@/lib/generated/prisma/client").Prisma.TransactionClient) => Promise<void>;
  allowCloud?: boolean; originalOnly?: boolean; extractedText?: string | null } = {}) {
  const { projectId, fileName, mimeType, buffer } = input;
  if (!isFeatureEnabled("PROJECT_INBOX_ENABLED", true)) {
    throw new AppError("PROJECT_INBOX_DISABLED", "项目附件入口当前已关闭", 503);
  }
  await requireProject(projectId);

  // 1. 校验文件内容，而不是只信任客户端提供的扩展名/MIME。
  const fileType = inferAndValidateFileType(fileName, mimeType, buffer);
  const safeMimeType=fileType==="JSON"?"application/json":fileType==="CSV"?"text/csv":fileType==="PDF"?"application/pdf":buffer.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))?"image/png":buffer[0]===0xff?"image/jpeg":buffer.subarray(0,3).toString("ascii")==="GIF"?"image/gif":buffer.subarray(0,2).toString("ascii")==="BM"?"image/bmp":"image/webp";


  // 2. 写盘前去重，避免重复上传遗留孤儿文件。
  const sha256 = computeFileSha256(buffer);
  const existingAttachment = await db.attachment.findFirst({
    where: { projectId, sha256 },
  });

  if (existingAttachment) {
    return {
      attachment: await settleInterruptedAttachment(existingAttachment),
      isDuplicate: true,
      card: null,
    };
  }

  // 3. 仅在确认不是重复文件后写入持久化目录。
  // 短事务把文件与初始清理身份串在同一个项目写锁下；OCR/模型仍在事务外。
  const prepared = await db.$transaction(async tx => {
    const locked = await tx.project.updateMany({ where: { id: projectId, deletionRequestedAt: null }, data: { contextRevision: { increment: 0 } } });
    if (!locked.count) throw new AppError("PROJECT_NOT_FOUND", "项目已停用，未保存新附件", 404);
    await dependencies.beforeWrite?.(tx);
    const duplicate = await tx.attachment.findFirst({ where: { projectId, sha256 } });
    if (duplicate) return { stored: null, attachment: duplicate };
    const stored = await saveFileToStorage(projectId, fileName, buffer);
    try {
      const attachment = await tx.attachment.create({ data: { projectId, type: fileType, storageKey: stored.storageKey,
        fileName, mimeType: safeMimeType, size: stored.size, sha256: stored.sha256,
        extractionStatus: dependencies.originalOnly ? "NEEDS_OCR" : "PENDING",
        extractionError: dependencies.originalOnly ? "原件已保存，可在资料中主动提取文字" : null } });
      return { stored, attachment };
    } catch (error) { await deleteAttachmentFile(stored.storageKey); throw error; }
  });
  if (!prepared.stored) return { attachment: prepared.attachment, isDuplicate: true, card: null };
  if (dependencies.originalOnly) return { attachment: prepared.attachment, isDuplicate: false, card: null };
  const stored = prepared.stored;

  // 4. 提取文本内容
  let extractedText = "";
  let extractionStatus = "SUCCESS";
  let extractionError: string | null = null;

  try {
    if (dependencies.extractedText !== undefined) {
      extractedText = dependencies.extractedText ?? "";
    } else if (fileType === "PDF") {
      extractedText = await (dependencies.extractPdf ?? extractPdfText)(buffer) ?? "";
    } else if(fileType==="CSV"||fileType==="JSON"){extractedText=new TextDecoder("utf-8",{fatal:true}).decode(buffer);
    } else {
      extractedText = dependencies.allowCloud === false ? "" : await extractImageText(safeMimeType, buffer, () => reserveCloudCall(projectId)) ?? "";
    }
    if (!extractedText) {
      extractionStatus = "NEEDS_OCR";
      extractionError = fileType === "PDF"
        ? "PDF 暂无可可靠提取的文字，需要 OCR"
        : "图片文字需要配置视觉识别服务";
    }
  } catch (err) {
    extractionStatus = "FAILED";
    extractionError = err instanceof Error ? err.message : "提取失败，原件已保存，可以重新提取";
    extractedText = "";
  }

  // 5. 保存 Attachment 实体
  let attachment;
  try {
    attachment = await db.$transaction(async tx => {
      const locked = await tx.project.updateMany({ where: { id: projectId, deletionRequestedAt: null }, data: { contextRevision: { increment: 0 } } });
      if (!locked.count) throw new AppError("PROJECT_NOT_FOUND", "项目已停用，未发布附件解析结果", 404);
      const saved = await tx.attachment.update({ where: { id: prepared.attachment.id },
      data: {
        extractedText: extractedText || null,
        extractionStatus,
        extractionError,
      },
      });
    // 修订链起点：原始机器提取文本作为 revision 0 保留
    if (extractedText) {
      await tx.attachmentRevision.create({
        data: {
          attachmentId: saved.id,
          revisionIndex: 0,
          text: extractedText,
          source: "EXTRACTION",
        },
      });
    }
      return saved;
    });
  } catch (error) {
    await deleteAttachmentFile(stored.storageKey);
    throw error;
  }

  // 6. 自动将提取的文本转入 Capture Pipeline 生成 KnowledgeCard，并关联 attachmentId
  let card = null;
  if (extractedText && extractionStatus === "SUCCESS" && fileType!=="CSV" && fileType!=="JSON") {
    try {
      const sourceType = fileType === "IMAGE" ? "图片附件" : fileType === "PDF" ? "PDF文档" : "文件附件";
      card = await processCapture(projectId, `【附件导入：${fileName}】\n${keepWithin(extractedText, ATTACHMENT_CAPTURE_LIMIT)}`, sourceType, { allowCloud: dependencies.allowCloud });

      // 更新卡片关联 attachmentId
      await db.knowledgeCard.update({
        where: { id: card.id },
        data: { attachmentId: attachment.id },
      });
    } catch (e) {
      console.warn("Failed to create knowledge card for attachment:", e);
      attachment = await db.attachment.update({
        where: { id: attachment.id, project: { deletionRequestedAt: null } },
        data: {
          extractionStatus: "FAILED",
          extractionError: e instanceof Error ? `Memory ingestion failed: ${e.message}` : "Memory ingestion failed",
        },
      });
    }
  }

  return {
    attachment,
    isDuplicate: false,
    card,
  };
}

export async function listProjectAttachments(projectId: string) {
  await db.attachment.updateMany({ where: { projectId, extractionStatus: "PENDING", createdAt: { lt: new Date(Date.now() - ATTACHMENT_PENDING_STALE_MS) } }, data: INTERRUPTED_EXTRACTION });
  return db.attachment.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
  });
}

export async function retryAttachmentExtraction(projectId: string, attachmentId: string) {
  const project = await requireProject(projectId);
  const snapshot = await db.attachment.findFirst({
    where: { id: attachmentId, projectId },
    include: {
      cards: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
      revisions: { orderBy: { revisionIndex: "desc" }, take: 1, select: { id: true, revisionIndex: true } },
    },
  });
  if (!snapshot) throw new AppError("NOT_FOUND", "附件不存在或不属于当前项目", 404);
  const { cards, revisions, ...attachment } = snapshot;
  const isMetric = attachment.type === "CSV" || attachment.type === "JSON";
  if (isMetric && !isFeatureEnabled("EXPERIMENT_OBSERVER_ENABLED", false)) {
    throw new AppError("EXPERIMENT_OBSERVER_DISABLED", "实验指标读取已关闭", 503);
  }
  if (attachment.extractionStatus === "SUCCESS" && attachment.extractedText && (cards.length > 0 || isMetric)) {
    return { attachment, card: cards[0] ?? null };
  }

  type PreparedCapture = {
    rawText: string; sourceType: string;
    execution: Awaited<ReturnType<typeof structureCaptureWithMeta>>;
    links: Awaited<ReturnType<KeywordVectorStore["search"]>>;
  };
  async function commitExtraction(text: string | null, status: string, error: string | null, prepared?: PreparedCapture) {
    return db.$transaction(async tx => {
      const active = await tx.project.updateMany({ where: { id: projectId, deletionRequestedAt: null }, data: { contextRevision: { increment: 0 } } });
      if (!active.count) throw new AppError("PROJECT_NOT_FOUND", "项目已停用，未发布附件解析结果", 404);
      const current = await tx.attachment.findFirst({ where: { id: attachmentId, projectId }, include: {
        revisions: { orderBy: { revisionIndex: "desc" }, take: 1, select: { id: true, revisionIndex: true } },
      } });
      if (!current || current.extractedText !== attachment.extractedText || current.extractionStatus !== attachment.extractionStatus ||
        current.extractionError !== attachment.extractionError || current.revisions[0]?.id !== revisions[0]?.id) {
        throw new AppError("ATTACHMENT_TEXT_CHANGED", "附件已被校对或重新提取，请重新载入后再操作", 409);
      }
      const updated = await tx.attachment.update({ where: { id: attachmentId }, data: {
        extractedText: text, extractionStatus: status, extractionError: error,
      } });
      let card = await tx.knowledgeCard.findFirst({ where: { attachmentId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
      if (prepared && !card) {
        const execution = prepared.execution;
        card = await saveCaptureResult({ projectId, rawText: prepared.rawText, sourceType: prepared.sourceType,
          draft: execution.data, links: prepared.links, attachmentId, processing: captureProcessing(execution) }, tx);
        await saveAgentRun({ projectId, runType: "CAPTURE", status: execution.status === "SUCCESS" ? "SUCCESS" : execution.status === "FALLBACK" ? "FALLBACK" : "FAILED",
          provider: execution.provider, fallbackReason: execution.fallbackReason, durationMs: execution.durationMs,
          trace: { pipeline: ["attachment_retry", "structure_capture", "keyword_retrieve", "atomic_save"], attachmentId,
            cardType: execution.data.type, linkedCardIds: prepared.links.map(link => link.relatedCardId), keywordCount: execution.data.keywords.length,
            prompt: execution.prompt, usage: execution.usage, usageUnknown: execution.usageUnknown, requestIdentity: execution.requestIdentity } }, tx);
      }
      if (status === "SUCCESS" && text) {
        const revisionIndex = (current.revisions[0]?.revisionIndex ?? -1) + 1;
        await tx.attachmentRevision.create({ data: { attachmentId, revisionIndex, text, source: "EXTRACTION_RETRY" } });
        await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
        await enqueueImpact(tx, projectId, `attachment-revision:${attachmentId}:${revisionIndex}`, [`attachment:${attachmentId}`]);
      }
      return { attachment: updated, card };
    });
  }

  // 已提取的原文可能仅在生成记忆时失败，重试直接复用，保留人工校对内容。
  let extractedText = attachment.extractedText;
  try {
    if (!extractedText) {
      const buffer = await readAttachmentFile(attachment.storageKey);
      const fileType = inferAndValidateFileType(attachment.fileName, attachment.mimeType, buffer);
      extractedText = fileType === "PDF" ? await extractPdfText(buffer) : isMetric ? new TextDecoder("utf-8", { fatal: true }).decode(buffer)
        : await extractImageText(attachment.mimeType, buffer, () => reserveCloudCall(projectId));
    }
  } catch (error) {
    return commitExtraction(attachment.extractedText, "FAILED", error instanceof Error ? error.message : "附件提取失败");
  }

  if (!extractedText) {
    return commitExtraction(null, "NEEDS_OCR", attachment.type === "PDF" ? "PDF 暂无可可靠提取的文字，需要 OCR" : "图片文字需要配置视觉识别服务");
  }

  let prepared: PreparedCapture | undefined;
  const vectorStore = new KeywordVectorStore();
  if (!cards.length && !isMetric) {
    const rawText = `【附件导入：${attachment.fileName}】\n${keepWithin(extractedText, ATTACHMENT_CAPTURE_LIMIT)}`;
    const sourceType = attachment.type === "IMAGE" ? "图片附件" : "PDF文档";
    const recentCards = await loadRecentCards(projectId);
    const historyKeywords = [...new Set(recentCards.flatMap(card => card.keywords))].slice(0, 30);
    const execution = await structureCaptureWithMeta({ project, rawText, historyKeywords });
    prepared = { rawText, sourceType, execution, links: await vectorStore.search(execution.data, recentCards, 3) };
  }
  const result = await commitExtraction(extractedText, "SUCCESS", null, prepared);
  if (prepared && result.card) {
    try {
      await vectorStore.index({ id: result.card.id, title: result.card.title, keywords: result.card.keywords as string[] });
      if (isFeatureEnabled("SEMANTIC_MEMORY_ENABLED", false)) await ensureCardEmbedding(result.card);
    } catch (error) {
      console.warn("Attachment retry saved; memory indexing is pending", error);
    }
  }
  await refreshProjectStateAfterMutation(projectId);
  return result;
}

export async function correctAttachmentText(
  projectId: string,
  attachmentId: string,
  correctedText: string,
  expectedCurrentText?: string | null
) {
  await requireProject(projectId);
  const trimmed = correctedText.trim();

  // 幂等：同一附件当前文本已经等于本次纠错文本时，返回既有结果，不重复建卡/建链
  const existing = await db.attachment.findFirst({
    where: { id: attachmentId, projectId },
    include: { cards: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "附件记录未找到", 404);
  }
  if (existing.extractedText === trimmed && trimmed !== "") {
    const reusedCard = await db.knowledgeCard.findFirst({
      where: { attachmentId: existing.id },
      orderBy: { createdAt: "desc" },
    });
    return { attachment: existing, card: reusedCard ?? existing.cards[0] ?? null, idempotentReplay: true };
  }
  // 原版本校验：调用方基于旧文本编辑时，若服务端文本已变化则要求重载，避免并发纠错覆盖
  if (expectedCurrentText !== undefined && existing.extractedText !== expectedCurrentText) {
    throw new AppError("ATTACHMENT_TEXT_CHANGED", "附件文本已被其他校对修改，请重新载入后再提交", 409);
  }

  if(existing.type==="CSV"||existing.type==="JSON")throw new AppError("METRIC_CORRECTION_REQUIRED","请通过指标校对入口修改此文件",422);
  // 结构化生成在事务外（与普通捕获同一结构化管线，离线时回退确定性模板）
  const project = await requireProject(projectId);
  const recentCards = await db.knowledgeCard.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { keywords: true },
  });
  const historyKeywords = [...new Set(recentCards.flatMap((card) => (Array.isArray(card.keywords) ? (card.keywords as string[]) : [])))].slice(0, 30);
  const structured = await structureCaptureWithMeta({ project, rawText: `【附件校对：${existing.fileName}】\n${trimmed}`, historyKeywords });
  const draft = structured.data;

  const vectorStore = new KeywordVectorStore();

  // 单事务写入：Capture/Card（复用统一保存逻辑）、取代关系、修订链、附件更新、审计事件
  const result = await db.$transaction(async (tx) => {
    // 条件写先取得执行权，结构化生成期间发生的更新也必须拒绝。
    const claimed = await tx.attachment.updateMany({
      where: { id: existing.id, projectId, extractedText: existing.extractedText },
      data: { extractedText: trimmed, extractionStatus: "SUCCESS", extractionError: null },
    });
    if (claimed.count !== 1) {
      throw new AppError("ATTACHMENT_TEXT_CHANGED", "附件文本已被其他校对修改，请重新载入后再提交", 409);
    }
    const card = await saveCaptureResult(
      {
        projectId,
        rawText: `【附件校对：${existing.fileName}】\n${trimmed}`,
        sourceType: existing.type === "IMAGE" ? "人工校对图片" : "人工校对PDF",
        draft,
        links: [],
        attachmentId: existing.id,
      },
      tx as unknown as Parameters<typeof saveCaptureResult>[1],
    );

    // 对该附件仍处于前沿的卡片建立 SUPERSEDES（跳过已被取代的旧版）：
    // 350→355→360 形成线性链 300←355←360，避免多前置 superseder 触发伪 CONFLICT
    for (const oldCard of existing.cards) {
      if (oldCard.id !== card.id) {
        const activeSuperseders = await tx.cardRelation.count({
          where: {
            relationType: "SUPERSEDES",
            confirmed: true,
            revokedAt: null,
            relatedCardId: oldCard.id,
          },
        });
        if (activeSuperseders > 0) {
          continue;
        }
        const relation = await tx.cardRelation.create({
          data: {
            currentCardId: card.id,
            relatedCardId: oldCard.id,
            relationType: "SUPERSEDES",
            reason: `人工校对修正附件【${existing.fileName}】内容，新记录取代旧记录`,
            score: 100,
            confidence: 1.0,
            confirmed: true,
            confirmedAt: new Date(),
            validFrom: new Date(),
          },
        });
        await recordLifecycleEventInTx(tx, {
          projectId,
          cardId: card.id,
          eventType: "RELATION_CONFIRM",
          reason: relation.reason,
          relationId: relation.id,
        });
        await recordLifecycleEventInTx(tx, {
          projectId,
          cardId: oldCard.id,
          eventType: "RELATION_CONFIRM",
          reason: relation.reason,
          relationId: relation.id,
        });
      }
    }

    // 修订链：旧抽取/校对文本原样保留，当前文本只作为最新版本
    const revisionCount = await tx.attachmentRevision.count({ where: { attachmentId: existing.id } });
    if (revisionCount === 0 && existing.extractedText !== null) {
      await tx.attachmentRevision.create({
        data: { attachmentId: existing.id, revisionIndex: 0, text: existing.extractedText, source: "EXTRACTION" },
      });
    }
    const nextIndex = revisionCount === 0 && existing.extractedText !== null ? 1 : revisionCount;
    await tx.attachmentRevision.create({
      data: { attachmentId: existing.id, revisionIndex: nextIndex, text: trimmed, source: "MANUAL_CORRECTION" },
    });

    const updated = await tx.attachment.update({
      where: { id: existing.id },
      data: { extractedText: trimmed, extractionStatus: "SUCCESS", extractionError: null },
    });
    await tx.project.update({ where: { id: projectId }, data: { updatedAt: new Date() } });
    await enqueueImpact(tx,projectId,`attachment-revision:${existing.id}:${nextIndex}`,[`attachment:${existing.id}`,`card:${card.id}`]);
    return { attachment: updated, card };
  });

  // 索引在提交后进行：失败可由回填脚本补偿，不影响已提交事实
  try {
    await vectorStore.index({ id: result.card.id, title: result.card.title, keywords: (result.card.keywords as string[]) ?? [] });
  } catch (error) {
    console.warn("Correction card indexing failed; backfill can retry", error);
  }

  const stateRefreshPending = await refreshProjectStateAfterMutation(projectId);
  return { attachment: result.attachment, card: result.card, idempotentReplay: false, stateRefreshPending };
}

/** Same attachment revision chain; metric corrections do not invoke a model or create memory facts. */
export async function correctMetricAttachmentText(projectId:string,attachmentId:string,correctedText:string,expectedCurrentText?:string|null){
  await requireProject(projectId);const trimmed=correctedText.trim();
  const existing=await db.attachment.findFirst({where:{id:attachmentId,projectId}});
  if(!existing||!['CSV','JSON'].includes(existing.type))throw new AppError("NOT_FOUND","指标附件未找到",404);
  if(existing.extractedText===trimmed)return {attachment:existing,card:null,idempotentReplay:true};
  if(expectedCurrentText!==undefined&&existing.extractedText!==expectedCurrentText)throw new AppError("ATTACHMENT_TEXT_CHANGED","指标已变化，请重新载入",409);

    if(!isFeatureEnabled("EXPERIMENT_OBSERVER_ENABLED",false))throw new AppError("EXPERIMENT_OBSERVER_DISABLED","实验指标读取已关闭",503);
    inspectMetricTable(trimmed,existing.type as "CSV"|"JSON");if(trimmed.length>12000)throw new AppError("METRIC_INPUT_LIMIT","指标副本超出可引用范围",422);
    return db.$transaction(async tx=>{
      const claimed=await tx.attachment.updateMany({where:{id:existing.id,projectId,extractedText:existing.extractedText},data:{extractedText:trimmed,extractionStatus:"SUCCESS",extractionError:null}});
      if(claimed.count!==1)throw new AppError("ATTACHMENT_TEXT_CHANGED","指标记录已被其他操作修改，请重新载入",409);
      const latest=await tx.attachmentRevision.findFirst({where:{attachmentId:existing.id},orderBy:{revisionIndex:"desc"}});
      await tx.attachmentRevision.create({data:{attachmentId:existing.id,revisionIndex:(latest?.revisionIndex??-1)+1,text:trimmed,source:"MANUAL_CORRECTION"}});
      await tx.project.update({where:{id:projectId},data:{updatedAt:new Date()}});
      await enqueueImpact(tx,projectId,`attachment-revision:${existing.id}:${(latest?.revisionIndex??-1)+1}`,[`attachment:${existing.id}`]);
      return {attachment:await tx.attachment.findUniqueOrThrow({where:{id:existing.id}}),card:null,idempotentReplay:false};
    });

}
