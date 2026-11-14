import {
  devCollectCommentAttachmentRefs,
  devCollectThreadAttachmentRefs,
  devCreateComment,
  devCreateCommentReport,
  devCreateThread,
  devDeleteComment,
  devDeleteThread,
  devGetAttachment,
  devGetThread,
  devHandleCommentReport,
  devListComments,
  devListCommentsPage,
  devListCommentReports,
  devListMyThreads,
  devListThreads,
  devToggleCommentLike,
  devToggleThreadLike,
  devUpdateComment,
  devUpdateThread,
} from "@/lib/dev-store";
import {
  sbCollectCommentAttachmentRefs,
  sbCollectGuestAttachmentRefs,
  sbCollectThreadAttachmentRefs,
  sbCreateComment,
  sbCreateCommentReport,
  sbCreateThread,
  sbDeleteComment,
  sbDeleteThread,
  sbGetAttachment,
  sbGetThread,
  sbHandleCommentReport,
  sbListComments,
  sbListCommentsPage,
  sbListCommentReports,
  sbListMyThreads,
  sbListThreads,
  sbToggleCommentLike,
  sbToggleThreadLike,
  sbUpdateComment,
  sbUpdateThread,
} from "@/lib/drivers/supabase";
import { supabaseConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { FORUM_MAX_ATTACHMENTS } from "@/lib/forum-limits";
import { assertCleanContent } from "@/lib/forum-moderation";
import { attachMeetups, normalizeMeetupInput } from "@/lib/meetups";
import { removeImageObjects } from "@/lib/forum-storage";
import {
  FORUM_MAX_COMMENT,
  FORUM_MAX_CONTENT,
  FORUM_MAX_TITLE,
} from "@/lib/scoring";
import { COMMENT_REPORT_REASONS } from "@/lib/types";
import type {
  AttachmentStorageRef,
  CommentEditInput,
  CommentRecord,
  CommentReportReason,
  CommentReportRecord,
  CommentReportStatus,
  CommentSort,
  ContentMeta,
  ForumAttachmentRow,
  NewCommentInput,
  NewThreadInput,
  ThreadEditInput,
  ThreadRecord,
} from "@/lib/types";

export const THREAD_LIST_LIMIT = 100;
export const COMMENT_PAGE_SIZE = 20;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function utf16Length(text: string): number {
  return Array.from(text).length;
}

export function normalizeAttachmentIds(input: unknown): string[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) {
    throw new AppError("BAD_REQUEST", "图片参数格式不正确");
  }
  const ids: string[] = [];
  for (const item of input) {
    if (typeof item !== "string") {
      throw new AppError("BAD_REQUEST", "图片参数格式不正确");
    }
    const id = item.trim();
    if (!UUID_RE.test(id)) {
      throw new AppError("BAD_REQUEST", "图片参数格式不正确");
    }
    if (!ids.includes(id)) ids.push(id);
  }
  if (ids.length > FORUM_MAX_ATTACHMENTS) {
    throw new AppError(
      "BAD_REQUEST",
      `每条内容最多 ${FORUM_MAX_ATTACHMENTS} 张图片`,
    );
  }
  return ids;
}

export function normalizeThreadInput(
  input: Partial<NewThreadInput>,
): NewThreadInput {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const content = typeof input.content === "string" ? input.content.trim() : "";
  const attachmentIds = normalizeAttachmentIds(input.attachmentIds);
  const meetup = input.meetup == null ? null : normalizeMeetupInput(input.meetup);
  if (!title) throw new AppError("BAD_REQUEST", "帖子标题不能为空");
  if (utf16Length(title) > FORUM_MAX_TITLE) {
    throw new AppError("BAD_REQUEST", `标题最多 ${FORUM_MAX_TITLE} 字`);
  }
  if (!content && attachmentIds.length === 0 && !meetup) {
    throw new AppError("BAD_REQUEST", "帖子内容和图片不能同时为空");
  }
  if (utf16Length(content) > FORUM_MAX_CONTENT) {
    throw new AppError("BAD_REQUEST", `内容最多 ${FORUM_MAX_CONTENT} 字`);
  }
  return { title, content, attachmentIds, meetup };
}

function normalizeKeepAttachmentIds(input: unknown): string[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) {
    throw new AppError("BAD_REQUEST", "图片参数格式不正确");
  }
  const ids: string[] = [];
  for (const item of input) {
    if (typeof item !== "string") {
      throw new AppError("BAD_REQUEST", "图片参数格式不正确");
    }
    const id = item.trim();
    if (!UUID_RE.test(id)) {
      throw new AppError("BAD_REQUEST", "图片参数格式不正确");
    }
    if (!ids.includes(id)) ids.push(id);
  }
  if (ids.length > FORUM_MAX_ATTACHMENTS) {
    throw new AppError(
      "BAD_REQUEST",
      `每条内容最多 ${FORUM_MAX_ATTACHMENTS} 张图片`,
    );
  }
  return ids;
}

export function normalizeThreadEdit(
  input: Partial<ThreadEditInput>,
): ThreadEditInput {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const content = typeof input.content === "string" ? input.content.trim() : "";
  const attachmentIds = normalizeAttachmentIds(input.attachmentIds);
  const keepAttachmentIds = normalizeKeepAttachmentIds(input.keepAttachmentIds);
  const meetup = input.meetup == null ? null : normalizeMeetupInput(input.meetup);
  if (!title) throw new AppError("BAD_REQUEST", "帖子标题不能为空");
  if (utf16Length(title) > FORUM_MAX_TITLE) {
    throw new AppError("BAD_REQUEST", `标题最多 ${FORUM_MAX_TITLE} 字`);
  }
  if (utf16Length(content) > FORUM_MAX_CONTENT) {
    throw new AppError("BAD_REQUEST", `内容最多 ${FORUM_MAX_CONTENT} 字`);
  }
  if (
    !content &&
    attachmentIds.length === 0 &&
    keepAttachmentIds.length === 0 &&
    !meetup
  ) {
    throw new AppError("BAD_REQUEST", "帖子内容和图片不能同时为空");
  }
  if (attachmentIds.length + keepAttachmentIds.length > FORUM_MAX_ATTACHMENTS) {
    throw new AppError(
      "BAD_REQUEST",
      `每条内容最多 ${FORUM_MAX_ATTACHMENTS} 张图片`,
    );
  }
  return { title, content, attachmentIds, keepAttachmentIds, meetup };
}

export function normalizeCommentEdit(
  input: Partial<CommentEditInput>,
): CommentEditInput {
  const content =
    typeof input.content === "string" ? input.content.trim() : "";
  const attachmentIds = normalizeAttachmentIds(input.attachmentIds);
  const keepAttachmentIds = normalizeKeepAttachmentIds(input.keepAttachmentIds);
  if (utf16Length(content) > FORUM_MAX_COMMENT) {
    throw new AppError("BAD_REQUEST", `评论最多 ${FORUM_MAX_COMMENT} 字`);
  }
  if (
    !content &&
    attachmentIds.length === 0 &&
    keepAttachmentIds.length === 0
  ) {
    throw new AppError("BAD_REQUEST", "评论内容和图片不能同时为空");
  }
  if (attachmentIds.length + keepAttachmentIds.length > FORUM_MAX_ATTACHMENTS) {
    throw new AppError(
      "BAD_REQUEST",
      `每条内容最多 ${FORUM_MAX_ATTACHMENTS} 张图片`,
    );
  }
  return { content, attachmentIds, keepAttachmentIds };
}

export function normalizeCommentInput(
  input: Partial<NewCommentInput>,
): NewCommentInput {
  const content =
    typeof input.content === "string" ? input.content.trim() : "";
  const attachmentIds = normalizeAttachmentIds(input.attachmentIds);
  if (!content && attachmentIds.length === 0) {
    throw new AppError("BAD_REQUEST", "评论内容和图片不能同时为空");
  }
  if (utf16Length(content) > FORUM_MAX_COMMENT) {
    throw new AppError("BAD_REQUEST", `评论最多 ${FORUM_MAX_COMMENT} 字`);
  }
  const parentId =
    typeof input.parentId === "string" && input.parentId.trim()
      ? input.parentId.trim()
      : null;
  return { content, parentId, attachmentIds };
}

export async function listThreads(keyword: string): Promise<ThreadRecord[]> {
  const threads = supabaseConfigured()
    ? await sbListThreads(keyword, THREAD_LIST_LIMIT)
    : await devListThreads(keyword, THREAD_LIST_LIMIT);
  return attachMeetups(threads);
}

export async function getThread(id: string): Promise<ThreadRecord | null> {
  const thread = supabaseConfigured()
    ? await sbGetThread(id)
    : await devGetThread(id);
  return thread ? (await attachMeetups([thread]))[0] : null;
}

export async function getAttachment(
  id: string,
): Promise<ForumAttachmentRow | null> {
  return supabaseConfigured()
    ? await sbGetAttachment(id)
    : await devGetAttachment(id);
}

/** 云端游客删除前收集图片；本地模式的清理在 devDeleteGuestUser 内部完成。 */
export async function collectGuestAttachmentRefs(
  userId: string,
): Promise<AttachmentStorageRef[]> {
  return supabaseConfigured()
    ? await sbCollectGuestAttachmentRefs(userId)
    : [];
}

export async function createThread(
  authorId: string,
  authorName: string,
  input: Partial<NewThreadInput>,
  meta: ContentMeta,
): Promise<ThreadRecord> {
  const clean = normalizeThreadInput(input);
  const thread = supabaseConfigured()
    ? await sbCreateThread(
        authorId,
        authorName,
        clean.title,
        clean.content,
        meta,
        clean.attachmentIds,
        clean.meetup,
      )
    : await devCreateThread(
        authorId,
        authorName,
        clean.title,
        clean.content,
        meta,
        clean.attachmentIds,
        clean.meetup,
      );
  return (await attachMeetups([thread]))[0];
}

export async function updateThread(
  id: string,
  ownerId: string,
  input: Partial<ThreadEditInput>,
): Promise<ThreadRecord> {
  const clean = normalizeThreadEdit(input);
  const thread = supabaseConfigured()
    ? await sbUpdateThread(id, ownerId, clean)
    : await devUpdateThread(id, ownerId, clean);
  return (await attachMeetups([thread]))[0];
}

export const MY_THREAD_LIMIT = 100;

export async function listMyThreads(
  authorId: string,
): Promise<ThreadRecord[]> {
  const threads = supabaseConfigured()
    ? await sbListMyThreads(authorId, MY_THREAD_LIMIT)
    : await devListMyThreads(authorId, MY_THREAD_LIMIT);
  return attachMeetups(threads);
}

export async function deleteThread(
  id: string,
  ownerId: string,
  isAdmin = false,
): Promise<void> {
  // 必须先拿到完整的附件引用。收集失败时宁可让本次删除失败、稍后重试，
  // 也不能继续删数据库记录，否则这些图片会永久成为没有引用的孤儿文件。
  const refs = supabaseConfigured()
    ? await sbCollectThreadAttachmentRefs(id)
    : await devCollectThreadAttachmentRefs(id);
  if (supabaseConfigured()) {
    await sbDeleteThread(id, ownerId, isAdmin);
  } else {
    await devDeleteThread(id, ownerId, isAdmin);
  }
  await removeImageObjects(refs);
}

export async function toggleThreadLike(
  id: string,
  userId: string,
): Promise<ThreadRecord> {
  return supabaseConfigured()
    ? await sbToggleThreadLike(id, userId)
    : await devToggleThreadLike(id, userId);
}

export async function listComments(threadId: string): Promise<CommentRecord[]> {
  return supabaseConfigured()
    ? await sbListComments(threadId)
    : await devListComments(threadId);
}

export async function listCommentsPage(
  threadId: string,
  requestedPage: number,
  sort: CommentSort = "oldest",
): Promise<{
  comments: CommentRecord[];
  total: number;
  totalRoots: number;
  page: number;
  totalPages: number;
}> {
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
    ? requestedPage
    : 1;
  return supabaseConfigured()
    ? sbListCommentsPage(threadId, page, COMMENT_PAGE_SIZE, sort)
    : devListCommentsPage(threadId, page, COMMENT_PAGE_SIZE, sort);
}

export async function createComment(
  threadId: string,
  authorId: string,
  authorName: string,
  input: Partial<NewCommentInput>,
  meta: ContentMeta,
): Promise<CommentRecord> {
  const clean = normalizeCommentInput(input);
  assertCleanContent(clean.content);
  const payload = {
    threadId,
    authorId,
    authorName,
    content: clean.content,
    parentId: clean.parentId,
    attachmentIds: clean.attachmentIds,
    meta,
  };
  return supabaseConfigured()
    ? await sbCreateComment(payload)
    : await devCreateComment(payload);
}

export async function updateComment(
  id: string,
  ownerId: string,
  input: Partial<CommentEditInput>,
): Promise<CommentRecord> {
  const clean = normalizeCommentEdit(input);
  assertCleanContent(clean.content);
  return supabaseConfigured()
    ? await sbUpdateComment(id, ownerId, clean)
    : await devUpdateComment(id, ownerId, clean);
}

export async function deleteComment(
  id: string,
  ownerId: string,
  isAdmin = false,
): Promise<void> {
  // 同 deleteThread：附件引用收集失败就中止删除，避免留下孤儿图片。
  const refs = supabaseConfigured()
    ? await sbCollectCommentAttachmentRefs(id)
    : await devCollectCommentAttachmentRefs(id);
  if (supabaseConfigured()) {
    await sbDeleteComment(id, ownerId, isAdmin);
  } else {
    await devDeleteComment(id, ownerId, isAdmin);
  }
  await removeImageObjects(refs);
}

/** 评论点赞：切换当前用户的赞，返回更新后的评论（含 likedBy 供前端回显）。 */
export async function toggleCommentLike(
  threadId: string,
  commentId: string,
  userId: string,
): Promise<CommentRecord> {
  // 先确认评论确实属于该帖子，避免跨帖调用点赞接口。
  const comments = await listComments(threadId);
  if (!comments.some((comment) => comment.id === commentId)) {
    throw new AppError("NOT_FOUND", "评论不存在");
  }
  return supabaseConfigured()
    ? await sbToggleCommentLike(commentId, userId)
    : await devToggleCommentLike(commentId, userId);
}

export function normalizeReportInput(input: {
  reason?: unknown;
  detail?: unknown;
}): { reason: CommentReportReason; detail: string } {
  const reason = typeof input.reason === "string" ? input.reason : "";
  if (!COMMENT_REPORT_REASONS.includes(reason as CommentReportReason)) {
    throw new AppError("BAD_REQUEST", "请选择举报理由");
  }
  const detail = typeof input.detail === "string" ? input.detail.trim() : "";
  if (Array.from(detail).length > 200) {
    throw new AppError("BAD_REQUEST", "补充说明最多 200 字");
  }
  return { reason: reason as CommentReportReason, detail };
}

export async function createCommentReport(
  threadId: string,
  commentId: string,
  reporterId: string,
  reporterName: string,
  input: { reason?: unknown; detail?: unknown },
): Promise<void> {
  const clean = normalizeReportInput(input);
  const comments = await listComments(threadId);
  if (!comments.some((comment) => comment.id === commentId)) {
    throw new AppError("NOT_FOUND", "评论不存在");
  }
  const payload = {
    commentId,
    threadId,
    reporterId,
    reporterName,
    ...clean,
  };
  return supabaseConfigured()
    ? sbCreateCommentReport(payload)
    : devCreateCommentReport(payload);
}

export async function listCommentReports(
  status: CommentReportStatus | "all" = "all",
): Promise<CommentReportRecord[]> {
  return supabaseConfigured()
    ? sbListCommentReports(status)
    : devListCommentReports(status);
}

export async function handleCommentReport(
  id: string,
  handlerId: string,
  status: Extract<CommentReportStatus, "resolved" | "dismissed">,
): Promise<void> {
  if (status !== "resolved" && status !== "dismissed") {
    throw new AppError("BAD_REQUEST", "处理结果不正确");
  }
  return supabaseConfigured()
    ? sbHandleCommentReport(id, handlerId, status)
    : devHandleCommentReport(id, handlerId, status);
}
