import { afterAll, describe, expect, it, vi } from "vitest";

// 独立测试库：导入 lib/db.ts 之前设置 DATABASE_URL 并逐条重放迁移。
const isolation = await vi.hoisted(async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path"), DB = (await import("better-sqlite3")).default;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-aigc-export-"));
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
import { GET as exportRoute } from "@/app/api/projects/[id]/artifacts/[artifactId]/export/route";
import {
  AI_EXPLICIT_NOTICE,
  applyExplicitAiLabel,
  buildAigcMetadata,
  buildAiExportJson,
} from "@/lib/compliance/aiContentLabel";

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

async function createProjectWithArtifact(ownerId: string) {
  const project = await db.project.create({ data: { title: "星火孵化项目", description: "项目简述", goal: "完成阶段汇报", scenario: "INNOVATION" } });
  await db.projectMembership.create({ data: { userId: ownerId, projectId: project.id, role: "OWNER" } });
  const artifact = await db.generatedArtifact.create({
    data: { projectId: project.id, artifactType: "weekly_report", content: "# 阶段汇报\n正文内容" },
  });
  return { project, artifact };
}

function exportRequest(projectId: string, artifactId: string, token: string, format?: string) {
  const query = format === undefined ? "" : `?format=${format}`;
  return new NextRequest(`http://localhost/api/projects/${projectId}/artifacts/${artifactId}/export${query}`, {
    headers: token === "" ? {} : { authorization: `Bearer ${token}` },
  });
}

const params = (id: string, artifactId: string) => ({ params: Promise.resolve({ id, artifactId }) });

describe("AI content labeling", () => {
  it("injects explicit and implicit labels idempotently", () => {
    const meta = buildAigcMetadata("artifact-abc", "2026-11-29T09:00:00.000Z");
    const labeled = applyExplicitAiLabel("# 阶段汇报\n正文内容", meta);

    expect(labeled).toContain('aigc_label: "AI_GENERATED"');
    expect(labeled).toContain('aigc_producer: "ProjectMemo"');
    expect(labeled).toContain('aigc_produce_id: "artifact-abc"');
    expect(labeled).toContain('aigc_generated_at: "2026-11-29T09:00:00.000Z"');
    expect(labeled).toContain(AI_EXPLICIT_NOTICE);
    expect(labeled).toContain("# 阶段汇报");
    expect(applyExplicitAiLabel(labeled, meta)).toBe(labeled);
  });

  it("regenerates incomplete import metadata for the current content id", () => {
    const meta = buildAigcMetadata("current-artifact", "2026-11-29T09:00:00.000Z");
    const imported = ['---', 'aigc_label: "AI_GENERATED"', 'aigc_produce_id: "other-document"', '---', AI_EXPLICIT_NOTICE, '旧交付稿'].join("\n");
    const labeled = applyExplicitAiLabel(imported, meta);
    expect(labeled).toContain('aigc_produce_id: "current-artifact"');
    expect(labeled).not.toContain("other-document");
    expect(labeled.split(AI_EXPLICIT_NOTICE)).toHaveLength(2);
    expect(applyExplicitAiLabel(labeled, meta)).toBe(labeled);
  });

  it("builds JSON export metadata for AIGC disclosure", () => {
    const meta = buildAigcMetadata("artifact-abc", "2026-11-29T09:00:00.000Z");
    const payload = buildAiExportJson(
      { id: "artifact-abc", projectId: "project-1", artifactType: "weekly_report", content: "正文", createdAt: new Date("2026-11-29T09:00:00.000Z") },
      meta,
    );
    expect(payload.aigcMetadata.Label).toBe("AI_GENERATED");
    expect(payload.aigcMetadata.ContentProducer).toBe("ProjectMemo");
    expect(payload.aigcMetadata.ProduceID).toBe("artifact-abc");
    expect(typeof payload.aigcMetadata.ReservedCode1).toBe("string");
    expect(payload.aigcMetadata.ReservedCode1.length).toBeGreaterThan(0);
    expect(payload.content).toContain(AI_EXPLICIT_NOTICE);
    expect(payload.content).toContain("正文");
  });
});

describe("GET /api/projects/[id]/artifacts/[artifactId]/export", () => {
  it("returns labeled Markdown with AIGC headers for a project member", async () => {
    const user = await createUser("aigc-owner");
    const { token } = await createSession(user.id);
    const { project, artifact } = await createProjectWithArtifact(user.id);

    const response = await exportRoute(exportRequest(project.id, artifact.id, token), params(project.id, artifact.id));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-aigc-label")).toBe("AI_GENERATED");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.text();
    expect(body).toContain(AI_EXPLICIT_NOTICE);
    expect(body).toContain('aigc_label: "AI_GENERATED"');
    expect(body).toContain("# 阶段汇报");
  });

  it("returns JSON with aigcMetadata when format=json", async () => {
    const user = await createUser("aigc-json");
    const { token } = await createSession(user.id);
    const { project, artifact } = await createProjectWithArtifact(user.id);

    const response = await exportRoute(exportRequest(project.id, artifact.id, token, "json"), params(project.id, artifact.id));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-aigc-label")).toBe("AI_GENERATED");
    const payload = await response.json();
    expect(payload.aigcMetadata.Label).toBe("AI_GENERATED");
    expect(payload.aigcMetadata.ContentProducer).toBe("ProjectMemo");
    expect(payload.content).toContain(AI_EXPLICIT_NOTICE);
    expect(payload.content).toContain("# 阶段汇报\n正文内容");
  });

  it("rejects unauthenticated and cross-user access", async () => {
    const owner = await createUser("aigc-private");
    const { token: ownerToken } = await createSession(owner.id);
    const { project, artifact } = await createProjectWithArtifact(owner.id);

    const anonymous = await exportRoute(exportRequest(project.id, artifact.id, ""), params(project.id, artifact.id));
    expect(anonymous.status).toBe(401);

    const stranger = await createUser("aigc-stranger");
    const { token: strangerToken } = await createSession(stranger.id);
    const crossUser = await exportRoute(exportRequest(project.id, artifact.id, strangerToken), params(project.id, artifact.id));
    expect(crossUser.status).toBe(404);
    expect(ownerToken === "").toBe(false);
  });
});
