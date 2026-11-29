import { AppError } from "@/lib/api";
import { db } from "@/lib/db";

const PUSH_PROVIDER = "huawei-push";

export interface ReminderPushPayload {
  title: string;
  body: string;
  projectId?: string;
  reminderId?: string;
}

export interface PushDispatchResult {
  delivered: number;
  skipped: number;
  reason: string;
}

export interface PushTokenInput {
  platform: string;
  pushToken: string;
  deviceKey?: string;
}

/**
 * 企业主体 Push Kit 凭据检查。未配置时 dispatch 只做结构化降级，不发起外部请求，
 * 也不阻断既有提醒流程。
 */
export function pushProviderConfigured(): boolean {
  return process.env.HUAWEI_PUSH_ENABLED === "true"
    && Boolean(process.env.HUAWEI_PUSH_APP_ID)
    && Boolean(process.env.HUAWEI_PUSH_APP_SECRET);
}

/** 同一账户可刷新设备登记。跨账户绑定必须先由原账户释放。 */
export async function registerPushToken(userId: string, input: PushTokenInput) {
  return db.$transaction(async (tx) => {
    const previous = await tx.devicePushToken.findUnique({
      where: { pushToken: input.pushToken },
      select: { userId: true },
    });
    if (previous && previous.userId !== userId) {
      throw new AppError("PUSH_TOKEN_ALREADY_BOUND", "此设备的推送令牌已绑定其他账号", 409);
    }
    return tx.devicePushToken.upsert({
      where: { pushToken: input.pushToken },
      create: { userId, platform: input.platform, pushToken: input.pushToken, deviceKey: input.deviceKey ?? null },
      update: { platform: input.platform, deviceKey: input.deviceKey ?? null },
    });
  });
}

/** 注销推送令牌；只允许注销当前账号名下的令牌。 */
export async function unregisterPushToken(userId: string, pushToken: string): Promise<boolean> {
  const deleted = await db.devicePushToken.deleteMany({ where: { userId, pushToken } });
  return deleted.count > 0;
}

/**
 * 提醒推送预留入口。
 *
 * 当前无企业主体 Push Kit 凭据：返回 PUSH_PROVIDER_NOT_CONFIGURED，不发起任何网络请求；
 * 后续接入时在此分支使用企业服务账号调用 Push Kit，并把结果写入 AgentRun 以保留失败/降级原因。
 */
export async function dispatchReminderPush(userId: string, payload: ReminderPushPayload): Promise<PushDispatchResult> {
  const tokens = await db.devicePushToken.findMany({ where: { userId }, select: { pushToken: true } });
  if (tokens.length === 0) return { delivered: 0, skipped: 0, reason: "NO_PUSH_TOKEN" };
  if (!pushProviderConfigured()) {
    // 日志只记录路由与数量，不写提醒正文或个人内容。
    console.info(`[push] ${PUSH_PROVIDER} not configured; skipped ${tokens.length} token(s)`, { projectId: payload.projectId ?? null });
    return { delivered: 0, skipped: tokens.length, reason: "PUSH_PROVIDER_NOT_CONFIGURED" };
  }
  // 企业主体接入 Push Kit 后在此调用服务端 REST 并回填 delivered/skipped；当前保持显式未实现。
  return { delivered: 0, skipped: tokens.length, reason: "PUSH_PROVIDER_NOT_IMPLEMENTED" };
}
