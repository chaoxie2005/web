"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { BoardQr } from "@/components/board-qr";
import { VisionLineCheck } from "@/components/vision-line-check";
import type { LineCall } from "@/lib/vision-geometry";
import type { Side, VisionReview, VisionSession } from "@/lib/types";

async function jsonRequest<T>(url: string, method = "GET", body?: object): Promise<T> {
  const response = await fetch(url, {
    method, cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "操作失败，请重试");
  return data as T;
}

export function VisionConsole({ boardId, boardName, playerA, playerB }: {
  boardId: string; boardName: string; playerA: string; playerB: string;
}) {
  const base = `/api/boards/${boardId}/vision`;
  const [session, setSession] = useState<VisionSession | null>(null);
  const [reviews, setReviews] = useState<VisionReview[]>([]);
  const [expandedReviewId, setExpandedReviewId] = useState<string | null>(null);
  const [visibleReviewCount, setVisibleReviewCount] = useState(5);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [shareOrigin, setShareOrigin] = useState("");
  const [lineCall, setLineCall] = useState<LineCall>("uncertain");
  const [lastHitter, setLastHitter] = useState<Side | null>(null);
  const [landingCourt, setLandingCourt] = useState<Side | null>(null);

  const refresh = useCallback(async () => {
    const data = await jsonRequest<{ session: VisionSession | null; reviews: VisionReview[] }>(base);
    setSession(data.session);
    setReviews(data.reviews);
    setLoading(false);
  }, [base]);

  useEffect(() => {
    setShareOrigin(window.location.origin);
    void refresh().catch((cause) => { setError(cause instanceof Error ? cause.message : "读取失败"); setLoading(false); });
    const timer = window.setInterval(() => void refresh().catch(() => undefined), 2500);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (session?.review?.id) setExpandedReviewId(session.review.id);
  }, [session?.review?.id]);

  const action = async (method: string, path = "", body?: object) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await jsonRequest(base + path, method, body);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作失败");
    } finally { setBusy(false); }
  };

  const close = () => {
    if (window.confirm("结束多机位会话？本次复核录像也会清除。")) void action("DELETE");
  };

  const decide = async (decision: Side | "unknown") => {
    const review = session?.review;
    if (!review || !window.confirm(decision === "unknown" ? "确定不计分并结束本次复核？" : `确认给 ${decision === "A" ? playerA : playerB} 加 1 分？`)) return;
    setBusy(true); setError("");
    try {
      await jsonRequest(base + "/review", "PATCH", { reviewId: review.id, decision });
      setNotice(decision === "unknown" ? "本次复核已结束，比分未变化。" : "已计入记分牌，可在记分牌中撤销。");
      setLineCall("uncertain"); setLastHitter(null); setLandingCourt(null);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "计分失败"); }
    finally { setBusy(false); }
  };

  const shareBase = (() => {
    try {
      const parsed = new URL(shareOrigin);
      return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.origin : "";
    } catch { return ""; }
  })();
  const inviteUrl = session && shareBase
    ? `${shareBase}/boards/${boardId}/vision/camera?invite=${session.inviteToken}`
    : "";
  const review = session?.review;
  const clipCount = reviews.reduce((count, item) => count + item.clips.length, 0);
  const now = Date.now();
  const isOnline = (camera: { createdAt: string; lastSeenAt: string }) =>
    Date.parse(camera.lastSeenAt) > Date.parse(camera.createdAt) && now - Date.parse(camera.lastSeenAt) < 15_000;
  const online = session?.cameras.filter(isOnline) ?? [];
  const suggested = lastHitter && lineCall === "out"
    ? (lastHitter === "A" ? "B" : "A")
    : lastHitter && landingCourt && lineCall === "in" && lastHitter !== landingCourt
      ? lastHitter : null;

  return (
    <main className="shell space-y-6 py-6 pb-28 sm:py-10">
      <Link href={`/boards/${boardId}`} className="text-sm text-fog hover:text-chalk">← 返回记分牌</Link>
      <div>
        <p className="text-xs font-bold tracking-widest text-volt">CAMERA REVIEW · 试验版</p>
        <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">多机位辅助判分</h1>
        <p className="mt-2 text-sm text-fog">{boardName} · 手机固定拍摄，争议时上传短片。结果仅供参考，由创建者确认后计分。</p>
        {session && <a href="#vision-recordings" className="btn btn-ghost mt-4 min-h-11">查看本次会话录像（{clipCount} 段）</a>}
      </div>
      {error && <p role="alert" className="rounded-xl border border-flame/40 bg-flame/10 p-3 text-sm text-flame">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-volt/40 bg-volt/10 p-3 text-sm text-volt">{notice}</p>}
      {loading ? <p className="text-fog">正在读取机位状态…</p> : !session ? (
        <section className="rounded-3xl border border-line bg-court-900 p-5 sm:p-7">
          <h2 className="text-lg font-bold">开始一次多机位拍摄</h2>
          <p className="mt-2 text-sm leading-7 text-fog">准备 2–4 台有支架的手机，分别对准关键边线。建议在场馆 Wi-Fi 下使用，摄像页面须保持前台及亮屏。</p>
          <button type="button" disabled={busy} onClick={() => void action("POST")} className="btn btn-primary mt-5 min-h-11">开启会话</button>
        </section>
      ) : (
        <>
          <section className="grid gap-4 rounded-3xl border border-line bg-court-900 p-5 sm:grid-cols-[auto_1fr] sm:p-7">
            <div className="flex justify-center"><BoardQr value={inviteUrl} className="h-40 w-40 rounded-xl" label="摄像手机加入二维码" /></div>
            <div className="min-w-0 space-y-3">
              <h2 className="text-lg font-bold">扫码加入摄像手机</h2>
              <p className="text-sm text-fog">每台手机扫码后输入机位名，例如“左后场”“右边线”。最多 4 台。</p>
              <label htmlFor="vision-share-origin" className="block text-sm font-semibold">供其他手机访问的网站地址</label>
              <input id="vision-share-origin" type="url" value={shareOrigin} onChange={(event) => setShareOrigin(event.target.value)} className="input w-full" placeholder="https://你的域名" />
              {(shareBase.includes("localhost") || shareBase.includes("127.0.0.1")) && <p className="text-xs leading-6 text-sun">当前是本机地址，其他手机无法扫码访问。请填写可从手机打开的 HTTPS 域名；普通局域网 HTTP 地址通常无法获取手机摄像头。</p>}
              {shareBase.startsWith("http://") && !shareBase.includes("localhost") && !shareBase.includes("127.0.0.1") && <p className="text-xs leading-6 text-sun">当前不是 HTTPS。手机浏览器通常会拒绝摄像头权限，请改用 HTTPS 域名。</p>}
              {!shareBase && <p className="text-xs text-sun">请输入有效的 http:// 或 https:// 网站地址。</p>}
              <p className="break-all text-xs text-fog">{inviteUrl}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!inviteUrl} className="btn btn-ghost btn-sm min-h-11" onClick={() => void navigator.clipboard.writeText(inviteUrl).then(() => setNotice("摄像机链接已复制")).catch(() => setError("复制失败，请手动复制链接"))}>复制加入链接</button>
                <button type="button" className="btn btn-ghost btn-sm min-h-11" disabled={busy} onClick={close}>结束并清除录像</button>
              </div>
            </div>
          </section>
          <section className="rounded-3xl border border-line bg-court-900 p-5 sm:p-7">
            <h2 className="text-lg font-bold">摄像机 · 在线 {online.length}/{session.cameras.length}</h2>
            {session.cameras.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {session.cameras.map((camera) => <div key={camera.id} className="rounded-xl border border-line p-3 text-sm">
                <span className="font-semibold">{camera.name}</span><span className="ml-2 text-fog">{isOnline(camera) ? "● 在线" : "○ 离线"}</span>
              </div>)}
            </div> : <p className="mt-3 text-sm text-fog">还没有手机加入。扫码后先授予摄像头权限。</p>}
          </section>
          <section className="rounded-3xl border border-line bg-court-900 p-5 sm:p-7">
            <h2 className="text-lg font-bold">争议球复核</h2>
            {!review || review.status === "decided" ? (
              <div className="mt-3 space-y-4">
                <p className="text-sm text-fog">争议球结束后立刻点击。摄像手机会提交最近几秒的录像。</p>
                <button type="button" disabled={busy || online.length === 0} onClick={() => { setLineCall("uncertain"); setLastHitter(null); setLandingCourt(null); void action("POST", "/review"); }} className="btn btn-primary min-h-11">请求复核</button>
                {online.length === 0 && <p className="text-xs text-sun">至少需要 1 台在线摄像手机。</p>}
              </div>
            ) : (
              <div className="mt-4 space-y-5">
                <p className="text-sm text-fog">{review.clips.length
                  ? `已收到 ${review.clips.length} 段录像。请到下方「本次会话录像」回看，再确认得分。`
                  : "等待摄像手机提交录像…请确认手机同时显示「摄像中」和「服务器已连接」。"}</p>
                {review.clips.length > 0 && <a href="#vision-recordings" className="btn btn-ghost min-h-11">查看已上传录像</a>}
                <div className="rounded-2xl border border-line p-4">
                  <h3 className="font-semibold">确认得分</h3>
                  {review.decision && <p className="mt-2 text-sm text-sun">正在确认本球结果。如网络中断，请稍后用相同结果重试，避免重复计分。</p>}
                  <p className="mt-1 text-xs leading-6 text-fog">几何判线需人工暂停并标记落点；触网、碰人等犯规不会由画面自动识别。确认前请核对整球情况。</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className={`btn btn-sm min-h-11 ${lastHitter === "A" ? "btn-primary" : "btn-ghost"}`} onClick={() => setLastHitter("A")}>最后击球：{playerA}</button>
                    <button type="button" className={`btn btn-sm min-h-11 ${lastHitter === "B" ? "btn-primary" : "btn-ghost"}`} onClick={() => setLastHitter("B")}>最后击球：{playerB}</button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className={`btn btn-sm min-h-11 ${landingCourt === "A" ? "btn-primary" : "btn-ghost"}`} onClick={() => setLandingCourt("A")}>落点半场：{playerA}</button>
                    <button type="button" className={`btn btn-sm min-h-11 ${landingCourt === "B" ? "btn-primary" : "btn-ghost"}`} onClick={() => setLandingCourt("B")}>落点半场：{playerB}</button>
                  </div>
                  <p className="mt-3 text-sm text-volt" aria-live="polite">{suggested ? `按标记的落点推算：建议 ${suggested === "A" ? playerA : playerB} 得分（需人工核对）` : "尚无可靠建议；你仍可人工确认得分。"}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" disabled={busy || Boolean(review.decision && review.decision !== "A")} onClick={() => void decide("A")} className="btn btn-ghost min-h-11">确认 {playerA} +1</button>
                    <button type="button" disabled={busy || Boolean(review.decision && review.decision !== "B")} onClick={() => void decide("B")} className="btn btn-ghost min-h-11">确认 {playerB} +1</button>
                    <button type="button" disabled={busy || Boolean(review.decision && review.decision !== "unknown")} onClick={() => void decide("unknown")} className="btn btn-ghost min-h-11">无法判断／不计分</button>
                  </div>
                </div>
              </div>
            )}
          </section>
          <section id="vision-recordings" className="scroll-mt-24 rounded-3xl border border-line bg-court-900 p-5 sm:p-7">
            <h2 className="text-lg font-bold">本次会话录像 · {clipCount} 段</h2>
            <p className="mt-2 text-sm leading-7 text-fog">只有记分牌创建者可以回看。确认得分后录像仍在这里，结束会话时会全部清除。</p>
            {reviews.length === 0 ? (
              <p className="mt-4 text-sm text-fog">还没有录像。先在摄像手机点击「开启摄像头」，再在上方点击「请求复核」。</p>
            ) : (
              <div className="mt-4 space-y-3">
                {reviews.slice(0, visibleReviewCount).map((item) => {
                  const expanded = expandedReviewId === item.id;
                  const active = item.status !== "decided";
                  return <div key={item.id} className="rounded-2xl border border-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-semibold">{new Date(item.requestedAt).toLocaleString("zh-CN")} · {active ? "正在复核" : "已确认"}</h3>
                        <p className="mt-1 text-sm text-fog">{item.clips.length > 0 ? `${item.clips.length} 段录像` : active ? "等待摄像手机上传录像" : "本次未收到录像"}</p>
                      </div>
                      {item.clips.length > 0 && <button type="button" className="btn btn-ghost min-h-11"
                        aria-expanded={expanded} onClick={() => setExpandedReviewId(expanded ? null : item.id)}>
                        {expanded ? "收起录像" : "回看录像"}
                      </button>}
                    </div>
                    {expanded && item.clips.length > 0 && <div className="mt-4 space-y-4">
                      {item.clips.map((clip) => <div key={clip.id} className="rounded-xl border border-line p-3">
                        <h4 className="mb-3 text-sm font-semibold">{clip.cameraName} · {clip.part === 0 ? "前段" : "后段"}</h4>
                        {active ? <VisionLineCheck src={`${base}/clips/${clip.id}`} onCall={setLineCall} />
                          : <video src={`${base}/clips/${clip.id}`} controls playsInline preload="metadata"
                              className="w-full rounded-xl bg-black" aria-label={`${clip.cameraName}复核录像`} />}
                      </div>)}
                    </div>}
                  </div>;
                })}
                {reviews.length > visibleReviewCount && <button type="button" className="btn btn-ghost min-h-11"
                  onClick={() => setVisibleReviewCount((count) => count + 5)}>查看更多复核录像</button>}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
