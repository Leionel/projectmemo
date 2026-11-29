import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, apiError } from "@/lib/api";
import { authenticateUser } from "@/lib/auth/guard";
import { db } from "@/lib/db";
import { shanghaiDay } from "@/lib/time/shanghai";

export const runtime = "nodejs";

const DAILY_FEEDBACK_LIMIT = 10;

const feedbackSchema = z.object({
  category: z.enum(["BUG", "SUGGESTION", "COMPLIANCE", "OTHER"]),
  content: z.string().trim().min(5).max(2000),
  contact: z.string().trim().max(120).optional(),
}).strict();

/** 应用内意见反馈：认证用户按北京时间每日限 10 条，供审核整改与产品迭代。 */
export async function POST(request: Request) {
  try {
    const { user } = await authenticateUser(request);
    const parsed = feedbackSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new AppError("VALIDATION_ERROR", "请填写 5–2000 字反馈内容，并选择合适的反馈类型", 400);
    }

    const dayStart = new Date(`${shanghaiDay()}T00:00:00+08:00`);
    const report = await db.$transaction(async (tx) => {
      const todayCount = await tx.feedbackReport.count({ where: { userId: user.id, createdAt: { gte: dayStart } } });
      if (todayCount >= DAILY_FEEDBACK_LIMIT) {
        throw new AppError(
          "FEEDBACK_RATE_LIMITED",
          "今日提交反馈已达上限，请明天再试或发邮件至 sxshaw593730@163.com",
          429,
        );
      }

      return tx.feedbackReport.create({
        data: {
          userId: user.id,
          category: parsed.data.category,
          content: parsed.data.content,
          contact: parsed.data.contact ?? null,
        },
        select: { id: true, category: true, createdAt: true },
      });
    });
    return NextResponse.json(
      { id: report.id, category: report.category, createdAt: report.createdAt.toISOString() },
      { status: 201, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
