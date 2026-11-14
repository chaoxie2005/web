"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { IconHeart } from "@/components/icons";
import type { ThreadRecord } from "@/lib/types";

export function ThreadLikeButton({
  thread,
  currentUserId,
  className = "btn btn-ghost btn-sm",
}: {
  thread: ThreadRecord;
  currentUserId: string | null;
  className?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [liked, setLiked] = useState(
    currentUserId ? thread.likedBy.includes(currentUserId) : false,
  );
  const [likeCount, setLikeCount] = useState(thread.likeCount);

  const toggle = async () => {
    if (pending) return;
    setPending(true);
    try {
      const response = await fetch(`/api/forum/threads/${thread.id}/like`, {
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as {
        thread?: ThreadRecord;
        error?: string;
      };
      if (!response.ok || !data.thread) {
        throw new Error(data.error || "操作失败");
      }
      setLikeCount(data.thread.likeCount);
      if (currentUserId) {
        setLiked(data.thread.likedBy.includes(currentUserId));
      }
      router.refresh();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "操作失败");
    } finally {
      setPending(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={liked}
      className={className}
    >
      <IconHeart
        className={`h-4 w-4 ${liked ? "fill-flame text-flame" : ""}`}
      />
      {likeCount > 0 ? likeCount : "赞"}
    </button>
  );
}
