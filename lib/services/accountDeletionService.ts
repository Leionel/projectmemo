import { db } from "@/lib/db";
import { AppError } from "@/lib/api";
import { verifyPassword } from "@/lib/auth/password";
import { ACCOUNT_DELETION_PROVIDER } from "@/lib/services/projectDeletionService";

export async function deleteAccount(userId: string, password: string, sessionId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user) throw new AppError("UNAUTHORIZED", "登录状态已失效，请重新登录", 401);
  if (!(await verifyPassword(password, user.passwordHash))) {
    throw new AppError("INVALID_PASSWORD", "当前密码不正确，无法注销账号", 403);
  }

  return db.$transaction(async tx => {
    const session = await tx.authSession.findFirst({
      where: { id: sessionId, userId, revokedAt: null, expiresAt: { gt: new Date() }, user: { passwordHash: user.passwordHash } },
      select: { id: true },
    });
    if (!session) throw new AppError("UNAUTHORIZED", "会话或密码已变化，请重新登录后确认注销", 401);

    const memberships = await tx.projectMembership.findMany({ where: { userId }, select: { projectId: true, role: true } });
    const solo: string[] = [];
    let sharedProjects = 0;
    for (const membership of memberships) {
      const others = await tx.projectMembership.findMany({
        where: { projectId: membership.projectId, userId: { not: userId } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, role: true },
      });
      if (!others.length) {
        solo.push(membership.projectId);
        continue;
      }
      sharedProjects += 1;
      if (membership.role === "OWNER" && !others.some(member => member.role === "OWNER")) {
        await tx.projectMembership.update({ where: { id: others[0].id }, data: { role: "OWNER" } });
      }
    }

    const [conversations, drafts, projectFiles] = await Promise.all([
      tx.conversation.findMany({
        where: {
          OR: [
            { ownerUserId: userId },
            ...solo.map(projectId => ({ projects: { some: { projectId }, every: { projectId } } })),
          ],
        },
        select: { id: true, attachments: { select: { storageKey: true } } },
      }),
      tx.projectIntakeDraft.findMany({
        where: { ownerUserId: userId },
        select: { id: true, materials: { select: { storageKey: true } } },
      }),
      tx.attachment.findMany({ where: { projectId: { in: solo } }, select: { storageKey: true } }),
    ]);
    const namespaces = [
      ...solo, ...conversations.map(row => "conversation-" + row.id), ...drafts.map(row => "intake-" + row.id),
    ];
    const storageKeys = new Set([
      ...projectFiles.map(row => row.storageKey),
      ...conversations.flatMap(row => row.attachments.map(file => file.storageKey)),
      ...drafts.flatMap(row => row.materials.flatMap(file => file.storageKey ? [file.storageKey] : [])),
    ]);
    let cleanupReceiptId: string | null = null;
    if (storageKeys.size > 0 || namespaces.length > 0) {
      const receipt = await tx.agentRun.create({
        data: {
          provider: ACCOUNT_DELETION_PROVIDER,
          runType: "ACTION",
          status: "PARTIAL",
          trace: { files: [...storageKeys], namespaces },
          resultJson: { status: "PENDING", filesRemaining: storageKeys.size, attempts: 0 },
        },
        select: { id: true },
      });
      cleanupReceiptId = receipt.id;
    }

    await tx.conversation.deleteMany({ where: { id: { in: conversations.map(row => row.id) } } });
    await tx.conversationProject.deleteMany({ where: { projectId: { in: solo } } });
    await tx.project.deleteMany({ where: { id: { in: solo } } });
    await tx.projectShareSnapshot.updateMany({ where: { createdByUserId: userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.calendarOAuthState.deleteMany({ where: { ownerUserId: userId } });
    await tx.conversationEntryRequest.deleteMany({ where: { ownerUserId: userId } });
    await tx.user.delete({ where: { id: userId } });

    return { deletedProjects: solo.length, sharedProjects, filesRemoved: 0, cleanupReceiptId, filesPending: storageKeys.size };
  });
}
