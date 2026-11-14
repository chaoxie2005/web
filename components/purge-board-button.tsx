"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function PurgeBoardButton({
  id,
  className = "btn btn-danger btn-sm",
  label = "彻底删除",
  boardName,
}: {
  id: string;
  className?: string;
  label?: string;
  boardName?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const purge = async () => {
    if (pending) return;
    const title = boardName ? `「${boardName}」` : "这块记分牌";
    if (
      !window.confirm(
        `彻底删除${title}后无法恢复，所有比赛数据都会永久丢失。确定吗？`,
      )
    ) {
      return;
    }
    setPending(true);
    try {
      const response = await fetch(`/api/boards/${id}/purge`, {
        method: "POST",
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(data.error || "删除失败");
      }
      router.refresh();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "删除失败");
    } finally {
      setPending(false);
    }
  };

  return (
    <button type="button" onClick={purge} disabled={pending} className={className}>
      {pending ? "删除中…" : label}
    </button>
  );
}
