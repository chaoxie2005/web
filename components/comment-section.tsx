"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { CommentItem } from "@/components/comment-item";
import { ImageUploader } from "@/components/image-uploader";
import { FORUM_MAX_COMMENT } from "@/lib/scoring";
import type {
  CommentRecord,
  CommentSort,
  ForumAttachment,
} from "@/lib/types";

const SORT_OPTIONS: Array<{ value: CommentSort; label: string }> = [
  { value: "oldest", label: "按楼层" },
  { value: "newest", label: "最新" },
  { value: "hot", label: "最热" },
];

/** 单个主楼默认展示的子楼数量，过多时折叠。 */
const REPLIES_PREVIEW = 3;

function threadHref(
  threadId: string,
  fromAdmin: boolean,
  sort: CommentSort,
  page?: number,
): string {
  const params = new URLSearchParams();
  if (fromAdmin) params.set("from", "admin");
  if (sort !== "oldest") params.set("sort", sort);
  if (page && page > 1) params.set("page", String(page));
  const search = params.toString();
  return `/forum/${threadId}${search ? `?${search}` : ""}#comments`;
}

export function CommentSection({
  threadId,
  comments,
  totalComments,
  totalRoots,
  currentPage,
  pageSize,
  fromAdmin,
  currentUserId,
  isAdmin = false,
  threadAuthorId,
  sort = "oldest",
}: {
  threadId: string;
  comments: CommentRecord[];
  totalComments: number;
  totalRoots: number;
  currentPage: number;
  pageSize: number;
  fromAdmin: boolean;
  currentUserId: string | null;
  isAdmin?: boolean;
  threadAuthorId: string;
  sort?: CommentSort;
}) {
  const router = useRouter();
  const [replyTo, setReplyTo] = useState<CommentRecord | null>(null);
  const [content, setContent] = useState("");
  const [attachments, setAttachments] = useState<ForumAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [expandedRoots, setExpandedRoots] = useState<string[]>([]);
  const contentLength = Array.from(content.trim()).length;

  const topLevel = comments.filter((comment) => !comment.parentId);
  const childrenOf = (id: string) =>
    comments.filter((comment) => comment.parentId === id);

  const startReply = (comment: CommentRecord) => {
    setReplyTo(comment);
    setContent("");
    setError(undefined);
    document.getElementById("comment-composer")?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  };

  const cancelReply = () => {
    setReplyTo(null);
    setContent("");
    setError(undefined);
  };

  const submit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      const response = await fetch(`/api/forum/threads/${threadId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          parentId: replyTo?.id ?? null,
          attachmentIds: attachments.map((item) => item.id),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        comment?: CommentRecord;
        error?: string;
      };
      if (!response.ok || !data.comment) {
        throw new Error(data.error || "评论失败");
      }
      setContent("");
      setAttachments([]);
      setReplyTo(null);
      setPending(false);
      setError(undefined);
      if (replyTo || sort !== "oldest") {
        // 回复与「最新/最热」排序都落在当前可见范围内；回到第一页即可。
        if (currentPage > 1) {
          router.push(threadHref(threadId, fromAdmin, sort));
        } else {
          router.refresh();
        }
      } else {
        const targetPage = Math.ceil((totalRoots + 1) / pageSize);
        if (targetPage === currentPage) {
          router.refresh();
        } else {
          router.push(threadHref(threadId, fromAdmin, sort, targetPage));
        }
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "评论失败");
      setPending(false);
    }
  };

  const toggleReplies = (id: string) => {
    setExpandedRoots((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  };

  const renderComment = (comment: CommentRecord, isReply: boolean, floor: number | null) => (
    <CommentItem
      key={comment.id}
      threadId={threadId}
      comment={comment}
      isReply={isReply}
      floor={floor}
      threadAuthorId={threadAuthorId}
      currentUserId={currentUserId}
      isAdmin={isAdmin}
      onReply={startReply}
    />
  );

  return (
    <section id="comments" className="mt-6 scroll-mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-chalk">
          评论
          {totalComments > 0 && (
            <span className="ml-1.5 text-xs font-normal text-fog/70">
              {totalComments}
            </span>
          )}
        </h2>
        <div
          className="flex items-center gap-1 rounded-xl border border-line/70 bg-court-950/40 p-1"
          role="group"
          aria-label="评论排序"
        >
          {SORT_OPTIONS.map((option) => (
            <Link
              key={option.value}
              href={threadHref(threadId, fromAdmin, option.value)}
              aria-current={sort === option.value ? "true" : undefined}
              className={`rounded-lg px-2.5 py-1 text-[11px] transition ${
                sort === option.value
                  ? "bg-volt/15 font-semibold text-volt"
                  : "text-fog hover:text-chalk"
              }`}
            >
              {option.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="mt-4 space-y-5">
        {topLevel.map((comment, index) => {
          const replies = childrenOf(comment.id);
          const expanded = expandedRoots.includes(comment.id);
          const visibleReplies = expanded ? replies : replies.slice(0, REPLIES_PREVIEW);
          const floor =
            sort === "oldest" ? (currentPage - 1) * pageSize + index + 1 : null;
          return (
            <div key={comment.id} className="space-y-4">
              {renderComment(comment, false, floor)}
              {visibleReplies.map((child) => renderComment(child, true, null))}
              {replies.length > REPLIES_PREVIEW && (
                <button
                  type="button"
                  onClick={() => toggleReplies(comment.id)}
                  className="ml-3 text-[11px] text-volt transition hover:underline sm:ml-4"
                >
                  {expanded
                    ? "收起回复"
                    : `展开剩余 ${replies.length - REPLIES_PREVIEW} 条回复`}
                </button>
              )}
            </div>
          );
        })}
        {totalComments === 0 && (
          <p className="text-xs text-fog/60">还没有评论，来抢沙发。</p>
        )}
      </div>

      {currentUserId ? (
        <form onSubmit={submit} className="mt-5 space-y-3" id="comment-composer">
          {replyTo && (
            <div className="flex items-center justify-between rounded-xl border border-line/70 bg-court-950/40 px-3 py-2 text-[11px] text-fog">
              <span className="truncate">
                回复 <span className="font-semibold text-volt">@{replyTo.authorName}</span>
                {replyTo.content && (
                  <span className="ml-2 text-fog/60">
                    {Array.from(replyTo.content).slice(0, 30).join("")}
                    {Array.from(replyTo.content).length > 30 ? "…" : ""}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={cancelReply}
                className="ml-2 shrink-0 text-fog/70 transition hover:text-chalk"
              >
                取消
              </button>
            </div>
          )}
          <textarea
            className="field min-h-24 resize-y"
            rows={3}
            value={content}
            maxLength={FORUM_MAX_COMMENT}
            disabled={pending}
            placeholder={replyTo ? `回复 ${replyTo.authorName}…` : "说点什么…"}
            onChange={(event) => setContent(event.target.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                void submit();
              }
            }}
          />
          <ImageUploader
            attachments={attachments}
            onChange={setAttachments}
            onBusyChange={setUploading}
            disabled={pending}
          />
          <p className="text-[11px] leading-relaxed text-fog/50">
            发布后将展示 IP 属地（省级）；原始 IP 仅用于安全审计，不对外展示。
            Ctrl / ⌘ + Enter 可快速发布。
          </p>
          {error && (
            <p className="rounded-xl border border-flame/30 bg-flame/10 px-3 py-2 text-xs text-flame">
              {error}
            </p>
          )}
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-fog/50">
              {contentLength} / {FORUM_MAX_COMMENT} 字
            </span>
            <button
              type="submit"
              disabled={
                pending ||
                uploading ||
                (contentLength === 0 && attachments.length === 0)
              }
              className="btn btn-primary btn-sm"
            >
              {pending
                ? "发布中…"
                : uploading
                  ? "图片上传中…"
                  : replyTo
                    ? "回复"
                    : "评论"}
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-5 rounded-xl border border-line/70 bg-court-950/40 px-3 py-2.5 text-xs text-fog">
          登录后才能评论。
        </p>
      )}
    </section>
  );
}
