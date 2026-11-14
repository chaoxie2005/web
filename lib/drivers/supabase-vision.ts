import crypto from "node:crypto";

import { AppError } from "@/lib/errors";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { VisionCamera, VisionClip, VisionReview, VisionSession } from "@/lib/types";

type SessionRow = { id: string; board_id: string; owner_id: string; invite_token: string; status: "active" | "closed"; created_at: string };
type CameraRow = { id: string; session_id: string; name: string; token: string; last_seen_at: string; created_at: string };
type ReviewRow = { id: string; session_id: string; requested_at: string; status: VisionReview["status"]; decision: VisionReview["decision"]; deciding_at: string | null };
type ClipRow = { id: string; review_id: string; camera_id: string; part: number; storage_key: string; mime_type: string; size_bytes: number; recorded_at: string; created_at: string };

const now = () => new Date().toISOString();
const token = () => crypto.randomBytes(32).toString("hex");
const toCamera = (row: CameraRow): VisionCamera => ({ id: row.id, name: row.name, lastSeenAt: row.last_seen_at, createdAt: row.created_at });

async function activeSession(boardId: string): Promise<SessionRow | null> {
  const { data, error } = await supabaseAdmin().from("vision_sessions")
    .select("*").eq("board_id", boardId).eq("status", "active").maybeSingle();
  if (error && ["PGRST205", "42P01"].includes(error.code)) return null;
  if (error) throw new Error(error.message);
  return data as SessionRow | null;
}

async function latestReview(sessionId: string): Promise<ReviewRow | null> {
  const { data, error } = await supabaseAdmin().from("vision_reviews")
    .select("*").eq("session_id", sessionId).order("requested_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return data as ReviewRow | null;
}

async function toReview(row: ReviewRow, cameras: CameraRow[]): Promise<VisionReview> {
  const { data, error } = await supabaseAdmin().from("vision_clips")
    .select("*").eq("review_id", row.id).order("recorded_at", { ascending: true });
  if (error) throw new Error(error.message);
  const names = new Map(cameras.map((camera) => [camera.id, camera.name]));
  return {
    id: row.id, requestedAt: row.requested_at, status: row.status, decision: row.decision,
    clips: ((data ?? []) as ClipRow[]).map((clip): VisionClip => ({
      id: clip.id, cameraId: clip.camera_id, cameraName: names.get(clip.camera_id) ?? "摄像机",
      part: clip.part, recordedAt: clip.recorded_at, mimeType: clip.mime_type,
      sizeBytes: clip.size_bytes, createdAt: clip.created_at,
    })),
  };
}

export async function sbVisionState(boardId: string): Promise<VisionSession | null> {
  const session = await activeSession(boardId);
  if (!session) return null;
  const [{ data: cameras, error: cameraError }, review] = await Promise.all([
    supabaseAdmin().from("vision_cameras").select("*").eq("session_id", session.id).order("created_at"),
    latestReview(session.id),
  ]);
  if (cameraError) throw new Error(cameraError.message);
  const cameraRows = (cameras ?? []) as CameraRow[];
  return {
    id: session.id, boardId: session.board_id, ownerId: session.owner_id,
    inviteToken: session.invite_token, status: session.status, createdAt: session.created_at,
    cameras: cameraRows.map(toCamera), review: review ? await toReview(review, cameraRows) : null,
  };
}

export async function sbVisionReviews(boardId: string): Promise<VisionReview[]> {
  const session = await activeSession(boardId);
  if (!session) return [];
  const [{ data: reviews, error: reviewError }, { data: cameras, error: cameraError }] = await Promise.all([
    supabaseAdmin().from("vision_reviews").select("*").eq("session_id", session.id)
      .order("requested_at", { ascending: false }).order("id", { ascending: false }),
    supabaseAdmin().from("vision_cameras").select("id,name").eq("session_id", session.id),
  ]);
  if (reviewError) throw new Error(reviewError.message);
  if (cameraError) throw new Error(cameraError.message);
  const reviewRows = (reviews ?? []) as ReviewRow[];
  if (!reviewRows.length) return [];
  const names = new Map(((cameras ?? []) as Pick<CameraRow, "id" | "name">[]).map((camera) => [camera.id, camera.name]));
  const { data: clips, error: clipError } = await supabaseAdmin().from("vision_clips").select("*")
    .in("review_id", reviewRows.map((review) => review.id)).order("recorded_at", { ascending: true });
  if (clipError) throw new Error(clipError.message);
  const byReview = new Map<string, VisionClip[]>();
  for (const clip of (clips ?? []) as ClipRow[]) {
    const items = byReview.get(clip.review_id) ?? [];
    items.push({ id: clip.id, cameraId: clip.camera_id, cameraName: names.get(clip.camera_id) ?? "摄像机",
      part: clip.part, recordedAt: clip.recorded_at, mimeType: clip.mime_type,
      sizeBytes: clip.size_bytes, createdAt: clip.created_at });
    byReview.set(clip.review_id, items);
  }
  return reviewRows.map((review) => ({ id: review.id, requestedAt: review.requested_at,
    status: review.status, decision: review.decision, clips: byReview.get(review.id) ?? [] }));
}

export async function sbStartVision(boardId: string, ownerId: string): Promise<VisionSession> {
  const existing = await sbVisionState(boardId);
  if (existing) return existing;
  const { error } = await supabaseAdmin().from("vision_sessions").insert({
    id: crypto.randomUUID(), board_id: boardId, owner_id: ownerId,
    invite_token: token(), status: "active", created_at: now(),
  });
  if (error && error.code !== "23505") throw new Error(error.message);
  const created = await sbVisionState(boardId);
  if (!created) throw new Error("无法开启多机位会话");
  return created;
}

export async function sbCloseVision(boardId: string): Promise<string[]> {
  const session = await activeSession(boardId);
  if (!session) return [];
  const { data: reviews, error: reviewError } = await supabaseAdmin().from("vision_reviews").select("id").eq("session_id", session.id);
  if (reviewError) throw new Error(reviewError.message);
  const ids = (reviews ?? []).map((review) => review.id as string);
  let keys: string[] = [];
  if (ids.length > 0) {
    const { data: clips, error: clipError } = await supabaseAdmin().from("vision_clips").select("storage_key").in("review_id", ids);
    if (clipError) throw new Error(clipError.message);
    keys = (clips ?? []).map((clip) => clip.storage_key as string);
  }
  const { error } = await supabaseAdmin().from("vision_sessions").delete().eq("id", session.id);
  if (error) throw new Error(error.message);
  return keys;
}

export async function sbJoinVision(boardId: string, inviteToken: string, name: string): Promise<{ camera: VisionCamera; token: string }> {
  const session = await activeSession(boardId);
  if (!session || session.invite_token !== inviteToken) throw new AppError("FORBIDDEN", "加入码无效或已结束");
  const { count, error: countError } = await supabaseAdmin().from("vision_cameras").select("id", { count: "exact", head: true }).eq("session_id", session.id);
  if (countError) throw new Error(countError.message);
  if ((count ?? 0) >= 4) throw new AppError("BAD_REQUEST", "最多连接 4 台摄像手机");
  const cameraToken = token();
  const stamp = now();
  const { data, error } = await supabaseAdmin().from("vision_cameras").insert({
    id: crypto.randomUUID(), session_id: session.id, name, token: cameraToken,
    last_seen_at: stamp, created_at: stamp,
  }).select("*").single();
  if (error) throw new Error(error.message);
  return { camera: toCamera(data as CameraRow), token: cameraToken };
}

export async function sbPollVisionCamera(boardId: string, cameraToken: string): Promise<{ camera: VisionCamera; review: VisionReview | null }> {
  const session = await activeSession(boardId);
  if (!session) throw new AppError("NOT_FOUND", "复核会话已结束");
  const { data, error } = await supabaseAdmin().from("vision_cameras").select("*").eq("session_id", session.id).eq("token", cameraToken).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new AppError("FORBIDDEN", "摄像机令牌无效");
  const review = await latestReview(session.id);
  const stamp = now();
  const { error: touchError } = await supabaseAdmin().from("vision_cameras").update({ last_seen_at: stamp }).eq("id", data.id);
  if (touchError) throw new Error(touchError.message);
  return {
    camera: toCamera({ ...(data as CameraRow), last_seen_at: stamp }),
    review: review ? { id: review.id, requestedAt: review.requested_at, status: review.status, decision: review.decision, clips: [] } : null,
  };
}

export async function sbRequestVisionReview(boardId: string): Promise<VisionReview> {
  const session = await activeSession(boardId);
  if (!session) throw new AppError("NOT_FOUND", "请先开启多机位会话");
  const latest = await latestReview(session.id);
  if (latest && latest.status !== "decided") throw new AppError("CONFLICT", "上一球尚未完成复核");
  const { data, error } = await supabaseAdmin().from("vision_reviews").insert({
    id: crypto.randomUUID(), session_id: session.id, requested_at: now(), status: "collecting",
  }).select("*").single();
  if (error) throw new Error(error.message);
  return { id: data.id, requestedAt: data.requested_at, status: "collecting", decision: null, clips: [] };
}

export async function sbVisionClipRef(boardId: string, clipId: string): Promise<{ key: string; mimeType: string } | null> {
  const session = await activeSession(boardId);
  if (!session) return null;
  const { data: clip, error: clipError } = await supabaseAdmin().from("vision_clips")
    .select("review_id,storage_key,mime_type").eq("id", clipId).maybeSingle();
  if (clipError) throw new Error(clipError.message);
  if (!clip) return null;
  const { data: review, error: reviewError } = await supabaseAdmin().from("vision_reviews")
    .select("id").eq("id", clip.review_id).eq("session_id", session.id).maybeSingle();
  if (reviewError) throw new Error(reviewError.message);
  return review ? { key: clip.storage_key as string, mimeType: clip.mime_type as string } : null;
}

export async function sbAddVisionClip(boardId: string, cameraToken: string, input: { reviewId: string; part: number; key: string; mimeType: string; sizeBytes: number; recordedAt: string }): Promise<VisionClip> {
  const session = await activeSession(boardId);
  if (!session) throw new AppError("NOT_FOUND", "复核会话已结束");
  const { data: camera, error: cameraError } = await supabaseAdmin().from("vision_cameras").select("*").eq("session_id", session.id).eq("token", cameraToken).maybeSingle();
  if (cameraError) throw new Error(cameraError.message);
  if (!camera) throw new AppError("FORBIDDEN", "摄像机令牌无效");
  const { data: review, error: reviewError } = await supabaseAdmin().from("vision_reviews").select("*").eq("id", input.reviewId).eq("session_id", session.id).maybeSingle();
  if (reviewError) throw new Error(reviewError.message);
  if (!review || review.status === "decided" || review.deciding_at) throw new AppError("CONFLICT", "这次复核已经结束或正在确认");
  const createdAt = now();
  const id = crypto.randomUUID();
  const { error } = await supabaseAdmin().from("vision_clips").insert({
    id, review_id: input.reviewId, camera_id: camera.id, part: input.part,
    storage_key: input.key, mime_type: input.mimeType, size_bytes: input.sizeBytes,
    recorded_at: input.recordedAt, created_at: createdAt,
  });
  if (error) {
    if (error.code === "23505") throw new AppError("CONFLICT", "这段录像已上传");
    throw new Error(error.message);
  }
  const { error: statusError } = await supabaseAdmin().from("vision_reviews").update({ status: "ready" }).eq("id", review.id).neq("status", "decided");
  if (statusError) {
    // 片段行已经写入，外层 uploadVisionClip 会删掉刚上传的文件；
    // 这里必须把数据库行一起回滚，否则列表里能看到片段、播放却 404。
    const { error: rollbackError } = await supabaseAdmin().from("vision_clips").delete().eq("id", id);
    if (rollbackError) console.error("[vision] 回滚片段行失败", id, rollbackError.message);
    throw new Error(statusError.message);
  }
  return { id, cameraId: camera.id, cameraName: camera.name, part: input.part, recordedAt: input.recordedAt, mimeType: input.mimeType, sizeBytes: input.sizeBytes, createdAt };
}

export async function sbClaimVisionReview(boardId: string, reviewId: string, decision: "A" | "B" | "unknown"): Promise<string> {
  const session = await activeSession(boardId);
  if (!session) throw new AppError("NOT_FOUND", "复核会话已结束");
  const { data: existing, error: readError } = await supabaseAdmin().from("vision_reviews").select("*").eq("id", reviewId).eq("session_id", session.id).maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!existing || existing.status === "decided") throw new AppError("CONFLICT", "本球已完成复核");
  const oldClaim = existing.deciding_at as string | null;
  if (oldClaim && (Date.now() - Date.parse(oldClaim) <= 30_000 || existing.decision !== decision)) {
    throw new AppError("CONFLICT", "本球正在确认，请稍后重试同一结果");
  }
  const claimedAt = now();
  let query = supabaseAdmin().from("vision_reviews").update({ decision, deciding_at: claimedAt })
    .eq("id", reviewId).eq("session_id", session.id).neq("status", "decided");
  query = oldClaim ? query.eq("deciding_at", oldClaim) : query.is("deciding_at", null);
  const { data, error } = await query.select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new AppError("CONFLICT", "本球正在确认，请稍后重试");
  return claimedAt;
}

export async function sbReleaseVisionReview(boardId: string, reviewId: string, decision: "A" | "B" | "unknown", claimedAt: string): Promise<void> {
  const session = await activeSession(boardId);
  if (!session) return;
  const { error } = await supabaseAdmin().from("vision_reviews")
    .update({ decision: null, deciding_at: null }).eq("id", reviewId).eq("session_id", session.id)
    .neq("status", "decided").eq("decision", decision).eq("deciding_at", claimedAt);
  if (error) throw new Error(error.message);
}

export async function sbFinishVisionReview(boardId: string, reviewId: string, decision: "A" | "B" | "unknown", claimedAt: string): Promise<void> {
  const session = await activeSession(boardId);
  if (!session) throw new AppError("NOT_FOUND", "复核会话已结束");
  const { data, error } = await supabaseAdmin().from("vision_reviews")
    .update({ status: "decided", deciding_at: null }).eq("id", reviewId).eq("session_id", session.id)
    .neq("status", "decided").eq("decision", decision).eq("deciding_at", claimedAt).select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new AppError("CONFLICT", "本球已完成复核");
}
