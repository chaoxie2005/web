import { revalidatePath } from "next/cache";

import { getSessionUser } from "@/lib/auth";
import { toggleThreadLike } from "@/lib/forum";
import { AppError } from "@/lib/errors";
import { fail, ok } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id } = await context.params;
    const thread = await toggleThreadLike(id, user.id);
    revalidatePath(`/forum/${id}`);
    return ok({ thread });
  } catch (error) {
    return fail(error);
  }
}
