import { revalidatePath } from "next/cache";

import { getSessionUser } from "@/lib/auth";
import { toggleCommentLike } from "@/lib/forum";
import { AppError } from "@/lib/errors";
import { fail, ok } from "@/lib/http";

type Context = { params: Promise<{ id: string; commentId: string }> };

export async function POST(_request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id, commentId } = await context.params;
    const comment = await toggleCommentLike(id, commentId, user.id);
    revalidatePath(`/forum/${id}`);
    return ok({ comment });
  } catch (error) {
    return fail(error);
  }
}
