import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";
import { deletePlaySession, updatePlaySession } from "@/lib/play-calendar";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id } = await context.params;
    const session = await updatePlaySession(id, user.id, await readJson(request));
    return ok({ session });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id } = await context.params;
    await deletePlaySession(id, user.id);
    return ok({ deleted: true });
  } catch (error) {
    return fail(error);
  }
}
