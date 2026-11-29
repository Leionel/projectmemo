import { db } from "@/lib/db";
import { AppError } from "@/lib/api";

export interface AccountExportPayload {
  exportedAt: string;
  format: string;
  account: { id: string; username: string; displayName: string; createdAt: string };
  projects: Array<Record<string, unknown>>;
  knowledgeCards: Array<Record<string, unknown>>;
  actions: Array<Record<string, unknown>>;
  personalMemories: Array<Record<string, unknown>>;
}

/**
 * 个人数据导出：只读取当前账号有权访问的项目与本人私有数据，字段显式白名单，
 * 绝不包含 passwordHash、会话 tokenHash、附件存储路径等敏感字段。
 */
export async function exportAccountData(userId: string): Promise<AccountExportPayload> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, displayName: true, createdAt: true },
  });
  if (!user) throw new AppError("UNAUTHORIZED", "登录状态已失效，请重新登录", 401);

  const memberships = await db.projectMembership.findMany({ where: { userId }, select: { projectId: true }, orderBy: { createdAt: "asc" } });
  const projectIds = memberships.map((membership) => membership.projectId);

  const [projects, knowledgeCards, actions, personalClaims] = await Promise.all([
    db.project.findMany({
      where: { id: { in: projectIds } },
      select: { id: true, title: true, description: true, goal: true, scenario: true, deadline: true, archivedAt: true, createdAt: true, updatedAt: true },
      orderBy: { createdAt: "asc" },
    }),
    db.knowledgeCard.findMany({
      where: { projectId: { in: projectIds } },
      select: { id: true, projectId: true, type: true, title: true, summary: true, keywords: true, importance: true, archivedAt: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    db.actionItem.findMany({
      where: { projectId: { in: projectIds } },
      select: { id: true, projectId: true, title: true, description: true, priority: true, status: true, dueAt: true, resultText: true, isSimulated: true, completedAt: true, createdAt: true, updatedAt: true },
      orderBy: { createdAt: "asc" },
    }),
    db.agentClaim.findMany({
      where: { ownerUserId: userId, scopeType: "ACCOUNT", kind: { in: ["PREFERENCE", "BACKGROUND", "FOCUS"] } },
      select: { id: true, kind: true, canonicalStatement: true, statusProjection: true, createdAt: true, updatedAt: true },
      orderBy: { createdAt: "asc" },
      take: 500,
    }),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    format: "projectmemo-account-export-v1",
    account: { id: user.id, username: user.username, displayName: user.displayName, createdAt: user.createdAt.toISOString() },
    projects: projects.map((project) => ({ ...project, deadline: project.deadline?.toISOString() ?? null, archivedAt: project.archivedAt?.toISOString() ?? null, createdAt: project.createdAt.toISOString(), updatedAt: project.updatedAt.toISOString() })),
    knowledgeCards: knowledgeCards.map((card) => ({ ...card, archivedAt: card.archivedAt?.toISOString() ?? null, createdAt: card.createdAt.toISOString() })),
    actions: actions.map((action) => ({ ...action, dueAt: action.dueAt?.toISOString() ?? null, completedAt: action.completedAt?.toISOString() ?? null, createdAt: action.createdAt.toISOString(), updatedAt: action.updatedAt.toISOString() })),
    personalMemories: personalClaims.map((claim) => ({
      id: claim.id,
      kind: claim.kind,
      statement: claim.statusProjection === "DELETED" ? null : claim.canonicalStatement,
      status: claim.statusProjection,
      createdAt: claim.createdAt.toISOString(),
      updatedAt: claim.updatedAt.toISOString(),
    })),
  };
}
