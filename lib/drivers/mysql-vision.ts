import crypto from "node:crypto";
import { getDb, withLock } from "@/lib/mysql-store";
import { AppError } from "@/lib/errors";
import type { VisionCamera, VisionClip, VisionReview, VisionSession } from "@/lib/types";
type SessionRow = {
    id: string;
    board_id: string;
    owner_id: string;
    invite_token: string;
    status: "active" | "closed";
    created_at: string;
};
type CameraRow = {
    id: string;
    session_id: string;
    name: string;
    token: string;
    last_seen_at: string;
    created_at: string;
};
type ReviewRow = {
    id: string;
    session_id: string;
    requested_at: string;
    status: VisionReview["status"];
    decision: VisionReview["decision"];
    deciding_at: string | null;
};
type ClipRow = {
    id: string;
    review_id: string;
    camera_id: string;
    name: string;
    part: number;
    storage_key: string;
    mime_type: string;
    size_bytes: number;
    recorded_at: string;
    created_at: string;
};
const now = () => new Date().toISOString();
const token = () => crypto.randomBytes(32).toString("hex");
async function currentSession(boardId: string): Promise<SessionRow | undefined> {
    return await getDb().prepare("SELECT * FROM vision_sessions WHERE board_id = ? AND status = 'active'").get(boardId) as SessionRow | undefined;
}
function toCamera(row: CameraRow): VisionCamera {
    return { id: row.id, name: row.name, lastSeenAt: row.last_seen_at, createdAt: row.created_at };
}
async function toReview(row: ReviewRow): Promise<VisionReview> {
    const clips = await getDb().prepare(`SELECT c.*, m.name FROM vision_clips c JOIN vision_cameras m ON m.id = c.camera_id WHERE c.review_id = ? ORDER BY c.recorded_at, c.part`).all(row.id) as ClipRow[];
    return {
        id: row.id, requestedAt: row.requested_at, status: row.status, decision: row.decision,
        clips: clips.map((clip): VisionClip => ({ id: clip.id, cameraId: clip.camera_id, cameraName: clip.name, part: clip.part, recordedAt: clip.recorded_at, mimeType: clip.mime_type, sizeBytes: clip.size_bytes, createdAt: clip.created_at })),
    };
}
export async function mysqlVisionState(boardId: string): Promise<VisionSession | null> {
    const row = await currentSession(boardId);
    if (!row)
        return null;
    const cameras = await getDb().prepare("SELECT * FROM vision_cameras WHERE session_id = ? ORDER BY created_at").all(row.id) as CameraRow[];
    const review = await getDb().prepare("SELECT * FROM vision_reviews WHERE session_id = ? ORDER BY requested_at DESC LIMIT 1").get(row.id) as ReviewRow | undefined;
    return {
        id: row.id, boardId: row.board_id, ownerId: row.owner_id, inviteToken: row.invite_token,
        status: row.status, createdAt: row.created_at,
        cameras: cameras.map(toCamera), review: review ? await toReview(review) : null,
    };
}
export async function mysqlVisionReviews(boardId: string): Promise<VisionReview[]> {
    const session = await currentSession(boardId);
    if (!session)
        return [];
    const reviews = await getDb().prepare("SELECT * FROM vision_reviews WHERE session_id = ? ORDER BY requested_at DESC, id DESC")
        .all(session.id) as ReviewRow[];
    if (!reviews.length)
        return [];
    const clips = await getDb().prepare(`SELECT c.*, m.name FROM vision_clips c
    JOIN vision_reviews r ON r.id = c.review_id
    JOIN vision_cameras m ON m.id = c.camera_id
    WHERE r.session_id = ? ORDER BY c.recorded_at, c.part`).all(session.id) as ClipRow[];
    const byReview = new Map<string, VisionClip[]>();
    for (const clip of clips) {
        const items = byReview.get(clip.review_id) ?? [];
        items.push({ id: clip.id, cameraId: clip.camera_id, cameraName: clip.name, part: clip.part,
            recordedAt: clip.recorded_at, mimeType: clip.mime_type, sizeBytes: clip.size_bytes, createdAt: clip.created_at });
        byReview.set(clip.review_id, items);
    }
    return reviews.map((review) => ({ id: review.id, requestedAt: review.requested_at,
        status: review.status, decision: review.decision, clips: byReview.get(review.id) ?? [] }));
}
export async function mysqlStartVision(boardId: string, ownerId: string): Promise<VisionSession> {
    return withLock(async () => {
        const existing = await mysqlVisionState(boardId);
        if (existing)
            return existing;
        const stamp = now();
        await getDb().prepare("INSERT INTO vision_sessions (id, board_id, owner_id, invite_token, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)")
            .run(crypto.randomUUID(), boardId, ownerId, token(), stamp);
        return (await mysqlVisionState(boardId))!;
    });
}
export async function mysqlCloseVision(boardId: string): Promise<string[]> {
    return withLock(async () => {
        const session = await currentSession(boardId);
        if (!session)
            return [];
        const rows = await getDb().prepare("SELECT c.storage_key FROM vision_clips c JOIN vision_reviews r ON r.id = c.review_id WHERE r.session_id = ?").all(session.id) as {
            storage_key: string;
        }[];
        await getDb().prepare("DELETE FROM vision_sessions WHERE id = ?").run(session.id);
        return rows.map((row) => row.storage_key);
    });
}
export async function mysqlJoinVision(boardId: string, inviteToken: string, name: string): Promise<{
    camera: VisionCamera;
    token: string;
}> {
    return withLock(async () => {
        const session = await currentSession(boardId);
        if (!session || session.invite_token !== inviteToken)
            throw new AppError("FORBIDDEN", "加入码无效或已结束");
        const count = await getDb().prepare("SELECT count(*) AS count FROM vision_cameras WHERE session_id = ?").get(session.id) as {
            count: number;
        };
        if (count.count >= 4)
            throw new AppError("BAD_REQUEST", "最多连接 4 台摄像手机");
        const id = crypto.randomUUID();
        const cameraToken = token();
        const stamp = now();
        await getDb().prepare("INSERT INTO vision_cameras (id, session_id, name, token, last_seen_at, created_at) VALUES (?, ?, ?, ?, ?, ?)")
            .run(id, session.id, name, cameraToken, stamp, stamp);
        return { camera: { id, name, lastSeenAt: stamp, createdAt: stamp }, token: cameraToken };
    });
}
export async function mysqlPollVisionCamera(boardId: string, cameraToken: string): Promise<{
    camera: VisionCamera;
    review: VisionReview | null;
}> {
    return withLock(async () => {
        const session = await currentSession(boardId);
        if (!session)
            throw new AppError("NOT_FOUND", "复核会话已结束");
        const row = await getDb().prepare("SELECT * FROM vision_cameras WHERE session_id = ? AND token = ?").get(session.id, cameraToken) as CameraRow | undefined;
        if (!row)
            throw new AppError("FORBIDDEN", "摄像机令牌无效");
        const stamp = now();
        await getDb().prepare("UPDATE vision_cameras SET last_seen_at = ? WHERE id = ?").run(stamp, row.id);
        const review = await getDb().prepare("SELECT * FROM vision_reviews WHERE session_id = ? ORDER BY requested_at DESC LIMIT 1").get(session.id) as ReviewRow | undefined;
        return { camera: toCamera({ ...row, last_seen_at: stamp }), review: review ? await toReview(review) : null };
    });
}
export async function mysqlRequestVisionReview(boardId: string): Promise<VisionReview> {
    return withLock(async () => {
        const session = await currentSession(boardId);
        if (!session)
            throw new AppError("NOT_FOUND", "请先开启多机位会话");
        const latest = await getDb().prepare("SELECT * FROM vision_reviews WHERE session_id = ? ORDER BY requested_at DESC LIMIT 1").get(session.id) as ReviewRow | undefined;
        if (latest && latest.status !== "decided")
            throw new AppError("CONFLICT", "上一球尚未完成复核");
        const id = crypto.randomUUID();
        await getDb().prepare("INSERT INTO vision_reviews (id, session_id, requested_at, status) VALUES (?, ?, ?, 'collecting')")
            .run(id, session.id, now());
        return await toReview(await getDb().prepare("SELECT * FROM vision_reviews WHERE id = ?").get(id) as ReviewRow);
    });
}
export async function mysqlVisionClipRef(boardId: string, clipId: string): Promise<{
    key: string;
    mimeType: string;
} | null> {
    return await getDb().prepare(`SELECT c.storage_key AS key, c.mime_type AS mimeType FROM vision_clips c
    JOIN vision_reviews r ON r.id = c.review_id JOIN vision_sessions s ON s.id = r.session_id
    WHERE c.id = ? AND s.board_id = ? AND s.status = 'active'`).get(clipId, boardId) as {
        key: string;
        mimeType: string;
    } | undefined ?? null;
}
export async function mysqlAddVisionClip(boardId: string, cameraToken: string, input: {
    reviewId: string;
    part: number;
    key: string;
    mimeType: string;
    sizeBytes: number;
    recordedAt: string;
}): Promise<VisionClip> {
    return withLock(async () => {
        const session = await currentSession(boardId);
        if (!session)
            throw new AppError("NOT_FOUND", "复核会话已结束");
        const camera = await getDb().prepare("SELECT * FROM vision_cameras WHERE session_id = ? AND token = ?").get(session.id, cameraToken) as CameraRow | undefined;
        if (!camera)
            throw new AppError("FORBIDDEN", "摄像机令牌无效");
        const review = await getDb().prepare("SELECT * FROM vision_reviews WHERE id = ? AND session_id = ?").get(input.reviewId, session.id) as ReviewRow | undefined;
        if (!review || review.status === "decided" || review.deciding_at)
            throw new AppError("CONFLICT", "这次复核已经结束或正在确认");
        const duplicate = await getDb().prepare("SELECT id FROM vision_clips WHERE review_id = ? AND camera_id = ? AND part = ?").get(review.id, camera.id, input.part);
        if (duplicate)
            throw new AppError("CONFLICT", "这段录像已上传");
        const id = crypto.randomUUID();
        const createdAt = now();
        await getDb().prepare("INSERT INTO vision_clips (id, review_id, camera_id, part, storage_key, mime_type, size_bytes, recorded_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .run(id, review.id, camera.id, input.part, input.key, input.mimeType, input.sizeBytes, input.recordedAt, createdAt);
        await getDb().prepare("UPDATE vision_reviews SET status = 'ready' WHERE id = ?").run(review.id);
        return { id, cameraId: camera.id, cameraName: camera.name, part: input.part, recordedAt: input.recordedAt, mimeType: input.mimeType, sizeBytes: input.sizeBytes, createdAt };
    });
}
export async function mysqlClaimVisionReview(boardId: string, reviewId: string, decision: "A" | "B" | "unknown"): Promise<string> {
    return withLock(async () => {
        const session = await currentSession(boardId);
        if (!session)
            throw new AppError("NOT_FOUND", "复核会话已结束");
        const existing = await getDb().prepare("SELECT * FROM vision_reviews WHERE id = ? AND session_id = ?").get(reviewId, session.id) as ReviewRow | undefined;
        if (!existing || existing.status === "decided")
            throw new AppError("CONFLICT", "本球已完成复核");
        const stale = existing.deciding_at && Date.now() - Date.parse(existing.deciding_at) > 30000;
        if (existing.deciding_at && (!stale || existing.decision !== decision))
            throw new AppError("CONFLICT", "本球正在确认，请稍后重试同一结果");
        const claimedAt = now();
        const claimed = await getDb().prepare(`UPDATE vision_reviews SET decision = ?, deciding_at = ?
      WHERE id = ? AND session_id = ? AND status != 'decided'
        AND ((deciding_at IS NULL AND ? IS NULL) OR (deciding_at = ? AND decision = ?))`)
            .run(decision, claimedAt, reviewId, session.id, existing.deciding_at, existing.deciding_at, decision);
        if (claimed.changes === 0)
            throw new AppError("CONFLICT", "本球正在确认，请稍后重试");
        return claimedAt;
    });
}
export async function mysqlReleaseVisionReview(boardId: string, reviewId: string, decision: "A" | "B" | "unknown", claimedAt: string): Promise<void> {
    await withLock(async () => {
        const session = await currentSession(boardId);
        if (session)
            await getDb().prepare("UPDATE vision_reviews SET decision = NULL, deciding_at = NULL WHERE id = ? AND session_id = ? AND status != 'decided' AND decision = ? AND deciding_at = ?")
                .run(reviewId, session.id, decision, claimedAt);
    });
}
export async function mysqlFinishVisionReview(boardId: string, reviewId: string, decision: "A" | "B" | "unknown", claimedAt: string): Promise<void> {
    await withLock(async () => {
        const session = await currentSession(boardId);
        if (!session)
            throw new AppError("NOT_FOUND", "复核会话已结束");
        const result = await getDb().prepare("UPDATE vision_reviews SET status = 'decided', deciding_at = NULL WHERE id = ? AND session_id = ? AND status != 'decided' AND decision = ? AND deciding_at = ?")
            .run(reviewId, session.id, decision, claimedAt);
        if (result.changes === 0)
            throw new AppError("CONFLICT", "本球已完成复核");
    });
}
