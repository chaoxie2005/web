"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { ImageUploader } from "@/components/image-uploader";
import { FORUM_MAX_CONTENT, FORUM_MAX_TITLE } from "@/lib/scoring";
import type { ForumAttachment, ThreadRecord } from "@/lib/types";

function localDateTime(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString().slice(0, 16);
}

export function ThreadEditorDialog({
  open,
  onClose,
  defaultTitle,
  thread = null,
  isGuest = false,
}: {
  open: boolean;
  onClose: () => void;
  defaultTitle?: string;
  thread?: ThreadRecord | null;
  isGuest?: boolean;
}) {
  const router = useRouter();
  const isEdit = Boolean(thread);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [kind, setKind] = useState<"discussion" | "meetup">("discussion");
  const [startAt, setStartAt] = useState("");
  const [venue, setVenue] = useState("");
  const [gameType, setGameType] = useState<"singles" | "doubles">("doubles");
  const [skillLevel, setSkillLevel] = useState<"不限" | "入门" | "中级" | "进阶">("不限");
  const [spotsTotal, setSpotsTotal] = useState("3");
  const [feeNote, setFeeNote] = useState("");
  const [attachments, setAttachments] = useState<ForumAttachment[]>([]);
  const [existingIds, setExistingIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const titleLength = Array.from(title.trim()).length;
  const contentLength = Array.from(content.trim()).length;

  useEffect(() => {
    if (!open) return;
    setTitle(thread?.title ?? defaultTitle ?? "");
    setContent(thread?.content ?? "");
    setKind(thread?.meetup ? "meetup" : "discussion");
    setStartAt(thread?.meetup ? localDateTime(thread.meetup.startAt) : "");
    setVenue(thread?.meetup?.venue ?? "");
    setGameType(thread?.meetup?.gameType ?? "doubles");
    setSkillLevel(thread?.meetup?.skillLevel ?? "不限");
    setSpotsTotal(String(thread?.meetup?.spotsTotal ?? 3));
    setFeeNote(thread?.meetup?.feeNote ?? "");
    setAttachments(thread ? [...thread.attachments] : []);
    setExistingIds(thread ? thread.attachments.map((item) => item.id) : []);
    setUploading(false);
    setError(undefined);
    setPending(false);
  }, [open, defaultTitle, thread]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, pending, onClose]);

  if (!open) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      const meetup = kind === "meetup" ? {
        startAt: startAt ? new Date(startAt).toISOString() : "",
        venue,
        gameType,
        skillLevel,
        spotsTotal: Number(spotsTotal),
        feeNote,
      } : null;
      const keepAttachmentIds = attachments
        .filter((item) => existingIds.includes(item.id))
        .map((item) => item.id);
      const attachmentIds = attachments
        .filter((item) => !existingIds.includes(item.id))
        .map((item) => item.id);
      const response = await fetch(
        thread ? `/api/forum/threads/${thread.id}` : "/api/forum/threads",
        {
          method: thread ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            thread
              ? { title, content, keepAttachmentIds, attachmentIds, meetup }
              : { title, content, attachmentIds, meetup },
          ),
        },
      );
      const data = (await response.json().catch(() => ({}))) as {
        thread?: ThreadRecord;
        error?: string;
      };
      if (!response.ok || !data.thread) {
        throw new Error(data.error || (thread ? "保存失败" : "发布失败"));
      }
      onClose();
      router.refresh();
      if (!thread) router.push(`/forum/${data.thread.id}`);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : thread
            ? "保存失败"
            : "发布失败",
      );
      setPending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/75 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={() => {
        if (!pending) onClose();
      }}
    >
      <form
        onSubmit={submit}
        onClick={(event) => event.stopPropagation()}
        className="panel max-h-[92dvh] w-full max-w-xl space-y-5 overflow-y-auto p-6 sm:p-7"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold tracking-tight">
            {isEdit ? "编辑帖子" : "发帖子"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="min-h-11 min-w-11 rounded-full px-2 py-1 text-xs text-fog transition hover:text-chalk focus-visible:outline-2 focus-visible:outline-volt disabled:opacity-45"
          >
            关闭
          </button>
        </div>

        {!isEdit && (
          <fieldset>
            <legend className="label">帖子类型</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["discussion", "meetup"] as const).map((value) => (
                <label key={value} className={`flex min-h-11 items-center justify-center rounded-xl border px-3 text-sm font-semibold transition focus-within:outline-2 focus-within:outline-volt ${isGuest && value === "meetup" ? "cursor-not-allowed border-line text-fog/50" : kind === value ? "cursor-pointer border-volt bg-volt/10 text-volt" : "cursor-pointer border-line text-fog hover:text-chalk"}`}>
                  <input type="radio" name="thread-kind" value={value} checked={kind === value}
                    onChange={() => setKind(value)} disabled={pending || (isGuest && value === "meetup")} className="sr-only" />
                  {value === "meetup" ? "约球帖" : "普通帖"}
                </label>
              ))}
            </div>
            {isGuest && <p className="mt-2 text-xs text-fog">游客账号退出后会删除内容，约球帖需要正式账号发布。普通帖仍可发布。</p>}
          </fieldset>
        )}

        <div>
          <label className="label" htmlFor="thread-title">
            标题
          </label>
          <input
            id="thread-title"
            className="field"
            value={title}
            maxLength={FORUM_MAX_TITLE}
            disabled={pending}
            placeholder="一句话说清你要约什么球"
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>

        <div>
          <label className="label" htmlFor="thread-content">
            内容
          </label>
          <textarea
            id="thread-content"
            className="field min-h-36 resize-y"
            rows={5}
            value={content}
            maxLength={FORUM_MAX_CONTENT}
            disabled={pending}
            placeholder={kind === "meetup" ? "补充说明（可选）：集合方式、用球、联系人等。" : "聊聊装备、技术或比赛复盘。"}
            onChange={(event) => setContent(event.target.value)}
          />
          <p className="mt-1 text-right text-[11px] text-fog/60">
            {contentLength} / {FORUM_MAX_CONTENT} 字
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-fog/50">
            发布后将展示 IP 属地（省级）；原始 IP 仅用于安全审计，不对外展示。
          </p>
        </div>

        {kind === "meetup" && (
          <fieldset className="space-y-4 rounded-2xl border border-line bg-court-950/40 p-4">
            <legend className="px-1 text-sm font-bold text-volt">约球信息</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="meetup-start">时间</label>
                <input id="meetup-start" type="datetime-local" className="field min-h-11" value={startAt}
                  onChange={(event) => setStartAt(event.target.value)} disabled={pending} required />
              </div>
              <div>
                <label className="label" htmlFor="meetup-venue">场馆／地点</label>
                <input id="meetup-venue" className="field min-h-11" value={venue} maxLength={100}
                  onChange={(event) => setVenue(event.target.value)} disabled={pending} required placeholder="例如：体育中心 3 号场" />
              </div>
              <div>
                <label className="label" htmlFor="meetup-game-type">打法</label>
                <select id="meetup-game-type" className="field min-h-11" value={gameType}
                  onChange={(event) => setGameType(event.target.value as "singles" | "doubles")} disabled={pending}>
                  <option value="singles">单打</option><option value="doubles">双打</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="meetup-skill">适合水平</label>
                <select id="meetup-skill" className="field min-h-11" value={skillLevel}
                  onChange={(event) => setSkillLevel(event.target.value as typeof skillLevel)} disabled={pending}>
                  <option>不限</option><option>入门</option><option>中级</option><option>进阶</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="meetup-spots">还缺几人（1–30）</label>
                <input id="meetup-spots" type="number" inputMode="numeric" min={1} max={30} step={1}
                  className="field min-h-11" value={spotsTotal} onChange={(event) => setSpotsTotal(event.target.value)}
                  disabled={pending} required />
                <p className="mt-1 text-xs text-fog">发起人不占招募名额。</p>
              </div>
              <div>
                <label className="label" htmlFor="meetup-fee">费用说明（可选）</label>
                <input id="meetup-fee" className="field min-h-11" value={feeNote} maxLength={100}
                  onChange={(event) => setFeeNote(event.target.value)} disabled={pending} placeholder="例如：AA 平摊场地费" />
              </div>
            </div>
          </fieldset>
        )}

        <div>
          <span className="label">图片</span>
          <ImageUploader
            attachments={attachments}
            onChange={setAttachments}
            onBusyChange={setUploading}
            disabled={pending}
          />
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-flame/30 bg-flame/10 px-3 py-2 text-xs text-flame">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="btn btn-ghost btn-sm"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={
              pending ||
              uploading ||
              titleLength === 0 ||
              (contentLength === 0 && attachments.length === 0 && kind !== "meetup") ||
              (kind === "meetup" && (!startAt || !venue.trim() || !Number.isInteger(Number(spotsTotal)) || Number(spotsTotal) < 1 || Number(spotsTotal) > 30))
            }
            className="btn btn-primary btn-sm"
          >
            {pending
              ? isEdit
                ? "保存中…"
                : "发布中…"
              : uploading
                ? "图片上传中…"
                : isEdit
                  ? "保存"
                  : "发布"}
          </button>
        </div>
      </form>
    </div>
  );
}
