"use client";

import { useEffect, useRef, useState } from "react";

export type ThemeKey = "system" | "dark" | "light" | "sand" | "cyber" | "wimbledon" | "glacier";

export interface ThemeOption {
  id: ThemeKey;
  name: string;
  tagline: string;
  bgHex: string;
  accentHex: string;
}

export const THEMES: ThemeOption[] = [
  {
    id: "system",
    name: "跟随系统",
    tagline: "根据设备自动切换明暗",
    bgHex: "bg-[#061612]",
    accentHex: "bg-[#f4f6f9]",
  },
  {
    id: "dark",
    name: "夜场墨绿",
    tagline: "深绿球场与青柠绿",
    bgHex: "bg-[#061612]",
    accentHex: "bg-[#c9f65a]",
  },
  {
    id: "light",
    name: "晨光纯白",
    tagline: "透亮清爽 · 晨光白与翠绿",
    bgHex: "bg-[#f4f6f9]",
    accentHex: "bg-[#00b875]",
  },
  {
    id: "sand",
    name: "暖阳纸感",
    tagline: "自然温润 · 燕麦暖沙与焦橙",
    bgHex: "bg-[#f5f0e6]",
    accentHex: "bg-[#d9531e]",
  },
  {
    id: "cyber",
    name: "紫夜霓虹",
    tagline: "潮流电竞 · 暗夜紫与电光粉",
    bgHex: "bg-[#0e0b16]",
    accentHex: "bg-[#a855f7]",
  },
];

export function ThemeSwitcher({ className = "" }: { className?: string }) {
  const [current, setCurrent] = useState<ThemeKey>("system");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      let saved = localStorage.getItem("badminton_theme") as ThemeKey | null;
      if (saved === "wimbledon") saved = "sand";
      if (saved === "glacier") saved = "cyber";
      if (saved && THEMES.some(t => t.id === saved)) setCurrent(saved);
    } catch { /* Use the system setting. */ }
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const update = () => {
      if (!localStorage.getItem("badminton_theme")) {
        document.documentElement.dataset.theme = media.matches ? "light" : "dark";
      }
    };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    const handleClickOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("click", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("click", handleClickOutside);
    };
  }, [open]);

  const selectTheme = (theme: ThemeKey) => {
    setCurrent(theme);
    setOpen(false);
    const apply = () => {
      const system = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
      document.documentElement.dataset.theme = theme === "system" ? system : theme;
      try {
        if (theme === "system") localStorage.removeItem("badminton_theme");
        else localStorage.setItem("badminton_theme", theme);
      } catch {
        // ignore
      }
    };

    if (
      typeof document !== "undefined" &&
      "startViewTransition" in document &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      (document as unknown as { startViewTransition: (cb: () => void) => void }).startViewTransition(() => {
        apply();
      });
    } else {
      apply();
    }
  };

  const activeOption = THEMES.find((t) => t.id === current) ?? THEMES[0];

  return (
    <div className={`relative ${className}`} ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`切换主题，当前：${activeOption.name}`}
        className="inline-flex min-h-10 sm:min-h-9 items-center gap-1.5 sm:gap-2 rounded-full border border-line bg-court-900/80 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-chalk shadow-xs transition hover:border-fog/40 hover:bg-court-800 focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-2 motion-safe:active:scale-[0.98] motion-reduce:transform-none"
      >
        <span
          className="flex h-3 w-4 shrink-0 overflow-hidden rounded-xs ring-1 ring-white/20"
          aria-hidden="true"
        >
          <span className={`w-1/2 ${activeOption.bgHex}`} />
          <span className={`w-1/2 ${activeOption.accentHex}`} />
        </span>
        <span className="hidden sm:inline">{activeOption.name}</span>
        <svg
          className={`h-3 w-3 text-fog transition motion-reduce:transform-none ${open ? "rotate-180" : ""}`}
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-ink/30 sm:hidden"
            aria-hidden="true"
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            aria-label="选择主题"
            className="fixed inset-x-4 top-18 z-50 mx-auto max-w-[280px] overflow-hidden rounded-2xl border border-line bg-court-900/98 p-1.5 shadow-lg sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-60 sm:max-w-none"
          >
            <div className="px-2.5 py-1.5">
              <p className="text-[11px] font-medium text-fog">
                选择主题风格
              </p>
            </div>
            {THEMES.map((theme) => {
              const isSelected = theme.id === current;
              return (
                <button
                  key={theme.id}
                  type="button"
                  role="menuitem"
                  onClick={() => selectTheme(theme.id)}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2.5 text-left text-xs transition focus-visible:outline-2 focus-visible:outline-volt motion-safe:active:scale-[0.98] motion-reduce:transform-none ${
                    isSelected
                      ? "bg-court-800 font-bold text-chalk ring-1 ring-volt/30"
                      : "text-fog hover:bg-court-800/60 hover:text-chalk"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="flex h-4 w-6 shrink-0 overflow-hidden rounded-md border border-line ring-1 ring-white/10"
                      aria-hidden="true"
                    >
                      <span className={`w-1/2 ${theme.bgHex}`} />
                      <span className={`w-1/2 ${theme.accentHex}`} />
                    </span>
                    <div>
                      <p className="font-semibold text-chalk">{theme.name}</p>
                      <p className="text-[10px] text-fog/80">{theme.tagline}</p>
                    </div>
                  </div>
                  {isSelected && (
                    <span className="text-xs text-volt font-bold" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
