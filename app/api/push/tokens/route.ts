import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AppError, apiError } from "@/lib/api";
import { authenticateUser } from "@/lib/auth/guard";
import { registerPushToken, unregisterPushToken } from "@/lib/services/pushDispatchService";

export const runtime = "nodejs";

const noStore = { "cache-control": "no-store" };

const registerSchema = z.object({
  platform: z.literal("HARMONY"),
  pushToken: z.string().min(1).max(512),
  deviceKey: z.string().min(1).max(128).optional(),
});

const deleteSchema = z.object({
  pushToken: z.string().min(1).max(512),
});

export async function POST(request: NextRequest) {
  try {
    const { user } = await authenticateUser(request);
    const parsed = registerSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new AppError("VALIDATION_ERROR", "推送令牌格式不正确，请重新登录后再试", 400);
    }
    const token = await registerPushToken(user.id, parsed.data);
    return NextResponse.json(
      {
        id: token.id,
        platform: token.platform,
        pushToken: token.pushToken,
        deviceKey: token.deviceKey,
        updatedAt: token.updatedAt.toISOString(),
      },
      { status: 200, headers: noStore },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { user } = await authenticateUser(request);
    const parsed = deleteSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new AppError("VALIDATION_ERROR", "请提供要注销的推送令牌", 400);
    }
    const removed = await unregisterPushToken(user.id, parsed.data.pushToken);
    return NextResponse.json({ removed }, { status: 200, headers: noStore });
  } catch (error) {
    return apiError(error);
  }
}
