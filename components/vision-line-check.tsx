"use client";

import { ReplayZoom } from "./replay-zoom";
import { useRef, useState } from "react";

import { classifyLine, type LineCall, type VisionPoint } from "@/lib/vision-geometry";
import { findMovingShuttleCandidate } from "@/lib/vision-image";

const STEPS = ["边线起点", "边线终点", "场内参考点", "球的疑似落点"];

export function VisionLineCheck({ src, onCall, videoRef, onError, onLoadedMetadata }: {
  src: string;
  onCall: (call: LineCall) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onError: () => void;
  onLoadedMetadata: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [points, setPoints] = useState<VisionPoint[]>([]);
  const [captured, setCaptured] = useState(false);
  const [call, setCall] = useState<LineCall | null>(null);
  const [autoMessage, setAutoMessage] = useState("");

  const draw = (next: VisionPoint[]) => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    context.lineWidth = Math.max(3, canvas.width / 160);
    context.strokeStyle = "#c6ff55";
    context.fillStyle = "#c6ff55";
    if (next.length >= 2) {
      context.beginPath();
      context.moveTo(next[0].x * canvas.width, next[0].y * canvas.height);
      context.lineTo(next[1].x * canvas.width, next[1].y * canvas.height);
      context.stroke();
    }
    next.forEach((point, index) => {
      const x = point.x * canvas.width;
      const y = point.y * canvas.height;
      context.beginPath();
      context.arc(x, y, Math.max(6, canvas.width / 80), 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#07140d";
      context.font = `bold ${Math.max(14, canvas.width / 35)}px sans-serif`;
      context.fillText(String(index + 1), x - 5, y + 5);
      context.fillStyle = "#c6ff55";
    });
  };

  const capture = () => {
    if (!videoRef.current?.videoWidth) return;
    videoRef.current.pause();
    setPoints([]);
    setCall(null);
    setAutoMessage("");
    setCaptured(true);
    onCall("uncertain");
    draw([]);
  };

  const mark = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!captured || points.length >= 4) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const point = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
    const next = [...points, point];
    setPoints(next);
    draw(next);
    if (next.length === 4) {
      const result = classifyLine(next[0], next[1], next[2], next[3]);
      setCall(result);
      onCall(result);
    }
  };

  const detectCandidate = async () => {
    const video = videoRef.current;
    if (!video || points.length !== 3 || video.currentTime < 0.15) {
      setAutoMessage("请先在录像中选好落地帧，并标记边线与场内位置。");
      return;
    }
    const frame = () => {
      const temp = document.createElement("canvas");
      temp.width = 320;
      temp.height = Math.max(16, Math.round(video.videoHeight / video.videoWidth * 320));
      const context = temp.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("无法读取录像画面");
      context.drawImage(video, 0, 0, temp.width, temp.height);
      return context.getImageData(0, 0, temp.width, temp.height);
    };
    const seek = (time: number) => new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => { video.removeEventListener("seeked", done); reject(new Error("录像无法逐帧定位")); }, 2000);
      const done = () => { window.clearTimeout(timeout); resolve(); };
      video.addEventListener("seeked", done, { once: true });
      video.currentTime = time;
    });
    const currentTime = video.currentTime;
    try {
      const current = frame();
      await seek(Math.max(0, currentTime - 0.12));
      const previous = frame();
      await seek(currentTime);
      draw(points);
      const candidate = findMovingShuttleCandidate(current, previous, points[0], points[1]);
      if (!candidate) { setAutoMessage("未找到可靠的白色运动目标，请手动标记落点。"); return; }
      const next = [...points, candidate];
      setPoints(next); draw(next);
      const result = classifyLine(next[0], next[1], next[2], next[3]);
      setCall(result); onCall(result);
      setAutoMessage("已标出实验性运动目标候选；它可能是鞋、灯光反射或尚未落地的球，请人工核对。");
    } catch (cause) {
      setAutoMessage(cause instanceof Error ? cause.message : "无法分析录像，请手动标记落点。");
    }
  };

  return (
    <div className="space-y-3">
      <ReplayZoom video={videoRef}>
        <video ref={videoRef} onError={onError} onLoadedMetadata={onLoadedMetadata} src={src} controls playsInline preload="metadata" className="w-full rounded-xl bg-black" aria-label="争议球录像" />
      </ReplayZoom>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={capture} className="btn btn-ghost btn-sm">暂停在落地帧并标记</button>
        {captured && <button type="button" onClick={() => { setPoints([]); setCall(null); setAutoMessage(""); onCall("uncertain"); draw([]); }} className="btn btn-ghost btn-sm">重新标记</button>}
        {captured && points.length === 3 && <button type="button" onClick={() => void detectCandidate()} className="btn btn-ghost btn-sm">尝试识别运动目标</button>}
      </div>
      {captured && <p className="text-sm text-fog" aria-live="polite">
        {points.length < 4 ? `请在画面上点选：${STEPS[points.length]}（第 ${points.length + 1}/4 步）` : "标记完成"}
      </p>}
      <canvas ref={canvasRef} onClick={mark} hidden={!captured} className="w-full cursor-crosshair rounded-xl border border-line" role="img" aria-label="暂停画面，依次标记边线两端、场内位置和落点" />
      {autoMessage && <p className="text-xs leading-6 text-sun" aria-live="polite">{autoMessage}</p>}
      {call && <p className="text-sm font-semibold text-volt" aria-live="polite">
        {call === "in" ? "辅助判断：界内" : call === "out" ? "辅助判断：界外" : "靠近边线或标记不清，无法判断"}。请以人工复核为准。
      </p>}
    </div>
  );
}
