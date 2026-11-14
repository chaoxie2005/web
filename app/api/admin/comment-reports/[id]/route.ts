import { revalidatePath } from "next/cache";

import { getSessionUser } from "@/lib/auth";
import { handleCommentReport } from "@/lib/forum";
import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    if (!user.isAdmin) throw new AppError("FORBIDDEN", "只有管理员可以操作");
    const { id } = await context.params;
    const body = await readJson(request);
    const status = body.status;
    if (status !== "resolved" && status !== "dismissed") {
      throw new AppError("BAD_REQUEST", "处理结果不正确");
    }
    await handleCommentReport(id, user.id, status);
    revalidatePath("/admin");
    return ok({ handled: true });
  } catch (error) {
    return fail(error);
  }
}
