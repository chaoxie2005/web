"use client";

import { ReplayZoom } from "./replay-zoom";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { VisionClip } from "@/lib/types";
import type { LineCall } from "@/lib/vision-geometry";
import { CameraSelector } from "./camera-selector";
import { VisionLineCheck } from "./vision-line-check";

export function ReplayPlayer({ base, clips, onCall }: {
  base: string; clips: VisionClip[]; onCall?: (call: LineCall) => void;
}) {
  const [selection, setSelection] = useState(() => clips.find(c => c.part === 0)?.id ?? clips[0]?.id);
  const [speed, setSpeed] = useState(1);
  const [error, setError] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  // Cameras send the most recent segment first. Keep the same clip as older segments arrive.
  const clip = clips.find(c => c.id === selection) ?? clips.find(c => c.part === 0) ?? clips[0];
  if (!clip) return null;
  const choose = (item: VisionClip) => {
    if (item.id === clip.id) return;
    setSelection(item.id);
    setError("");
    onCall?.("uncertain");
  };
  const setRate = (rate: number) => {
    try {
      if (video.current) video.current.playbackRate = rate;
      setSpeed(rate);
    } catch { setError("当前浏览器不支持此速度，请使用播放器自带控制。"); }
  };
  const step = (amount: number) => {
    const el = video.current;
    if (!el || !el.readyState) return;
    el.pause();
    try {
      el.currentTime = Math.max(0, Math.min(el.currentTime + amount, el.duration || Infinity));
    } catch { setError("当前片段无法精确定位，请使用进度条。"); }
  };
  const src = base + "/clips/" + clip.id;
  const props = {
    src, onLoadedMetadata: () => setRate(speed),
    onError: () => setError("无法播放此片段，请切换机位或使用支持该视频格式的浏览器。"),
  };
  const parts = clips.filter(c => c.cameraId === clip.cameraId).sort((a,b) => a.part-b.part);
  return <div className="replay-player">
    <CameraSelector clips={clips} selected={clip} choose={choose}/>
    {parts.length > 1 && <div className="replay-controls">
      {parts.map(c => <button type="button" key={c.id} onClick={() => choose(c)} aria-pressed={c.id === clip.id}>
        {c.part === 0 ? "最近片段" : "前一片段"}
      </button>)}
    </div>}
    {onCall ? <VisionLineCheck key={clip.id} {...props} videoRef={video} onCall={onCall}/> :
      <ReplayZoom key={clip.id} video={video}>
        <video ref={video} {...props} controls playsInline preload="metadata"
        className="w-full rounded-xl bg-black" aria-label={clip.cameraName+" 回放"}/>
      </ReplayZoom>}
    <div className="replay-controls">
      {[.25,.5,1].map(rate => <button type="button" key={rate} aria-pressed={speed === rate} onClick={() => setRate(rate)}>{rate}×</button>)}
      <button type="button" onClick={() => step(-.1)}>−0.1 秒</button>
      <button type="button" onClick={() => step(.1)}>+0.1 秒</button>
    </div>
    <ReplayLoop key={clip.id} video={video} />
    {error && <p role="alert" className="text-sm text-sun">{error}</p>}
  </div>;
}

function ReplayLoop({ video }: { video: RefObject<HTMLVideoElement | null> }) {
  const [start, setStart] = useState<number | null>(null);
  const [end, setEnd] = useState<number | null>(null);
  const [looping, setLooping] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const el = video.current;
    if (!el || !looping || start === null || end === null) return;
    let frame = 0;
    function stop() { cancelAnimationFrame(frame); }
    function repeat() {
      if (!el || start === null || end === null) return;
      stop();
      if (!el.seeking && (el.currentTime >= end || el.ended)) {
        try {
          el.currentTime = start;
          if (el.ended || el.paused) void el.play().catch(failed);
        } catch { failed(); return; }
      }
      if (!el.paused) frame = requestAnimationFrame(repeat);
    }
    function failed() {
      setLooping(false);
      setMessage("该片段无法循环，请使用视频进度条。");
    }
    el.addEventListener("play", repeat);
    el.addEventListener("ended", repeat);
    el.addEventListener("pause", stop);
    try {
      el.currentTime = start;
      void el.play().then(repeat, failed);
    } catch { failed(); }
    return () => {
      stop();
      el.removeEventListener("play", repeat);
      el.removeEventListener("ended", repeat);
      el.removeEventListener("pause", stop);
    };
  }, [video, looping, start, end]);

  const mark = (first: boolean) => {
    const el = video.current;
    if (!el?.readyState) { setMessage("请先加载视频。"); return; }
    if (!first && (start === null || el.currentTime - start < .1)) {
      setMessage("终点需在起点之后至少 0.1 秒。");
      return;
    }
    setMessage("");
    setLooping(false);
    if (first) {
      setStart(el.currentTime);
      setEnd(null);
    } else setEnd(el.currentTime);
  };
  return <>
    <div className="replay-controls">
      <button type="button" onClick={() => mark(true)}>{start === null ? "标记起点" : `起点 ${start.toFixed(2)}s`}</button>
      <button type="button" disabled={start === null} onClick={() => mark(false)}>{end === null ? "标记终点" : `终点 ${end.toFixed(2)}s`}</button>
      <button type="button" disabled={end === null} aria-pressed={looping}
        onClick={() => { setMessage(""); setLooping(!looping); }}>{looping ? "停止循环" : "循环播放"}</button>
    </div>
    {message && <p role="status" className="text-xs text-sun">{message}</p>}
  </>;
}
