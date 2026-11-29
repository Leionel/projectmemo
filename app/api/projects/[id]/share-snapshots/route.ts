import { z } from "zod";
import { NextResponse } from "next/server";
import { authorizeProjectAccess } from "@/lib/auth/guard";
import { apiError, AppError } from "@/lib/api";
import { createProjectShareSnapshot, listProjectShareSnapshots, previewProjectShareSnapshot } from "@/lib/services/projectShareService";

export const runtime = "nodejs";

const noStore = { "cache-control": "no-store" };
const confirmation = z.object({ previewHash: z.string().regex(/^[0-9a-f]{64}$/), requestId: z.uuid() }).strict();

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, session } = await authorizeProjectAccess(request, id);
    const preview = new URL(request.url).searchParams.get("preview") === "1";
    const result = preview ? await previewProjectShareSnapshot(user.id, id, session.id) : { snapshots: await listProjectShareSnapshots(user.id, id) };
    return NextResponse.json(result, { headers: noStore });
  } catch (error) {
    return apiError(error);
  }
}

/** 创建 7 天有效的只读进展快照；任何项目成员都可以生成分享链接。 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, session } = await authorizeProjectAccess(request, id);
    const parsed = confirmation.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new AppError("SHARE_PREVIEW_REQUIRED", "请预览并确认分享内容后重试", 428);
    const snapshot = await createProjectShareSnapshot(user.id, id, session.id, parsed.data.previewHash, parsed.data.requestId);
    return NextResponse.json(snapshot, { status: 201, headers: noStore });
  } catch (error) {
    return apiError(error);
  }
}
