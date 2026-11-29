import crypto from "node:crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/api";
import type { Prisma } from "@/lib/generated/prisma/client";
import { getTemporalSearchStates } from "@/lib/services/temporalLedgerService";
import { jsonHash } from "@/lib/mission/contracts";
import { actionStatusesOpen } from "@/lib/types";

const SHARE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_CARDS = 8;
const MAX_ACTION_ITEMS = 8;
const SHARE_VERSION = "projectmemo-share-snapshot-v2";
export const SHARE_DISCLOSURE = "由忆程 ProjectMemo 生成的只读进展快照，展示发布时确认的内容。";

export type ShareSnapshotCard = {
  title: string;
  summary: string;
  type: string;
  createdAt: string;
};

export type ShareSnapshotAction = {
  title: string;
  status: string;
  dueAt: string | null;
};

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

type SharePreviewContent = Omit<ProjectShareSnapshotData, "generatedAt">;
type ShareTransaction = Prisma.TransactionClient;

function safePublicText(value: string, maxLength: number): string {
  const text = value.normalize("NFKC").replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f]/gu, "").trim();
  if (/@|(?:https?|file|mailto):|www\.|[\\\/]|(?:\+?86[- ]?)?1[3-9]\d{9}/iu.test(text)) return "";
  return text.slice(0, maxLength);
}

async function buildSnapshotPayload(tx: ShareTransaction, userId: string, projectId: string, asOf: Date): Promise<SharePreviewContent> {
  const project = await tx.project.findFirst({
    where: { id: projectId, deletionRequestedAt: null, memberships: { some: { userId } } },
    select: { title: true, goal: true, scenario: true },
  });
  if (!project) throw new AppError("PROJECT_NOT_FOUND", "项目不存在或你不在该项目中", 404);

  const actionFilter = { projectId, isSimulated: false } as const;
  const openStatus = [...actionStatusesOpen];
  const [candidateCards, open, done, actionRows] = await Promise.all([
    tx.knowledgeCard.findMany({
      where: { projectId, archivedAt: null },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: MAX_CARDS * 3,
      select: { id: true, title: true, summary: true, type: true, createdAt: true },
    }),
    tx.actionItem.count({ where: { ...actionFilter, status: { in: openStatus } } }),
    tx.actionItem.count({ where: { ...actionFilter, status: "DONE" } }),
    tx.actionItem.findMany({
      where: { ...actionFilter, status: { in: [...openStatus, "DONE"] } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: MAX_ACTION_ITEMS * 2,
      select: { title: true, status: true, dueAt: true },
    }),
  ]);
  const states = await getTemporalSearchStates(projectId, candidateCards.map(card => card.id), asOf, tx);
  const currentCards = candidateCards.flatMap(card => {
    if (states.get(card.id)?.status !== "CURRENT") return [];
    const title = safePublicText(card.title, 160);
    const summary = safePublicText(card.summary, 400);
    return title && summary ? [{ title, summary, type: card.type, createdAt: card.createdAt.toISOString() }] : [];
  }).slice(0, MAX_CARDS);
  const items = actionRows.flatMap(action => {
    const title = safePublicText(action.title, 160);
    return title ? [{ title, status: action.status, dueAt: action.dueAt?.toISOString() ?? null }] : [];
  }).slice(0, MAX_ACTION_ITEMS);

  return {
    version: SHARE_VERSION,
    project: { title: safePublicText(project.title, 160) || "项目进展", goal: safePublicText(project.goal, 400), scenario: project.scenario },
    currentCards,
    actions: { open, done, items },
    disclosure: SHARE_DISCLOSURE,
  };
}

function previewHash(content: SharePreviewContent, userId: string, projectId: string, sessionId: string): string {
  return jsonHash([userId, projectId, sessionId, content]);
}

function shareLink(row: { id: string; token: string; expiresAt: Date }) {
  return { id: row.id, token: row.token, sharePath: "/share/" + row.token, expiresAt: row.expiresAt.toISOString() };
}

export async function previewProjectShareSnapshot(userId: string, projectId: string, sessionId: string) {
  return db.$transaction(async tx => {
    const content = await buildSnapshotPayload(tx, userId, projectId, new Date());
    return { content, previewHash: previewHash(content, userId, projectId, sessionId), requestId: crypto.randomUUID() };
  });
}

async function assertShareSession(tx: ShareTransaction, userId: string, sessionId: string) {
  const currentSession = await tx.authSession.findFirst({
    where: { id: sessionId, userId, expiresAt: { gt: new Date() }, revokedAt: null },
    select: { id: true },
  });
  if (!currentSession) throw new AppError("UNAUTHORIZED", "登录状态已变化，请重新登录", 401);
}

export async function createProjectShareSnapshot(userId: string, projectId: string, sessionId: string, approvedHash: string, requestId: string) {
  return db.$transaction(async tx => {
    await assertShareSession(tx, userId, sessionId);
    const now = new Date();
    const content = await buildSnapshotPayload(tx, userId, projectId, now);
    const id = "share-" + crypto.createHash("sha256").update(JSON.stringify([userId, projectId, requestId])).digest("hex");
    const previous = await tx.projectShareSnapshot.findUnique({ where: { id } });
    if (previous) {
      const { generatedAt, ...published } = previous.snapshotJson as unknown as ProjectShareSnapshotData;
      if (!generatedAt || previous.revokedAt || previous.expiresAt <= now || previewHash(published, userId, projectId, sessionId) !== approvedHash) {
        throw new AppError("SHARE_PREVIEW_CHANGED", "分享回执已变化，请重新预览", 409);
      }
      return shareLink(previous);
    }
    if (previewHash(content, userId, projectId, sessionId) !== approvedHash) {
      throw new AppError("SHARE_PREVIEW_CHANGED", "进展已变化，请重新预览再发布", 409);
    }
    const row = await tx.projectShareSnapshot.create({
      data: {
        id, projectId, createdByUserId: userId, token: crypto.randomBytes(24).toString("base64url"),
        expiresAt: new Date(now.getTime() + SHARE_TTL_MS), snapshotJson: { ...content, generatedAt: now.toISOString() },
      },
    });
    return shareLink(row);
  });
}

export async function listProjectShareSnapshots(userId: string, projectId: string) {
  const rows = await db.projectShareSnapshot.findMany({
    where: {
      projectId, revokedAt: null, expiresAt: { gt: new Date() },
      OR: [{ createdByUserId: userId }, { project: { memberships: { some: { userId, role: "OWNER" } } } }],
      project: { deletionRequestedAt: null, memberships: { some: { userId } } },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, token: true, expiresAt: true, createdAt: true, snapshotJson: true },
  });
  return rows.filter(row => (row.snapshotJson as { version?: string })?.version === SHARE_VERSION)
    .map(row => ({ ...shareLink(row), createdAt: row.createdAt.toISOString() }));
}

export async function readPublicShareSnapshot(token: string): Promise<PublicShareReadResult> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return { status: "NOT_FOUND" };
  const row = await db.projectShareSnapshot.findFirst({ where: { token, project: { deletionRequestedAt: null } } });
  if (!row) return { status: "NOT_FOUND" };
  const snapshot = row.snapshotJson as unknown as ProjectShareSnapshotData;
  if (row.revokedAt !== null || snapshot?.version !== SHARE_VERSION) return { status: "REVOKED" };
  if (row.expiresAt.getTime() <= Date.now()) return { status: "EXPIRED" };
  return { status: "ACTIVE", snapshot, expiresAt: row.expiresAt.toISOString() };
}

export async function revokeProjectShareSnapshot(userId: string, projectId: string, snapshotId: string, sessionId: string) {
  return db.$transaction(async tx => {
    await assertShareSession(tx, userId, sessionId);
    const row = await tx.projectShareSnapshot.findFirst({ where: {
      id: snapshotId, projectId,
      OR: [{ createdByUserId: userId }, { project: { memberships: { some: { userId, role: "OWNER" } } } }],
      project: { deletionRequestedAt: null, memberships: { some: { userId } } },
    } });
    if (!row) throw new AppError("SHARE_SNAPSHOT_NOT_FOUND", "分享页不存在或你无权撤销", 404);
    if (row.revokedAt === null) {
      await tx.projectShareSnapshot.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    }
    return { status: "REVOKED" as const };
  });
}
