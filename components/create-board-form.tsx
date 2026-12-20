"use client";

import { MatchPresets } from "./match-presets";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  BEST_OF_OPTIONS,
  MAX_BEST_OF,
  MAX_TARGET_SCORE,
  MAX_AGREEMENT_LENGTH,
  MIN_BEST_OF,
  MIN_TARGET_SCORE,
  TARGET_SCORES,
  bestOfLabel,
  pointCap,
  normalizeAgreementText,
} from "@/lib/scoring";
import type { BoardSnapshot, Side } from "@/lib/types";

export function CreateBoardForm() {
  const router = useRouter();
  const [doubles, setDoubles] = useState(false);
  const [name, setName] = useState("周六球局");
  const [playerA, setPlayerA] = useState("我方");
  const [playerB, setPlayerB] = useState("对手");
  const [targetInput, setTargetInput] = useState("21");
  const [bestOfInput, setBestOfInput] = useState("3");
  const [firstServer, setFirstServer] = useState<Side>("A");
  const [requireConfirm, setRequireConfirm] = useState(true);
  const [winnerReward, setWinnerReward] = useState("");
  const [loserPenalty, setLoserPenalty] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const rewardLength = Array.from(winnerReward.trim()).length;
  const penaltyLength = Array.from(loserPenalty.trim()).length;

  const targetScore = Number(targetInput);
  const targetValid =
    Number.isInteger(targetScore) &&
    targetScore >= MIN_TARGET_SCORE &&
    targetScore <= MAX_TARGET_SCORE;
  const cap = targetValid ? pointCap(targetScore) : null;

  const bestOf = Number(bestOfInput);
  const bestOfValid =
    Number.isInteger(bestOf) &&
    bestOf >= MIN_BEST_OF &&
    bestOf <= MAX_BEST_OF &&
    bestOf % 2 === 1;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    if (!targetValid) {
      setError(`每局分数需要是 ${MIN_TARGET_SCORE}–${MAX_TARGET_SCORE} 的整数`);
      return;
    }
    if (!bestOfValid) {
      setError("总局数需要是奇数（例如 3 = 三局两胜）");
      return;
    }
    try {
      normalizeAgreementText(winnerReward, "胜者奖励");
      normalizeAgreementText(loserPenalty, "败者惩罚");
    } catch (validationError) {
      setError(validationError instanceof Error ? validationError.message : "请检查赛前约定");
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      const response = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          playerA,
          playerB,
          targetScore,
          bestOf,
          firstServer,
          requireConfirm,
          winnerReward,
          loserPenalty,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        board?: BoardSnapshot;
        error?: string;
      };
      if (!response.ok || !data.board) {
        throw new Error(data.error || "创建失败");
      }
      router.push(`/boards/${data.board.id}`);
      router.refresh();
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "创建失败",
      );
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="panel match-setup space-y-6 p-5 sm:p-7">
      <MatchPresets apply={preset => {
        setDoubles(preset.doubles);
        setTargetInput(String(preset.points));
        setBestOfInput(String(preset.games));
        setName(current => ["周六球局", "双打练习", "快速单打", "标准单打", "标准双打"].includes(current) ? preset.label : current);
        setPlayerA(current => ["我方", "我方组合"].includes(current) ? preset.doubles ? "我方组合" : "我方" : current);
        setPlayerB(current => ["对手", "对手组合"].includes(current) ? preset.doubles ? "对手组合" : "对手" : current);
        setError(undefined);
      }} />
      <div>
        <label className="label" htmlFor="name">
          比赛名称
        </label>
        <input
          id="name"
          className="field"
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
          placeholder="例如：周日晚 · 3 号场"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="player-a">
            A 方{doubles ? "组合（两人姓名）" : "选手"}
          </label>
          <input
            id="player-a"
            className="field"
            value={playerA}
            maxLength={20}
            onChange={(event) => setPlayerA(event.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="player-b">
            B 方{doubles ? "组合（两人姓名）" : "选手"}
          </label>
          <input
            id="player-b"
            className="field"
            value={playerB}
            maxLength={20}
            onChange={(event) => setPlayerB(event.target.value)}
          />
        </div>
      </div>

      <div>
        <span className="label">每局分数</span>
        <div className="grid grid-cols-3 gap-2">
          {TARGET_SCORES.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setTargetInput(String(value))}
              className={`rounded-2xl border px-3 py-3 text-sm font-semibold transition ${
                targetScore === value
                  ? "border-volt/60 bg-volt/15 text-volt"
                  : "border-line bg-court-950/50 text-fog hover:text-chalk"
              }`}
            >
              {value} 分
            </button>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <input
            id="target-score"
            type="number"
            inputMode="numeric"
            min={MIN_TARGET_SCORE}
            max={MAX_TARGET_SCORE}
            value={targetInput}
            onChange={(event) => setTargetInput(event.target.value)}
            className="field w-24 text-center"
            aria-label="自定义每局分数"
          />
          <span className="text-xs text-fog">
            分 · 自定义（{MIN_TARGET_SCORE}–{MAX_TARGET_SCORE}）
          </span>
        </div>
        <p className="mt-2 text-[11px] text-fog/60">
          {targetValid
            ? `达到 ${targetScore} 分且领先 2 分获胜${
                cap ? `，${cap} 分封顶` : "，不封顶"
              }。`
            : `请输入 ${MIN_TARGET_SCORE}–${MAX_TARGET_SCORE} 之间的整数。`}
        </p>
      </div>

      <div>
        <span className="label">赛制（总局数）</span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {BEST_OF_OPTIONS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setBestOfInput(String(value))}
              className={`rounded-2xl border px-3 py-3 text-sm font-semibold transition ${
                bestOf === value
                  ? "border-volt/60 bg-volt/15 text-volt"
                  : "border-line bg-court-950/50 text-fog hover:text-chalk"
              }`}
            >
              {bestOfLabel(value)}
            </button>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <input
            id="best-of"
            type="number"
            inputMode="numeric"
            min={MIN_BEST_OF}
            max={MAX_BEST_OF}
            step={2}
            value={bestOfInput}
            onChange={(event) => setBestOfInput(event.target.value)}
            className="field w-24 text-center"
            aria-label="自定义总局数"
          />
          <span className="text-xs text-fog">
            局 · 奇数（{MIN_BEST_OF}–{MAX_BEST_OF}）
          </span>
        </div>
        <p className="mt-2 text-[11px] text-fog/60">
          {bestOfValid
            ? `当前赛制：${bestOfLabel(bestOf)}（先赢 ${Math.floor(bestOf / 2) + 1} 局）`
            : "总局数需要是奇数，例如 3 = 三局两胜、5 = 五局三胜。"}
        </p>
      </div>

      <details className="min-w-0 rounded-2xl border border-line bg-court-950/30 p-4">
        <summary className="cursor-pointer text-sm font-semibold">赛前约定（选填）</summary>
        <p id="agreement-help" className="my-4 text-xs leading-relaxed text-fog">
          按整场胜负计算，每项最多 {MAX_AGREEMENT_LENGTH} 字，可只填一项。约定会公开显示在记分页和分享大屏上，开始计分后不可修改。
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <label className="label" htmlFor="winner-reward">胜者奖励</label>
            <textarea
              id="winner-reward"
              className="field min-h-24 resize-y"
              rows={3}
              value={winnerReward}
              disabled={pending}
              aria-describedby="agreement-help winner-reward-count"
              aria-invalid={rewardLength > MAX_AGREEMENT_LENGTH}
              onChange={(event) => setWinnerReward(event.target.value)}
              placeholder="例如：下次优先选场地"
            />
            <p id="winner-reward-count" className={`mt-1 text-xs ${rewardLength > MAX_AGREEMENT_LENGTH ? "text-flame" : "text-fog"}`}>
              {rewardLength} / {MAX_AGREEMENT_LENGTH} 字{rewardLength > MAX_AGREEMENT_LENGTH ? "，请缩短奖励内容" : ""}
            </p>
          </div>
          <div className="min-w-0">
            <label className="label" htmlFor="loser-penalty">败者惩罚</label>
            <textarea
              id="loser-penalty"
              className="field min-h-24 resize-y"
              rows={3}
              value={loserPenalty}
              disabled={pending}
              aria-describedby="agreement-help loser-penalty-count"
              aria-invalid={penaltyLength > MAX_AGREEMENT_LENGTH}
              onChange={(event) => setLoserPenalty(event.target.value)}
              placeholder="例如：负责赛后收球"
            />
            <p id="loser-penalty-count" className={`mt-1 text-xs ${penaltyLength > MAX_AGREEMENT_LENGTH ? "text-flame" : "text-fog"}`}>
              {penaltyLength} / {MAX_AGREEMENT_LENGTH} 字{penaltyLength > MAX_AGREEMENT_LENGTH ? "，请缩短惩罚内容" : ""}
            </p>
          </div>
        </div>
      </details>

      <label className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-line bg-court-950/40 px-4 py-3 transition hover:border-fog/30">
        <span>
          <span className="block text-sm font-semibold text-chalk">
            每局结束需要裁判确认
          </span>
          <span className="mt-0.5 block text-[11px] leading-relaxed text-fog/70">
            到分后先冻结比分，点击「确认本局结果」才计入局分并开始下一局。
          </span>
        </span>
        <input
          type="checkbox"
          checked={requireConfirm}
          onChange={(event) => setRequireConfirm(event.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 accent-volt"
        />
      </label>

      <div>
        <span className="label">首局发球</span>
        <div className="grid grid-cols-2 gap-2">
          {(["A", "B"] as const).map((side) => (
            <button
              key={side}
              type="button"
              onClick={() => setFirstServer(side)}
              className={`rounded-2xl border px-3 py-3 text-sm font-semibold transition ${
                firstServer === side
                  ? side === "A"
                    ? "border-volt/60 bg-volt/15 text-volt"
                    : "border-aqua/60 bg-aqua/15 text-aqua"
                  : "border-line bg-court-950/50 text-fog hover:text-chalk"
              }`}
            >
              {side === "A" ? playerA || "A 方" : playerB || "B 方"}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-flame/30 bg-flame/10 px-3 py-2 text-xs text-flame">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary w-full py-3.5 text-base"
      >
        {pending ? "正在开局…" : "开局，去计分"}
      </button>

      <p className="text-center text-[11px] text-fog/60">
        创建后可以分享大屏链接，让场边的人一起看比分。
      </p>
    </form>
  );
}
