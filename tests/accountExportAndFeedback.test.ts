import { afterAll, describe, expect, it, vi } from "vitest";

// 独立测试库：导入 lib/db.ts 之前设置 DATABASE_URL 并逐条重放迁移。
const isolation = await vi.hoisted(async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path"), DB = (await import("better-sqlite3")).default;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-account-export-"));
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
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { GET as exportDataRoute } from "@/app/api/auth/export-data/route";
import { POST as feedbackRoute } from "@/app/api/feedback/route";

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

function getRequest(path: string, token: string) {
  return new NextRequest(`http://localhost${path}`, { headers: token === "" ? {} : { authorization: `Bearer ${token}` } });
}

function feedbackRequest(token: string, body: unknown) {
  return new NextRequest("http://localhost/api/feedback", {
    method: "POST",
    headers: { ...(token === "" ? {} : { authorization: `Bearer ${token}` }), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function seedOwnedData(userId: string) {
  const project = await db.project.create({ data: { title: "个人数据导出项目", description: "简述", goal: "目标", scenario: "RESEARCH" } });
  await db.projectMembership.create({ data: { userId, projectId: project.id, role: "OWNER" } });
  const capture = await db.capture.create({ data: { projectId: project.id, rawText: "一条项目记忆" } });
  await db.knowledgeCard.create({
    data: { projectId: project.id, captureId: capture.id, type: "experiment_log", title: "实验记录", summary: "摘要内容", keywords: [], relatedTasks: [], nextActions: [], importance: 3 },
  });
  await db.actionItem.create({ data: { projectId: project.id, title: "补跑对照实验", status: "TODO", priority: 2 } });
  await db.agentClaim.create({
    data: { ownerUserId: userId, scopeType: "ACCOUNT", scopeKey: "account", originKey: "origin-1", originJson: {},
      kind: "PREFERENCE", canonicalStatement: "偏好先看结论", conditionsJson: {}, statusProjection: "ACTIVE" },
  });
  return project;
}

describe("GET /api/auth/export-data", () => {
  it("requires authentication", async () => {
    const response = await exportDataRoute(getRequest("/api/auth/export-data", ""));
    expect(response.status).toBe(401);
  });

  it("exports whitelisted account data without any credential hashes or tokens", async () => {
    const user = await createUser("export-owner");
    const { token } = await createSession(user.id);
    await seedOwnedData(user.id);

    const response = await exportDataRoute(getRequest("/api/auth/export-data", token));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    const raw = await response.text();
    expect(raw).not.toContain("passwordHash");
    expect(raw).not.toContain("tokenHash");
    expect(raw).not.toContain(user.passwordHash);

    const payload = JSON.parse(raw) as {
      exportedAt: string;
      account: { username: string };
      projects: Array<{ title: string }>;
      knowledgeCards: Array<{ title: string }>;
      actions: Array<{ title: string }>;
      personalMemories: Array<{ statement: string }>;
    };
    expect(typeof payload.exportedAt).toBe("string");
    expect(payload.account.username).toBe(user.username);
    expect(payload.projects.length).toBe(1);
    expect(payload.knowledgeCards[0]?.title).toBe("实验记录");
    expect(payload.actions[0]?.title).toBe("补跑对照实验");
    expect(payload.personalMemories[0]?.statement).toContain("偏好先看结论");
  });
});

describe("POST /api/feedback", () => {
  it("requires authentication and validates content length", async () => {
    const anonymous = await feedbackRoute(feedbackRequest("", { category: "BUG", content: "测试反馈内容至少五个字" }));
    expect(anonymous.status).toBe(401);

    const user = await createUser("feedback-author");
    const { token } = await createSession(user.id);
    const tooShort = await feedbackRoute(feedbackRequest(token, { category: "BUG", content: "太短" }));
    expect(tooShort.status).toBe(400);
    const invalidCategory = await feedbackRoute(feedbackRequest(token, { category: "SPAM", content: "测试反馈内容至少五个字" }));
    expect(invalidCategory.status).toBe(400);
  });

  it("stores feedback and enforces the daily submission cap", async () => {
    const user = await createUser("feedback-quota");
    const { token } = await createSession(user.id);
    const body = { category: "BUG", content: "测试反馈内容至少五个字", contact: "test@whu.edu.cn" };

    const created = await feedbackRoute(feedbackRequest(token, body));
    expect(created.status).toBe(201);
    const payload = await created.json();
    expect(payload.category).toBe("BUG");
    expect(await db.feedbackReport.count({ where: { userId: user.id } })).toBe(1);

    for (let index = 1; index < 10; index += 1) {
      const response = await feedbackRoute(feedbackRequest(token, body));
      expect(response.status).toBe(201);
    }
    const limited = await feedbackRoute(feedbackRequest(token, body));
    expect(limited.status).toBe(429);
    expect((await limited.json()).error.code).toBe("FEEDBACK_RATE_LIMITED");
    expect(await db.feedbackReport.count({ where: { userId: user.id } })).toBe(10);
  });
});
