"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);

  // When pathname or searchParams change, conclude the progress bar and clear navigating state
  useEffect(() => {
    document.body.classList.remove("is-navigating");
    if (!loading) return;
    setProgress(100);
    const timeout = setTimeout(() => {
      setLoading(false);
      setProgress(0);
    }, 200);
    return () => clearTimeout(timeout);
  }, [pathname, searchParams]);

  // Intercept internal link clicks to trigger instant visual feedback
  useEffect(() => {
    let safetyTimer: ReturnType<typeof setTimeout> | undefined;

    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = (event.target as HTMLElement).closest("a");
      if (!target || !target.href) return;

      const url = new URL(target.href, window.location.href);
      // Only trigger for same-origin internal navigations that change the path
      if (
        url.origin === window.location.origin &&
        !target.hasAttribute("download") &&
        target.target !== "_blank" &&
        (url.pathname !== window.location.pathname || url.search !== window.location.search)
      ) {
        document.body.classList.add("is-navigating");
        startTransition(() => {
          setLoading(true);
          setProgress(25);
          setTimeout(() => setProgress(70), 80);
        });

        // Safety fallback: clear class if navigation is canceled or hangs
        clearTimeout(safetyTimer);
        safetyTimer = setTimeout(() => {
          document.body.classList.remove("is-navigating");
        }, 1500);
      }
    };

    document.addEventListener("click", handleClick, { capture: true });
    return () => {
      clearTimeout(safetyTimer);
      document.removeEventListener("click", handleClick, { capture: true });
      document.body.classList.remove("is-navigating");
    };
  }, []);

  if (!loading && progress === 0) return null;

  return (
    <div
      role="progressbar"
      aria-hidden="true"
      className="fixed inset-x-0 top-0 z-50 h-[2.5px] pointer-events-none overflow-hidden bg-transparent"
    >
      <div
        className="h-full w-full origin-left bg-volt shadow-xs transition-transform transition-opacity duration-200 ease-out motion-reduce:hidden"
        style={{
          transform: `scaleX(${progress / 100})`,
          opacity: progress === 100 ? 0 : 1,
        }}
      />
    </div>
  );
}
