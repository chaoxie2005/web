"use client";

import { useActionState, useEffect, useState } from "react";

import {
  changePasswordAction,
  type AuthState,
} from "@/app/actions/auth";
import { FormMessage } from "@/components/form-message";

const initial: AuthState = {};

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(
    changePasswordAction,
    initial,
  );
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  useEffect(() => {
    if (!state.notice) return;
    setCurrent("");
    setPassword("");
    setConfirm("");
  }, [state]);

  return (
    <form action={action} className="mt-4 space-y-3">
      <div>
        <label className="label" htmlFor="current-password">
          当前密码
        </label>
        <input
          id="current-password"
          name="current"
          type="password"
          required
          className="field"
          placeholder="请输入当前密码"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="new-password">
            新密码
          </label>
          <input
            id="new-password"
            name="password"
            type="password"
            required
            minLength={6}
            className="field"
            placeholder="至少 6 位"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="confirm-password">
            确认新密码
          </label>
          <input
            id="confirm-password"
            name="confirm"
            type="password"
            required
            minLength={6}
            className="field"
            placeholder="再输一次"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </div>
      </div>

      <FormMessage state={state} />

      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary btn-sm"
      >
        {pending ? "保存中…" : "修改密码"}
      </button>
    </form>
  );
}
