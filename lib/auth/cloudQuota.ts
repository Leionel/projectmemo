import { shanghaiDay } from "@/lib/time/shanghai";
import { assertTurnCurrent } from "@/lib/continuity/turnCoordination";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api";
import { json } from "@/lib/mission/contracts";
import { reserveTurnTokens, stageOutputLimit, tokenReservations } from "@/lib/conversation/tokenBudget";
import type { AgentExecutionResult } from "@/lib/types";
import { investigationBudgetSchema } from "@/lib/types/agentExperience";
import type { ModelPurpose } from "@/lib/conversation/tokenBudget";
import { sourceHash } from "@/lib/mission/repository";
import { assertTurnLease, turnElapsedMs, currentGeneration } from "@/lib/conversation/turnRuntime";
import { validateWebSource } from "@/lib/conversation/researchScope";
import type { ConversationSource } from "@/lib/types/conversation";
import { readSourceObservation } from "@/lib/conversation/sourceObservation";
import { assertDirectiveEffect } from "@/lib/continuity/directiveService";
import { intakeDirectiveEpoch } from "@/lib/intake/contracts";
import { reserveGlobalCloudCall } from "@/lib/auth/globalCloudBudget";

export type WorkspaceBilling = { userId: string; turnId: string; purpose: ModelPurpose; sessionId?: string; inputTokens?: number; outputTokens?: number; provider?: string; requestHash?: string;
  callId?: string; promptId?: string; promptVersion?: string; outputSchemaVersion?: number };
export type ReviewBilling = { userId: string; sessionId: string; reviewProposalId: string };
/**
 * 项目前材料理解只按当前账户计费。
 *
 * `reserveCloudCall(projectId?)` 在没有项目时会直接返回——项目前调用不能走这条无项目
 * 捷径，否则预览会绕过用户额度与处理许可。这里复用同一张 AccountCloudUsage，
 * 但绑定草稿身份、修订、会话与「曾经派发」回执：请求结果未知时不会自动重发。
 */
export type IntakeBilling = { userId: string; sessionId: string; draftId: string; revision: number; requestHash: string; provider?: string; guidanceEpoch?: string };
const processingState = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
export async function reserveIntakeCloudCall(billing: IntakeBilling): Promise<void> {
  await db.$transaction(async tx => {
    // 用户行与草稿行都先取写锁，令确认、修订和派发互斥。
    await tx.projectIntakeDraft.updateMany({ where: { id: billing.draftId }, data: { revision: { increment: 0 } } });
    const draft = await tx.projectIntakeDraft.findFirst({ where: { id: billing.draftId, ownerUserId: billing.userId } });
    if (!draft) throw new AppError("INTAKE_NOT_FOUND", "材料预览不存在或不可访问", 404);
    if (["CONFIRMED", "WITHDRAWN", "EXPIRED"].includes(draft.status))
      throw new AppError("INTAKE_CLOSED", "这份材料预览已结束，请重新开始", 409);
    if (+draft.expiresAt <= Date.now()) throw new AppError("INTAKE_EXPIRED", "材料预览已到期，原件已进入清理", 410);
    if (draft.revision !== billing.revision) throw new AppError("INTAKE_CHANGED", "材料或理解已变化，请重新核对这一版", 409);
    if (billing.guidanceEpoch && billing.guidanceEpoch !== intakeDirectiveEpoch(draft.userRevisionJson))
      throw new AppError("INTAKE_SCOPE_CHANGED", "工作指引已到期或变化，请重新核对后再理解", 409);
    if (!await tx.authSession.findFirst({ where: { id: billing.sessionId, userId: billing.userId, revokedAt: null, expiresAt: { gt: new Date() } } }))
      throw new AppError("UNAUTHORIZED", "登录状态已变化，未继续处理材料", 401);
    const processing = processingState(draft.processingJson);
    if (processing.consent !== true)
      throw new AppError("INTAKE_CONSENT_REQUIRED", "需要先同意把材料交给云模型处理，才能生成理解", 403);
    const review = processingState(draft.userRevisionJson);
    const admitted = Array.isArray(review.admittedDirectives) ? review.admittedDirectives.map(processingState)
      .filter(d => !d.validUntil || Date.parse(String(d.validUntil)) > Date.now()) : null;
    const constraints = admitted ? admitted.flatMap(d => d.kind === "CONSTRAINT" ? [String(d.quote)] : Array.isArray(d.constraints) ? d.constraints.map(String) : [])
      : Array.isArray(review.constraints) ? review.constraints.map(String) : [];
    assertDirectiveEffect({ constraints }, "MODEL");
    const dispatches = Array.isArray(processing.dispatches) ? processing.dispatches as Array<Record<string, unknown>> : [];
    if (dispatches.some(d => d.requestHash === billing.requestHash))
      throw new AppError("CALL_ALREADY_RESERVED", "原理解请求已发出，请读取原回执", 409);
    const account = await tx.accountSecurity.findUnique({ where: { userId: billing.userId } });
    if (account) {
      if (!account.emailVerifiedAt || account.dailyCloudLimit <= 0)
        throw new AppError("CLOUD_ACCESS_DISABLED", "当前账号未开通云模型额度，可先保存材料", 403);
      const day = shanghaiDay();
      await tx.accountCloudUsage.upsert({ where: { userId_day: { userId: billing.userId, day } }, create: { userId: billing.userId, day, used: 0 }, update: {} });
      await reserveGlobalCloudCall(tx, day);
      const consumed = await tx.accountCloudUsage.updateMany({
        where: { userId: billing.userId, day, used: { lt: account.dailyCloudLimit } }, data: { used: { increment: 1 } },
      });
      if (!consumed.count) throw new AppError("CLOUD_QUOTA_EXHAUSTED", "今日云模型调用额度已用完", 429);
    }
    await tx.projectIntakeDraft.update({ where: { id: draft.id }, data: { processingJson: json({ ...processing,
      cloudState: "DISPATCH_COMMITTED", provider: billing.provider ?? null, revision: billing.revision,
      dispatches: [...dispatches, { requestHash: billing.requestHash, revision: billing.revision, provider: billing.provider ?? null,
        reservedAt: new Date().toISOString(), settlement: "UNKNOWN" }] }) } });
  });
}

/** 结算一次草稿云调用：未知用量保持未知，不填 0，也不自动重发。 */
export async function settleIntakeCloudCall(input: { draftId: string; requestHash: string; state: "SETTLED" | "FAILED" | "UNKNOWN";
  usage?: { inputTokens: number | null; outputTokens: number | null }; provider?: string | null }) {
  return db.$transaction(async tx => {
  await tx.projectIntakeDraft.updateMany({ where: { id: input.draftId }, data: { revision: { increment: 0 } } });
  const draft = await tx.projectIntakeDraft.findUnique({ where: { id: input.draftId } });
  if (!draft) return;
  const processing = processingState(draft.processingJson);
  const dispatches = Array.isArray(processing.dispatches) ? processing.dispatches as Array<Record<string, unknown>> : [];
  const entry = dispatches.find(d => d.requestHash === input.requestHash);
  if (!entry || entry.settlement === "SETTLED") return;
  const next = dispatches.map(d => d.requestHash === input.requestHash ? { ...d, settlement: input.state,
    usage: input.usage ?? { inputTokens: null, outputTokens: null }, usageUnknown: !input.usage || input.usage.inputTokens === null || input.usage.outputTokens === null,
    provider: input.provider ?? d.provider ?? null, settledAt: new Date().toISOString() } : d);
  await tx.projectIntakeDraft.update({ where: { id: input.draftId }, data: { processingJson: json({ ...processing,
    cloudState: input.state === "SETTLED" ? "SETTLED" : input.state === "FAILED" ? "FAILED" : "UNKNOWN", dispatches: next }) } });
  });
}
/** One actor and one durable proposal reservation; never charges every project owner. */
export async function reserveReviewCloudCall(billing: ReviewBilling): Promise<void> {
  await db.$transaction(async tx => {
    await tx.$executeRaw`UPDATE "DecisionScenarioProposal" SET "id"="id" WHERE "id"=${billing.reviewProposalId}`;
    const proposal = await tx.decisionScenarioProposal.findFirst({ where: { id: billing.reviewProposalId, ownerUserId: billing.userId, purpose: { in: ["CHANGE_REVIEW", "DYNAMIC_PLAN"] }, status: "BUILDING" } });
    if (!proposal || !await tx.authSession.findFirst({ where: { id: billing.sessionId, userId: billing.userId, revokedAt: null, expiresAt: { gt: new Date() } } }))
      throw new AppError("UNAUTHORIZED", "复核已结束或登录状态已变化", 401);
    if (!await tx.projectMembership.findFirst({ where: { projectId: proposal.projectId, userId: billing.userId, role: "OWNER" } })) throw new AppError("PROJECT_NOT_FOUND", "项目权限已变化", 404);
    if (await tx.goalQuestionPreference.findFirst({ where: { missionId: proposal.missionId, userId: billing.userId, questionId: "*", mode: "STOP" } })) throw new AppError("REVIEW_STOPPED", "该主题已停止", 409);
    const state = (proposal.reviewStateJson ?? {}) as { accountReserved?: boolean };
    if (state.accountReserved) throw new AppError("CALL_ALREADY_RESERVED", "原复核请求已发出，请读取原状态", 409);
    const account = await tx.accountSecurity.findUnique({ where: { userId: billing.userId } });
    if (account) {
      if (!account.emailVerifiedAt || account.dailyCloudLimit <= 0) throw new AppError("CLOUD_ACCESS_DISABLED", "当前账号未开通云模型额度", 403);
      const day = shanghaiDay();
      await tx.accountCloudUsage.upsert({ where: { userId_day: { userId: billing.userId, day } }, create: { userId: billing.userId, day, used: 0 }, update: {} });
      await reserveGlobalCloudCall(tx, day);
      const consumed = await tx.accountCloudUsage.updateMany({ where: { userId: billing.userId, day, used: { lt: account.dailyCloudLimit } }, data: { used: { increment: 1 } } });
      if (!consumed.count) throw new AppError("CLOUD_QUOTA_EXHAUSTED", "今日云模型调用额度已用完", 429);
    }
    await tx.decisionScenarioProposal.update({ where: { id: proposal.id }, data: { reviewStateJson: json({ ...state, accountReserved: true }) } });
  });
}
/** Reservation and quota consumption are one durable transaction, before HTTP. */
export async function reserveWorkspaceCloudCall(billing: WorkspaceBilling): Promise<void> {
  await db.$transaction(async tx => {
    await tx.conversationTurn.updateMany({ where: { id: billing.turnId }, data: { callCount: { increment: 0 } } });
    const turn = await tx.conversationTurn.findFirst({
      where: { id: billing.turnId, conversation: { ownerUserId: billing.userId } },
    });
    if (!turn || !["OBSERVING", "GENERATING"].includes(turn.status))
      throw new AppError("TURN_CHANGED", "本次请求已结束或不可访问", 409);
    assertTurnLease(turn);
    await assertTurnCurrent(turn, billing.userId, currentGeneration(), tx, "MODEL");
    if (billing.sessionId && !await tx.authSession.findFirst({ where: { id: billing.sessionId, userId: billing.userId, revokedAt: null, expiresAt: { gt: new Date() } } }))
      throw new AppError("UNAUTHORIZED", "登录状态已变化，请重新登录", 401);
    const manifest = (turn.readManifestJson ?? {}) as { stopRequested?: boolean; sourceRefs?: Array<{ projectId: string; id: string; revision: string; webSource?: ConversationSource }>;
      experience?: { policyVersion?: string; budget?: unknown; observedProjectIds?: string[] } };
    let adaptive: { callId: string; maxCalls: number; inputTokens: number; outputTokens: number } | undefined;
    if (billing.callId) {
      if (manifest.stopRequested) throw new AppError("TURN_STOP_REQUESTED", "已停止本轮调查", 409);
      const budget = investigationBudgetSchema.parse(manifest.experience?.budget);
      const c = await tx.conversation.findUniqueOrThrow({ where: { id: turn.conversationId } });
      if (manifest.experience?.policyVersion !== "r4-v1" || c.activeTurnId !== turn.id)
        throw new AppError("TURN_CHANGED", "本次调查已结束", 409);
      await validateWorkspaceReadSet(tx, billing, manifest);
      if (turnElapsedMs(turn) >= budget.maxElapsedMs)
        throw new AppError("INVESTIGATION_BUDGET_EXHAUSTED", "本轮调查时间已用完，可以根据已读资料继续讨论", 409);
      adaptive = { callId: billing.callId, maxCalls: budget.maxModelCalls, inputTokens: budget.maxInputTokens, outputTokens: budget.maxOutputTokens };
    } else if (manifest.experience?.policyVersion === "r4-v1" || !["ROUTE", "ANSWER"].includes(billing.purpose)) {
      throw new AppError("INVALID_MODEL_RESERVATION", "调查调用缺少原步骤编号", 409);
    }
    if (billing.requestHash && tokenReservations(turn.reservationJson).some(e => e.requestHash === billing.requestHash && e.dispatchState === "DISPATCH_COMMITTED" && e.state !== "SETTLED"))
      throw new AppError("CALL_ALREADY_RESERVED", "原模型请求结果未知，改变代次或步骤编号也不会自动重发", 409);
    const reserved = reserveTurnTokens(turn.reservationJson, billing.purpose, billing.inputTokens ?? 12000, billing.outputTokens ?? stageOutputLimit(billing.purpose), adaptive);
    Object.assign(reserved[reserved.length - 1], { provider: billing.provider, promptId: billing.promptId,
      promptVersion: billing.promptVersion, outputSchemaVersion: billing.outputSchemaVersion, requestHash: billing.requestHash, dispatchState: "RESERVED" });
    const account = await tx.accountSecurity.findUnique({ where: { userId: billing.userId } });
    if (account) {
      if (!account.emailVerifiedAt || account.dailyCloudLimit <= 0)
        throw new AppError("CLOUD_ACCESS_DISABLED", "当前账号未开通云模型额度", 403);
      const day = shanghaiDay();
      await tx.accountCloudUsage.upsert({ where: { userId_day: { userId: billing.userId, day } },
        create: { userId: billing.userId, day, used: 0 }, update: {} });
      await reserveGlobalCloudCall(tx, day);
      const consumed = await tx.accountCloudUsage.updateMany({
        where: { userId: billing.userId, day, used: { lt: account.dailyCloudLimit } },
        data: { used: { increment: 1 } },
      });
      if (!consumed.count) throw new AppError("CLOUD_QUOTA_EXHAUSTED", "今日云模型调用额度已用完", 429);
    }
    await tx.conversationTurn.update({ where: { id: turn.id }, data: {
      callCount: { increment: 1 }, reservationJson: json(reserved),
    } });
  });
}

type WorkspaceReadManifest = { sourceRefs?: Array<{ projectId: string; id: string; revision: string; webSource?: ConversationSource }>; experience?: { observedProjectIds?: string[] } };
async function validateWorkspaceReadSet(tx: import("@/lib/generated/prisma/client").Prisma.TransactionClient, billing: WorkspaceBilling, manifest: WorkspaceReadManifest) {
      for (const projectId of manifest.experience?.observedProjectIds ?? []) {
        if (!await tx.projectMembership.findUnique({ where: { userId_projectId: { userId: billing.userId, projectId } } }))
          throw new AppError("PROJECT_NOT_FOUND", "项目权限已变化，未继续发出模型请求", 404);
      }
      for (const s of manifest.sourceRefs ?? []) {
        if (s.id.startsWith("repo:")) {
          if (!billing.sessionId || (await readSourceObservation({ userId: billing.userId, sessionId: billing.sessionId }, s.projectId, s.id.slice(5), tx)).revision !== s.revision) throw new AppError("SOURCE_CHANGED", "仓库线索已变化", 409);
          continue;
        }
        if (s.id.startsWith("web:")) {
          if (!s.webSource || !billing.sessionId) throw new AppError("SOURCE_CHANGED", "网页来源身份不完整", 409);
          await validateWebSource({ userId: billing.userId, sessionId: billing.sessionId }, s.webSource, tx); continue;
        }
        let revision: string | null;
        if (s.id.startsWith("mission:")) {
          const mission = await tx.agentMission.findFirst({ where: { id: s.id.slice(8), projectId: s.projectId, ownerUserId: billing.userId,
            project: { memberships: { some: { userId: billing.userId, role: "OWNER" } } } } });
          revision = mission ? String(mission.version) : null;
        } else revision = await sourceHash(s.projectId, s.id, tx);
        if (revision !== s.revision) throw new AppError("SOURCE_CHANGED", "本轮资料已变化，未继续发出模型请求", 409);
      }

}
/** Final dispatch fence, distinct from the durable budget reservation. HTTP is outside this transaction. */
export async function commitWorkspaceDispatch(billing: WorkspaceBilling) {
  await db.$transaction(async tx => {
    await tx.user.updateMany({ where: { id: billing.userId }, data: { continuitySeq: { increment: 0 } } });
    const turn = await tx.conversationTurn.findUniqueOrThrow({ where: { id: billing.turnId } });
    assertTurnLease(turn); await assertTurnCurrent(turn, billing.userId, currentGeneration(), tx, "MODEL");
    if (billing.sessionId && !await tx.authSession.findFirst({ where: { id: billing.sessionId, userId: billing.userId, revokedAt: null, expiresAt: { gt: new Date() } } }))
      throw new AppError("UNAUTHORIZED", "登录状态已变化，未继续派发模型", 401);
    const entries = tokenReservations(turn.reservationJson), entry = entries.find(e => billing.callId ? e.callId === billing.callId : e.purpose === billing.purpose && !e.callId);
    if (!entry || entry.state !== "RESERVED" || entry.dispatchState === "DISPATCH_COMMITTED") throw new AppError("CALL_ALREADY_RESERVED", "原模型请求已派发，不能重复发送", 409);
    await validateWorkspaceReadSet(tx, billing, turn.readManifestJson as WorkspaceReadManifest);
    entry.dispatchState = "DISPATCH_COMMITTED";
    await tx.conversationTurn.update({ where: { id: turn.id }, data: { reservationJson: json(entries) } });
  });
}

/** Settle once even if the client disconnected or lost authorization after HTTP; this writes usage only. */
export async function settleWorkspaceCloudCall(billing: WorkspaceBilling, result: AgentExecutionResult<string>) {
  await db.$transaction(async tx => {
    await tx.conversationTurn.updateMany({ where: { id: billing.turnId }, data: { callCount: { increment: 0 } } });
    const turn = await tx.conversationTurn.findFirstOrThrow({ where: { id: billing.turnId, conversation: { ownerUserId: billing.userId } } });
    assertTurnLease(turn);
    const entries = tokenReservations(turn.reservationJson), entry = entries.find(e => billing.callId ? e.callId === billing.callId : e.purpose === billing.purpose && !e.callId);
    if (!entry || entry.state === "SETTLED") return;
    const valid = (n: number | null | undefined) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
    const usage = { inputTokens: valid(result.usage?.inputTokens), outputTokens: valid(result.usage?.outputTokens) };
    entry.state = "SETTLED"; entry.usage = usage;
    await tx.conversationTurn.update({ where: { id: turn.id }, data: { reservationJson: json(entries), usageJson: json([
      ...(Array.isArray(turn.usageJson) ? turn.usageJson : []), { purpose: billing.purpose, callId: billing.callId,
        promptId: billing.promptId, promptVersion: billing.promptVersion, outputSchemaVersion: billing.outputSchemaVersion, provider: result.provider,
        requestIdentity: result.requestIdentity, usage, usageUnknown: usage.inputTokens === null || usage.outputTokens === null,
        durationMs: result.durationMs, finishReason: result.finishReason ?? null },
    ]) } });
  });
}

/** Existing accounts retain their deployment contract; public signups have an
 * AccountSecurity row and receive zero calls until explicitly provisioned.
 * A project's paid calls charge its owners, including worker/background calls.
 * Reservations count failed provider requests too, preventing retry cost abuse.
 */
export async function reserveCloudCall(projectId?: string): Promise<void> {
  if (!projectId) return; // Existing trusted CLI/provider probes do not act for a project.
  const day = shanghaiDay();
  await db.$transaction(async (tx) => {
  const project = await tx.project.findUnique({ where: { id: projectId }, select: { deletionRequestedAt: true } });
  if (!project || project.deletionRequestedAt) throw new AppError("PROJECT_NOT_FOUND", "项目已不可用，未继续派发云请求", 404);
  const owners = await tx.projectMembership.findMany({
    where: { projectId, role: "OWNER" },
    select: { user: { select: { security: true } } },
  });
  if (!owners.length) throw new AppError("PROJECT_NOT_FOUND", "项目没有有效所有者，未继续派发云请求", 404);
  const accounts = owners.flatMap((owner) =>
    owner.user.security ? [owner.user.security] : [],
  );
  if (!accounts.length) return;
  // 一次云调用只占一个全局名额；账户配额仍按项目所有者逐个扣减。
  await reserveGlobalCloudCall(tx, day);
    for (const account of accounts) {
      if (!account.emailVerifiedAt || account.dailyCloudLimit <= 0)
        throw new AppError(
          "CLOUD_ACCESS_DISABLED",
          "当前账号未开通云模型额度，可继续使用记录和规则模式",
          403,
        );
      await tx.accountCloudUsage.upsert({
        where: { userId_day: { userId: account.userId, day } },
        create: { userId: account.userId, day, used: 0 },
        update: {},
      });
      const update = await tx.accountCloudUsage.updateMany({
        where: {
          userId: account.userId,
          day,
          used: { lt: account.dailyCloudLimit },
        },
        data: { used: { increment: 1 } },
      });
      if (!update.count)
        throw new AppError(
          "CLOUD_QUOTA_EXHAUSTED",
          "今日云模型调用额度已用完，请明天再试",
          429,
        );
    }
  });
}

export async function requireLegacyConfigurationAccess(userId: string) {
  if (await db.accountSecurity.findUnique({ where: { userId } }))
    throw new AppError(
      "CONFIGURATION_FORBIDDEN",
      "公开注册账号无权修改或探测服务器模型配置",
      403,
    );
}
