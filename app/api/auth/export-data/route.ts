import { authenticateUser } from "@/lib/auth/guard";
import { apiError } from "@/lib/api";
import { exportAccountData } from "@/lib/services/accountExportService";

export const runtime = "nodejs";

/**
 * 个人数据副本导出（AppGallery 个保合规）：认证用户可下载本人账号与有权访问项目的
 * JSON 副本；字段白名单在服务层收敛，不包含任何密码哈希或会话令牌哈希。
 */
export async function GET(request: Request) {
  try {
    const { user } = await authenticateUser(request);
    const payload = await exportAccountData(user.id);
    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": 'attachment; filename="projectmemo-account-export.json"',
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
