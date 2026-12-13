"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

import type { BoardSnapshot } from "@/lib/types";

/** 轮询记分牌：大屏 1s、控制台 2.5s，够用且不折腾 WebSocket */
export function useBoardPoll(initial: BoardSnapshot, intervalMs: number) {
  const [board, setBoardState] = useState(initial);
  const current = useRef(board);
  const paused = useRef(false);
  /**
   * 本地写入次数。乐观更新、服务端回包、保存设置都会 +1。
   * 轮询请求发出时记录当时的值，返回时若已变化，说明期间本地改过画面，
   * 这份响应就是过期的，必须丢弃，否则会把比分拉回旧值。
   */
  const revision = useRef(0);

  useEffect(() => {
    current.current = board;
  }, [board]);

  /** 暴露给调用方的 setBoard：统一走包装，保证本地更新都能作废旧轮询。 */
  const setBoard: Dispatch<SetStateAction<BoardSnapshot>> = useCallback(
    (next) => {
      revision.current += 1;
      setBoardState(next);
    },
    [],
  );

  const pause = useCallback(() => {
    paused.current = true;
  }, []);

  const resume = useCallback(() => {
    paused.current = false;
  }, []);

  useEffect(() => {
    let alive = true;

    const timestamp = (iso: string) => {
      const value = Date.parse(iso);
      return Number.isFinite(value) ? value : 0;
    };

    let pending = false;
    let retryAt = 0;
    let failures = 0;
    const tick = async () => {
      if (!alive || paused.current || pending || document.hidden || Date.now() < retryAt) return;
      pending = true;
      const startedAtRevision = revision.current;
      try {
        const response = await fetch(`/api/boards/${initial.id}`, {
          cache: "no-store", signal: AbortSignal.timeout?.(10000),
        });
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()) as { board?: BoardSnapshot };
        failures = 0;
        // 暂停中、卸载后，或请求期间本地已经更新过画面：丢弃这份过期响应。
        if (!alive || paused.current || !data.board) return;
        if (startedAtRevision !== revision.current) return;
        // 只接受不早于当前画面的版本，避免乱序的慢响应把比分回退。
        if (
          timestamp(data.board.updatedAt) <
          timestamp(current.current.updatedAt)
        ) {
          return;
        }
        if (data.board.updatedAt !== current.current.updatedAt) {
          // 轮询自身不递增 revision，否则会误伤同一轮里较新的其它响应。
          setBoardState(data.board);
        }
      } catch {
        retryAt = Date.now() + Math.min(15000, intervalMs * 2 ** Math.min(++failures, 4));
      } finally {
        pending = false;
      }
    };

    const timer = window.setInterval(tick, intervalMs);
    const onVisible = () => {
      retryAt = 0;
      if (!document.hidden) void tick();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [initial.id, intervalMs]);

  return { board, setBoard, pause, resume };
}
