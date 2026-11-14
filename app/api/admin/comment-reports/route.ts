import { getSessionUser } from "@/lib/auth";
import { listCommentReports } from "@/lib/forum";
import { AppError } from "@/lib/errors";
import { fail, ok } from "@/lib/http";
import type { CommentReportStatus } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    if (!user.isAdmin) throw new AppError("FORBIDDEN", "只有管理员可以操作");
    const raw = new URL(request.url).searchParams.get("status");
    const status: CommentReportStatus | "all" =
      raw === "pending" || raw === "resolved" || raw === "dismissed"
        ? raw
        : "all";
    return ok({ reports: await listCommentReports(status) });
  } catch (error) {
    return fail(error);
  }
}
