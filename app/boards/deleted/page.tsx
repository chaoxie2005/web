import Link from "next/link";

import { IconArrowLeft, IconChevronRight } from "@/components/icons";
import { PurgeBoardButton } from "@/components/purge-board-button";
import { RestoreBoardButton } from "@/components/restore-board-button";
import { requireUser } from "@/lib/auth";
import { listArchivedBoards } from "@/lib/boards";
import { deriveState, formatRelative } from "@/lib/scoring";

export const dynamic = "force-dynamic";
export const metadata = { title: "已删除" };

export default async function DeletedBoardsPage() {
  const user = await requireUser("/boards/deleted");
  const boards = await listArchivedBoards(user.id);

  return (
    <div className="shell py-8 sm:py-10">
      <Link
        href="/boards"
        className="inline-flex items-center gap-1.5 text-xs text-fog transition hover:text-chalk"
      >
        <IconArrowLeft className="h-3.5 w-3.5" />
        返回我的记分牌
      </Link>

      <div className="mt-3">
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl text-chalk">
          已删除
        </h1>
        <p className="mt-2 text-xs text-fog">
          {boards.length > 0
            ? `共 ${boards.length} 块已删除的记分牌，可以恢复，也可以彻底删除。`
            : "还没有删除的记分牌。"}
        </p>
      </div>

      {boards.length === 0 ? (
        <div className="panel mt-8 flex flex-col items-center gap-3 px-6 py-16 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-3xl bg-court-800 text-xl font-black text-fog ring-1 ring-line">
            空
          </span>
          <p className="text-sm font-semibold">这里还没有已删除的比赛</p>
          <p className="text-xs text-fog">
            在记分牌页面删除的比赛会先放在这里，之后仍可查看或恢复。
          </p>
          <Link href="/boards" className="btn btn-ghost btn-sm mt-2">
            返回记分牌
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {boards.map((board) => {
            const state = deriveState(board);
            return (
              <article key={board.id} className="panel p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-bold">{state.name}</h2>
                    <p className="mt-1 truncate text-[11px] text-fog">
                      {state.playerA} vs {state.playerB}
                    </p>
                  </div>
                  <span className="chip shrink-0 text-[10px]">
                    {state.status === "finished"
                      ? "已结束"
                      : state.pendingGame
                        ? "待确认"
                        : "未打完"}
                  </span>
                </div>

                <div className="mt-4 flex items-end justify-between">
                  <div className="flex items-baseline gap-2">
                    <span className="stat-num text-3xl font-black text-fog">
                      {state.scoreA}
                    </span>
                    <span className="text-fog/35">:</span>
                    <span className="stat-num text-3xl font-black text-fog">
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

                <p className="mt-3 text-[11px] text-fog/60">
                  删除于 {formatRelative(board.archivedAt ?? board.updatedAt)}
                </p>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-line/60 pt-3">
                  <Link
                    href={`/boards/${board.id}`}
                    className="inline-flex items-center gap-1 text-[11px] text-volt"
                  >
                    查看
                    <IconChevronRight className="h-3.5 w-3.5" />
                  </Link>
                  <div className="flex items-center gap-1.5">
                    <PurgeBoardButton
                      id={board.id}
                      boardName={state.name}
                      className="btn btn-danger btn-sm"
                      label="彻底删除"
                    />
                    <RestoreBoardButton
                      id={board.id}
                      className="btn btn-ghost btn-sm"
                      label="恢复"
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
