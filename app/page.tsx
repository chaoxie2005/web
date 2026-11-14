import Link from "next/link";

import { HeroScorePreview } from "@/components/hero-score-preview";
import {
  IconChevronRight,
  IconForum,
  IconLive,
  IconPlus,
  IconScore,
  IconUndo,
} from "@/components/icons";
import { getSessionUser } from "@/lib/auth";
import { listMyBoards } from "@/lib/boards";
import { deriveState } from "@/lib/scoring";

export const dynamic = "force-dynamic";

const FEATURES = [
  {
    icon: IconScore,
    title: "记分牌",
    desc: "21 分制自动结算、局分与发球权自动切换、红黄牌、一键撤回。",
    status: "已上线",
    tone: "live" as const,
    href: "/boards/new",
  },
  {
    icon: IconLive,
    title: "手机遥控 · 大屏看分",
    desc: "手机在场上点分，电视或平板打开大屏页面，1 秒同步比分。",
    status: "已上线",
    tone: "live" as const,
    href: "/boards",
  },
  {
    icon: IconForum,
    title: "球友论坛",
    desc: "发帖约球、聊装备、复盘比赛，支持楼中楼评论和点赞。",
    status: "已上线",
    tone: "live" as const,
    href: "/forum",
  },
  {
    icon: IconUndo,
    title: "伤病科普 & AI 纠错",
    desc: "常见伤病的成因与预防，后续接入大模型分析挥拍动作。",
    status: "规划中",
    tone: "soon" as const,
    href: "/injuries",
  },
];

export default async function HomePage() {
  const user = await getSessionUser();
  const boards = user ? (await listMyBoards(user.id)).slice(0, 3) : [];

  return (
    <div>
      <section className="relative overflow-hidden">
        <div className="court-lines pointer-events-none absolute inset-0" />
        <div className="shell relative pt-12 pb-14 sm:pt-20 sm:pb-20">
          <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
            <div>
              <h1 className="text-4xl leading-[1.08] font-black tracking-tight sm:text-5xl lg:text-6xl text-chalk">
                球场上少点争吵，
                <br />
                <span className="text-volt hero-accent">多一点好球。</span>
              </h1>

              <p className="mt-5 max-w-xl text-sm leading-relaxed text-fog sm:text-base">
                手机点分、大屏看分、比分自动结算。球局结束直接留下战绩，
                再也不用为「刚才到底几比几」争论。
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href={user ? "/boards/new" : "/login?next=/boards/new"}
                  className="btn btn-primary"
                >
                  <IconPlus className="h-4 w-4" />
                  开一块记分牌
                </Link>
                <Link href="/boards" className="btn btn-ghost">
                  我的记分牌
                </Link>
                {!user && (
                  <Link
                    href="/login"
                    className="btn btn-ghost btn-sm text-xs text-fog hover:text-chalk"
                  >
                    游客免登录体验
                  </Link>
                )}
              </div>
            </div>

            <div className="relative hero-preview-glow">
              <div className="relative">
                <HeroScorePreview />
              </div>
              <p className="mt-3 text-center text-[10px] text-fog/50">
                试一下点击计分 · 真实比赛中电视或手机均可全屏
              </p>
            </div>
          </div>
        </div>
      </section>

      {boards.length > 0 && (
        <section className="shell pb-14">
          <div className="flex items-end justify-between">
            <h2 className="text-lg font-bold tracking-tight">继续上一局</h2>
            <Link
              href="/boards"
              className="flex items-center gap-1 text-xs text-fog hover:text-chalk"
            >
              全部
              <IconChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="stagger mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {boards.map((board) => {
              const state = deriveState(board);
              return (
                <Link
                  key={board.id}
                  href={`/boards/${board.id}`}
                  className="panel group p-4 transition hover:border-volt/30"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate font-semibold text-chalk">
                      {state.name}
                    </span>
                    {state.status === "live" ? (
                      <span className="chip border-flame/30 bg-flame/10 text-[10px] text-flame">
                        进行中
                      </span>
                    ) : (
                      <span className="chip text-[10px]">已结束</span>
                    )}
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="stat-num text-2xl font-black text-volt">
                      {state.scoreA}
                    </span>
                    <span className="text-fog/40">:</span>
                    <span className="stat-num text-2xl font-black text-aqua">
                      {state.scoreB}
                    </span>
                    <span className="ml-auto text-[10px] text-fog">
                      局分 {state.gamesA}:{state.gamesB}
                    </span>
                  </div>
                  <p className="mt-2 truncate text-[11px] text-fog">
                    {state.playerA} vs {state.playerB}
                  </p>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section className="shell pb-16">
        <div className="flex items-end justify-between">
          <h2 className="text-lg font-bold tracking-tight">现在能用的</h2>
          <span className="text-[11px] text-fog/60">按优先级上线</span>
        </div>
        <div className="stagger mt-4 grid gap-3 sm:grid-cols-2">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <Link
                key={feature.title}
                href={feature.href}
                className="panel group flex gap-4 p-5 transition hover:border-fog/30"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-court-800 text-volt">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">{feature.title}</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        feature.tone === "live"
                          ? "bg-volt/15 text-volt"
                          : "bg-court-800 text-fog"
                      }`}
                    >
                      {feature.status}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-fog">
                    {feature.desc}
                  </p>
                </div>
                <IconChevronRight className="ml-auto h-4 w-4 shrink-0 self-center text-fog/40 transition motion-safe:group-hover:translate-x-0.5 group-hover:text-fog motion-reduce:transform-none" />
              </Link>
            );
          })}
        </div>
      </section>

      <section className="shell pb-20">
        <div className="panel surface-glow relative overflow-hidden p-6 sm:p-8">
          <div className="court-lines pointer-events-none absolute inset-0 opacity-50" />
          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">
                下次打球，直接开一块。
              </h2>
              <p className="mt-2 max-w-lg text-sm text-fog">
                不用注册、不用装 App。微信里点开链接，手机上计分，场边人看大屏。
              </p>
            </div>
            <Link
              href={user ? "/boards/new" : "/login?next=/boards/new"}
              className="btn btn-primary shrink-0"
            >
              开始记分
              <IconChevronRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
