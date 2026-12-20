"use client";

import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";

type Point = { x: number; y: number };
const origin = { x: 0, y: 0, scale: 1 };

export function ReplayZoom({ children, video }: {
  children: ReactNode;
  video: RefObject<HTMLVideoElement | null>;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const touches = useRef(new Map<number, Point>());
  const view = useRef(origin);
  const [scale, setScale] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [wide, setWide] = useState(false);
  const [error, setError] = useState("");

  function transform(next: typeof origin) {
    const box = frame.current;
    if (!box) return;
    const zoom = Math.min(5, Math.max(1, next.scale));
    const maxX = box.clientWidth * (zoom - 1) / 2;
    const maxY = box.clientHeight * (zoom - 1) / 2;
    const x = Math.max(-maxX, Math.min(maxX, next.x));
    const y = Math.max(-maxY, Math.min(maxY, next.y));
    view.current = { scale: zoom, x, y };
    box.style.setProperty("--view", `translate3d(${x}px,${y}px,0) scale(${zoom})`);
    setScale(zoom);
  }

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const sync = () => setPlaying(!el.paused);
    el.addEventListener("play", sync);
    el.addEventListener("pause", sync);
    const resize = () => transform(view.current);
    const observer = new ResizeObserver(resize);
    observer.observe(frame.current!);
    return () => {
      observer.disconnect();
      el.removeEventListener("play", sync);
      el.removeEventListener("pause", sync);
    };
  }, [video]);
  useEffect(() => {
    if (!wide) return;
    const exit = (e: KeyboardEvent) => { if (e.key === "Escape") setWide(false); };
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [wide]);

  function gesture() {
    const [a, b] = Array.from(touches.current.values());
    if (!b) return { ...a, distance: 0 };
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  }
  function position(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 };
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (touches.current.size >= 2 || e.button !== 0) return;
    if (view.current.scale === 1 && !touches.current.size &&
        e.clientY > e.currentTarget.getBoundingClientRect().bottom - 44) return;
    touches.current.set(e.pointerId, position(e));
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function drag(e: PointerEvent<HTMLDivElement>) {
    if (!touches.current.has(e.pointerId)) return;
    const before = gesture();
    touches.current.set(e.pointerId, position(e));
    const after = gesture();
    const old = view.current;
    const zoom = before.distance > 2 ? Math.min(5, Math.max(1, old.scale * after.distance / before.distance)) : old.scale;
    transform({
      x: after.x + (old.x - before.x) * zoom / old.scale,
      y: after.y + (old.y - before.y) * zoom / old.scale,
      scale: zoom,
    });
  }
  const release = (e: PointerEvent) => { touches.current.delete(e.pointerId); };
  const play = () => {
    const el = video.current;
    if (!el) return;
    setError("");
    if (el.paused) void el.play().catch(() => setError("无法播放，请还原后使用视频控件。"));
    else el.pause();
  };

  return <div className="zoom-player" data-wide={wide}>
    <div className="zoom-frame" ref={frame} data-scaled={scale > 1}
      onPointerDown={start} onPointerMove={drag} onPointerUp={release}
      onPointerCancel={release} onLostPointerCapture={release}>
      {children}
    </div>
    <div className="replay-controls">
      <button type="button" onClick={play}>{playing ? "暂停" : "播放"}</button>
      <button type="button" disabled={scale >= 5} onClick={() => transform({ ...view.current, scale: scale + 1 })}>放大</button>
      <button type="button" disabled={scale === 1} onClick={() => transform(origin)}>还原</button>
      <button type="button" aria-pressed={wide} onClick={() => setWide(!wide)}>{wide ? "退出大图" : "全屏看球"}</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}
