"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { meetupStatus } from "@/lib/meetup-status";
import type { MeetupSummary } from "@/lib/types";

function displayTime(startAt: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric", month: "long", day: "numeric", weekday: "short",
    hour: "2-digit", minute: "2-digit",
  }).format(new Date(startAt));
}

export function MeetupDetails({
  threadId,
  authorId,
  currentUserId,
  isGuest,
  initialMeetup,
  initialJoined,
}: {
  threadId: string;
  authorId: string;
  currentUserId: string | null;
  isGuest: boolean;
  initialMeetup: MeetupSummary;
  initialJoined: boolean;
}) {
  const router = useRouter();
  const [meetup, setMeetup] = useState(initialMeetup);
  const [joined, setJoined] = useState(initialJoined);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const isOwner = currentUserId === authorId;
  const status = meetupStatus(meetup);

  const change = async (method: "POST" | "DELETE" | "PATCH") => {
    if (pending) return;
    if (method === "PATCH" && !window.confirm("确定关闭这个约球帖的招募吗？已参加的球友不会被移除。")) return;
    setPending(true);
    setError(undefined);
    try {
      const response = await fetch(`/api/forum/threads/${threadId}/signup`, { method });
      const data = (await response.json().catch(() => ({}))) as {
        meetup?: MeetupSummary;
        joined?: boolean;
        error?: string;
      };
      if (!response.ok || !data.meetup) throw new Error(data.error || "操作失败，请重试");
      setMeetup(data.meetup);
      if (typeof data.joined === "boolean") setJoined(data.joined);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作失败，请重试");
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="mt-5 rounded-2xl border border-volt/25 bg-volt/5 p-4 sm:p-5" aria-label="约球信息">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-chalk">约球信息</h2>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${status === "招募中" ? "bg-volt/15 text-volt" : "bg-court-800 text-fog"}`}>
          {status}
        </span>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <div><dt className="text-fog">时间</dt><dd className="mt-1 font-medium text-chalk">{displayTime(meetup.startAt)}</dd></div>
        <div><dt className="text-fog">场馆／地点</dt><dd className="mt-1 break-words font-medium text-chalk">{meetup.venue}</dd></div>
        <div><dt className="text-fog">打法 · 水平</dt><dd className="mt-1 font-medium text-chalk">{meetup.gameType === "singles" ? "单打" : "双打"} · {meetup.skillLevel}</dd></div>
        <div><dt className="text-fog">招募进度</dt><dd className="mt-1 font-medium text-chalk">已参加 {meetup.joinedCount} / {meetup.spotsTotal} 人 · 还缺 {Math.max(0, meetup.spotsTotal - meetup.joinedCount)} 人</dd></div>
        {meetup.feeNote && <div className="sm:col-span-2"><dt className="text-fog">费用说明</dt><dd className="mt-1 break-words font-medium text-chalk">{meetup.feeNote}</dd></div>}
      </dl>
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line/60 pt-4">
        {isOwner ? (
          <>
            <span className="text-sm text-fog">你是发起人，无需报名。</span>
            {!meetup.isClosed && <button type="button" onClick={() => void change("PATCH")} disabled={pending}
              className="btn btn-ghost min-h-11 disabled:opacity-45">{pending ? "处理中…" : "关闭招募"}</button>}
          </>
        ) : joined ? (
          <button type="button" onClick={() => void change("DELETE")} disabled={pending}
            className="btn btn-ghost min-h-11 disabled:opacity-45">{pending ? "处理中…" : "退出约球"}</button>
        ) : !currentUserId && status === "招募中" ? (
          <Link href={`/login?next=${encodeURIComponent(`/forum/${threadId}`)}`} className="btn btn-primary min-h-11">登录后参加</Link>
        ) : isGuest && status === "招募中" ? (
          <div className="flex flex-col gap-2"><p className="text-sm text-fog">游客身份会在退出时删除，不能参加约球。请先退出游客身份，再注册或登录正式账号。</p><Link href="/me" className="btn btn-ghost min-h-11 self-start">前往账号页面</Link></div>
        ) : currentUserId && status === "招募中" ? (
          <button type="button" onClick={() => void change("POST")} disabled={pending}
            className="btn btn-primary min-h-11 w-full sm:w-auto disabled:opacity-45">{pending ? "参加中…" : "参加约球"}</button>
        ) : <p className="text-sm text-fog">{status === "已满员" ? "名额已满，暂时无法参加。" : status === "报名截止" ? "约球时间已到，报名已经截止。" : status === "已开始" ? "约球已经开始，无法再报名。" : "发起人已关闭招募。"}</p>}
        {joined && <span className="text-sm font-semibold text-volt">你已参加</span>}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-flame">{error}</p>}
    </section>
  );
}
