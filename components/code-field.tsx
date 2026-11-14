"use client";

import { useEffect, useState } from "react";

const RESEND_SECONDS = 60;
const CODE_TTL_MINUTES = 10;

export function CodeField({
  email,
  purpose,
  disabled = false,
}: {
  email: string;
  purpose: "register" | "reset";
  disabled?: boolean;
}) {
  const [sending, setSending] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  const send = async () => {
    if (sending || seconds > 0) return;
    setSending(true);
    setError(undefined);
    setNotice(undefined);

    try {
      const response = await fetch("/api/auth/code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, purpose }),
      });
      let data: { error?: string; cooldown?: number } = {};
      let isJson = true;
      try {
        data = (await response.json()) as typeof data;
      } catch {
        isJson = false;
      }
      if (!response.ok) {
        if (!isJson) {
          throw new Error(
            `服务无响应（HTTP ${response.status}）：通常是请求超时或网关错误，` +
              "请在服务器上执行 bash deploy.sh logs 查看日志",
          );
        }
        throw new Error(data.error || `验证码发送失败（HTTP ${response.status}）`);
      }
      setSeconds(data.cooldown || RESEND_SECONDS);
      setNotice(`验证码已发送，${CODE_TTL_MINUTES} 分钟内有效`);
    } catch (sendError) {
      setError(
        sendError instanceof Error ? sendError.message : "验证码发送失败",
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <label className="label" htmlFor="code">
        邮箱验证码
      </label>
      <div className="flex items-stretch gap-2">
        <input
          id="code"
          name="code"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          disabled={disabled}
          className="field flex-1 text-center tracking-[0.35em] placeholder:tracking-normal"
          placeholder="6 位验证码"
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={disabled || sending || seconds > 0 || !email}
          className="btn btn-ghost btn-sm shrink-0 px-4"
        >
          {sending ? "发送中…" : seconds > 0 ? `${seconds}s` : "发送验证码"}
        </button>
      </div>
      {error && <p className="mt-2 text-[11px] text-flame">{error}</p>}
      {notice && <p className="mt-2 text-[11px] text-volt">{notice}</p>}
    </div>
  );
}
