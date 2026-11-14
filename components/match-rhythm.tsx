import { formatClock } from "@/lib/scoring";
import type { MatchInterval } from "@/lib/match-rhythm";

/** 大屏上的比赛节奏小条：技术暂停 / 局间休息，可一键跳过。 */
export function MatchRhythm({
  interval,
  onSkip,
}: {
  interval: MatchInterval | null;
  onSkip: () => void;
}) {
  if (!interval) return null;

  const label = interval.kind === "technical" ? "技术暂停" : "局间休息";
  const percent = Math.max(
    0,
    Math.min(100, (interval.remainingMs / Math.max(1, interval.totalMs)) * 100),
  );

  return (
    <div className="relative z-20 flex justify-center px-3 pt-1 sm:justify-end sm:px-6">
      <div
        className="big-screen-rhythm flex min-h-11 max-w-full items-center gap-2 rounded-full border border-volt/30 bg-court-900/90 px-3 py-1 text-[11px] text-chalk shadow-lg backdrop-blur-md"
        role="status"
        aria-live="off"
        aria-label={`${label}，剩余 ${formatClock(interval.remainingMs)}${interval.changeEnds ? "，交换场地" : ""}`}
      >
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
            interval.kind === "technical" ? "bg-volt" : "bg-aqua"
          }`}
        />
        <span className="shrink-0 font-semibold">{label}</span>
        <span className="stat-num shrink-0 text-sm font-bold tabular-nums">
          {formatClock(interval.remainingMs)}
        </span>
        <span className="hidden h-1 w-16 shrink-0 overflow-hidden rounded-full bg-chalk/15 sm:block">
          <span
            className="block h-full w-full origin-left rounded-full bg-volt transition-transform duration-500 ease-out motion-reduce:transition-none"
            style={{ transform: `scaleX(${percent / 100})` }}
          />
        </span>
        {interval.changeEnds && (
          <span className="shrink-0 rounded-full bg-sun/15 px-2 py-0.5 text-[10px] font-semibold text-sun">
            交换场地
          </span>
        )}
        <button
          type="button"
          onClick={onSkip}
          className="ml-0.5 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-2 text-[11px] text-fog transition hover:text-chalk focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-1 motion-safe:active:scale-95 disabled:opacity-40"
          aria-label="跳过本次倒计时"
        >
          跳过
        </button>
      </div>
    </div>
  );
}
