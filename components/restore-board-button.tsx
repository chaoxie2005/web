"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function RestoreBoardButton({
  id,
  className = "btn btn-primary btn-sm",
  label = "恢复记分牌",
}: {
  id: string;
  className?: string;
  label?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const restore = async () => {
    if (pending) return;
    setPending(true);
    try {
      const response = await fetch(`/api/boards/${id}/restore`, {
        method: "POST",
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(data.error || "恢复失败");
      }
      router.refresh();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "恢复失败");
    } finally {
      setPending(false);
    }
  };

  return (
    <button type="button" onClick={restore} disabled={pending} className={className}>
      {pending ? "恢复中…" : label}
    </button>
  );
}
