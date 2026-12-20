import { serviceCourtForScore } from "@/lib/service-court";
import type { BoardState } from "@/lib/types";
import { ServiceCourt } from "../service-court";

export function ServiceCourt3D({ state, swapped }: { state: BoardState; swapped: boolean }) {
  const isA = state.serving === "A";
  const score = isA ? state.scoreA : state.scoreB;
  const right = serviceCourtForScore(score) === "right";
  const trend = state.trend;
  let run = 0;
  for (let i = trend.length - 1; i >= 0; i--) {
    if (trend[i].game !== state.gameNumber || trend[i].scorer !== state.serving) break;
    run++;
  }

  return (
    <div className="service-strip" data-side={state.serving} data-left={isA !== swapped}>
      <div className="court-model" aria-hidden="true">
        <ServiceCourt serverScore={score} side={state.serving} className="court-floor" />
        <i className="court-net" />
        <i className="court-shuttle" data-right={right} />
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-bold">{isA ? state.playerA : state.playerB}</p>
        <p className="text-xs text-fog">{right ? "右" : "左"}区发球 · 斜对角接发</p>
      </div>
      {run >= 2 && <strong className="run-count">连得 {run} 分</strong>}
    </div>
  );
}
