import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

// 独立测试库：导入 lib/db.ts 之前设置 DATABASE_URL 并逐条重放迁移。
const isolation = await vi.hoisted(async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path"), DB = (await import("better-sqlite3")).default;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-global-budget-"));
  Object.assign(process.env, { DATABASE_URL: "file:" + path.join(dir, "test.sqlite").replaceAll("\\", "/"), LLM_MODE: "mock" });
  const sql = new DB(path.join(dir, "test.sqlite"));
  for (const name of fs.readdirSync("prisma/migrations").sort()) {
    const file = path.join("prisma/migrations", name, "migration.sql");
    if (fs.existsSync(file)) sql.exec(fs.readFileSync(file, "utf8"));
  }
  sql.close();
  return { dir };
});

import fs from "node:fs";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { reserveCloudCall, reserveIntakeCloudCall, reserveReviewCloudCall, reserveWorkspaceCloudCall } from "@/lib/auth/cloudQuota";
import { shanghaiDay } from "@/lib/time/shanghai";
import { getGlobalDailyCloudLimit, reserveGlobalCloudCall } from "@/lib/auth/globalCloudBudget";
import { GET as quotaRoute } from "@/app/api/auth/quota/route";

afterEach(() => {
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(isolation.dir, { recursive: true, force: true });
});

const PASSWORD = "securePassword123!";

async function createUser(label: string) {
  return db.user.create({
    data: { username: `${label}-${Date.now()}-${Math.random().toString(36).slice(2)}`, displayName: label, passwordHash: await hashPassword(PASSWORD) },
  });
}

async function seedAccount(userId: string, email: string, dailyCloudLimit: number) {
  await db.accountSecurity.create({ data: { userId, email, emailVerifiedAt: new Date(), dailyCloudLimit } });
}

describe("globalCloudBudget", () => {
  it("hard-stops after the configured daily cap and never over-issues", async () => {
    vi.stubEnv("GLOBAL_DAILY_CLOUD_CALL_LIMIT", "2");
    const day = "2030-01-01";
    expect(getGlobalDailyCloudLimit()).toBe(2);

    await db.$transaction(async (tx) => { await reserveGlobalCloudCall(tx, day); });
    await db.$transaction(async (tx) => { await reserveGlobalCloudCall(tx, day); });

    let failure: unknown = null;
    try {
      await db.$transaction(async (tx) => { await reserveGlobalCloudCall(tx, day); });
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(AppError);
    expect((failure as AppError).code).toBe("GLOBAL_BUDGET_EXHAUSTED");
    expect((failure as AppError).status).toBe(503);
    expect((await db.globalCloudDailyUsage.findUnique({ where: { day } }))?.used).toBe(2);
  });

  it("falls back to the safe default limit when unset or invalid", () => {
    vi.stubEnv("GLOBAL_DAILY_CLOUD_CALL_LIMIT", "");
    expect(getGlobalDailyCloudLimit()).toBe(5000);
    vi.stubEnv("GLOBAL_DAILY_CLOUD_CALL_LIMIT", "not-a-number");
    expect(getGlobalDailyCloudLimit()).toBe(5000);
    vi.stubEnv("GLOBAL_DAILY_CLOUD_CALL_LIMIT", "0");
    expect(getGlobalDailyCloudLimit()).toBe(0);
  });

  it("rejects every call when the limit is zero", async () => {
    vi.stubEnv("GLOBAL_DAILY_CLOUD_CALL_LIMIT", "0");
    const day = "2030-01-02";
    let failure: unknown = null;
    try {
      await db.$transaction(async (tx) => { await reserveGlobalCloudCall(tx, day); });
    } catch (error) {
      failure = error;
    }
    expect((failure as AppError).code).toBe("GLOBAL_BUDGET_EXHAUSTED");
    expect((await db.globalCloudDailyUsage.findUnique({ where: { day } }))?.used ?? 0).toBe(0);
  });
});

describe("GET /api/auth/quota", () => {
  it("requires authentication", async () => {
    const response = await quotaRoute(new NextRequest("http://localhost/api/auth/quota"));
    expect(response.status).toBe(401);
  });

  it("reports today's account quota and global protection state", async () => {
    vi.stubEnv("GLOBAL_DAILY_CLOUD_CALL_LIMIT", "100");
    const day = shanghaiDay();
    const user = await createUser("quota-user");
    await seedAccount(user.id, `${user.username}@whu.edu.cn`, 20);
    await db.accountCloudUsage.create({ data: { userId: user.id, day, used: 3 } });
    await db.globalCloudDailyUsage.upsert({ where: { day }, create: { day, used: 4 }, update: { used: 4 } });
    const { token } = await createSession(user.id);

    const response = await quotaRoute(new NextRequest("http://localhost/api/auth/quota", { headers: { authorization: `Bearer ${token}` } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ day, dailyUsed: 3, dailyLimit: 20, accountLimitApplies: true, remaining: 17, globalProtectionActive: false });
  });

  it("reports protection active once the global cap is reached", async () => {
    vi.stubEnv("GLOBAL_DAILY_CLOUD_CALL_LIMIT", "5");
    const day = shanghaiDay();
    const user = await createUser("quota-blocked");
    await seedAccount(user.id, `${user.username}@whu.edu.cn`, 10);
    await db.globalCloudDailyUsage.upsert({ where: { day }, create: { day, used: 5 }, update: { used: 5 } });
    const { token } = await createSession(user.id);

    const response = await quotaRoute(new NextRequest("http://localhost/api/auth/quota", { headers: { authorization: `Bearer ${token}` } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ day, dailyUsed: 0, dailyLimit: 10, accountLimitApplies: true, remaining: 10, globalProtectionActive: true });
  });
});

it("enforces global protection for real project reservations owned by legacy accounts", async () => {
  const owner = await createUser("legacy-cloud");
  const project = await db.project.create({ data: { title: "旧项目", goal: "保护额度", description: "隔离库", scenario: "RESEARCH" } });
  await db.projectMembership.create({ data: { userId: owner.id, projectId: project.id, role: "OWNER" } });
  expect(await db.accountSecurity.findUnique({ where: { userId: owner.id } })).toBeNull();
  const day = shanghaiDay();
  await db.globalCloudDailyUsage.deleteMany({ where: { day } });
  vi.stubEnv("GLOBAL_DAILY_CLOUD_CALL_LIMIT", "1");
  await reserveCloudCall(project.id);
  await expect(reserveCloudCall(project.id)).rejects.toMatchObject({ code: "GLOBAL_BUDGET_EXHAUSTED", status: 503 });
  expect((await db.globalCloudDailyUsage.findUniqueOrThrow({ where: { day } })).used).toBe(1);
});

it("stops legacy intake, review, and workspace dispatch before recording any reservation", async () => {
  vi.stubEnv("GLOBAL_DAILY_CLOUD_CALL_LIMIT", "0");
  const owner = await createUser("legacy-dispatch");
  const { session } = await createSession(owner.id);
  const actor = { userId: owner.id, sessionId: session.id };
  const project = await db.project.create({
    data: { title: "旧项目派发验证", description: "隔离库", goal: "核对云端保护", scenario: "RESEARCH" },
  });
  await db.projectMembership.create({ data: { userId: owner.id, projectId: project.id, role: "OWNER" } });
  const expiresAt = new Date(Date.now() + 60_000);
  const draft = await db.projectIntakeDraft.create({ data: {
    ownerUserId: owner.id, createRequestId: "intake", createInputHash: "fixture", expiresAt, processingJson: { consent: true },
  } });
  const mission = await db.agentMission.create({ data: {
    ownerUserId: owner.id, projectId: project.id, createRequestId: "mission", createPayloadHash: "fixture",
    goal: "验证复核额度", successCriteriaJson: [], constraintsJson: {}, budgetJson: {},
  } });
  const proposal = await db.decisionScenarioProposal.create({ data: {
    projectId: project.id, missionId: mission.id, ownerUserId: owner.id, createRequestId: "review", purpose: "CHANGE_REVIEW",
    status: "BUILDING", inputHash: "fixture", inputJson: {}, baseManifest: {}, scenariosJson: [], proposalHash: "fixture", expiresAt,
  } });
  const conversation = await db.conversation.create({ data: {
    ownerUserId: owner.id, createRequestId: "workspace", createInputHash: "fixture", scope: "GLOBAL",
  } });
  const turn = await db.conversationTurn.create({ data: {
    conversationId: conversation.id, requestId: "turn", inputHash: "fixture", inputJson: {}, baseVersion: 1, status: "GENERATING",
  } });
  const blocked = { code: "GLOBAL_BUDGET_EXHAUSTED", status: 503 };
  await expect(reserveIntakeCloudCall({ ...actor, draftId: draft.id, revision: draft.revision, requestHash: "intake-fixture" })).rejects.toMatchObject(blocked);
  await expect(reserveReviewCloudCall({ ...actor, reviewProposalId: proposal.id })).rejects.toMatchObject(blocked);
  await expect(reserveWorkspaceCloudCall({ ...actor, turnId: turn.id, purpose: "ANSWER" })).rejects.toMatchObject(blocked);
  expect((await db.projectIntakeDraft.findUniqueOrThrow({ where: { id: draft.id } })).processingJson).toEqual({ consent: true });
  expect((await db.decisionScenarioProposal.findUniqueOrThrow({ where: { id: proposal.id } })).reviewStateJson).toBeNull();
  expect((await db.conversationTurn.findUniqueOrThrow({ where: { id: turn.id } })).callCount).toBe(0);
});
