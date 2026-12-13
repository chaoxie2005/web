"use client";

import { useRef, useState } from "react";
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
      <video key={clip.id} ref={video} {...props} controls playsInline preload="metadata"
        className="w-full rounded-xl bg-black" aria-label={clip.cameraName+" 回放"}/>}
    <div className="replay-controls">
      {[.25,.5,1].map(rate => <button type="button" key={rate} aria-pressed={speed === rate} onClick={() => setRate(rate)}>{rate}×</button>)}
      <button type="button" onClick={() => step(-.1)}>−0.1 秒</button>
      <button type="button" onClick={() => step(.1)}>+0.1 秒</button>
    </div>
    {error && <p role="alert" className="text-sm text-sun">{error}</p>}
  </div>;
}
