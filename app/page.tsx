import { SceneLoader } from "@/components/three/scene-loader";
import Link from "next/link";

import { HeroScorePreview } from "@/components/hero-score-preview";
import {
  IconChevronRight,
  IconForum,
  IconCalendar,
  IconExpand,
  IconLive,
  IconPlus,
} from "@/components/icons";
import { getSessionUser } from "@/lib/auth";
import { listMyBoards, countBoardsThisMonth } from "@/lib/boards";
import { deriveState } from "@/lib/scoring";

export const dynamic = "force-dynamic";

const FEATURES = [
  { icon: IconExpand, title: "大屏看分", desc: "电视、平板实时同步", href: "/boards", suffix: "screen" },
  { icon: IconLive, title: "多机位回放", desc: "连接拍摄手机，慢放判线", href: "/boards", suffix: "vision" },
  { icon: IconCalendar, title: "打球日历", desc: "记录每次上场时长", href: "/calendar" },
  { icon: IconForum, title: "球友约球", desc: "找搭档，约场地", href: "/forum" },
];

export default async function HomePage() {
  const user = await getSessionUser();
  const [boards, monthCount] = user
    ? await Promise.all([listMyBoards(user.id, 3), countBoardsThisMonth(user.id)])
    : [[], 0] as const;
  const matches = boards.map(deriveState).sort((a, b) => Number(b.status === "live") - Number(a.status === "live"));
  const current = matches.find(match => match.status === "live");

  return (
    <div className="match-home">
      <section className="shell py-4 sm:py-7">
        <div className="match-hero">
          <div className="hero-copy">
            <p className="broadcast-label">羽球局　/　BADMINTON</p>
            <h1>每一分，<br/><span>都看得清。</span></h1>
            <p className="hero-description">手机计分，大屏同步。<br/>切换机位，慢放看清每一次落点。</p>
            <div className="flex flex-wrap gap-2">
              <Link href={user ? "/boards/new" : "/login?next=/boards/new"} className="btn hero-start">
                <IconPlus className="size-4"/> 开始比赛
              </Link>
              <Link href={current ? `/boards/${current.id}` : "/boards"} className="btn hero-boards">
                {current ? "继续比赛" : "我的记分牌"} <IconChevronRight className="size-4" />
              </Link>
            </div>
          </div>
          <SceneLoader/>
        </div>
      </section>

      {boards.length > 0 && (
        <section className="shell pb-8">
          <div className="flex items-end justify-between">
            <h2 className="text-lg font-bold tracking-tight">近期比赛</h2>
            <span className="mr-auto ml-4 text-sm text-fog">本月新建 {monthCount} 场</span>
            <Link
              href="/boards"
              className="flex items-center gap-1 text-xs text-fog hover:text-chalk"
            >
              全部
              <IconChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="stagger mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {matches.map((state) => {
              return (
                <Link
                  key={state.id}
                  href={`/boards/${state.id}`}
                  className="panel recent-match group p-4 transition hover:border-volt/30"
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
                  href={feature.suffix && current ? `/boards/${current.id}/${feature.suffix}` : feature.href}
                  className="panel arena-tool group flex items-center gap-3 p-4 transition hover:border-fog/30"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-court-800 text-volt">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold">{feature.title}</h3>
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
