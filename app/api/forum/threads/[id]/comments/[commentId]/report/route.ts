import { getSessionUser } from "@/lib/auth";
import { createCommentReport } from "@/lib/forum";
import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";

type Context = { params: Promise<{ id: string; commentId: string }> };

export async function POST(request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id, commentId } = await context.params;
    const body = await readJson(request);
    await createCommentReport(
      id,
      commentId,
      user.id,
      user.name,
      { reason: body.reason, detail: body.detail },
    );
    return ok({ reported: true }, 201);
  } catch (error) {
    return fail(error);
  }
}
