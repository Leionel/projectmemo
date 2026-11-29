import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

// 独立测试库：导入 lib/db.ts 之前设置 DATABASE_URL 并逐条重放迁移，绝不触碰真实开发库。
const isolation = await vi.hoisted(async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path"), DB = (await import("better-sqlite3")).default;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-push-"));
  Object.assign(process.env, { DATABASE_URL: "file:" + path.join(dir, "test.sqlite").replaceAll("\\", "/"), LLM_MODE: "mock" });
  delete process.env.HUAWEI_PUSH_ENABLED;
  delete process.env.HUAWEI_PUSH_APP_ID;
  delete process.env.HUAWEI_PUSH_APP_SECRET;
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
import { POST as registerTokenRoute, DELETE as deleteTokenRoute } from "@/app/api/push/tokens/route";
import { dispatchReminderPush } from "@/lib/services/pushDispatchService";

const PASSWORD = "securePassword123!";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(isolation.dir, { recursive: true, force: true });
});

async function createUser(label: string) {
  return db.user.create({
    data: { username: `${label}-${Date.now()}-${Math.random().toString(36).slice(2)}`, displayName: label, passwordHash: await hashPassword(PASSWORD) },
  });
}

function tokenRequest(init: { token?: string; method: "POST" | "DELETE"; body?: unknown }) {
  return new NextRequest("http://localhost/api/push/tokens", {
    method: init.method,
    headers: {
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
}

describe("POST /api/push/tokens", () => {
  it("registers idempotently and transfers ownership on re-login", async () => {
    const user = await createUser("push-a");
    const { token } = await createSession(user.id);

    const first = await registerTokenRoute(tokenRequest({ token, method: "POST", body: { platform: "HARMONY", pushToken: "tok_demo_001", deviceKey: "dev_1" } }));
    expect(first.status).toBe(200);
    expect((await first.json()).pushToken).toBe("tok_demo_001");
    const firstRow = await db.devicePushToken.findUnique({ where: { pushToken: "tok_demo_001" } });
    expect(firstRow?.userId).toBe(user.id);

    const second = await registerTokenRoute(tokenRequest({ token, method: "POST", body: { platform: "HARMONY", pushToken: "tok_demo_001", deviceKey: "dev_2" } }));
    expect(second.status).toBe(200);
    expect(await db.devicePushToken.count({ where: { pushToken: "tok_demo_001" } })).toBe(1);
    const secondRow = await db.devicePushToken.findUnique({ where: { pushToken: "tok_demo_001" } });
    expect(secondRow?.deviceKey).toBe("dev_2");
    expect(secondRow!.updatedAt.getTime()).toBeGreaterThanOrEqual(firstRow!.updatedAt.getTime());

    // 同一台设备换账号登录：令牌归属随当前登录用户更新，不残留给旧账号推送。
    const other = await createUser("push-b");
    const otherSession = await createSession(other.id);
    const third = await registerTokenRoute(tokenRequest({ token: otherSession.token, method: "POST", body: { platform: "HARMONY", pushToken: "tok_demo_001", deviceKey: "dev_2" } }));
    expect(third.status).toBe(200);
    expect((await db.devicePushToken.findUnique({ where: { pushToken: "tok_demo_001" } }))?.userId).toBe(other.id);
  });

  it("requires authentication and validates the payload", async () => {
    const unauthenticated = await registerTokenRoute(tokenRequest({ method: "POST", body: { platform: "HARMONY", pushToken: "tok_x" } }));
    expect(unauthenticated.status).toBe(401);

    const user = await createUser("push-invalid");
    const { token } = await createSession(user.id);
    expect((await registerTokenRoute(tokenRequest({ token, method: "POST", body: { platform: "ANDROID", pushToken: "tok_x" } }))).status).toBe(400);
    expect((await registerTokenRoute(tokenRequest({ token, method: "POST", body: { platform: "HARMONY", pushToken: "" } }))).status).toBe(400);
  });
});

describe("DELETE /api/push/tokens", () => {
  it("unregisters only the caller's own push token", async () => {
    const owner = await createUser("push-del-a");
    const ownerSession = await createSession(owner.id);
    await registerTokenRoute(tokenRequest({ token: ownerSession.token, method: "POST", body: { platform: "HARMONY", pushToken: "tok_del_001" } }));

    const other = await createUser("push-del-b");
    const otherSession = await createSession(other.id);
    const forbidden = await deleteTokenRoute(tokenRequest({ token: otherSession.token, method: "DELETE", body: { pushToken: "tok_del_001" } }));
    expect(forbidden.status).toBe(200);
    expect((await forbidden.json()).removed).toBe(false);
    expect(await db.devicePushToken.count({ where: { pushToken: "tok_del_001" } })).toBe(1);

    const removed = await deleteTokenRoute(tokenRequest({ token: ownerSession.token, method: "DELETE", body: { pushToken: "tok_del_001" } }));
    expect(removed.status).toBe(200);
    expect((await removed.json()).removed).toBe(true);
    expect(await db.devicePushToken.count({ where: { pushToken: "tok_del_001" } })).toBe(0);
  });
});

describe("enterprise kit migration", () => {
  it("applies the incremental migration to a legacy database copy", async () => {
    const os = await import("node:os");
    const path = await import("node:path");
    const DB = (await import("better-sqlite3")).default;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-push-migration-"));
    const file = path.join(dir, "legacy.sqlite");
    const sql = new DB(file);
    try {
      const migrations = fs.readdirSync("prisma/migrations").sort();
      const target = "20261129173500_add_enterprise_kit_hooks";
      for (const name of migrations.filter((entry) => entry < target)) {
        const migration = path.join("prisma/migrations", name, "migration.sql");
        if (fs.existsSync(migration)) sql.exec(fs.readFileSync(migration, "utf8"));
      }
      sql.exec(fs.readFileSync(path.join("prisma/migrations", target, "migration.sql"), "utf8"));
      const columns = sql.prepare("PRAGMA table_info('User')").all() as Array<{ name: string }>;
      expect(columns.some((column) => column.name === "huaweiUnionId")).toBe(true);
      const tables = sql.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>;
      expect(tables.some((table) => table.name === "DevicePushToken")).toBe(true);
      const indexes = sql.prepare("PRAGMA index_list('DevicePushToken')").all() as Array<{ name: string }>;
      expect(indexes.some((index) => index.name === "DevicePushToken_pushToken_key")).toBe(true);
    } finally {
      sql.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("dispatchReminderPush", () => {
  it("returns a structured skip without external requests when the provider is not configured", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const user = await createUser("push-dispatch");
    const { token } = await createSession(user.id);
    await registerTokenRoute(tokenRequest({ token, method: "POST", body: { platform: "HARMONY", pushToken: "tok_dispatch_001" } }));

    const result = await dispatchReminderPush(user.id, { title: "该补实验数据了", body: "距截止 3 天", projectId: "project-1" });
    expect(result).toEqual({ delivered: 0, skipped: 1, reason: "PUSH_PROVIDER_NOT_CONFIGURED" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reports missing tokens without calling a provider", async () => {
    const user = await createUser("push-empty");
    const result = await dispatchReminderPush(user.id, { title: "提醒", body: "正文" });
    expect(result.delivered).toBe(0);
    expect(result.reason).toBe("NO_PUSH_TOKEN");
  });
});
