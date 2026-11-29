import { NextResponse } from "next/server";
import { authorizeProjectAccess } from "@/lib/auth/guard";
import { apiError } from "@/lib/api";
import { revokeProjectShareSnapshot } from "@/lib/services/projectShareService";

export const runtime = "nodejs";

/** 吊销只读进展快照：立即失效，公开页显示已撤销。 */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string; snapshotId: string }> }) {
  try {
    const { id, snapshotId } = await params;
    const { user, session } = await authorizeProjectAccess(request, id);
    const result = await revokeProjectShareSnapshot(user.id, id, snapshotId, session.id);
    return NextResponse.json(result, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
