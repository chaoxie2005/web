import { useCallback, useEffect, useRef, useState } from "react";
import type { BoardSnapshot, Side, VisionReview, VisionSession } from "./types";

export function useVisionSession(boardId: string, enabled: boolean) {
  const base = "/api/boards/" + boardId + "/vision";
  const [session, setSession] = useState<VisionSession | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [retry, setRetry] = useState(0);
  const lock = useRef(false);
  const refresh = useCallback(() => setRetry(n => n + 1), []);
  const review = session?.review;
  const active = !!review && review.status !== "decided";

  useEffect(() => {
    if (!enabled || busy) return;
    const controller = new AbortController();
    let pending = false, timer: number;
    async function read() {
      if (document.hidden || pending || lock.current) return;
      pending = true;
      clearTimeout(timer);
      let delay = 6000;
      try {
        const response = await fetch(base + "?view=latest", {
          cache: "no-store", signal: typeof AbortSignal.any === "function" ? AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) : controller.signal,
        });
        const data = await response.json() as { session: VisionSession | null; error?: string };
        if (!response.ok) throw new Error(data.error);
        if (controller.signal.aborted || lock.current) return;
        setSession(data.session);
        setLoaded(true);
        setError("");
        const current = data.session?.review;
        delay = !data.session ? 0 : current && current.status !== "decided" ? 1200 : 6000;
      } catch {
        if (!controller.signal.aborted) setError("机位连接中断，请检查网络并重试。");
      } finally {
        pending = false;
        if (!controller.signal.aborted && delay) timer = window.setTimeout(read, delay);
      }
    }
    void read();
    document.addEventListener("visibilitychange", read);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [base, enabled, busy, retry]);

  async function submit(decision?: Side | "unknown") {
    if (lock.current || !enabled || !session || Boolean(decision) !== active) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(base + "/review", {
        method: decision ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: decision ? JSON.stringify({ reviewId: review?.id, decision }) : undefined,
        signal: AbortSignal.timeout?.(15000),
      });
      const data = await response.json() as { review?: VisionReview; board?: BoardSnapshot; error?: string };
      if (!response.ok) throw new Error(data.error || "操作失败，请刷新后重试");
      if (data.review) setSession({ ...session, review: data.review });
      if (data.board && review && decision) {
        setSession({ ...session, review: { ...review, decision, status: "decided" } });
        return data.board;
      }
    } finally {
      lock.current = false;
      setBusy(false);
      refresh();
    }
  }
  return { base, session, active, busy, loaded, error, submit, refresh };
}
