import { revalidatePath } from "next/cache";

import { getSessionUser } from "@/lib/auth";
import {
  createComment,
  deleteComment,
  getThread,
  listComments,
  listCommentsPage,
  updateComment,
} from "@/lib/forum";
import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";
import { assertCommentRate } from "@/lib/forum-moderation";
import { getClientIp } from "@/lib/request-ip";
import { normalizeCommentSort } from "@/lib/types";
import {
  resolveIpLocation,
  resolveIpLocationDetail,
} from "@/lib/ip-location";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const thread = await getThread(id);
    if (!thread) throw new AppError("NOT_FOUND", "帖子不存在");
    const rawPage = new URL(request.url).searchParams.get("page");
    const requestedPage = rawPage === null ? 1 : Number(rawPage);
    const sort = normalizeCommentSort(
      new URL(request.url).searchParams.get("sort"),
    );
    return ok(await listCommentsPage(id, requestedPage, sort));
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    assertCommentRate(user.id);
    const { id } = await context.params;
    const body = await readJson(request);
    const ip = getClientIp(request);
    const ipLocation = resolveIpLocation(ip);
    const ipLocationDetail = resolveIpLocationDetail(ip);
    const comment = await createComment(id, user.id, user.name, body, {
      ip,
      ipLocation,
      ipLocationDetail,
    });
    revalidatePath(`/forum/${id}`);
    return ok({ comment }, 201);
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
    const commentId =
      typeof body.commentId === "string" ? body.commentId.trim() : "";
    if (!commentId) throw new AppError("BAD_REQUEST", "缺少 commentId");
    // 校验评论确实属于该帖子，再走作者权限编辑。
    const comments = await listComments(id);
    if (!comments.some((comment) => comment.id === commentId)) {
      throw new AppError("NOT_FOUND", "评论不存在");
    }
    const comment = await updateComment(commentId, user.id, body);
    revalidatePath(`/forum/${id}`);
    return ok({ comment });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id } = await context.params;
    const url = new URL(request.url);
    const commentId = url.searchParams.get("commentId");
    if (!commentId) {
      throw new AppError("BAD_REQUEST", "缺少 commentId");
    }
    // 校验评论确实属于该帖子，再走权限删除。
    const comments = await listComments(id);
    if (!comments.some((comment) => comment.id === commentId)) {
      throw new AppError("NOT_FOUND", "评论不存在");
    }
    await deleteComment(commentId, user.id, user.isAdmin);
    revalidatePath(`/forum/${id}`);
    return ok({ deleted: true });
  } catch (error) {
    return fail(error);
  }
}
