import { revalidatePath } from "next/cache";

import { getSessionUser } from "@/lib/auth";
import {
  archiveBoard,
  getBoardSnapshot,
  updateBoardMeta,
} from "@/lib/boards";
import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";
import { closeVision } from "@/lib/vision";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const board = await getBoardSnapshot(id);
    if (!board) throw new AppError("NOT_FOUND", "记分牌不存在");
    return ok({ board });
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
    const board = await updateBoardMeta(id, user.id, body);
    return ok({ board });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id } = await context.params;
    await closeVision(id, user.id);
    const board = await archiveBoard(id, user.id);
    revalidatePath("/boards");
    revalidatePath("/boards/deleted");
    revalidatePath("/boards/review");
    return ok({ board });
  } catch (error) {
    return fail(error);
  }
}
