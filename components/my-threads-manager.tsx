"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { IconPlus } from "@/components/icons";
import { ThreadEditorDialog } from "@/components/thread-editor-dialog";
import { formatRelative } from "@/lib/scoring";
import type { ThreadRecord } from "@/lib/types";

export function MyThreadsManager({ threads, isGuest }: { threads: ThreadRecord[]; isGuest: boolean }) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ThreadRecord | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const remove = async (thread: ThreadRecord) => {
    if (removing) return;
    if (!window.confirm("删除后无法恢复，确定删除这个帖子吗？")) return;
    setRemoving(thread.id);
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
    } finally {
      setRemoving(null);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-fog">
          共 {threads.length} 条帖子，可随时编辑或删除。
        </p>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setCreating(true);
          }}
          className="btn btn-primary btn-sm shrink-0"
        >
          <IconPlus className="h-4 w-4" />
          发新帖
        </button>
      </div>

      {threads.length === 0 ? (
        <div className="panel mt-4 flex flex-col items-center gap-2 px-6 py-14 text-center">
          <p className="text-sm font-semibold">还没有发过帖子</p>
          <p className="text-xs text-fog">
            约球、聊装备、复盘比赛，都可以从第一帖开始。
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {threads.map((thread) => (
            <article key={thread.id} className="panel p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    href={`/forum/${thread.id}`}
                    className="truncate text-sm font-bold transition hover:text-volt"
                  >
                    {thread.title}
                  </Link>
                  <p className="mt-1 text-[11px] text-fog">
                    {formatRelative(thread.createdAt)} · {thread.replyCount}{" "}
                    评论 · {thread.likeCount} 赞
                    {thread.attachments.length > 0
                      ? ` · ${thread.attachments.length} 张图`
                      : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setCreating(false);
                      setEditing(thread);
                    }}
                    className="text-fog transition hover:text-volt"
                  >
                    编辑
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(thread)}
                    disabled={removing === thread.id}
                    className="text-flame/70 transition hover:text-flame disabled:opacity-45"
                  >
                    {removing === thread.id ? "删除中…" : "删除"}
                  </button>
                </div>
              </div>

              {thread.content && (
                <p className="mt-2 line-clamp-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-fog">
                  {thread.content}
                </p>
              )}

              {thread.attachments.length > 0 && (
                <div className="mt-2 flex gap-1.5">
                  {thread.attachments.slice(0, 4).map((attachment) => (
                    <span
                      key={attachment.id}
                      className="h-12 w-12 overflow-hidden rounded-lg border border-line/60 bg-court-950/60"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={attachment.thumbUrl}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    </span>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <ThreadEditorDialog open={creating} onClose={() => setCreating(false)} isGuest={isGuest} />
      <ThreadEditorDialog
        open={Boolean(editing)}
        thread={editing}
        onClose={() => setEditing(null)}
        isGuest={isGuest}
      />
    </div>
  );
}
