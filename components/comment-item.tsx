"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { CommentLikeButton } from "@/components/comment-like-button";
import { ForumImages } from "@/components/forum-images";
import { ImageUploader } from "@/components/image-uploader";
import { FORUM_MAX_COMMENT, formatRelative } from "@/lib/scoring";
import {
  COMMENT_REPORT_LABELS,
  COMMENT_REPORT_REASONS,
  type CommentReportReason,
  type CommentRecord,
  type ForumAttachment,
} from "@/lib/types";

const LONG_TEXT = 220;

export function CommentItem({
  threadId,
  comment,
  isReply,
  floor,
  threadAuthorId,
  currentUserId,
  isAdmin = false,
  onReply,
}: {
  threadId: string;
  comment: CommentRecord;
  isReply: boolean;
  /** 主楼楼层号；非「按楼层」排序时为 null。 */
  floor: number | null;
  threadAuthorId: string;
  currentUserId: string | null;
  isAdmin?: boolean;
  onReply: (comment: CommentRecord) => void;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState(comment.content);
  const [editAttachments, setEditAttachments] = useState<ForumAttachment[]>(
    comment.attachments,
  );
  const [editUploading, setEditUploading] = useState(false);
  const [editPending, setEditPending] = useState(false);
  const [editError, setEditError] = useState<string>();
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<CommentReportReason>("spam");
  const [detail, setDetail] = useState("");
  const [reportPending, setReportPending] = useState(false);
  const [reportError, setReportError] = useState<string>();
  const [reported, setReported] = useState(false);
  const [removing, setRemoving] = useState(false);

  const isOwner = currentUserId === comment.authorId;
  const isThreadAuthor = comment.authorId === threadAuthorId;
  const chars = Array.from(comment.content);
  const isLong = chars.length > LONG_TEXT;
  const shownContent =
    isLong && !expanded ? `${chars.slice(0, LONG_TEXT).join("")}…` : comment.content;
  const editLength = Array.from(editContent.trim()).length;

  const startEdit = () => {
    setEditContent(comment.content);
    setEditAttachments(comment.attachments);
    setEditError(undefined);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setEditContent(comment.content);
    setEditAttachments(comment.attachments);
    setEditError(undefined);
  };

  const submitEdit = async () => {
    if (editPending) return;
    setEditPending(true);
    setEditError(undefined);
    const existingIds = comment.attachments.map((item) => item.id);
    const keepAttachmentIds = editAttachments
      .filter((item) => existingIds.includes(item.id))
      .map((item) => item.id);
    const attachmentIds = editAttachments
      .filter((item) => !existingIds.includes(item.id))
      .map((item) => item.id);
    try {
      const response = await fetch(
        `/api/forum/threads/${threadId}/comments`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            commentId: comment.id,
            content: editContent,
            keepAttachmentIds,
            attachmentIds,
          }),
        },
      );
      const data = (await response.json().catch(() => ({}))) as {
        comment?: CommentRecord;
        error?: string;
      };
      if (!response.ok || !data.comment) {
        throw new Error(data.error || "保存失败");
      }
      setEditing(false);
      router.refresh();
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "保存失败");
    } finally {
      setEditPending(false);
    }
  };

  const remove = async () => {
    if (removing) return;
    if (!window.confirm("确定删除这条评论吗？楼中楼回复会一起删除。")) return;
    setRemoving(true);
    try {
      const response = await fetch(
        `/api/forum/threads/${threadId}/comments?commentId=${encodeURIComponent(comment.id)}`,
        { method: "DELETE" },
      );
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) throw new Error(data.error || "删除失败");
      router.refresh();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "删除失败");
      setRemoving(false);
    }
  };

  const submitReport = async () => {
    if (reportPending) return;
    setReportPending(true);
    setReportError(undefined);
    try {
      const response = await fetch(
        `/api/forum/threads/${threadId}/comments/${comment.id}/report`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason, detail }),
        },
      );
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) throw new Error(data.error || "举报失败");
      setReported(true);
      setReporting(false);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : "举报失败");
    } finally {
      setReportPending(false);
    }
  };

  return (
    <div
      id={`comment-${comment.id}`}
      className={isReply ? "border-l-2 border-line/60 pl-3 sm:pl-4" : ""}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[11px]">
        {floor !== null && (
          <span className="font-mono text-fog/50">#{floor}</span>
        )}
        <span className="font-semibold text-chalk">{comment.authorName}</span>
        {isThreadAuthor && (
          <span className="rounded bg-volt/15 px-1.5 py-0.5 text-[10px] font-bold text-volt">
            楼主
          </span>
        )}
        <span className="text-fog/50">{formatRelative(comment.createdAt)}</span>
        {comment.ipLocation && (
          <span className="text-fog/50">IP属地：{comment.ipLocation}</span>
        )}
        {comment.editedAt && (
          <span className="text-fog/50" title="这条评论被编辑过">
            已编辑
          </span>
        )}
      </div>

      {comment.replyToAuthorName && (
        <a
          href={`#comment-${comment.replyToId ?? comment.parentId ?? ""}`}
          className="mt-1 inline-block text-[11px] font-medium text-volt/90 transition hover:text-volt"
        >
          回复 @{comment.replyToAuthorName}
        </a>
      )}

      {editing ? (
        <div className="mt-2 space-y-3">
          <textarea
            className="field min-h-20 resize-y"
            rows={3}
            value={editContent}
            maxLength={FORUM_MAX_COMMENT}
            disabled={editPending}
            placeholder="修改评论内容…"
            onChange={(event) => setEditContent(event.target.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                void submitEdit();
              }
            }}
          />
          <ImageUploader
            attachments={editAttachments}
            onChange={setEditAttachments}
            onBusyChange={setEditUploading}
            disabled={editPending}
          />
          {editError && (
            <p className="rounded-xl border border-flame/30 bg-flame/10 px-3 py-2 text-xs text-flame">
              {editError}
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-fog/50">
              {editLength} / {FORUM_MAX_COMMENT} 字
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cancelEdit}
                disabled={editPending}
                className="btn btn-ghost btn-sm"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void submitEdit()}
                disabled={
                  editPending ||
                  editUploading ||
                  (editLength === 0 && editAttachments.length === 0)
                }
                className="btn btn-primary btn-sm"
              >
                {editPending ? "保存中…" : "保存"}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {comment.content && (
            <div className="mt-1">
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-chalk/90">
                {shownContent}
              </p>
              {isLong && (
                <button
                  type="button"
                  onClick={() => setExpanded(!expanded)}
                  className="mt-1 text-[11px] text-volt transition hover:underline"
                >
                  {expanded ? "收起" : "展开全文"}
                </button>
              )}
            </div>
          )}
          <ForumImages
            attachments={comment.attachments}
            className="mt-2 max-w-md"
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px]">
            <CommentLikeButton
              threadId={threadId}
              comment={comment}
              currentUserId={currentUserId}
            />
            <button
              type="button"
              onClick={() => onReply(comment)}
              className="text-fog transition hover:text-volt"
            >
              回复
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={startEdit}
                className="text-fog transition hover:text-volt"
              >
                编辑
              </button>
            )}
            {(isOwner || isAdmin) && (
              <button
                type="button"
                onClick={() => void remove()}
                disabled={removing}
                className="text-flame/70 transition hover:text-flame disabled:opacity-50"
              >
                {isAdmin && !isOwner ? "删除（管理员）" : "删除"}
              </button>
            )}
            {currentUserId && !isOwner && (
              <button
                type="button"
                onClick={() => {
                  setReporting(!reporting);
                  setReported(false);
                  setReportError(undefined);
                }}
                className="text-fog/70 transition hover:text-flame"
              >
                {reported ? "已举报" : "举报"}
              </button>
            )}
          </div>

          {reporting && (
            <div className="mt-2 space-y-2 rounded-xl border border-line/70 bg-court-950/40 p-3">
              <p className="text-[11px] font-semibold text-chalk">举报这条评论</p>
              <div className="flex flex-wrap gap-2">
                {COMMENT_REPORT_REASONS.map((item) => (
                  <label
                    key={item}
                    className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] transition ${
                      reason === item
                        ? "border-volt/60 bg-volt/10 text-volt"
                        : "border-line/70 text-fog hover:text-chalk"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`report-${comment.id}`}
                      value={item}
                      checked={reason === item}
                      onChange={() => setReason(item)}
                      className="sr-only"
                    />
                    {COMMENT_REPORT_LABELS[item]}
                  </label>
                ))}
              </div>
              <textarea
                className="field min-h-16 resize-y"
                rows={2}
                maxLength={200}
                value={detail}
                placeholder="补充说明（可选，最多 200 字）"
                onChange={(event) => setDetail(event.target.value)}
              />
              {reportError && (
                <p className="text-[11px] text-flame">{reportError}</p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReporting(false)}
                  className="btn btn-ghost btn-sm"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => void submitReport()}
                  disabled={reportPending}
                  className="btn btn-primary btn-sm"
                >
                  {reportPending ? "提交中…" : "提交举报"}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
