import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AppError, apiError } from "@/lib/api";
import { authenticateUser } from "@/lib/auth/guard";
import { clearedSessionCookieHeader } from "@/lib/auth/sessionCookie";
import { deleteAccount } from "@/lib/services/accountDeletionService";

export const runtime = "nodejs";

const deleteAccountRequest = z.object({
  password: z.string().min(1),
  confirmText: z.literal("确认注销"),
});

export async function POST(request: NextRequest) {
  try {
    const { user, session } = await authenticateUser(request);
    const parsed = deleteAccountRequest.safeParse(await request.json());
    if (!parsed.success) {
      throw new AppError("VALIDATION_ERROR", "请填写当前密码并输入「确认注销」后重试", 400);
    }
    const result = await deleteAccount(user.id, parsed.data.password, session.id);
    return NextResponse.json(
      { deleted: true, ...result },
      {
        status: 200,
        headers: {
          // 账号已删除，必须同时清掉当前浏览器的会话 Cookie。
          "set-cookie": clearedSessionCookieHeader(),
          "cache-control": "no-store",
        },
      },
    );
  } catch (error) {
    return apiError(error);
  }
}
