import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fail, ok } from "@/lib/http";
import { closeVision, getVisionReviews, getVisionState, startVision } from "@/lib/vision";

type Context = { params: Promise<{ id: string }> };
async function owner() {
  const user = await getSessionUser();
  if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
  return user.id;
}

export async function GET(request: Request, context: Context) {
  try {
    const id = await owner();
    const boardId = (await context.params).id;
    const session = await getVisionState(boardId, id);
    return ok({ session, reviews: session && new URL(request.url).searchParams.get("view") !== "latest" ? await getVisionReviews(boardId, id) : [] });
  } catch (error) { return fail(error); }
}

export async function POST(_request: Request, context: Context) {
  try {
    const id = await owner();
    return ok({ session: await startVision((await context.params).id, id) });
  } catch (error) { return fail(error); }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const id = await owner();
    await closeVision((await context.params).id, id);
    return ok({ success: true });
  } catch (error) { return fail(error); }
}
