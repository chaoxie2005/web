import crypto from "node:crypto";

import { appendEvent, getBoardRecord, getBoardSnapshot } from "@/lib/boards";
import {
  sbAddVisionClip, sbClaimVisionReview, sbCloseVision, sbFinishVisionReview, sbJoinVision, sbReleaseVisionReview,
  sbPollVisionCamera, sbRequestVisionReview, sbStartVision, sbVisionClipRef, sbVisionReviews, sbVisionState,
} from "@/lib/drivers/supabase-vision";
import {
  sqliteAddVisionClip, sqliteClaimVisionReview, sqliteCloseVision, sqliteFinishVisionReview, sqliteJoinVision, sqliteReleaseVisionReview,
  sqlitePollVisionCamera, sqliteRequestVisionReview, sqliteStartVision, sqliteVisionClipRef, sqliteVisionReviews, sqliteVisionState,
} from "@/lib/drivers/sqlite-vision";
import { supabaseConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { readVisionClip, removeVisionClips, saveVisionClip } from "@/lib/vision-storage";
import type { BoardSnapshot, Side, VisionClip, VisionReview, VisionSession } from "@/lib/types";

const cloud = () => supabaseConfigured();

async function assertOwner(boardId: string, ownerId: string): Promise<void> {
  const board = await getBoardRecord(boardId);
  if (!board) throw new AppError("NOT_FOUND", "记分牌不存在");
  if (board.ownerId !== ownerId) throw new AppError("FORBIDDEN", "只有创建者可以操作多机位复核");
  if (board.archivedAt) throw new AppError("ARCHIVED", "已删除的记分牌不能开启复核");
}

export async function getVisionState(boardId: string, ownerId: string): Promise<VisionSession | null> {
  await assertOwner(boardId, ownerId);
  return cloud() ? sbVisionState(boardId) : sqliteVisionState(boardId);
}

export async function getVisionReviews(boardId: string, ownerId: string): Promise<VisionReview[]> {
  await assertOwner(boardId, ownerId);
  return cloud() ? sbVisionReviews(boardId) : sqliteVisionReviews(boardId);
}

export async function startVision(boardId: string, ownerId: string): Promise<VisionSession> {
  await assertOwner(boardId, ownerId);
  if (cloud() && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new AppError("BAD_REQUEST", "多机位功能需要配置 SUPABASE_SERVICE_ROLE_KEY");
  }
  return cloud() ? sbStartVision(boardId, ownerId) : sqliteStartVision(boardId, ownerId);
}

export async function closeVision(boardId: string, ownerId: string): Promise<void> {
  await assertOwner(boardId, ownerId);
  const keys = cloud() ? await sbCloseVision(boardId) : await sqliteCloseVision(boardId);
  await removeVisionClips(keys);
}

export async function joinVision(boardId: string, inviteToken: string, rawName: string): Promise<{ camera: { id: string; name: string }; token: string }> {
  const name = rawName.trim().slice(0, 30);
  if (!name) throw new AppError("BAD_REQUEST", "请给这台手机取个名称");
  if (!/^[a-f0-9]{64}$/.test(inviteToken)) throw new AppError("FORBIDDEN", "加入码无效");
  return cloud() ? sbJoinVision(boardId, inviteToken, name) : sqliteJoinVision(boardId, inviteToken, name);
}

export async function pollVisionCamera(boardId: string, cameraToken: string) {
  if (!/^[a-f0-9]{64}$/.test(cameraToken)) throw new AppError("FORBIDDEN", "摄像机令牌无效");
  return cloud() ? sbPollVisionCamera(boardId, cameraToken) : sqlitePollVisionCamera(boardId, cameraToken);
}

export async function requestVisionReview(boardId: string, ownerId: string): Promise<VisionReview> {
  await assertOwner(boardId, ownerId);
  return cloud() ? sbRequestVisionReview(boardId) : sqliteRequestVisionReview(boardId);
}

export async function uploadVisionClip(boardId: string, cameraToken: string, input: {
  reviewId: string; part: number; recordedAt: string; mimeType: string; data: Buffer;
}): Promise<VisionClip> {
  const polled = await pollVisionCamera(boardId, cameraToken);
  if (polled.review?.id !== input.reviewId || polled.review.status === "decided" || polled.review.decision) {
    throw new AppError("CONFLICT", "这次复核已经结束");
  }
  if (!Number.isInteger(input.part) || input.part < 0 || input.part > 1) {
    throw new AppError("BAD_REQUEST", "录像分段无效");
  }
  const mimeType = input.mimeType.split(";")[0];
  if (mimeType !== "video/webm" && mimeType !== "video/mp4") {
    throw new AppError("BAD_REQUEST", "仅支持 WebM 或 MP4 录像");
  }
  if (input.data.length < 100 || input.data.length > 4 * 1024 * 1024) {
    throw new AppError("PAYLOAD_TOO_LARGE", "每段录像必须小于 4 MB");
  }
  const recordedAtMs = Date.parse(input.recordedAt);
  if (!Number.isFinite(recordedAtMs)) {
    throw new AppError("BAD_REQUEST", "录像时间无效");
  }
  const key = `${crypto.randomUUID()}.${mimeType === "video/mp4" ? "mp4" : "webm"}`;
  await saveVisionClip(key, input.data, mimeType);
  try {
    const payload = { reviewId: input.reviewId, part: input.part, key, mimeType, sizeBytes: input.data.length, recordedAt: new Date(recordedAtMs).toISOString() };
    return cloud() ? await sbAddVisionClip(boardId, cameraToken, payload) : await sqliteAddVisionClip(boardId, cameraToken, payload);
  } catch (error) {
    // 清理失败不能盖掉原始错误，否则调用方会误判为成功。
    try {
      await removeVisionClips([key]);
    } catch (cleanupError) {
      console.error("[vision] 清理上传片段失败", key, cleanupError);
    }
    throw error;
  }
}

export async function getVisionClip(boardId: string, ownerId: string, clipId: string): Promise<{ data: Buffer; mimeType: string }> {
  await assertOwner(boardId, ownerId);
  const clip = cloud() ? await sbVisionClipRef(boardId, clipId) : sqliteVisionClipRef(boardId, clipId);
  if (!clip) throw new AppError("NOT_FOUND", "录像不存在或已失效");
  return { data: await readVisionClip(clip.key), mimeType: clip.mimeType };
}

export async function decideVisionReview(boardId: string, ownerId: string, reviewId: string, decision: Side | "unknown"): Promise<BoardSnapshot> {
  await assertOwner(boardId, ownerId);
  if (decision !== "A" && decision !== "B" && decision !== "unknown") {
    throw new AppError("BAD_REQUEST", "请选择 A 方、B 方或无法判断");
  }
  const state = await getVisionState(boardId, ownerId);
  if (!state?.review || state.review.id !== reviewId) throw new AppError("NOT_FOUND", "复核记录不存在");
  if (state.review.status === "decided") {
    if (state.review.decision !== decision) throw new AppError("CONFLICT", "本球已按其他结果完成复核");
    return (await getBoardSnapshot(boardId))!;
  }
  const claimedAt = cloud()
    ? await sbClaimVisionReview(boardId, reviewId, decision)
    : await sqliteClaimVisionReview(boardId, reviewId, decision);
  try {
    const board = decision === "unknown"
      ? (await getBoardSnapshot(boardId))!
      : await appendEvent(boardId, ownerId, { type: "point", player: decision, at: new Date().toISOString(), visionReviewId: reviewId });
    if (cloud()) await sbFinishVisionReview(boardId, reviewId, decision, claimedAt);
    else await sqliteFinishVisionReview(boardId, reviewId, decision, claimedAt);
    return board;
  } catch (error) {
    const latest = await getBoardRecord(boardId);
    const recordedPoint = latest?.events.some((event) => event.type === "point" && event.visionReviewId === reviewId);
    if (!recordedPoint) {
      if (cloud()) await sbReleaseVisionReview(boardId, reviewId, decision, claimedAt);
      else await sqliteReleaseVisionReview(boardId, reviewId, decision, claimedAt);
    }
    throw error;
  }
}
