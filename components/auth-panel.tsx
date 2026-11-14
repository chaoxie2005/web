"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";

import {
  guestAction,
  loginAction,
  registerAction,
  type AuthState,
} from "@/app/actions/auth";
import { CodeField } from "@/components/code-field";

const initial: AuthState = {};

export function AuthPanel({
  next,
  confirmFailed = false,
  resetSuccess = false,
}: {
  next: string;
  confirmFailed?: boolean;
  resetSuccess?: boolean;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [loginState, login, loginPending] = useActionState(loginAction, initial);
  const [registerState, register, registerPending] = useActionState(
    registerAction,
    initial,
  );
  const [isGuestPending, startGuest] = useTransition();
  const [guestError, setGuestError] = useState<string>();

  const state = mode === "login" ? loginState : registerState;
  const pending = mode === "login" ? loginPending : registerPending;
  const busy = pending || isGuestPending;

  return (
    <div className="panel w-full max-w-md p-6 sm:p-8">
      <div className="flex items-center gap-2 text-volt">
        <span className="grid h-7 w-7 place-items-center rounded-xl bg-volt text-sm font-black text-ink">羽</span>
        <span className="text-sm font-semibold tracking-wide">羽球局</span>
      </div>

      <h1 className="mt-4 text-2xl font-extrabold tracking-tight">
        {mode === "login" ? "欢迎回来" : "创建你的球友档案"}
      </h1>
      <p className="mt-2 text-sm text-fog">
        {mode === "login"
          ? "登录后可以管理记分牌、分享大屏、保存比赛记录。"
          : "邮箱注册即可，也可以用游客身份先打一局。"}
      </p>

      {resetSuccess && (
        <p className="mt-4 rounded-xl border border-volt/30 bg-volt/10 px-3 py-2 text-xs text-volt">
          密码已重置，请用新密码登录。
        </p>
      )}

      <div className="mt-6 grid grid-cols-2 gap-1 rounded-2xl border border-line bg-court-950/60 p-1">
        {(["login", "register"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMode(tab)}
            className={`rounded-xl py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-volt focus-visible:outline-offset-2 active:opacity-90 ${
              mode === tab
                ? "bg-court-800 text-chalk"
                : "text-fog hover:text-chalk"
            }`}
          >
            {tab === "login" ? "登录" : "注册"}
          </button>
        ))}
      </div>

      <form
        action={mode === "login" ? login : register}
        className="mt-6 space-y-4"
      >
        <input type="hidden" name="next" value={next} />

        {mode === "register" && (
          <div>
            <label className="label" htmlFor="name">
              昵称（可不填）
            </label>
            <input
              id="name"
              name="name"
              className="field"
              placeholder="例如：小林"
              autoComplete="nickname"
            />
          </div>
        )}

        <div>
          <label className="label" htmlFor="email">
            邮箱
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

        <div>
          <label className="label" htmlFor="password">
            密码
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={6}
            className="field"
            placeholder={mode === "register" ? "至少 6 位" : "请输入密码"}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
        </div>

        {mode === "login" && (
          <div className="text-right">
            <Link
              href="/forgot-password"
              className="text-[11px] text-fog transition hover:text-volt"
            >
              忘记密码？
            </Link>
          </div>
        )}

        {mode === "register" && (
          <CodeField email={email} purpose="register" disabled={busy} />
        )}

        {confirmFailed && (
          <p className="rounded-xl border border-flame/30 bg-flame/10 px-3 py-2 text-xs text-flame">
            邮箱确认链接已失效，请重新登录或再次注册。
          </p>
        )}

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
          disabled={busy}
          className="btn btn-primary w-full"
        >
          {pending
            ? "处理中…"
            : mode === "login"
              ? "登录"
              : "注册并进入"}
        </button>
      </form>

      <div className="my-6 flex items-center gap-3 text-xs text-fog/60">
        <span className="h-px flex-1 bg-line" />
        或者
        <span className="h-px flex-1 bg-line" />
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setGuestError(undefined);
          startGuest(async () => {
            const result = await guestAction();
            if (result?.error) setGuestError(result.error);
          });
        }}
        className="btn btn-ghost w-full"
      >
        {isGuestPending ? "正在进入…" : "以游客身份先打一局"}
      </button>

      {guestError && (
        <p className="mt-3 rounded-xl border border-flame/30 bg-flame/10 px-3 py-2 text-xs text-flame">
          {guestError}
        </p>
      )}

      <p className="mt-6 text-center text-[11px] leading-relaxed text-fog/60">
        游客无需邮箱和密码。主动退出会永久清空本次账号和全部记分牌，再次进入将创建新游客。
      </p>
    </div>
  );
}
