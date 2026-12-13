import { SceneLoader } from "@/components/three/scene-loader";
import Link from "next/link";

import { HeroScorePreview } from "@/components/hero-score-preview";
import {
  IconChevronRight,
  IconForum,
  IconLive,
  IconPlus,
  IconScore,
} from "@/components/icons";
import { getSessionUser } from "@/lib/auth";
import { listMyBoards } from "@/lib/boards";
import { deriveState } from "@/lib/scoring";

export const dynamic = "force-dynamic";

const FEATURES = [
  {
    icon: IconScore,
    title: "记分牌",
    desc: "自动结算局分，切换发球权，支持撤回。",
    status: "已上线",
    href: "/boards/new",
  },
  {
    icon: IconLive,
    title: "大屏看分",
    desc: "分享比赛链接，在电视或平板上看分。",
    status: "已上线",
    href: "/boards",
  },
  {
    icon: IconForum,
    title: "球友论坛",
    desc: "发帖约球、聊装备、复盘比赛，支持楼中楼评论和点赞。",
    status: "已上线",
    href: "/forum",
  },
  {
    icon: IconLive,
    title: "多机位回放",
    desc: "用其他手机拍摄，争议球结束后在记分牌上请求慢放，人工确认得分。",
    status: "试用",
    href: "/boards",
  },
];

export default async function HomePage() {
  const user = await getSessionUser();
  const boards = user ? await listMyBoards(user.id, 3) : [];

  return (
    <div>
      <section className="shell py-5 sm:py-9">
        <div className="match-hero">
          <div className="hero-copy">
            <p className="broadcast-label">羽球局　/　BADMINTON</p>
            <h1>每一分，<br/><span>都看得清。</span></h1>
            <p className="hero-description">手机计分，大屏同步。遇到争议球，<br className="hidden sm:block"/>随时切换机位，慢放看清落点。</p>
            <div className="flex flex-wrap gap-2">
              <Link href={user ? "/boards/new" : "/login?next=/boards/new"} className="btn hero-start">
                <IconPlus className="size-4"/> 开始比赛
              </Link>
              <Link href="/boards" className="btn hero-boards">我的记分牌</Link>
            </div>
          </div>
          <SceneLoader/>
        </div>
      </section>

      {boards.length > 0 && (
        <section className="shell pb-8">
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

      <section className="shell grid gap-6 pb-10 lg:grid-cols-[1.05fr_1fr]">
        <div><h2 className="mb-4 text-lg font-bold">试试计分</h2><HeroScorePreview /></div>
        <div>
          <h2 className="text-lg font-bold tracking-tight">球场工具</h2>
          <div className="stagger mt-4 grid gap-3 sm:grid-cols-2">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <Link
                  key={feature.title}
                  href={feature.href}
                  className="panel group flex gap-2 p-3.5 transition hover:border-fog/30"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-court-800 text-volt">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold">{feature.title}</h3>
                      <span
                        className="rounded-full bg-volt/15 px-2 py-0.5 text-[10px] font-semibold text-volt"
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
        </div>
      </section>
    </div>
  );
}
