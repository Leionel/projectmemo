import { NextResponse } from "next/server";
import { authorizeProjectAccess } from "@/lib/auth/guard";
import { apiError } from "@/lib/api";
import { createProjectShareSnapshot } from "@/lib/services/projectShareService";

export const runtime = "nodejs";

/** 创建 7 天有效的只读进展快照；任何项目成员都可以生成分享链接。 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user } = await authorizeProjectAccess(request, id);
    const snapshot = await createProjectShareSnapshot(user.id, id);
    return NextResponse.json(snapshot, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
