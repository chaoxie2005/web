import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";
import { decideVisionReview, requestVisionReview } from "@/lib/vision";
import type { Side } from "@/lib/types";

type Context = { params: Promise<{ id: string }> };
async function owner() {
  const user = await getSessionUser();
  if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
  return user.id;
}

export async function POST(_request: Request, context: Context) {
  try {
    return ok({ review: await requestVisionReview((await context.params).id, await owner()) }, 201);
  } catch (error) { return fail(error); }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const body = await readJson(request);
    const reviewId = typeof body.reviewId === "string" ? body.reviewId : "";
    if (!reviewId) throw new AppError("BAD_REQUEST", "缺少复核编号");
    return ok({ board: await decideVisionReview((await context.params).id, await owner(), reviewId, body.decision as Side | "unknown") });
  } catch (error) { return fail(error); }
}
