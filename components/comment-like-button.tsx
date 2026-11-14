"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { IconHeart } from "@/components/icons";
import type { CommentRecord } from "@/lib/types";

export function CommentLikeButton({
  threadId,
  comment,
  currentUserId,
}: {
  threadId: string;
  comment: CommentRecord;
  currentUserId: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [liked, setLiked] = useState(
    currentUserId ? comment.likedBy.includes(currentUserId) : false,
  );
  const [count, setCount] = useState(comment.likeCount);

  // router.refresh() 后会拿到服务端的最新数据，同步回本地状态。
  useEffect(() => {
    setCount(comment.likeCount);
    setLiked(currentUserId ? comment.likedBy.includes(currentUserId) : false);
  }, [comment.likeCount, comment.likedBy, currentUserId]);

  const toggle = async () => {
    if (pending) return;
    if (!currentUserId) {
      window.alert("登录后才能点赞");
      return;
    }
    setPending(true);
    // 乐观更新：点击立刻有反馈，失败再回滚。
    const previous = { liked, count };
    setLiked(!liked);
    setCount(Math.max(0, count + (liked ? -1 : 1)));
    try {
      const response = await fetch(
        `/api/forum/threads/${threadId}/comments/${comment.id}/like`,
        { method: "POST" },
      );
      const data = (await response.json().catch(() => ({}))) as {
        comment?: CommentRecord;
        error?: string;
      };
      if (!response.ok || !data.comment) {
        throw new Error(data.error || "操作失败");
      }
      setCount(data.comment.likeCount);
      setLiked(data.comment.likedBy.includes(currentUserId));
      router.refresh();
    } catch (error) {
      setLiked(previous.liked);
      setCount(previous.count);
      window.alert(error instanceof Error ? error.message : "操作失败");
    } finally {
      setPending(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={pending}
      aria-pressed={liked}
      aria-label={liked ? "取消点赞" : "点赞"}
      className={`inline-flex items-center gap-1 transition ${
        liked ? "text-flame" : "text-fog hover:text-flame"
      }`}
    >
      <IconHeart className={`h-3.5 w-3.5 ${liked ? "fill-flame" : ""}`} />
      {count > 0 ? count : "赞"}
    </button>
  );
}
