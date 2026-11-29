import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { authenticateUser } from "@/lib/auth/guard";
import { getGlobalDailyCloudLimit } from "@/lib/auth/globalCloudBudget";
import { db } from "@/lib/db";
import { shanghaiDay } from "@/lib/time/shanghai";

export const runtime = "nodejs";

/** 透明配额查询：当前账号今日云端额度与全局熔断状态。 */
export async function GET(request: Request) {
  try {
    const { user } = await authenticateUser(request);
    const day = shanghaiDay();
    const [security, usage, globalUsage] = await Promise.all([
      db.accountSecurity.findUnique({ where: { userId: user.id }, select: { dailyCloudLimit: true } }),
      db.accountCloudUsage.findUnique({ where: { userId_day: { userId: user.id, day } }, select: { used: true } }),
      db.globalCloudDailyUsage.findUnique({ where: { day }, select: { used: true } }),
    ]);
    const dailyLimit = security?.dailyCloudLimit ?? 0;
    const dailyUsed = usage?.used ?? 0;
    const globalLimit = getGlobalDailyCloudLimit();
    const globalUsed = globalUsage?.used ?? 0;
    return NextResponse.json(
      {
        day,
        dailyUsed,
        dailyLimit,
        accountLimitApplies: security !== null,
        remaining: Math.max(0, dailyLimit - dailyUsed),
        globalProtectionActive: globalLimit <= 0 || globalUsed >= globalLimit,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
