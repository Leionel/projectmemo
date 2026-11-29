import crypto from "node:crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api";

const SHARE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CARDS = 12;
const MAX_ACTION_ITEMS = 12;
const OPEN_ACTION_STATUSES = ["TODO", "DOING", "BLOCKED"];
export const SHARE_DISCLOSURE = "由忆程 ProjectMemo 生成的只读进展快照，仅包含项目标题、目标、当前结论与行动进度；不包含账号、附件或个人记忆。";

export interface ShareSnapshotCard {
  title: string;
  summary: string;
  type: string;
  createdAt: string;
}

export interface ShareSnapshotAction {
  title: string;
  status: string;
  dueAt: string | null;
}

export interface ProjectShareSnapshotData {
  version: string;
  generatedAt: string;
  project: { title: string; goal: string; scenario: string };
  currentCards: ShareSnapshotCard[];
  actions: { open: number; done: number; items: ShareSnapshotAction[] };
  disclosure: string;
}

export type PublicShareReadResult =
  | { status: "ACTIVE"; snapshot: ProjectShareSnapshotData; expiresAt: string }
  | { status: "REVOKED" }
  | { status: "EXPIRED" }
  | { status: "NOT_FOUND" };

/** 生成脱敏展示数据：只读取项目公开性字段、当前有效结论与真实行动进度。 */
async function buildSnapshotPayload(projectId: string): Promise<ProjectShareSnapshotData> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { title: true, goal: true, scenario: true },
  });
  if (!project) throw new AppError("PROJECT_NOT_FOUND", "项目不存在或已不可分享", 404);

  const candidateCards = await db.knowledgeCard.findMany({
    where: { projectId, archivedAt: null },
    orderBy: { createdAt: "desc" },
    take: MAX_CARDS * 3,
    select: { id: true, title: true, summary: true, type: true, createdAt: true },
  });
  const candidateIds = candidateCards.map((card) => card.id);
  const supersedingRelations = candidateIds.length === 0 ? [] : await db.cardRelation.findMany({
    where: {
      relatedCardId: { in: candidateIds },
      relationType: "SUPERSEDES",
      revokedAt: null,
      OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
    },
    select: { relatedCardId: true },
  });
  const supersededIds = new Set(supersedingRelations.map((relation) => relation.relatedCardId));
  const currentCards = candidateCards
    .filter((card) => !supersededIds.has(card.id))
    .slice(0, MAX_CARDS)
    .map((card) => ({ title: card.title, summary: card.summary, type: card.type, createdAt: card.createdAt.toISOString() }));

  const actionRows = await db.actionItem.findMany({
    where: { projectId, isSimulated: false },
    orderBy: { createdAt: "desc" },
    select: { title: true, status: true, dueAt: true },
  });
  const open = actionRows.filter((action) => OPEN_ACTION_STATUSES.includes(action.status)).length;
  const done = actionRows.filter((action) => action.status === "DONE").length;
  const items = actionRows
    .slice()
    .sort((a, b) => Number(OPEN_ACTION_STATUSES.indexOf(b.status)) - Number(OPEN_ACTION_STATUSES.indexOf(a.status)))
    .slice(0, MAX_ACTION_ITEMS)
    .map((action) => ({ title: action.title, status: action.status, dueAt: action.dueAt?.toISOString() ?? null }));

  return {
    version: "projectmemo-share-snapshot-v1",
    generatedAt: new Date().toISOString(),
    project: { title: project.title, goal: project.goal, scenario: project.scenario },
    currentCards,
    actions: { open, done, items },
    disclosure: SHARE_DISCLOSURE,
  };
}

async function assertProjectMember(userId: string, projectId: string): Promise<void> {
  const [project, membership] = await Promise.all([
    db.project.findUnique({ where: { id: projectId }, select: { deletionRequestedAt: true } }),
    db.projectMembership.findUnique({ where: { userId_projectId: { userId, projectId } } }),
  ]);
  if (!project || project.deletionRequestedAt || !membership) {
    throw new AppError("PROJECT_NOT_FOUND", "项目不存在或你不在该项目中", 404);
  }
}

export async function createProjectShareSnapshot(userId: string, projectId: string) {
  await assertProjectMember(userId, projectId);
  const snapshot = await buildSnapshotPayload(projectId);
  const expiresAt = new Date(Date.now() + SHARE_TTL_MS);
  const token = crypto.randomBytes(24).toString("base64url");
  const row = await db.projectShareSnapshot.create({
    data: { projectId, createdByUserId: userId, token, expiresAt, snapshotJson: JSON.parse(JSON.stringify(snapshot)) },
  });
  return { id: row.id, token: row.token, sharePath: `/share/${row.token}`, expiresAt: row.expiresAt.toISOString() };
}

export async function readPublicShareSnapshot(token: string): Promise<PublicShareReadResult> {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(token)) return { status: "NOT_FOUND" };
  const row = await db.projectShareSnapshot.findUnique({ where: { token } });
  if (!row) return { status: "NOT_FOUND" };
  if (row.revokedAt !== null) return { status: "REVOKED" };
  if (row.expiresAt.getTime() <= Date.now()) return { status: "EXPIRED" };
  return { status: "ACTIVE", snapshot: row.snapshotJson as unknown as ProjectShareSnapshotData, expiresAt: row.expiresAt.toISOString() };
}

export async function revokeProjectShareSnapshot(userId: string, projectId: string, snapshotId: string) {
  await assertProjectMember(userId, projectId);
  const row = await db.projectShareSnapshot.findFirst({ where: { id: snapshotId, projectId } });
  if (!row) throw new AppError("SHARE_SNAPSHOT_NOT_FOUND", "分享页不存在或已删除", 404);
  if (row.revokedAt === null) {
    await db.projectShareSnapshot.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
  }
  return { status: "REVOKED" as const };
}
