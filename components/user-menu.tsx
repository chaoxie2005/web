"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { LogoutForm } from "@/components/logout-form";
import type { SessionUser } from "@/lib/types";

export function UserMenu({ user }: { user: SessionUser }) {
  const [open, setOpen] = useState(false);
  const [logoutConfirming, setLogoutConfirming] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The modal owns outside clicks and Escape until it has closed.
    if (!open || logoutConfirming) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, logoutConfirming]);

  return (
    <div className="relative" ref={root}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex cursor-pointer items-center gap-2 rounded-full border border-line bg-court-900/60 py-1 pr-3 pl-1 transition hover:border-fog/40 focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-2 motion-safe:active:scale-95 motion-reduce:transform-none"
      >
        <span className="grid h-7 w-7 place-items-center rounded-full bg-volt text-xs font-bold text-ink">
          {Array.from(user.name)[0] ?? "球"}
        </span>
        <span className="max-w-24 truncate text-xs font-medium text-chalk">
          {user.name}
        </span>
        <span className="text-[10px] leading-none text-fog">▾</span>
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute right-0 z-50 mt-2 overflow-hidden rounded-2xl border border-line bg-court-900 p-1 shadow-2xl ${user.isGuest ? "w-64" : "w-40"}`}
        >
          <Link
            role="menuitem"
            href="/me"
            onClick={() => setOpen(false)}
            className="block rounded-xl px-3 py-2 text-xs text-chalk transition hover:bg-court-800"
          >
            我的
          </Link>
          {user.isAdmin && (
            <Link
              role="menuitem"
              href="/admin"
              onClick={() => setOpen(false)}
              className="block rounded-xl px-3 py-2 text-xs text-volt transition hover:bg-court-800"
            >
              管理后台
            </Link>
          )}
          <LogoutForm
            key={user.id}
            userId={user.id}
            isGuest={user.isGuest}
            menu
            onConfirmationChange={setLogoutConfirming}
          />
        </div>
      )}
    </div>
  );
}
