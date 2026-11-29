import { authorizeProjectAccess } from "@/lib/auth/guard";
import { apiError, AppError } from "@/lib/api";
import { db } from "@/lib/db";
import { applyExplicitAiLabel, buildAigcMetadata, buildAiExportJson } from "@/lib/compliance/aiContentLabel";

export const runtime = "nodejs";

const UNSAFE_FILENAME = /[\\/:*?"<>|\r\n]/g;

/**
 * 导出项目成果（Markdown / JSON），按《AI 生成合成内容标识办法》同时附加
 * 显式中文提示与隐式 AIGC 元数据。只允许项目成员访问。
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; artifactId: string }> }) {
  try {
    const { id, artifactId } = await params;
    await authorizeProjectAccess(request, id);
    const artifact = await db.generatedArtifact.findFirst({ where: { id: artifactId, projectId: id } });
    if (!artifact) throw new AppError("ARTIFACT_NOT_FOUND", "这份成果不存在或已不可访问", 404);

    const format = new URL(request.url).searchParams.get("format") ?? "md";
    if (format !== "md" && format !== "json") {
      throw new AppError("INVALID_EXPORT_FORMAT", "仅支持导出 Markdown 或 JSON", 400);
    }
    const meta = buildAigcMetadata(artifact.id, artifact.createdAt);
    const fileName = `projectmemo-${artifact.artifactType}-${artifact.id}`.replace(UNSAFE_FILENAME, "_");
    const baseHeaders = {
      "cache-control": "no-store",
      "x-aigc-label": "AI_GENERATED",
      "content-disposition": `attachment; filename="${fileName}.${format}"`,
    };

    if (format === "json") {
      return new Response(JSON.stringify(buildAiExportJson(artifact, meta), null, 2), {
        status: 200,
        headers: { ...baseHeaders, "content-type": "application/json; charset=utf-8" },
      });
    }
    return new Response(applyExplicitAiLabel(artifact.content, meta), {
      status: 200,
      headers: { ...baseHeaders, "content-type": "text/markdown; charset=utf-8" },
    });
  } catch (error) {
    return apiError(error);
  }
}
