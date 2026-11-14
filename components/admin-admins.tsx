"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { AdminEntry } from "@/lib/admin-store";

export function AdminAdmins({
  admins,
  currentEmail,
}: {
  admins: AdminEntry[];
  currentEmail: string | null;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const selfEmail = currentEmail?.trim().toLowerCase() ?? null;

  const grant = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const response = await fetch("/api/admin/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || "授权失败");
      }
      setEmail("");
      setNotice("已添加管理员，对方刷新页面后即可看到管理后台。");
      router.refresh();
    } catch (grantError) {
      setError(grantError instanceof Error ? grantError.message : "授权失败");
    } finally {
      setPending(false);
    }
  };

  const remove = async (entry: AdminEntry) => {
    if (removing) return;
    if (!window.confirm(`确定移除 ${entry.email} 的管理员权限吗？`)) return;
    setRemoving(entry.email);
    setError(undefined);
    setNotice(undefined);
    try {
      const response = await fetch(
        `/api/admin/admins?email=${encodeURIComponent(entry.email)}`,
        { method: "DELETE" },
      );
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || "移除失败");
      }
      setNotice("已移除管理员权限。");
      router.refresh();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "移除失败");
    } finally {
      setRemoving(null);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={grant} className="panel space-y-3 p-5">
        <div>
          <label className="label" htmlFor="admin-email">
            授权新管理员
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="admin-email"
              type="email"
              className="field min-w-0 flex-1"
              value={email}
              placeholder="对方已注册账号的邮箱"
              disabled={pending}
              onChange={(event) => setEmail(event.target.value)}
            />
            <button
              type="submit"
              disabled={pending || !email.trim()}
              className="btn btn-primary btn-sm shrink-0"
            >
              {pending ? "添加中…" : "添加"}
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-fog/60">
            对方需要先注册正式账号（游客不能授权），授权后刷新页面生效。
          </p>
        </div>
        {error && (
          <p className="rounded-xl border border-flame/30 bg-flame/10 px-3 py-2 text-xs text-flame">
            {error}
          </p>
        )}
        {notice && (
          <p className="rounded-xl border border-volt/30 bg-volt/10 px-3 py-2 text-xs text-volt">
            {notice}
          </p>
        )}
      </form>

      <div className="panel divide-y divide-line/60 p-2">
        {admins.map((entry) => {
          const isSelf = selfEmail === entry.email;
          return (
            <div
              key={entry.email}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-chalk">
                  {entry.email}
                  {isSelf ? "（我）" : ""}
                </p>
                <p className="mt-0.5 text-[11px] text-fog">
                  {entry.name}
                  {entry.source === "env"
                    ? " · 内置管理员（ADMIN_EMAILS）"
                    : " · 后台授权"}
                </p>
              </div>
              {entry.source === "env" ? (
                <span className="chip shrink-0 text-[10px]">内置</span>
              ) : (
                <button
                  type="button"
                  onClick={() => void remove(entry)}
                  disabled={removing === entry.email}
                  className="shrink-0 text-[11px] text-flame/70 transition hover:text-flame disabled:opacity-45"
                >
                  {removing === entry.email ? "移除中…" : "移除"}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-[11px] leading-relaxed text-fog/50">
        内置管理员来自环境变量 `ADMIN_EMAILS`，需要修改配置并重启服务；后台授权的管理员可以随时移除。
      </p>
    </div>
  );
}
