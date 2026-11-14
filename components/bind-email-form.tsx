"use client";

import { useActionState } from "react";

import { bindEmailAction, type AuthState } from "@/app/actions/auth";

const initial: AuthState = {};

export function BindEmailForm() {
  const [state, action, pending] = useActionState(bindEmailAction, initial);

  return (
    <form action={action} className="mt-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="bind-email">
            绑定邮箱
          </label>
          <input
            id="bind-email"
            name="email"
            type="email"
            required
            className="field"
            placeholder="you@example.com"
            autoComplete="email"
          />
        </div>
        <div>
          <label className="label" htmlFor="bind-password">
            设置密码
          </label>
          <input
            id="bind-password"
            name="password"
            type="password"
            required
            minLength={6}
            className="field"
            placeholder="至少 6 位"
            autoComplete="new-password"
          />
        </div>
      </div>

      {state.error && (
        <p className="rounded-xl border border-flame/30 bg-flame/10 px-3 py-2 text-xs text-flame">
          {state.error}
        </p>
      )}
      {state.notice && (
        <p className="rounded-xl border border-volt/30 bg-volt/10 px-3 py-2 text-xs text-volt">
          {state.notice}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary btn-sm"
      >
        {pending ? "提交中…" : "绑定邮箱，保存战绩"}
      </button>
    </form>
  );
}
