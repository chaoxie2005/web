import Link from "next/link";
import { notFound } from "next/navigation";

import { CommentSection } from "@/components/comment-section";
import { ForumImages } from "@/components/forum-images";
import { ThreadLikeButton } from "@/components/thread-like-button";
import { IconArrowLeft } from "@/components/icons";
import { Pagination } from "@/components/pagination";
import { MeetupDetails } from "@/components/meetup-details";
import { getSessionUser } from "@/lib/auth";
import { COMMENT_PAGE_SIZE, getThread, listCommentsPage } from "@/lib/forum";
import { hasMeetupSignup } from "@/lib/meetups";
import { formatCreatedAt } from "@/lib/scoring";
import { normalizeCommentSort } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "帖子" };

export default async function ThreadDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const requestedPage = typeof query.page === "string" ? Number(query.page) : 1;
  const sort = normalizeCommentSort(
    typeof query.sort === "string" ? query.sort : null,
  );
  const thread = await getThread(id);
  if (!thread) notFound();

  const [user, commentPage] = await Promise.all([
    getSessionUser(),
    listCommentsPage(id, requestedPage, sort),
  ]);
  const joined = thread.meetup && user
    ? await hasMeetupSignup(id, user.id)
    : false;
  // 从管理后台点进来时，返回按钮指回后台。
  const fromAdmin = query.from === "admin" && Boolean(user?.isAdmin);
  const pageQuery: Record<string, string> = {};
  if (fromAdmin) pageQuery.from = "admin";
  if (sort !== "oldest") pageQuery.sort = sort;

  return (
    <div className="shell max-w-3xl py-8 sm:py-10">
      <Link
        href={fromAdmin ? "/admin" : "/forum"}
        className="inline-flex items-center gap-1.5 text-xs text-fog transition hover:text-chalk"
      >
        <IconArrowLeft className="h-3.5 w-3.5" />
        {fromAdmin ? "返回管理后台" : "返回论坛"}
      </Link>

      <article className="panel mt-4 p-6 sm:p-8">
        <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
          {thread.title}
        </h1>
        {thread.meetup && <span className="mt-2 inline-block rounded-full bg-volt/15 px-3 py-1 text-xs font-bold text-volt">约球帖</span>}
        <p className="mt-2 text-xs text-fog">
          {thread.authorName} · {formatCreatedAt(thread.createdAt)}
          {thread.ipLocation ? ` · IP属地：${thread.ipLocation}` : ""}
        </p>
        {thread.content && (
          <div className="mt-5 whitespace-pre-wrap break-words text-sm leading-relaxed text-chalk/90">
            {thread.content}
          </div>
        )}
        {thread.meetup && (
          <MeetupDetails threadId={id} authorId={thread.authorId}
            currentUserId={user?.id ?? null} isGuest={user?.isGuest ?? false}
            initialMeetup={thread.meetup} initialJoined={joined} />
        )}
        <ForumImages attachments={thread.attachments} className="mt-4" />
        <div className="mt-6 flex items-center gap-2 border-t border-line/60 pt-4">
          <ThreadLikeButton
            thread={thread}
            currentUserId={user?.id ?? null}
          />
          <span className="text-[11px] text-fog/60">
            {commentPage.total} 条评论
          </span>
        </div>
      </article>

      <CommentSection
        threadId={id}
        comments={commentPage.comments}
        totalComments={commentPage.total}
        totalRoots={commentPage.totalRoots}
        currentPage={commentPage.page}
        pageSize={COMMENT_PAGE_SIZE}
        fromAdmin={fromAdmin}
        currentUserId={user?.id ?? null}
        isAdmin={user?.isAdmin ?? false}
        threadAuthorId={thread.authorId}
        sort={sort}
      />
      <Pagination
        basePath={`/forum/${id}`}
        page={commentPage.page}
        totalPages={commentPage.totalPages}
        label="评论"
        query={pageQuery}
        anchor="comments"
      />
    </div>
  );
}
