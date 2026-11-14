"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import {
  resetPasswordAction,
  type AuthState,
} from "@/app/actions/auth";
import { CodeField } from "@/components/code-field";

const initial: AuthState = {};

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(
    resetPasswordAction,
    initial,
  );
  const [email, setEmail] = useState("");

  return (
    <form action={action} className="panel space-y-4 p-6 sm:p-8">
      <div>
        <label className="label" htmlFor="email">
          注册邮箱
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          className="field"
          placeholder="you@example.com"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>

      <CodeField email={email} purpose="reset" disabled={pending} />

      <div>
        <label className="label" htmlFor="password">
          新密码
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={6}
          className="field"
          placeholder="至少 6 位"
          autoComplete="new-password"
        />
      </div>

      <div>
        <label className="label" htmlFor="confirm">
          确认新密码
        </label>
        <input
          id="confirm"
          name="confirm"
          type="password"
          required
          minLength={6}
          className="field"
          placeholder="再输一次"
          autoComplete="new-password"
        />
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
        className="btn btn-primary w-full"
      >
        {pending ? "正在重置…" : "重置密码"}
      </button>

      <p className="text-center text-[11px] text-fog">
        想起来了？
        <Link href="/login" className="ml-1 text-volt">
          返回登录
        </Link>
      </p>
    </form>
  );
}
