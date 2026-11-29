import { db } from "@/lib/db";
import { AppError } from "@/lib/api";
import { verifyPassword } from "@/lib/auth/password";
import { deleteAttachmentFile, listProjectAttachmentFiles } from "@/lib/storage/attachmentStorage";

export interface AccountDeletionResult {
  deletedProjects: number;
  sharedProjects: number;
  filesRemoved: number;
}

interface DeletedProjectFiles {
  projectId: string;
  conversationIds: string[];
  storageKeys: string[];
}

/**
 * 自助注销账号。
 *
 * 密码校验在事务外完成；持久化清理全部放在单个事务内：
 * - 仅由当前用户一人持有的项目整体删除（项目内附件、讨论与派生对象随外键级联）；
 * - 与他人共享的项目只移除当前用户的 ProjectMembership，不误删他人项目；
 * - AuthSession / AccountToken / 记忆策略等显式删除，避免依赖外键是否开启；
 * - 没有外键级联的个人行（日历 OAuth 状态、会话入口幂等键）显式清理；
 * - 最后删除 User。附件文件在事务提交后尽力删除，失败不回滚账号注销。
 */
export async function deleteAccount(userId: string, password: string): Promise<AccountDeletionResult> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError("UNAUTHORIZED", "登录状态已失效，请重新登录", 401);
  if (!(await verifyPassword(password, user.passwordHash))) {
    throw new AppError("INVALID_PASSWORD", "当前密码不正确，无法注销账号", 403);
  }

  const deletedProjectFiles: DeletedProjectFiles[] = [];

  const result = await db.$transaction(async (tx) => {
    const memberships = await tx.projectMembership.findMany({ where: { userId }, select: { projectId: true } });
    let deletedProjects = 0;
    let sharedProjects = 0;

    for (const membership of memberships) {
      const projectId = membership.projectId;
      const memberCount = await tx.projectMembership.count({ where: { projectId } });
      if (memberCount > 1) {
        sharedProjects += 1;
        continue;
      }
      // 只属于该项目的讨论先清理，避免留下指向已删项目的会话入口。
      const conversationIds = (await tx.conversation.findMany({
        where: { projects: { some: { projectId }, every: { projectId } } },
        select: { id: true },
      })).map((conversation) => conversation.id);
      const attachmentKeys = await tx.attachment.findMany({ where: { projectId }, select: { storageKey: true } });
      const conversationAttachmentKeys = conversationIds.length === 0 ? [] : await tx.conversationAttachment.findMany({
        where: { conversationId: { in: conversationIds } },
        select: { storageKey: true },
      });
      deletedProjectFiles.push({
        projectId,
        conversationIds,
        storageKeys: [
          ...attachmentKeys.map((attachment) => attachment.storageKey),
          ...conversationAttachmentKeys.map((attachment) => attachment.storageKey),
        ],
      });
      await tx.conversation.deleteMany({ where: { projects: { some: { projectId }, every: { projectId } } } });
      // ConversationProject 没有指向 Project 的外键，删除项目前显式清掉指向该项目的关联行。
      await tx.conversationProject.deleteMany({ where: { projectId } });
      await tx.project.delete({ where: { id: projectId } });
      deletedProjects += 1;
    }

    await tx.authSession.deleteMany({ where: { userId } });
    await tx.accountToken.deleteMany({ where: { userId } });
    await tx.accountSecurity.deleteMany({ where: { userId } });
    await tx.accountCloudUsage.deleteMany({ where: { userId } });
    await tx.userMemoryPolicy.deleteMany({ where: { ownerUserId: userId } });
    await tx.userMemoryControlReceipt.deleteMany({ where: { ownerUserId: userId } });
    // 没有外键级联的个人记录：注销后不得保留可达凭据或幂等键。
    await tx.calendarOAuthState.deleteMany({ where: { ownerUserId: userId } });
    await tx.conversationEntryRequest.deleteMany({ where: { ownerUserId: userId } });
    await tx.user.delete({ where: { id: userId } });

    return { deletedProjects, sharedProjects };
  });

  let filesRemoved = 0;
  const knownKeys = new Set<string>();
  for (const entry of deletedProjectFiles) {
    entry.storageKeys.forEach((key) => knownKeys.add(key));
    for (const key of await listProjectAttachmentFiles(entry.projectId)) knownKeys.add(key);
    for (const conversationId of entry.conversationIds) {
      for (const key of await listProjectAttachmentFiles(`conversation-${conversationId}`)) knownKeys.add(key);
    }
  }
  for (const key of knownKeys) {
    try {
      await deleteAttachmentFile(key);
      filesRemoved += 1;
    } catch {
      // 文件清理失败不回滚已提交的账号注销；残留文件由部署侧存储清理兜底。
    }
  }

  return { ...result, filesRemoved };
}
