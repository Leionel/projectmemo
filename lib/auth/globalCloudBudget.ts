import type { Prisma } from "@/lib/generated/prisma/client";
import { AppError } from "@/lib/api";

const DEFAULT_GLOBAL_DAILY_CLOUD_LIMIT = 5000;
const EXHAUSTED_MESSAGE = "今日云端总算力已触发保护上限，已切换至本地规则模式";

/** 网关级每日云调用上限：未配置或非法值回退到安全默认值，0 表示当日全部熔断。 */
export function getGlobalDailyCloudLimit(): number {
  const rawValue = (process.env.GLOBAL_DAILY_CLOUD_CALL_LIMIT ?? "").trim();
  if (rawValue === "") return DEFAULT_GLOBAL_DAILY_CLOUD_LIMIT;
  const raw = Number(rawValue);
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : DEFAULT_GLOBAL_DAILY_CLOUD_LIMIT;
}

/**
 * 在扣减账户额度的同一事务内预占一次全局云调用。
 *
 * 先 upsert 当日计数器行，再用 `used < limit` 的原子 updateMany 抢占名额；
 * 计数只增不减，并发请求不会把计数推过上限。
 */
export async function reserveGlobalCloudCall(tx: Prisma.TransactionClient, day: string): Promise<void> {
  const limit = getGlobalDailyCloudLimit();
  await tx.globalCloudDailyUsage.upsert({ where: { day }, create: { day, used: 0 }, update: {} });
  if (limit <= 0) throw new AppError("GLOBAL_BUDGET_EXHAUSTED", EXHAUSTED_MESSAGE, 503);
  const updated = await tx.globalCloudDailyUsage.updateMany({
    where: { day, used: { lt: limit } },
    data: { used: { increment: 1 } },
  });
  if (!updated.count) throw new AppError("GLOBAL_BUDGET_EXHAUSTED", EXHAUSTED_MESSAGE, 503);
}
