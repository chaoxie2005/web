import { revalidatePath } from "next/cache";

import { getSessionUser } from "@/lib/auth";
import { deleteThread, getThread, updateThread } from "@/lib/forum";
import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const thread = await getThread(id);
    if (!thread) throw new AppError("NOT_FOUND", "帖子不存在");
    return ok({ thread });
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id } = await context.params;
    const body = await readJson(request);
    if (user.isGuest && body.meetup != null) {
      const existing = await getThread(id);
      if (!existing?.meetup) throw new AppError("FORBIDDEN", "游客不能发布约球帖，请使用正式账号");
    }
    const thread = await updateThread(id, user.id, body);
    revalidatePath("/forum");
    revalidatePath(`/forum/${id}`);
    revalidatePath("/me/posts");
    return ok({ thread });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id } = await context.params;
    await deleteThread(id, user.id, user.isAdmin);
    revalidatePath("/forum");
    revalidatePath("/admin");
    return ok({ deleted: true });
  } catch (error) {
    return fail(error);
  }
}
