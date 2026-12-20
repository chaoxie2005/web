"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import {
  IconCalendar,
  IconForum,
  IconHome,
  IconPlus,
  IconScore,
  IconShield,
  IconUser,
} from "@/components/icons";
import { Logo } from "@/components/logo";
import { NavigationProgress } from "@/components/navigation-progress";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { UserMenu } from "@/components/user-menu";
import type { SessionUser } from "@/lib/types";

const NAV = [
  { href: "/", label: "首页", icon: IconHome },
  { href: "/boards", label: "记分牌", icon: IconScore },
  { href: "/calendar", label: "打球日历", icon: IconCalendar },
  { href: "/forum", label: "球友圈", icon: IconForum },
  { href: "/me", label: "我的", icon: IconUser },
];

export function SiteChrome({
  user,
  children,
}: {
  user: SessionUser | null;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const immersive = /\/boards\/[^/]+\/screen\/?$/.test(pathname);
  const nav = user?.isAdmin
    ? [...NAV, { href: "/admin", label: "管理", icon: IconShield }]
    : NAV;

  if (immersive) {
    return <>{children}</>;
  }

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  const hideBottomNav = pathname.startsWith("/login") || /^\/boards\/(?!new|review|deleted|archive)[^/]+(?:\/vision\/camera)?\/?$/.test(pathname);

  return (
    <div className="flex min-h-dvh flex-col">
      <NavigationProgress />
      <header
        style={{ viewTransitionName: "site-header" }}
        className="site-navigation sticky top-0 z-40 border-b border-line/70 bg-ink/90 shadow-sm backdrop-blur-sm"
      >
        <div className="shell flex h-16 items-center justify-between gap-2">
          <div className="flex items-center gap-4">
            <Logo />
            <nav className="hidden items-center gap-1 lg:flex">
              {nav.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive(item.href) ? "page" : undefined}
                  transitionTypes={["page-nav"]}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold tracking-wide transition focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-2 motion-safe:active:scale-[0.98] motion-reduce:transform-none ${
                    isActive(item.href)
                      ? "border border-line bg-court-800 text-chalk shadow-xs ring-1 ring-white/5"
                      : "text-fog hover:bg-court-900/60 hover:text-chalk"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <ThemeSwitcher />
            <Link
              href={user ? "/calendar" : "/login?next=/calendar"}
              transitionTypes={["page-nav"]}
              className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold lg:hidden ${
                isActive("/calendar")
                  ? "border-volt/60 bg-volt/15 text-volt"
                  : "border-line bg-court-900/60 text-fog hover:text-chalk"
              }`}
            >
              <IconCalendar className="h-4 w-4" />
              日历
            </Link>
            {!pathname.startsWith("/boards") && (
              <Link
                href={user ? "/boards/new" : "/login?next=/boards/new"}
                className="btn btn-primary btn-sm hidden xl:inline-flex"
              >
                <IconPlus className="h-4 w-4" />
                新建记分牌
              </Link>
            )}
            {user ? (
              <UserMenu user={user} />
            ) : (
              <Link href="/login" className="btn btn-ghost btn-sm">
                登录 / 注册
              </Link>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 pb-24 lg:pb-12">{children}</main>

      <footer className="border-t border-line/60 py-8">
        <div className="shell flex items-center justify-center text-center">
          <p className="text-xs font-medium text-fog sm:text-sm">
            <span className="font-bold text-chalk">羽球局</span>
            <span className="mx-2 text-line">/</span>
            <span>记分、看球、约一场</span>
          </p>
        </div>
      </footer>

      {!hideBottomNav && (
        <nav
          style={{ viewTransitionName: "site-bottom-nav" }}
          className="mobile-match-nav fixed inset-x-0 bottom-0 z-40 border-t border-line/70 bg-ink/90 pb-[env(safe-area-inset-bottom)] shadow-lg backdrop-blur-sm lg:hidden"
        >
          <div
            className={`mx-auto grid max-w-md ${
              nav.length > 5 ? "grid-cols-5" : "grid-cols-4"
            }`}
          >
            {nav.filter((item) => item.href !== "/calendar").map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  transitionTypes={["page-nav"]}
                  className="group flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-medium transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-volt motion-safe:active:scale-[0.92] motion-reduce:transform-none"
                >
                  <span
                    className={`flex h-7 w-12 items-center justify-center rounded-full transition-transform transition-colors duration-200 ease-out motion-reduce:transition-none ${
                      active
                        ? "bottom-nav-active bg-volt/15 text-volt ring-1 ring-volt/20 scale-100"
                        : "text-fog scale-90 group-hover:text-chalk"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <span
                    className={`text-[10px] tracking-tight transition-colors duration-150 ${
                      active ? "font-bold text-volt" : "text-fog group-hover:text-chalk"
                    }`}
                  >
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
