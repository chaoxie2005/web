import { CameraStatus, isOnline } from "./camera-selector";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { BoardState, BoardSnapshot, Side } from "@/lib/types";
import type { useVisionSession } from "@/lib/use-vision-session";

const ReplayPlayer = dynamic(() => import("./replay-player").then(m => m.ReplayPlayer), {
  loading: () => <p role="status">正在加载播放器…</p>,
});

export function InstantReplay({ vision, state, disabled, onBoard }: {
  vision: ReturnType<typeof useVisionSession>;
  state: BoardState;
  disabled: boolean;
  onBoard: (board: BoardSnapshot) => void;
}) {
  const { session, base, busy, active, submit } = vision;
  const review = session?.review;
  const [notice, setNotice] = useState("");
  const [history, setHistory] = useState(false);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (active && matchMedia("(max-width: 1023px)").matches) {
      panel.current?.scrollIntoView({ block: "start" });
    }
  }, [active]);
  const online = session?.cameras.filter(camera => isOnline(camera)).length ?? 0;
  const perform = async (decision?: Side | "unknown") => {
    if (decision && !window.confirm(decision === "unknown" ? "结束复核，保持当前比分？" :
      "确认给 " + (decision === "A" ? state.playerA : state.playerB) + " 加 1 分？")) return;
    setNotice("");
    setHistory(false);
    try {
      const board = await submit(decision);
      if (board) {
        onBoard(board);
        setNotice(decision === "unknown" ? "复核结束，比分未变" : "已计分，可撤销");
      }
    } catch (cause) {
      setNotice(cause instanceof Error && !["TimeoutError", "TypeError"].includes(cause.name) ? cause.message : "操作未确认，请核对比分后重试。");
    }
  };
  const blocked = disabled || busy;
  const canScore = state.status === "live" && !state.pendingGame;
  return <section ref={panel} className="panel instant-replay" data-reviewing={active || history} aria-label="即时回放">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-bold">即时回放</h2>
      <Link className="text-sm font-semibold text-volt" href={`/boards/${state.id}/vision`}>管理机位与判线 →</Link>
    </div>
    {vision.error && <button type="button" className="text-left text-sm text-sun" onClick={vision.refresh}>{vision.error}</button>}
    {session ? <>
      <p className="text-sm text-fog" role="status">
        {online} / {session.cameras.length} 台在线
        {active ? review?.clips.length ? " · 已收到 " + review.clips.length + " 段" : " · 等待手机上传…" : " · 争议球后立即请求"}
      </p>
      {!active && canScore && <button type="button" className="btn btn-primary w-full replay-trigger" disabled={blocked || !online} onClick={() => void perform()}>
        {busy ? "正在请求…" : "回放上一球"}
      </button>}
      {!active && !!review?.clips.length && <button type="button" className="btn btn-ghost" onClick={() => setHistory(!history)}>
        {history ? "收起录像" : "查看上次复核"}
      </button>}
      {(active || history) && !!review?.clips.length &&
        <ReplayPlayer key={review.id} base={base} clips={review.clips}/>}
      {session.cameras.length > 0 && <CameraStatus cameras={session.cameras} review={active ? review : null} />}
      {active && review && <div className="grid grid-cols-2 gap-2">
        {(["A","B"] as const).map(side => <button key={side} type="button" className="btn btn-ghost min-w-0"
          disabled={blocked || !canScore || !review.clips.length || !!review.decision && review.decision !== side}
          onClick={() => void perform(side)}>
          <span className="truncate">{side === "A" ? state.playerA : state.playerB}</span> +1
        </button>)}
        <button type="button" className="btn btn-ghost col-span-2"
          disabled={blocked || !!review.decision && review.decision !== "unknown"}
          onClick={() => void perform("unknown")}>不计分，结束复核</button>
      </div>}
    </> : vision.loaded ? <>
      <p className="text-sm leading-6 text-fog">用其他手机扫码拍摄。争议球后，在这里切换机位，慢放最近 5–10 秒。</p>
      <Link href={`/boards/${state.id}/vision`} className="btn btn-ghost">连接摄像手机</Link>
    </> : !vision.error && <p className="text-sm text-fog">检查机位连接…</p>}
    {notice && <p role="status" className="text-sm text-sun">{notice}</p>}
  </section>;
}
