import { afterAll, describe, expect, it, vi } from "vitest";

// 独立测试库：导入 lib/db.ts 之前设置 DATABASE_URL 并逐条重放迁移。
const isolation = await vi.hoisted(async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path"), DB = (await import("better-sqlite3")).default;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-share-snapshot-"));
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
import { GET as getShares, POST as createShareRoute } from "@/app/api/projects/[id]/share-snapshots/route";
import { DELETE as revokeShareRoute } from "@/app/api/projects/[id]/share-snapshots/[snapshotId]/route";
import { readPublicShareSnapshot } from "@/lib/services/projectShareService";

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

async function createProjectWithMember(label: string) {
  const owner = await createUser(`${label}-owner`);
  const project = await db.project.create({
    data: { title: `${label}项目`, description: "公开分享用的项目简述", goal: "在两周内完成可演示版本", scenario: "INNOVATION" },
  });
  await db.projectMembership.create({ data: { userId: owner.id, projectId: project.id, role: "OWNER" } });
  const { token } = await createSession(owner.id);
  return { owner, project, token };
}

type ShareApproval = { previewHash: string; requestId: string };

function createRequest(projectId: string, token: string, approval?: ShareApproval) {
  return new NextRequest(`http://localhost/api/projects/${projectId}/share-snapshots`, {
    method: "POST",
    body: approval ? JSON.stringify(approval) : undefined,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
  });
}

async function prepareApproval(projectId: string, token: string): Promise<ShareApproval> {
  const request = new Request("http://localhost/api/projects/" + projectId + "/share-snapshots?preview=1", {
    headers: { authorization: "Bearer " + token },
  });
  const response = await getShares(request, params(projectId));
  expect(response.status).toBe(200);
  const { previewHash, requestId } = await response.json();
  return { previewHash, requestId };
}

async function publish(projectId: string, token: string) {
  return createShareRoute(createRequest(projectId, token, await prepareApproval(projectId, token)), params(projectId));
}

function revokeRequest(projectId: string, snapshotId: string, token: string) {
  return new NextRequest(`http://localhost/api/projects/${projectId}/share-snapshots/${snapshotId}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${token}` },
  });
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const revokeParams = (id: string, snapshotId: string) => ({ params: Promise.resolve({ id, snapshotId }) });

describe("POST /api/projects/[id]/share-snapshots", () => {
  it("creates a 7-day share snapshot for project members only", async () => {
    const { project, token } = await createProjectWithMember("分享");
    const response = await publish(project.id, token);
    expect(response.status).toBe(201);
    const payload = await response.json();
    expect(typeof payload.token).toBe("string");
    expect(payload.token.length).toBeGreaterThan(20);
    expect(payload.sharePath).toBe(`/share/${payload.token}`);
    const expiresAt = Date.parse(payload.expiresAt);
    expect(expiresAt - Date.now()).toBeGreaterThan(6.9 * 24 * 3600 * 1000);
    expect(expiresAt - Date.now()).toBeLessThan(7.1 * 24 * 3600 * 1000);

    const stranger = await createUser("分享外部");
    const { token: strangerToken } = await createSession(stranger.id);
    const forbidden = await createShareRoute(createRequest(project.id, strangerToken), params(project.id));
    expect(forbidden.status).toBe(404);
  });
});

it("requires an approved preview, rejects changed content, and replays a committed request", async () => {
  const { project, token } = await createProjectWithMember("确认");
  const unconfirmed = await createShareRoute(createRequest(project.id, token), params(project.id));
  expect(unconfirmed.status).toBe(428);
  const old = await prepareApproval(project.id, token);
  await db.project.update({ where: { id: project.id }, data: { goal: "已更新的公开目标" } });
  const changed = await createShareRoute(createRequest(project.id, token, old), params(project.id));
  expect(changed.status).toBe(409);
  expect(await db.projectShareSnapshot.count({ where: { projectId: project.id } })).toBe(0);

  const approved = await prepareApproval(project.id, token);
  const result = await createShareRoute(createRequest(project.id, token, approved), params(project.id));
  const replay = await createShareRoute(createRequest(project.id, token, approved), params(project.id));
  expect(result.status).toBe(201);
  expect(replay.status).toBe(201);
  expect(await replay.json()).toEqual(await result.json());
  expect(await db.projectShareSnapshot.count({ where: { projectId: project.id } })).toBe(1);
});

describe("readPublicShareSnapshot", () => {
  it("returns a sanitized snapshot with current cards and real action progress", async () => {
    const { owner, project, token } = await createProjectWithMember("脱敏");
    const capture = await db.capture.create({ data: { projectId: project.id, rawText: "一条项目记忆" } });
    const superseded = await db.knowledgeCard.create({
      data: { projectId: project.id, captureId: capture.id, type: "experiment_log", title: "旧的失效结论", summary: "已被替代", keywords: [], relatedTasks: [], nextActions: [], importance: 2, archivedAt: new Date() },
    });
    const capture2 = await db.capture.create({ data: { projectId: project.id, rawText: "另一条项目记忆" } });
    await db.knowledgeCard.create({
      data: { projectId: project.id, captureId: capture2.id, type: "meeting_note", title: "当前有效结论", summary: "多日对照数据支持方案B", keywords: [], relatedTasks: [], nextActions: [], importance: 4 },
    });
    const currentCard = await db.knowledgeCard.findFirst({ where: { projectId: project.id, title: "当前有效结论" } });
    await db.cardRelation.create({
      data: { currentCardId: currentCard!.id, relatedCardId: superseded.id, reason: "新结论替代旧结论", score: 90, relationType: "SUPERSEDES", confirmed: true, confirmedAt: new Date() },
    });
    await db.actionItem.create({ data: { projectId: project.id, title: "补跑对照实验", status: "TODO", priority: 2 } });
    await db.actionItem.create({ data: { projectId: project.id, title: "已完成演示稿", status: "DONE", priority: 3, completedAt: new Date() } });
    await db.actionItem.create({ data: { projectId: project.id, title: "模拟数据行动", status: "DOING", priority: 1, isSimulated: true } });

    await db.actionItem.create({ data: { projectId: project.id, title: "邮箱 fixture@example.test", status: "TODO" } });
    await db.actionItem.create({ data: { projectId: project.id, title: "附件 /api/private/attachment", status: "DONE" } });
    await db.actionItem.create({ data: { projectId: project.id, title: "已取消的草稿", status: "CANCELLED" } });
    const created = await (await publish(project.id, token)).json();
    const read = await readPublicShareSnapshot(created.token);
    expect(read.status).toBe("ACTIVE");
    if (read.status !== "ACTIVE") throw new Error("snapshot should be active");
    expect(read.snapshot.project.title).toBe("脱敏项目");
    expect(read.snapshot.project.goal).toBe("在两周内完成可演示版本");
    const cardTitles = read.snapshot.currentCards.map((card: { title: string }) => card.title);
    expect(cardTitles).toContain("当前有效结论");
    expect(cardTitles).not.toContain("旧的失效结论");
    expect(read.snapshot.actions.open).toBe(2);
    expect(read.snapshot.actions.done).toBe(2);
    const serialized = JSON.stringify(read.snapshot);
    expect(serialized).not.toContain(owner.username);
    expect(serialized).not.toContain(owner.passwordHash);
    expect(serialized).not.toContain("tokenHash");
    expect(serialized).not.toContain("storageKey");
    expect(serialized).not.toContain("模拟数据行动");
    expect(serialized).not.toContain("fixture@example.test");
    expect(serialized).not.toContain("/api/private");
    expect(serialized).not.toContain("已取消的草稿");
  });

  it("reports revocation and expiry explicitly", async () => {
    const { project, token } = await createProjectWithMember("生命周期");
    const created = await (await publish(project.id, token)).json();
    expect((await readPublicShareSnapshot(created.token)).status).toBe("ACTIVE");

    const unrelated = await createUser("无访问权");
    const other = await createSession(unrelated.id);
    const denied = await revokeShareRoute(revokeRequest(project.id, created.id, other.token), revokeParams(project.id, created.id));
    expect(denied.status).toBe(404);
    expect((await readPublicShareSnapshot(created.token)).status).toBe("ACTIVE");

    const revoked = await revokeShareRoute(revokeRequest(project.id, created.id, token), revokeParams(project.id, created.id));
    expect(revoked.status).toBe(200);
    expect((await revoked.json()).status).toBe("REVOKED");
    expect((await readPublicShareSnapshot(created.token)).status).toBe("REVOKED");

    const second = await (await publish(project.id, token)).json();
    await db.projectShareSnapshot.update({ where: { id: second.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await readPublicShareSnapshot(second.token)).status).toBe("EXPIRED");
  });
});
