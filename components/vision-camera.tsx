"use client";

import { useScreenWakeLock } from "@/lib/use-screen-wake-lock";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type Segment = { blob: Blob; recordedAt: string };
type CameraStatus = { camera: { id: string; name: string; createdAt: string }; review: { id: string; status: string; requestedAt: string; decision: string | null } | null };
type UploadJob = { reviewId: string; segments: Segment[]; completedParts: Set<number> };
type UploadProgress = { completed: number; total: number };

function isNetworkFailure(cause: unknown): boolean {
  return cause instanceof Error && ["TimeoutError", "AbortError", "TypeError"].includes(cause.name);
}

function uploadFailureText(cause: unknown): string {
  if (cause instanceof Error && ["TimeoutError", "AbortError"].includes(cause.name)) return "网络上传超时";
  if (cause instanceof Error && cause.name === "TypeError") return "网络连接中断";
  return cause instanceof Error ? cause.message : "录像上传失败";
}

export function VisionCameraView({ boardId, inviteToken }: { boardId: string; inviteToken: string }) {
  const base = `/api/boards/${boardId}/vision`;
  const mounted = useRef(false);
  const storageKey = `bd-vision-${boardId}-${inviteToken}`;
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);
  const stopWaitRef = useRef<number | null>(null);
  const segmentsRef = useRef<Segment[]>([]);
  const pendingReviewRef = useRef<string | null>(null);
  const handledReviewRef = useRef<string | null>(null);
  const lastSeenReviewRef = useRef<string | null | undefined>(undefined);
  const pendingUploadRef = useRef<UploadJob | null>(null);
  const uploadingRef = useRef(false);
  const activeRef = useRef(false);
  const tokenRef = useRef("");
  const [name, setName] = useState("");
  const [token, setToken] = useState("");
  const [cameraName, setCameraName] = useState("");
  const [recording, setRecording] = useState(false);
  const awake = useScreenWakeLock(recording);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [connection, setConnection] = useState<"waiting" | "connecting" | "connected" | "interrupted">("waiting");
  const [uploadState, setUploadState] = useState<"idle" | "collecting" | "uploading" | "failed" | "submitted">("idle");
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);

  useEffect(() => {
    const stored = sessionStorage.getItem(storageKey);
    if (stored) { tokenRef.current = stored; setToken(stored); }
  }, [storageKey]);

  const join = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch(`${base}/camera`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteToken, name }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "加入失败");
      sessionStorage.setItem(storageKey, data.token);
      tokenRef.current = data.token;
      setToken(data.token); setCameraName(data.camera.name);
      setMessage("已加入。请打开摄像头并将手机固定对准边线。");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "加入失败"); }
    finally { setBusy(false); }
  };

  const uploadSegments = useCallback(async (job: UploadJob) => {
    if (uploadingRef.current) return;
    uploadingRef.current = true;
    pendingUploadRef.current = job;
    const total = job.segments.length;
    setUploadProgress({ completed: job.completedParts.size, total });
    setUploadState("uploading");
    setError("");
    try {
      if (!total) throw new Error("没有可用的录像片段，请保持摄像页面在前台");
      for (let part = 0; part < total; part += 1) {
        if (job.completedParts.has(part)) continue;
        const segment = job.segments[part];
        if (segment.blob.size > 4 * 1024 * 1024) throw new Error("录像过大，请降低设备摄像分辨率后重试");
        const form = new FormData();
        form.set("reviewId", job.reviewId);
        form.set("part", String(part));
        form.set("recordedAt", segment.recordedAt);
        form.set("video", segment.blob, `review-${part}.${segment.blob.type.startsWith("video/mp4") ? "mp4" : "webm"}`);
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const response = await fetch(`${base}/clips`, {
              method: "POST", headers: { Authorization: `Bearer ${tokenRef.current}` }, body: form,
              signal: AbortSignal.timeout?.(45_000),
            });
            const data = await response.json().catch(() => null) as { error?: string } | null;
            if (!response.ok && !(response.status === 409 && data?.error === "这段录像已上传")) {
              throw new Error(data?.error || `录像上传失败（HTTP ${response.status}）`);
            }
            break;
          } catch (cause) {
            if (attempt === 1 || !isNetworkFailure(cause)) throw cause;
            setMessage(`第 ${part + 1} 段网络上传未完成，正在自动重试…`);
            await new Promise((resolve) => window.setTimeout(resolve, 1500));
          }
        }
        job.completedParts.add(part);
        const completed = job.completedParts.size;
        setUploadProgress({ completed, total });
        setMessage(completed < total
          ? `已确认提交 ${completed}/${total} 段录像，正在补传剩余片段…`
          : `已确认提交 ${total}/${total} 段录像。`);
      }
      handledReviewRef.current = job.reviewId;
      pendingUploadRef.current = null;
      setUploadState("submitted");
      setMessage(`争议球录像已提交 ${total} 段，等待记分牌创建者复核。`);
    } catch (cause) {
      setUploadState("failed");
      const completed = job.completedParts.size;
      setMessage(completed ? `已确认提交 ${completed}/${total} 段录像，创建者现在可以查看已收到的片段。` : "复核请求已收到，但尚无确认提交的录像。");
      const detail = uploadFailureText(cause);
      const closed = detail.includes("复核已经结束") || detail.includes("复核已经结束或正在确认");
      if (closed) pendingUploadRef.current = null;
      setError(`${detail}。${closed ? "已提交的片段仍可由创建者查看。" : total ? "保持此页面打开，点击「补传录像」继续上传未完成的片段。" : "请让创建者结束本次复核后重新请求。"}`);
    }
    finally { uploadingRef.current = false; }
  }, [base]);

  const startSegmentRef = useRef<() => boolean>(() => false);
  startSegmentRef.current = () => {
    const stream = streamRef.current;
    if (!stream || !activeRef.current) return false;
    const mime = ["video/mp4", "video/webm;codecs=vp8", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
    if (!mime) { setError("此浏览器不支持录像，请换用新版 Chrome 或 Safari"); return false; }
    const chunks: BlobPart[] = [];
    const startedAt = new Date().toISOString();
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1_000_000 });
    recorderRef.current = recorder;
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      if (recorderRef.current !== recorder) return;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (stopWaitRef.current !== null) window.clearTimeout(stopWaitRef.current);
      const blob = new Blob(chunks, { type: mime.split(";")[0] });
      if (blob.size) segmentsRef.current = [...segmentsRef.current, { blob, recordedAt: startedAt }].slice(-2);
      const requested = pendingReviewRef.current;
      pendingReviewRef.current = null;
      if (activeRef.current) {
        try {
          if (!startSegmentRef.current()) throw new Error("录像器未能重新启动");
        } catch {
          activeRef.current = false;
          streamRef.current?.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
          setRecording(false);
          setConnection("waiting");
          setError("录像中断，请重新开启摄像头");
        }
      }
      if (requested) void uploadSegments({
        reviewId: requested,
        segments: [...segmentsRef.current].reverse(),
        completedParts: new Set<number>(),
      });
    };
    recorder.onerror = () => {
      if (recorderRef.current !== recorder) return;
      activeRef.current = false;
      pendingReviewRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setRecording(false);
      setConnection("waiting");
      setUploadState("failed");
      setError("摄像头录像中断，请重新开启摄像头");
    };
    recorder.start();
    timerRef.current = window.setTimeout(() => {
      try { if (recorder.state === "recording") recorder.stop(); }
      catch {
        activeRef.current = false;
        pendingReviewRef.current = null;
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecording(false);
        setConnection("waiting");
        setUploadState("failed");
        setError("录像中断，请重新开启摄像头");
      }
    }, 5000);
    return true;
  };

  const openCamera = async () => {
    setBusy(true); setError("");
    try {
      if (!window.isSecureContext) throw new Error("请通过 HTTPS 地址打开摄像页面");
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error("此页面无法调用摄像头，请用 HTTPS 打开并更新浏览器");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
      });
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
      segmentsRef.current = [];
      streamRef.current = stream;
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (streamRef.current !== stream) return;
        activeRef.current = false;
        setRecording(false);
        setConnection("waiting");
        setError("摄像头已断开，请重新开启。");
      });
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      if (!mounted.current) return;
      activeRef.current = true;
      lastSeenReviewRef.current = undefined;
      setConnection("connecting");
      if (!startSegmentRef.current()) throw new Error("此浏览器不支持录像，请换用新版 Chrome 或 Safari");
      setRecording(true);
      setMessage("本机已开始摄像，正在连接服务器。保持页面在前台。");
    } catch (cause) {
      activeRef.current = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setConnection("waiting");
      setError(cause instanceof Error ? cause.message : "无法开启摄像头");
    }
    finally { setBusy(false); }
  };

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      if (!activeRef.current) return;
      try {
        const response = await fetch(`${base}/camera`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout?.(8_000) });
        const data = await response.json().catch(() => null) as (CameraStatus & { error?: string }) | null;
        if (!response.ok || !data) throw new Error(data?.error || `服务器连接失败（HTTP ${response.status}）`);
        if (cancelled) return;
        setConnection("connected");
        setCameraName(data.camera.name);
        const reviewId = data.review?.id ?? null;
        if (lastSeenReviewRef.current === undefined) {
          lastSeenReviewRef.current = reviewId;
          setMessage(reviewId && data.review?.status !== "decided"
            ? "已连接服务器，但当前复核早于本机就绪；请创建者结束本次复核后重新请求。"
            : "已连接服务器并正在摄像；请求复核时会上传最近约 5–10 秒短片。");
        } else if (reviewId !== lastSeenReviewRef.current) {
          lastSeenReviewRef.current = reviewId;
          if (reviewId && data.review?.status !== "decided" && !data.review?.decision &&
            reviewId !== handledReviewRef.current && !pendingReviewRef.current && !uploadingRef.current) {
            pendingReviewRef.current = reviewId;
            pendingUploadRef.current = null;
            setUploadState("collecting");
            setUploadProgress(null);
            setError("");
            setMessage("已收到复核请求，正在截取最近录像…");
            const recorder = recorderRef.current;
            if (recorder?.state === "recording") {
              try {
                recorder.stop();
                stopWaitRef.current = window.setTimeout(() => {
                  if (pendingReviewRef.current !== reviewId) return;
                  pendingReviewRef.current = null;
                  activeRef.current = false;
                  streamRef.current?.getTracks().forEach((track) => track.stop());
                  streamRef.current = null;
                  setRecording(false);
                  setConnection("waiting");
                  setUploadState("failed");
                  setError("录像截取超时，未提交本次复核。请重新开启摄像头，并让创建者重新请求复核。");
                }, 8000);
              } catch {
                pendingReviewRef.current = null;
                activeRef.current = false;
                streamRef.current?.getTracks().forEach((track) => track.stop());
                streamRef.current = null;
                setRecording(false);
                setConnection("waiting");
                setUploadState("failed");
                setError("录像截取失败，请重新开启摄像头并重新请求复核。");
              }
            }
            else {
              pendingReviewRef.current = null;
              activeRef.current = false;
              streamRef.current?.getTracks().forEach((track) => track.stop());
              streamRef.current = null;
              setRecording(false);
              setConnection("waiting");
              setUploadState("failed");
              setError("录像器未运行，无法截取本次复核；请刷新页面重新开启。");
            }
          }
        }
      } catch (cause) {
        if (!cancelled) setConnection("interrupted");
      } finally {
        if (!cancelled) timer = window.setTimeout(() => void poll(), document.hidden ? 5000 : 1200);
      }
    };
    void poll();
    return () => { cancelled = true; if (timer !== undefined) window.clearTimeout(timer); };
  }, [base, token, recording]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      activeRef.current = false;
      pendingReviewRef.current = null;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (stopWaitRef.current !== null) window.clearTimeout(stopWaitRef.current);
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return (
    <main className="shell space-y-6 py-6 pb-28 sm:py-10">
      <Link href={`/boards/${boardId}`} className="text-sm text-fog hover:text-chalk">← 返回记分牌</Link>
      <div><p className="text-xs font-bold tracking-widest text-volt">CAMERA MODE</p><h1 className="mt-2 text-2xl font-extrabold">摄像手机</h1>
        <p className="mt-2 text-sm leading-7 text-fog">将手机固定在场外并对准一条关键边线。页面须保持前台，避免浏览器暂停摄像头。</p></div>
      {error && <p role="alert" className="rounded-xl border border-flame/40 bg-flame/10 p-3 text-sm text-flame">{error}</p>}
      {message && <p role="status" className="rounded-xl border border-volt/40 bg-volt/10 p-3 text-sm text-volt">{message}</p>}
      {!token ? <form onSubmit={(event) => void join(event)} className="space-y-4 rounded-3xl border border-line bg-court-900 p-5 sm:p-7">
        <label htmlFor="vision-camera-name" className="block text-sm font-semibold">这台手机的机位名</label>
        <input id="vision-camera-name" className="input w-full" value={name} maxLength={30} onChange={(event) => setName(event.target.value)} placeholder="例如：左后场" required />
        <button type="submit" disabled={busy || !inviteToken} className="btn btn-primary min-h-11">加入比赛</button>
        {!inviteToken && <p className="text-sm text-sun">缺少加入码，请扫描创建者页面的二维码。</p>}
      </form> : <section className="space-y-4 rounded-3xl border border-line bg-court-900 p-5 sm:p-7">
        <h2 className="text-lg font-bold">{cameraName || "已加入机位"} · {recording ? "● 摄像中" : "等待开启"}</h2>
        <p role="status" className={`rounded-xl border p-3 text-sm ${connection === "connected" ? "border-volt/40 bg-volt/10 text-volt" : connection === "interrupted" ? "border-flame/40 bg-flame/10 text-flame" : "border-line text-fog"}`}>
          {connection === "connected" ? "● 服务器已连接，可接收复核请求" : connection === "interrupted" ? "● 服务器连接中断，正在自动重试；此时录像无法提交，请检查网络并保持页面在前台" : connection === "connecting" ? "○ 正在连接服务器…" : "○ 尚未开启摄像头，服务器未连接"}
        </p>
        {uploadState !== "idle" && <p role="status" className="text-sm text-fog">录像状态：{uploadState === "collecting" ? "正在截取" : uploadState === "uploading" ? `正在上传（已确认 ${uploadProgress?.completed ?? 0}/${uploadProgress?.total ?? 0} 段）` : uploadState === "failed" ? uploadProgress?.completed ? `已提交 ${uploadProgress.completed}/${uploadProgress.total} 段，剩余待补传` : "上传未完成" : `已提交 ${uploadProgress?.completed ?? 0} 段`}</p>}
        {recording && <p className="text-xs text-fog">{awake ? "已保持常亮" : "请保持亮屏"} · 离开页面可能中断摄像</p>}
        <video ref={videoRef} muted playsInline autoPlay className="aspect-video w-full rounded-2xl bg-black object-contain" aria-label="当前摄像头预览" />
        {!recording && <button type="button" disabled={busy} onClick={() => void openCamera()} className="btn btn-primary min-h-11">开启摄像头</button>}
        {uploadState === "failed" && pendingUploadRef.current?.segments.length ? <button type="button" disabled={busy} onClick={() => { const job = pendingUploadRef.current; if (job) void uploadSegments(job); }} className="btn btn-primary min-h-11">补传录像</button> : null}
        <p className="text-xs leading-6 text-fog">录像仅在复核时上传；普通比赛过程不会持续传到服务器。手机浏览器可能限制帧率，不能用于正式裁判。</p>
      </section>}
    </main>
  );
}
