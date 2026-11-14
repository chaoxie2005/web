"use client";

import { useEffect, useState } from "react";

export function FormMessage({
  state,
}: {
  state: { error?: string; notice?: string };
}) {
  const message = state.error ?? state.notice;
  const isError = Boolean(state.error);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!message) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 5000);
    return () => window.clearTimeout(timer);
  }, [state, message]);

  if (!message || !visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-start justify-between gap-3 rounded-xl border px-3 py-2 text-xs ${
        isError
          ? "border-flame/30 bg-flame/10 text-flame"
          : "border-volt/30 bg-volt/10 text-volt"
      }`}
    >
      <span className="leading-relaxed">{message}</span>
      <button
        type="button"
        onClick={() => setVisible(false)}
        aria-label="关闭提示"
        className="-mt-0.5 shrink-0 text-sm leading-none opacity-60 transition hover:opacity-100"
      >
        ×
      </button>
    </div>
  );
}
