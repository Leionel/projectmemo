import { afterAll, describe, expect, it, vi } from "vitest";

// 独立测试库：在导入 lib/db.ts 之前设置 DATABASE_URL 并逐条重放迁移，绝不触碰真实开发库。
const isolation = await vi.hoisted(async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path"), DB = (await import("better-sqlite3")).default;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-account-deletion-"));
  Object.assign(process.env, { DATABASE_URL: "file:" + path.join(dir, "test.sqlite").replaceAll("\\", "/"), LLM_MODE: "mock", ATTACHMENT_DIR: path.join(dir, "attachments") });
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
import { saveFileToStorage } from "@/lib/storage/attachmentStorage";
import { processProjectDeletions } from "@/lib/services/projectDeletionService";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { POST as deleteAccountRoute } from "@/app/api/auth/delete-account/route";
import { GET as meRoute } from "@/app/api/auth/me/route";

const PASSWORD = "securePassword123!";

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(isolation.dir, { recursive: true, force: true });
});

async function createUser(label: string) {
  return db.user.create({
    data: { username: `${label}-${Date.now()}-${Math.random().toString(36).slice(2)}`, displayName: label, passwordHash: await hashPassword(PASSWORD) },
  });
}

function deleteRequest(init: { token?: string; body?: unknown }) {
  return new NextRequest("http://localhost/api/auth/delete-account", {
    method: "POST",
    headers: {
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
}

function meRequest(token: string) {
  return new Request("http://localhost/api/auth/me", { headers: { authorization: `Bearer ${token}` } });
}

async function createProject(label: string) {
  return db.project.create({ data: { title: label, description: `${label} 描述`, goal: `${label} 目标`, scenario: "RESEARCH" } });
}

describe("POST /api/auth/delete-account", () => {
  it("rejects unauthenticated requests with 401", async () => {
    const response = await deleteAccountRoute(deleteRequest({ body: { password: PASSWORD, confirmText: "确认注销" } }));
    expect(response.status).toBe(401);
  });

  it("refuses to delete with a wrong password or missing confirmation", async () => {
    const user = await createUser("wrong-password");
    const { token } = await createSession(user.id);

    const wrongPassword = await deleteAccountRoute(deleteRequest({ token, body: { password: "not-the-password", confirmText: "确认注销" } }));
    expect(wrongPassword.status).toBe(403);
    const missingConfirm = await deleteAccountRoute(deleteRequest({ token, body: { password: PASSWORD } }));
    expect(missingConfirm.status).toBe(400);

    expect(await db.user.findUnique({ where: { id: user.id } })).not.toBeNull();
    expect(await db.authSession.count({ where: { userId: user.id } })).toBe(1);
  });

  it("deletes the account, solo projects and personal rows, but only leaves shared projects", async () => {
    const owner = await createUser("deleting-owner");
    const { token } = await createSession(owner.id);
    const other = await createUser("shared-owner");

    const soloProject = await createProject("独享项目");
    await db.projectMembership.create({ data: { userId: owner.id, projectId: soloProject.id, role: "OWNER" } });
    await db.capture.create({ data: { projectId: soloProject.id, rawText: "独享项目的一条记忆" } });

    const sharedProject = await createProject("共享项目");
    await db.projectMembership.create({ data: { userId: other.id, projectId: sharedProject.id, role: "MEMBER" } });
    await db.projectMembership.create({ data: { userId: owner.id, projectId: sharedProject.id, role: "OWNER" } });

    const conversation = await db.conversation.create({ data: {
      ownerUserId: owner.id, createRequestId: "audit-removal", createInputHash: "fixture", scope: "GLOBAL",
    } });
    const { absolutePath } = await saveFileToStorage("conversation-" + conversation.id, "personal.txt", Buffer.from("合成个人附件"));

    // 没有外键级联的个人行也必须由注销服务显式清理。
    await db.calendarOAuthState.create({
      data: {
        stateHash: `state-${owner.id}`, ownerUserId: owner.id, projectId: soloProject.id, provider: "feishu",
        redirectUri: "http://localhost/oauth/callback", scope: "calendar", codeVerifierCipher: "cipher", expiresAt: new Date(Date.now() + 600_000),
      },
    });
    await db.conversationEntryRequest.create({ data: { ownerUserId: owner.id, requestId: "req-entry-1", inputHash: "hash-1", conversationId: "conversation-1" } });

    const response = await deleteAccountRoute(deleteRequest({ token, body: { password: PASSWORD, confirmText: "确认注销" } }));
    expect(response.status).toBe(200);
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("pm_session=");
    expect(setCookie).toContain("1970");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const { cleanupReceiptId } = await response.json();
    expect(cleanupReceiptId).toBeTypeOf("string");
    expect(fs.existsSync(absolutePath)).toBe(true);
    const attempt = Date.now();
    await processProjectDeletions(5, async () => { throw new Error("isolated storage error"); }, attempt);
    expect((await db.agentRun.findUniqueOrThrow({ where: { id: cleanupReceiptId } })).status).toBe("PARTIAL");
    await processProjectDeletions(5, undefined, attempt + 300_001);
    expect((await db.agentRun.findUniqueOrThrow({ where: { id: cleanupReceiptId } })).status).toBe("SUCCESS");
    expect(fs.existsSync(absolutePath)).toBe(false);

    expect(await db.user.findUnique({ where: { id: owner.id } })).toBeNull();
    expect(await db.authSession.count({ where: { userId: owner.id } })).toBe(0);
    expect(await db.project.findUnique({ where: { id: soloProject.id } })).toBeNull();
    expect(await db.capture.count({ where: { projectId: soloProject.id } })).toBe(0);
    expect(await db.calendarOAuthState.count({ where: { ownerUserId: owner.id } })).toBe(0);
    expect(await db.conversationEntryRequest.count({ where: { ownerUserId: owner.id } })).toBe(0);

    expect(await db.project.findUnique({ where: { id: sharedProject.id } })).not.toBeNull();
    expect(await db.projectMembership.count({ where: { projectId: sharedProject.id } })).toBe(1);
    expect(await db.projectMembership.count({ where: { projectId: sharedProject.id, userId: other.id } })).toBe(1);
    expect(await db.user.findUnique({ where: { id: other.id } })).not.toBeNull();
    expect(await db.projectMembership.findFirst({ where: { userId: other.id, projectId: sharedProject.id } })).toMatchObject({ role: "OWNER" });

    const afterDeletion = await meRoute(meRequest(token));
    expect(afterDeletion.status).toBe(401);
    const oldCookie = await meRoute(new Request("http://localhost/api/auth/me", {
      headers: { cookie: "pm_session=" + encodeURIComponent(token) },
    }));
    expect(oldCookie.status).toBe(401);
  });
});
