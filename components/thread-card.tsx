"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { IconChevronRight, IconForum } from "@/components/icons";
import { ThreadLikeButton } from "@/components/thread-like-button";
import { meetupStatus } from "@/lib/meetup-status";
import { formatRelative } from "@/lib/scoring";
import type { ThreadRecord } from "@/lib/types";

export function ThreadCard({
  thread,
  currentUserId,
  isAdmin = false,
}: {
  thread: ThreadRecord;
  currentUserId: string | null;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const [removing, setRemoving] = useState(false);

  const remove = async () => {
    if (removing) return;
    if (!window.confirm("删除后无法恢复，确定删除这个帖子吗？")) return;
    setRemoving(true);
    try {
      const response = await fetch(`/api/forum/threads/${thread.id}`, {
        method: "DELETE",
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || "删除失败");
      }
      router.refresh();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "删除失败");
      setRemoving(false);
    }
  };

  return (
    <article className="panel flex flex-col p-5 transition-transform transition-colors duration-200 motion-safe:hover:-translate-y-0.5 hover:border-volt/35 motion-reduce:transform-none">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={`/forum/${thread.id}`}
            className="truncate text-sm font-bold transition hover:text-volt focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-2 active:opacity-80"
          >
            {thread.title}
          </Link>
          {thread.meetup && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
              <span className="rounded bg-volt/15 px-2 py-0.5 text-volt border border-volt/20">
                约球 · {meetupStatus(thread.meetup)}
              </span>
              <span className="text-chalk">{thread.meetup.venue}</span>
              <span className="text-fog">
                (已参加 {thread.meetup.joinedCount}/{thread.meetup.spotsTotal} 人)
              </span>
            </div>
          )}
          <p className="mt-1 text-[11px] text-fog">
            <span>{thread.authorName}</span>
            <span className="mx-1.5 text-line">/</span>
            <span>{formatRelative(thread.createdAt)}</span>
            {thread.ipLocation && (
              <>
                <span className="mx-1.5 text-line">/</span>
                <span>IP属地 {thread.ipLocation}</span>
              </>
            )}
          </p>
        </div>
        <Link
          href={`/forum/${thread.id}`}
          className="shrink-0 text-fog transition hover:text-chalk focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-2 active:opacity-80"
          aria-label="查看帖子"
        >
          <IconChevronRight className="h-4 w-4" />
        </Link>
      </div>

      {thread.content && (
        <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-fog">
          {thread.content}
        </p>
      )}

      {thread.attachments.length > 0 && (
        <div className="mt-3 flex gap-1.5">
          {thread.attachments.slice(0, 3).map((attachment, index) => (
            <span
              key={attachment.id}
              className="relative h-16 w-16 overflow-hidden rounded-lg border border-line/60 bg-court-950/60"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={attachment.thumbUrl}
                alt=""
                loading={index === 0 ? "eager" : "lazy"}
                fetchPriority={index === 0 ? "high" : "auto"}
                className="h-full w-full object-cover"
              />
            </span>
          ))}
          {thread.attachments.length > 3 && (
            <span className="grid h-16 w-16 place-items-center rounded-lg border border-line/60 bg-court-950/60 text-[11px] text-fog">
              +{thread.attachments.length - 3}
            </span>
          )}
        </div>
      )}

      <div className="mt-4 flex items-center justify-between border-t border-line/60 pt-3">
        <div className="flex items-center gap-3 text-[11px] text-fog/70">
          <span className="inline-flex items-center gap-1">
            <IconForum className="h-3.5 w-3.5" />
            {thread.replyCount} 评论
          </span>
          <ThreadLikeButton
            thread={thread}
            currentUserId={currentUserId}
            className="btn btn-ghost btn-sm"
          />
        </div>
        {(currentUserId === thread.authorId || isAdmin) && (
          <button
            type="button"
            onClick={() => void remove()}
            disabled={removing}
            className="text-[11px] text-flame/70 transition hover:text-flame focus-visible:outline-2 focus-visible:outline-flame focus-visible:outline-offset-2 active:opacity-80 disabled:opacity-45"
          >
            {removing ? "删除中…" : isAdmin && currentUserId !== thread.authorId ? "删除（管理员）" : "删除"}
          </button>
        )}
      </div>
      {thread.meetup && (
        <Link href={`/forum/${thread.id}`} className="btn btn-ghost mt-3 min-h-11 w-full sm:w-auto sm:self-start">
          {meetupStatus(thread.meetup) === "招募中" ? "查看并报名" : "查看约球详情"}
        </Link>
      )}
    </article>
  );
}
