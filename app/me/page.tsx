import Link from "next/link";

import { IconChevronRight, IconPlus } from "@/components/icons";
import { LogoutForm } from "@/components/logout-form";
import { requireUser } from "@/lib/auth";
import { listMyBoards } from "@/lib/boards";
import { deriveState } from "@/lib/scoring";

export const dynamic = "force-dynamic";
export const metadata = { title: "我的" };

export default async function MePage() {
  const user = await requireUser("/me");
  const boards = await listMyBoards(user.id);
  const states = boards.map(deriveState);
  const finished = states.filter((state) => state.status === "finished").length;
  const rallies = states.reduce(
    (sum, state) => sum + state.pointsA + state.pointsB,
    0,
  );

  return (
    <div className="shell max-w-4xl py-8 sm:py-10">
      <div className="panel relative overflow-hidden p-6 sm:p-8">
        <div className="court-lines pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative flex flex-wrap items-center gap-5">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-3xl bg-volt text-2xl font-black text-ink">
            {Array.from(user.name)[0] ?? "球"}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-extrabold tracking-tight sm:text-2xl">
                {user.name}
              </h1>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  user.isGuest
                    ? "bg-sun/15 text-sun"
                    : "bg-volt/15 text-volt"
                }`}
              >
                {user.isGuest ? "游客" : "注册球友"}
              </span>
            </div>
            <p className="mt-1 truncate text-xs text-fog">
              {user.isGuest ? "游客临时身份，无需邮箱和密码" : user.email}
            </p>
          </div>
          <Link
            href="/boards/new"
            className="btn btn-primary btn-sm shrink-0"
          >
            <IconPlus className="h-4 w-4" />
            新建记分牌
          </Link>
        </div>

        <dl className="relative mt-8 grid grid-cols-3 gap-1 sm:gap-3 border-t border-line/60 pt-5">
          {[
            { label: "记分牌", value: boards.length },
            { label: "已完成", value: finished },
            { label: "累计回合", value: rallies },
          ].map((item) => (
            <div key={item.label}>
              <dt className="text-[11px] text-fog">{item.label}</dt>
              <dd className="stat-num mt-1 text-2xl font-black">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <section className="panel p-5 sm:p-6">
          <h2 className="text-sm font-semibold">账号与安全</h2>

          <dl className="mt-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-fog">登录方式</dt>
              <dd className="text-chalk">
                {user.isGuest
                  ? "游客临时身份"
                  : "邮箱 + 密码"}
              </dd>
            </div>
            {!user.isGuest && (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-fog">邮箱</dt>
                <dd className="truncate text-chalk">{user.email ?? "未设置"}</dd>
              </div>
            )}
          </dl>

          <div className="mt-5 divide-y divide-line/60 border-t border-line/60">
            <Link
              href="/me/name"
              className="flex items-center justify-between gap-3 py-3.5 text-xs transition hover:text-volt"
            >
              <span className="shrink-0">修改昵称</span>
              <span className="flex min-w-0 items-center gap-2 text-fog">
                <span className="truncate">{user.name}</span>
                <IconChevronRight className="h-3.5 w-3.5 shrink-0" />
              </span>
            </Link>
            {!user.isGuest && user.email && (
              <Link
                href="/me/password"
                className="flex items-center justify-between gap-3 py-3.5 text-xs transition hover:text-volt"
              >
                <span>修改密码</span>
                <IconChevronRight className="h-3.5 w-3.5 text-fog" />
              </Link>
            )}
          </div>

          {user.isGuest && (
            <div className="mt-5 border-t border-line/60 pt-4">
              <p className="text-xs leading-relaxed text-fog">
                主动退出会清空本次游客账号、记分牌、打球日历和论坛内容，无法恢复。再次进入将创建新的游客身份。
              </p>
            </div>
          )}

          <div className="mt-5 border-t border-line/60 pt-4">
            <LogoutForm key={user.id} userId={user.id} isGuest={user.isGuest} />
          </div>
        </section>

        <section className="panel p-5 sm:p-6">
          <h2 className="text-sm font-semibold">快捷入口</h2>
          <div className="mt-3 divide-y divide-line/60">
            {[
              { href: "/boards", label: "我的记分牌", hint: `${boards.length} 块` },
              { href: "/boards/new", label: "新建记分牌", hint: "30 秒开局" },
              { href: "/forum", label: "球友论坛", hint: "发帖 · 约球" },
              { href: "/me/posts", label: "我的帖子", hint: "编辑 · 删除" },
              ...(user.isAdmin
                ? [{ href: "/admin", label: "管理后台", hint: "内容审核" }]
                : []),
              { href: "/injuries", label: "伤病科普", hint: "开发中" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center justify-between gap-3 py-3 text-xs transition hover:text-volt"
              >
                <span>{item.label}</span>
                <span className="flex items-center gap-1 text-fog/60">
                  {item.hint}
                  <IconChevronRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
