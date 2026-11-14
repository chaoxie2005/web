"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatRelative } from "@/lib/scoring";
import type { ThreadRecord } from "@/lib/types";

export function AdminThreadList({ threads }: { threads: ThreadRecord[] }) {
  const router = useRouter();
  const [removing, setRemoving] = useState<string | null>(null);

  const remove = async (thread: ThreadRecord) => {
    if (removing) return;
    if (
      !window.confirm(
        `以管理员身份删除「${thread.title}」？帖子和评论都会删除，无法恢复。`,
      )
    ) {
      return;
    }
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

  if (threads.length === 0) {
    return (
      <div className="panel px-6 py-12 text-center text-xs text-fog">
        目前没有帖子。
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {threads.map((thread) => (
        <article
          key={thread.id}
          className="panel flex flex-wrap items-center justify-between gap-3 p-4"
        >
          <div className="min-w-0">
            <Link
              href={`/forum/${thread.id}`}
              className="truncate text-sm font-bold transition hover:text-volt"
            >
              {thread.title}
            </Link>
            <p className="mt-1 text-[11px] text-fog">
              {thread.authorName} · {formatRelative(thread.createdAt)} ·{" "}
              {thread.replyCount} 评论 · {thread.likeCount} 赞
              {thread.attachments.length > 0
                ? ` · ${thread.attachments.length} 张图`
                : ""}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={`/forum/${thread.id}?from=admin`}
              className="btn btn-ghost btn-sm"
            >
              查看详情
            </Link>
            <button
              type="button"
              onClick={() => void remove(thread)}
              disabled={removing === thread.id}
              className="btn btn-danger btn-sm"
            >
              {removing === thread.id ? "删除中…" : "删除帖子"}
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
