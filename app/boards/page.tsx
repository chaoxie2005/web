import Link from "next/link";

import { IconChevronRight, IconPlus } from "@/components/icons";
import { Pagination } from "@/components/pagination";
import { ScoreSparkline } from "@/components/score-sparkline";
import { requireUser } from "@/lib/auth";
import { listMyBoardsPage } from "@/lib/boards";
import { deriveState, formatCreatedAt, formatRelative } from "@/lib/scoring";

export const dynamic = "force-dynamic";
export const metadata = { title: "我的记分牌" };

export default async function BoardsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser("/boards");
  const query = await searchParams;
  const requestedPage = typeof query.page === "string" ? Number(query.page) : 1;
  const { boards, total, page, totalPages } = await listMyBoardsPage(user.id, requestedPage);
  const matches = boards.map(board => ({ board, state: deriveState(board) }));
  const liveCount = matches.filter(({ state }) => state.status === "live").length;

  return (
    <div className="shell board-library py-5 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="court-heading text-2xl font-black tracking-tight sm:text-3xl text-chalk">
            我的记分牌
          </h1>
          <p className="mt-2 text-xs text-fog">
            {total > 0
              ? `共 ${total} 块，本页 ${liveCount} 场进行中`
              : "还没有记分牌，开一块试试"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/boards/review" className="btn btn-ghost btn-sm">
            复盘
          </Link>
          <Link href="/boards/deleted" className="btn btn-ghost btn-sm">
            已删除
          </Link>
          <Link href="/boards/new" className="btn btn-primary btn-sm">
            <IconPlus className="h-4 w-4" />
            新建记分牌
          </Link>
        </div>
      </div>

      {total === 0 ? (
        <div className="panel mt-8 flex flex-col items-center gap-4 px-6 py-16 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-3xl bg-volt/10 text-xl font-black text-volt ring-1 ring-volt/25">
            羽
          </span>
          <div>
            <p className="text-sm font-semibold">球场上还缺一块记分牌</p>
            <p className="mt-1 text-xs text-fog">
              30 秒开一局，之后每次打球都能直接复用。
            </p>
          </div>
          <Link href="/boards/new" className="btn btn-primary btn-sm">
            开第一块记分牌
          </Link>
        </div>
      ) : (
        <div className="stagger mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {matches.map(({ board, state }) => {
            const finished = state.status === "finished";
            const lastTrend = state.trend[state.trend.length - 1];
            const leaderName = lastTrend
              ? lastTrend.diff > 0
                ? state.playerA
                : lastTrend.diff < 0
                  ? state.playerB
                  : null
              : null;
            return (
              <article
                key={board.id}
                data-live={!finished}
                className="panel p-5 transition-transform transition-colors duration-200 motion-safe:hover:-translate-y-0.5 hover:border-volt/35 motion-reduce:transform-none"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-bold">{state.name}</h2>
                    <p className="mt-1 truncate text-[11px] text-fog">
                      {state.playerA} vs {state.playerB}
                    </p>
                    <p className="mt-1 text-[10px] text-fog/50">
                      创建者 {board.creatorName || "球友"} · 创建于{" "}
                      {formatCreatedAt(board.createdAt)}
                    </p>
                  </div>
                  {finished ? (
                    <span className="chip shrink-0 text-[10px]">
                      {state.winner === "draw"
                        ? "平局"
                        : state.winner === "A"
                          ? `${state.playerA} 胜`
                          : state.winner === "B"
                            ? `${state.playerB} 胜`
                            : "已结束"}
                    </span>
                  ) : state.pendingGame ? (
                    <span className="chip shrink-0 border-sun/30 bg-sun/10 text-[10px] text-sun">
                      待确认
                    </span>
                  ) : (
                    <span className="chip shrink-0 border-flame/30 bg-flame/10 text-[10px] text-flame">
                      进行中
                    </span>
                  )}
                </div>

                <div className="mt-4 flex items-end justify-between">
                  <div className="flex items-baseline gap-2">
                    <span className="stat-num text-3xl font-black text-volt">
                      {state.scoreA}
                    </span>
                    <span className="text-fog/35">:</span>
                    <span className="stat-num text-3xl font-black text-aqua">
                      {state.scoreB}
                    </span>
                  </div>
                  <div className="text-right text-[10px] leading-relaxed text-fog/70">
                    局分 {state.gamesA} : {state.gamesB}
                    <br />
                    {state.targetScore} 分制 · 第{" "}
                    {Math.min(state.gameNumber, state.bestOf)} 局
                  </div>
                </div>

                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between text-[10px] text-fog/50">
                    <span>比分走势</span>
                    <span>
                      {leaderName
                        ? `${leaderName} 领先`
                        : state.trend.length > 0
                          ? "比分持平"
                          : "等待开球"}
                    </span>
                  </div>
                  <ScoreSparkline
                    trend={state.trend}
                    gameBreaks={state.gameBreaks}
                    playerA={state.playerA}
                    playerB={state.playerB}
                    id={`board-${board.id}`}
                  />
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-line/60 pt-3 text-[11px]">
                  <span className="text-fog/60">
                    {formatRelative(board.updatedAt)}
                  </span>
                  <div className="flex items-center gap-3">
                    <Link
                      href={`/boards/${board.id}/screen`}
                      className="text-fog transition hover:text-chalk"
                    >
                      大屏
                    </Link>
                    <Link
                      href={`/boards/${board.id}`}
                      className="flex items-center gap-0.5 font-semibold text-volt"
                    >
                      继续计分
                      <IconChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <Pagination basePath="/boards" page={page} totalPages={totalPages} label="记分牌" />
    </div>
  );
}
