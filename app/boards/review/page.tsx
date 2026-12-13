import Link from "next/link";

import { IconArrowLeft, IconChevronRight } from "@/components/icons";
import { requireUser } from "@/lib/auth";
import { listAllBoards } from "@/lib/boards";
import { deriveState, formatRelative } from "@/lib/scoring";

export const dynamic = "force-dynamic";
export const metadata = { title: "复盘" };

export default async function ReviewBoardsPage() {
  const user = await requireUser("/boards/review");
  const boards = await listAllBoards(user.id);

  const finished = boards
    .map((board) => ({ board, state: deriveState(board) }))
    .filter(({ state }) => state.status === "finished")
    .sort((a, b) =>
      (a.state.finishedAt ?? a.board.updatedAt) <
      (b.state.finishedAt ?? b.board.updatedAt)
        ? 1
        : -1,
    );

  return (
    <div className="shell py-5 sm:py-10">
      <Link
        href="/boards"
        className="inline-flex items-center gap-1.5 text-xs text-fog transition hover:text-chalk"
      >
        <IconArrowLeft className="h-3.5 w-3.5" />
        返回我的记分牌
      </Link>

      <div className="mt-3">
        <h1 className="court-heading text-2xl font-black tracking-tight sm:text-3xl text-chalk">
          复盘
        </h1>
        <p className="mt-2 text-xs text-fog">
          {finished.length > 0
            ? `共 ${finished.length} 场已结束的比赛，包含已删除的记分牌。`
            : "还没有结束的比赛。"}
        </p>
      </div>

      {finished.length === 0 ? (
        <div className="panel mt-8 flex flex-col items-center gap-3 px-6 py-16 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-3xl bg-volt/10 text-xl font-black text-volt ring-1 ring-volt/25">
            羽
          </span>
          <p className="text-sm font-semibold">还没有可以复盘的比赛</p>
          <p className="text-xs text-fog">
            比赛结束后会自动出现在这里，已删除的比赛也能查看。
          </p>
          <Link href="/boards" className="btn btn-ghost btn-sm mt-2">
            返回记分牌
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {finished.map(({ board, state }) => {
            const winnerName =
              state.winner === "A"
                ? state.playerA
                : state.winner === "B"
                  ? state.playerB
                  : null;
            return (
              <article key={board.id} className="panel p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-bold">{state.name}</h2>
                    <p className="mt-1 truncate text-[11px] text-fog">
                      {state.playerA} vs {state.playerB}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="chip text-[10px]">
                      {winnerName ? `${winnerName} 胜` : "平局"}
                    </span>
                    {board.archivedAt && (
                      <span className="text-[10px] text-flame/80">已删除</span>
                    )}
                  </div>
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
                    {state.targetScore} 分制 ·{" "}
                    {state.bestOf} 局 {state.gamesToWin} 胜
                  </div>
                </div>

                <p className="mt-3 text-[11px] text-fog/60">
                  结束于{" "}
                  {formatRelative(
                    state.finishedAt ?? board.updatedAt,
                  )}
                </p>

                <div className="mt-4 border-t border-line/60 pt-3">
                  <Link
                    href={`/boards/${board.id}`}
                    className="inline-flex items-center gap-1 text-[11px] text-volt"
                  >
                    查看完整记录
                    <IconChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
