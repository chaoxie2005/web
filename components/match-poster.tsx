"use client";

import { useRef, useState } from "react";
import { summarizeMatch } from "@/lib/match-summary";
import { bestOfLabel, formatClock } from "@/lib/scoring";
import type { BoardState } from "@/lib/types";

function drawPoster(state: BoardState) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1440;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法生成图片");
  const summary = summarizeMatch(state);
  const lime = "#c9f65a", ice = "#74dcff", white = "#f3fff9", muted = "#abcbc3";
  const background = ctx.createRadialGradient(920, 70, 0, 550, 580, 1050);
  background.addColorStop(0, "#16715c");
  background.addColorStop(.6, "#082b27");
  background.addColorStop(1, "#041614");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const label = (value: string, x: number, y: number, size: number, color: string, width = 940) => {
    ctx.font = `bold ${size}px "Segoe UI", "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.fillText(value, x, y, width);
  };

  // Perspective court and a feather skirt behind the heading.
  ctx.strokeStyle = "#adffe22e";
  ctx.lineWidth = 4;
  for (const x of [-650, -490, 0, 490, 650]) {
    ctx.beginPath();
    ctx.moveTo(540 + x * .52, 390);
    ctx.lineTo(540 + x * 1.6, 980);
    ctx.stroke();
  }
  for (const y of [390, 432, 640, 790, 930]) {
    const half = 338 + (y - 390) * 1.19;
    ctx.strokeRect(540 - half, y, half * 2, 1);
  }
  ctx.save();
  ctx.translate(903, 162);
  ctx.rotate(.65);
  ctx.strokeStyle = "#ecfff883";
  for (let i = -5; i <= 5; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 5, 0);
    ctx.lineTo(i * 14, -108 - 22 * Math.cos(i * .3));
    ctx.stroke();
  }
  ctx.fillStyle = lime;
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI);
  ctx.fill();
  ctx.restore();
  label("羽 球 局    /    MATCH REPORT", 320, 110, 35, lime, 510);
  label(state.name, 540, 269, 65, white, 850);
  label(`${state.targetScore} 分制    ·    ${bestOfLabel(state.bestOf)}`, 540, 343, 34, muted);
  label(state.playerA, 298, 505, 48, lime, 405);
  label(state.playerB, 782, 505, 48, ice, 405);
  const partial = state.gamesA < state.gamesToWin && state.gamesB < state.gamesToWin;
  const showPoints = partial && !state.gameScores.length;
  label(String(showPoints ? state.scoreA : state.gamesA), 298, 711, 190, lime, 390);
  label(":", 540, 680, 106, muted);
  label(String(showPoints ? state.scoreB : state.gamesB), 782, 711, 190, ice, 390);
  const outcome = state.winner === "draw" ? "双方战平" :
    (state.winner === "A" ? state.playerA : state.playerB) + " 获胜";
  label(outcome, 540, 806, 46, white);
  const games = state.gameScores.map((g, i) => `第 ${i + 1} 局   ${g.a} : ${g.b}`);
  if (partial) games.push(`当前局   ${state.scoreA} : ${state.scoreB}`);
  const columns = Math.min(3, games.length);
  games.forEach((game, i) => {
    const x = 60 + (i % columns + .5) * 960 / columns;
    label(game, x, 905 + Math.floor(i / columns) * 47, 31, muted, 284);
  });
  ctx.fillStyle = "#dfffff17";
  ctx.fillRect(65, 1150, 950, 2);
  const stats = [
    ["比赛用时", formatClock(summary.durationMs)],
    ["最长连得", summary.longestRun + " 分"],
    ["最大分差", summary.biggestLead + " 分"],
  ];
  stats.forEach(([title, value], i) => {
    label(value, 220 + 320 * i, 1265, 50, white, 300);
    label(title, 220 + 320 * i, 1324, 31, muted);
  });
  return canvas.toDataURL("image/png");
}

export function MatchPoster({ state }: { state: BoardState }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const open = () => {
    try {
      setError("");
      setImage(drawPoster(state));
      dialog.current?.showModal();
    } catch { setError("生成失败，请使用浏览器截图保存。"); }
  };
  return <>
    <button type="button" className="btn btn-ghost btn-sm" onClick={open}>保存战报</button>
    {error && <p role="alert">{error}</p>}
    <dialog className="poster-dialog" aria-label="比赛战报预览" ref={dialog} onClose={() => setImage("")}>
      {image && <img src={image} width="1080" height="1440" alt="比赛战报，可长按保存" />}
      <div className="flex items-center justify-center gap-3 p-3">
        <a className="btn btn-primary" href={image} download="羽球局战报.png">保存图片</a>
        <button type="button" className="btn btn-ghost" onClick={() => dialog.current?.close()}>关闭</button>
      </div>
    </dialog>
  </>;
}
