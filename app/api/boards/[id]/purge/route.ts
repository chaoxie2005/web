import { revalidatePath } from "next/cache";

import { getSessionUser } from "@/lib/auth";
import { deleteBoard } from "@/lib/boards";
import { AppError } from "@/lib/errors";
import { fail, ok } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id } = await context.params;
    await deleteBoard(id, user.id);
    revalidatePath("/boards/deleted");
    revalidatePath("/boards");
    revalidatePath("/boards/review");
    return ok({ deleted: true });
  } catch (error) {
    return fail(error);
  }
}
