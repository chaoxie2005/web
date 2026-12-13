import crypto from "node:crypto";
import { getDb, withLock, type MysqlDb } from "@/lib/mysql";
export { getDb, withLock } from "@/lib/mysql";

import { AppError } from "@/lib/errors";
import { normalizeAgreementText, normalizeRestSeconds } from "@/lib/scoring";
import { attachmentRowToDto } from "@/lib/forum-media";
import { removeImageObjects } from "@/lib/forum-storage";
import { removeVisionClips } from "@/lib/vision-storage";
import type {
  AttachmentStorageRef,
  BoardEvent,
  BoardMetaPatch,
  BoardRecord,
  CommentRecord,
  CommentReportReason,
  CommentReportRecord,
  CommentReportStatus,
  CommentSort,
  ContentMeta,
  ForumAttachmentRow,
  MeetupInput,
  MeetupSummary,
  NewBoardInput,
  PlaySession,
  PlaySessionInput,
  ThreadRecord,
} from "@/lib/types";

export type DevUser = {
  id: string;
  email: string | null;
  name: string;
  isGuest: boolean;
  isAdmin: boolean;
  passwordHash: string | null;
  createdAt: string;
};

export type PublicDevUser = Omit<DevUser, "passwordHash">;

export type EmailCodeEntry = {
  hash: string;
  expiresAt: number;
  sentAt: number;
  attempts: number;
  windowStart: number;
  sentCount: number;
};

type UserRow = {
  id: string;
  email: string | null;
  name: string;
  is_guest: number;
  is_admin: number;
  password_hash: string | null;
  created_at: string;
};

type BoardRow = {
  id: string;
  owner_id: string;
  name: string;
  creator_name: string;
  player_a: string;
  player_b: string;
  target_score: number;
  best_of: number;
  first_server: string;
  require_confirm: number;
  rest_seconds: number;
  winner_reward: string;
  loser_penalty: string;
  archived_at: string | null;
  events: string;
  created_at: string;
  updated_at: string;
};

function toUser(row: UserRow): DevUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    isGuest: Boolean(row.is_guest),
    isAdmin: row.is_admin === 1,
    passwordHash: row.password_hash,
    createdAt: row.created_at,
  };
}

function toPublicUser(row: UserRow): PublicDevUser {
  const { passwordHash: _ignored, ...rest } = toUser(row);
  return rest;
}

function toBoard(row: BoardRow): BoardRecord {
  let events: BoardEvent[] = [];
  try {
    const parsed = JSON.parse(row.events) as unknown;
    if (Array.isArray(parsed)) events = parsed as BoardEvent[];
  } catch {
    events = [];
  }

  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    creatorName: row.creator_name ?? "",
    playerA: row.player_a,
    playerB: row.player_b,
    targetScore: Number(row.target_score),
    bestOf: Number(row.best_of),
    firstServer: row.first_server === "B" ? "B" : "A",
    requireConfirm: row.require_confirm === 1,
    restSeconds: normalizeRestSeconds(row.rest_seconds),
    winnerReward: row.winner_reward ?? "",
    loserPenalty: row.loser_penalty ?? "",
    archivedAt: row.archived_at ?? null,
    events,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getBoardRow(id: string): Promise<BoardRow | null> {
  const row = await getDb()
    .prepare("SELECT * FROM boards WHERE id = ?")
    .get(id) as unknown as BoardRow | undefined;
  return row ?? null;
}

function nowIso(): string {
  return new Date().toISOString();
}

// withLock 串行执行，校验验证码时不会在读与写之间插入其它请求。
export async function devReadEmailCode(key: string): Promise<EmailCodeEntry | null> {
  const row = await getDb().prepare("SELECT `value` FROM email_codes WHERE `key` = ?").get(key);
  return row ? (JSON.parse(String(row.value)) as EmailCodeEntry) : null;
}

export async function devSaveEmailCode(key: string, entry: EmailCodeEntry): Promise<void> {
  await getDb()
    .prepare("REPLACE INTO email_codes (`key`, `value`) VALUES (?, ?)")
    .run(key, JSON.stringify(entry));
}

export async function devDeleteEmailCode(key: string): Promise<void> {
  await getDb().prepare("DELETE FROM email_codes WHERE `key` = ?").run(key);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export async function devFindUserByEmail(
  email: string,
): Promise<DevUser | null> {
  return withLock(async () => {
    const row = await getDb()
      .prepare("SELECT * FROM users WHERE lower(email) = lower(?)")
      .get(email) as unknown as UserRow | undefined;
    return row ? toUser(row) : null;
  });
}

export async function devGetUser(id: string): Promise<PublicDevUser | null> {
  return withLock(async () => {
    const row = await getDb()
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(id) as unknown as UserRow | undefined;
    return row ? toPublicUser(row) : null;
  });
}

/** 仅清理当前游客，账号和全部记分牌必须在同一事务中删除。 */
export async function devDeleteGuestUser(id: string): Promise<void> {
  const refs = await withLock(async () => {
    const db = getDb();
    await db.exec("BEGIN IMMEDIATE");
    try {
      const user = await db.prepare("SELECT * FROM users WHERE id = ?").get(id) as
        | UserRow
        | undefined;
      if (user && (user.is_guest !== 1 || user.email || user.password_hash)) {
        throw new AppError("FORBIDDEN", "不能清理正式账号的数据");
      }
      let pending: AttachmentStorageRef[] = [];
      let visionKeys: string[] = [];
      if (user) {
        visionKeys = (await db.prepare(`SELECT c.storage_key FROM vision_clips c
          JOIN vision_reviews r ON r.id = c.review_id
          JOIN vision_sessions s ON s.id = r.session_id
          WHERE s.owner_id = ?`).all(id) as { storage_key: string }[]).map((row) => row.storage_key);
        const threadIds = (
          await db
            .prepare("SELECT id FROM threads WHERE author_id = ?")
            .all(id) as unknown as Array<{ id: string }>
        ).map((row) => row.id);
        // 与下面的删除范围一致：自己的评论、自己帖子下的评论、自己评论的子楼。
        const commentIds = (
          await db
            .prepare(
              `SELECT id FROM comments WHERE author_id = ?
               UNION
               SELECT id FROM comments WHERE thread_id IN (
                 SELECT id FROM threads WHERE author_id = ?
               )
               UNION
               SELECT c.id FROM comments c
                 JOIN comments p ON p.id = c.parent_id
                WHERE p.author_id = ?`,
            )
            .all(id, id, id) as unknown as Array<{ id: string }>
        ).map((row) => row.id);
        // 先收集图片存储信息，行随内容级联删除后仍然要清理文件本体。
        pending = await collectGuestAttachmentRefs(db, id, threadIds, commentIds);

        await db.prepare("DELETE FROM boards WHERE owner_id = ?").run(id);
        for (const threadId of threadIds) {
          await db.prepare("DELETE FROM comments WHERE thread_id = ?").run(threadId);
          await db.prepare("DELETE FROM threads WHERE id = ?").run(threadId);
        }
        const guestCommentIds = (
          await db
            .prepare("SELECT id FROM comments WHERE author_id = ?")
            .all(id) as unknown as Array<{ id: string }>
        ).map((row) => row.id);
        if (guestCommentIds.length > 0) {
          const placeholders = guestCommentIds.map(() => "?").join(", ");
          await db.prepare(
            `DELETE FROM comments WHERE parent_id IN (${placeholders})`,
          ).run(...guestCommentIds);
        }
        await db.prepare("DELETE FROM comments WHERE author_id = ?").run(id);
        // 暂存图片没有内容外键，游客删除时显式清理行；其余行随帖子/评论级联删除。
        await db.prepare(
          `DELETE FROM forum_attachments
           WHERE author_id = ? AND thread_id IS NULL AND comment_id IS NULL`,
        ).run(id);
        await db.prepare("DELETE FROM users WHERE id = ? AND is_guest = 1").run(id);
      }
      await db.exec("COMMIT");
      return { images: pending, videos: visionKeys };
    } catch (error) {
      await db.exec("ROLLBACK");
      throw error;
    }
  });
  await removeImageObjects(refs.images);
  await removeVisionClips(refs.videos);
}

export async function devCreateEmailUser(
  email: string,
  password: string,
  name: string,
): Promise<PublicDevUser> {
  return withLock(async () => {
    const db = getDb();
    const existing = await db
      .prepare("SELECT id FROM users WHERE lower(email) = lower(?)")
      .get(email);
    if (existing) {
      throw new AppError("CONFLICT", "该邮箱已注册，请直接登录");
    }

    const row: UserRow = {
      id: crypto.randomUUID(),
      email,
      name: name || email.split("@")[0],
      is_guest: 0,
      is_admin: 0,
      password_hash: hashPassword(password),
      created_at: nowIso(),
    };
    await db.prepare(
      `INSERT INTO users (id, email, name, is_guest, password_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      row.id,
      row.email,
      row.name,
      row.is_guest,
      row.password_hash,
      row.created_at,
    );
    return toPublicUser(row);
  });
}

export async function devCreateGuestUser(): Promise<PublicDevUser> {
  return withLock(async () => {
    const row: UserRow = {
      id: crypto.randomUUID(),
      email: null,
      name: `游客${String(Math.floor(Math.random() * 9000) + 1000)}`,
      is_guest: 1,
      is_admin: 0,
      password_hash: null,
      created_at: nowIso(),
    };
    await getDb()
      .prepare(
        `INSERT INTO users (id, email, name, is_guest, password_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.id,
        row.email,
        row.name,
        row.is_guest,
        row.password_hash,
        row.created_at,
      );
    return toPublicUser(row);
  });
}

export async function devCheckPassword(
  email: string,
  password: string,
): Promise<PublicDevUser> {
  return withLock(async () => {
    const row = await getDb()
      .prepare("SELECT * FROM users WHERE lower(email) = lower(?)")
      .get(email) as unknown as UserRow | undefined;
    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new AppError("UNAUTHORIZED", "邮箱或密码不正确");
    }
    return toPublicUser(row);
  });
}

export async function devSetPassword(
  email: string,
  password: string,
): Promise<void> {
  return withLock(async () => {
    const result = await getDb()
      .prepare(
        "UPDATE users SET password_hash = ? WHERE lower(email) = lower(?)",
      )
      .run(hashPassword(password), email);
    if (result.changes === 0) {
      throw new AppError("NOT_FOUND", "该邮箱还没有注册");
    }
  });
}

export async function devSetName(
  id: string,
  name: string,
): Promise<PublicDevUser> {
  return withLock(async () => {
    const db = getDb();
    const result = await db
      .prepare("UPDATE users SET name = ? WHERE id = ?")
      .run(name, id);
    if (result.changes === 0) {
      throw new AppError("NOT_FOUND", "账号不存在");
    }
    const row = await db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(id) as unknown as UserRow;
    return toPublicUser(row);
  });
}

/** 后台授权的管理员（不含环境变量里的内置管理员）。 */
export async function devListAdmins(): Promise<
  Array<{ email: string; name: string }>
> {
  return withLock(async () => {
    const rows = await getDb()
      .prepare(
        `SELECT email, name FROM users
         WHERE is_admin = 1 AND email IS NOT NULL
         ORDER BY created_at ASC`,
      )
      .all() as unknown as Array<{ email: string; name: string }>;
    return rows.map((row) => ({ email: row.email, name: row.name }));
  });
}

/** 按邮箱授权/取消授权；邮箱必须对应一个已注册的正式账号。 */
export async function devSetUserAdmin(
  email: string,
  isAdmin: boolean,
): Promise<void> {
  return withLock(async () => {
    const result = await getDb()
      .prepare(
        `UPDATE users SET is_admin = ?
         WHERE lower(email) = lower(?) AND is_guest = 0`,
      )
      .run(isAdmin ? 1 : 0, email);
    if (result.changes === 0) {
      throw new AppError("NOT_FOUND", "该邮箱还没有注册");
    }
  });
}

export async function devListBoards(ownerId: string, limit: 3 | 60 = 60): Promise<BoardRecord[]> {
  return withLock(async () => {
    const rows = await getDb()
      .prepare(
        `SELECT * FROM boards
         WHERE owner_id = ? AND archived_at IS NULL
         ORDER BY updated_at DESC LIMIT ?`,
      )
      .all(ownerId, limit) as unknown as BoardRow[];
    return rows.map(toBoard);
  });
}

export async function devListBoardsPage(
  ownerId: string,
  requestedPage: number,
  pageSize: number,
): Promise<{ boards: BoardRecord[]; total: number; page: number; totalPages: number }> {
  return withLock(async () => {
    const db = getDb();
    const total = (await db.prepare(
      "SELECT COUNT(*) AS count FROM boards WHERE owner_id = ? AND archived_at IS NULL",
    ).get(ownerId) as { count: number }).count;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const rows = await db.prepare(
      `SELECT * FROM boards
       WHERE owner_id = ? AND archived_at IS NULL
       ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?`,
    ).all(ownerId, pageSize, (page - 1) * pageSize) as unknown as BoardRow[];
    return { boards: rows.map(toBoard), total, page, totalPages };
  });
}

export async function devListArchivedBoards(
  ownerId: string,
): Promise<BoardRecord[]> {
  return withLock(async () => {
    const rows = await getDb()
      .prepare(
        `SELECT * FROM boards
         WHERE owner_id = ? AND archived_at IS NOT NULL
         ORDER BY archived_at DESC LIMIT 60`,
      )
      .all(ownerId) as unknown as BoardRow[];
    return rows.map(toBoard);
  });
}

export async function devListAllBoards(
  ownerId: string,
): Promise<BoardRecord[]> {
  return withLock(async () => {
    const rows = await getDb()
      .prepare(
        `SELECT * FROM boards WHERE owner_id = ?
         ORDER BY updated_at DESC LIMIT 200`,
      )
      .all(ownerId) as unknown as BoardRow[];
    return rows.map(toBoard);
  });
}

export async function devGetBoard(id: string): Promise<BoardRecord | null> {
  return withLock(async () => {
    const row = await getBoardRow(id);
    return row ? toBoard(row) : null;
  });
}

export async function devCreateBoard(
  ownerId: string,
  input: NewBoardInput,
  creatorName = "",
): Promise<BoardRecord> {
  return withLock(async () => {
    const now = nowIso();
    const row: BoardRow = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      name: input.name,
      creator_name: creatorName,
      player_a: input.playerA,
      player_b: input.playerB,
      target_score: input.targetScore,
      best_of: input.bestOf,
      first_server: input.firstServer,
      require_confirm: input.requireConfirm ? 1 : 0,
      rest_seconds: normalizeRestSeconds(input.restSeconds),
      winner_reward: normalizeAgreementText(input.winnerReward, "胜者奖励"),
      loser_penalty: normalizeAgreementText(input.loserPenalty, "败者惩罚"),
      archived_at: null,
      events: "[]",
      created_at: now,
      updated_at: now,
    };
    const result = await getDb()
      .prepare(
        `INSERT INTO boards
          (id, owner_id, name, creator_name, player_a, player_b, target_score, best_of,
           first_server, require_confirm, rest_seconds, winner_reward, loser_penalty, archived_at, events, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)`,
      )
      .run(
        row.id,
        row.owner_id,
        row.name,
        row.creator_name,
        row.player_a,
        row.player_b,
        row.target_score,
        row.best_of,
        row.first_server,
        row.require_confirm,
        row.rest_seconds,
        row.winner_reward,
        row.loser_penalty,
        row.archived_at,
        row.events,
        row.created_at,
        row.updated_at,
        ownerId,
      );
    // 退出清理后，已经在途的旧请求也不能重新写入孤立记分牌。
    if (result.changes === 0) {
      throw new AppError("UNAUTHORIZED", "登录已失效，请重新进入");
    }
    return toBoard(row);
  });
}

export async function devUpdateBoardMeta(
  id: string,
  ownerId: string,
  patch: BoardMetaPatch,
): Promise<BoardRecord> {
  return withLock(async () => {
    const db = getDb();
    const current = await getBoardRow(id);
    if (!current) throw new AppError("NOT_FOUND", "记分牌不存在");
    if (current.owner_id !== ownerId) {
      throw new AppError("FORBIDDEN", "只有创建者可以修改记分牌");
    }
    if (current.archived_at) {
      throw new AppError("ARCHIVED", "这块记分牌已删除，请先恢复再修改");
    }

    const requireConfirm = patch.requireConfirm ?? (current.require_confirm === 1);
    const restSeconds = normalizeRestSeconds(
      patch.restSeconds ?? current.rest_seconds,
    );
    const winnerReward = normalizeAgreementText(patch.winnerReward ?? current.winner_reward, "胜者奖励");
    const loserPenalty = normalizeAgreementText(patch.loserPenalty ?? current.loser_penalty, "败者惩罚");
    if (
      toBoard(current).events.length > 0 &&
      (winnerReward !== current.winner_reward || loserPenalty !== current.loser_penalty)
    ) {
      throw new AppError("BAD_REQUEST", "比赛开始后不能修改赛前约定");
    }
    if (
      toBoard(current).events.length > 0 &&
      requireConfirm !== (current.require_confirm === 1)
    ) {
      throw new AppError("BAD_REQUEST", "比赛开始后不能修改局末确认规则");
    }

    const result = await db.prepare(
      `UPDATE boards
       SET name = ?, player_a = ?, player_b = ?, require_confirm = ?, rest_seconds = ?, winner_reward = ?, loser_penalty = ?, updated_at = ?
       WHERE id = ? AND owner_id = ?
         AND ((require_confirm = ? AND rest_seconds = ? AND winner_reward = ? AND loser_penalty = ?) OR JSON_LENGTH(events) = 0)`,
    ).run(
      patch.name ?? current.name,
      patch.playerA ?? current.player_a,
      patch.playerB ?? current.player_b,
      patch.requireConfirm === undefined
        ? current.require_confirm
        : patch.requireConfirm
          ? 1
          : 0,
      restSeconds,
      winnerReward,
      loserPenalty,
      nowIso(),
      id,
      ownerId,
      requireConfirm ? 1 : 0,
      current.rest_seconds,
      winnerReward,
      loserPenalty,
    );
    if (result.changes === 0) {
      throw new AppError("CONFLICT", "比赛状态已变化，请刷新后重试");
    }
    return toBoard((await getBoardRow(id))!);
  });
}

/** 条件写入：expectedUpdatedAt 不匹配说明别人刚改过，返回 null 让调用方重试 */
export async function devSetEvents(
  id: string,
  ownerId: string,
  events: BoardEvent[],
  expectedUpdatedAt?: string,
): Promise<BoardRecord | null> {
  return withLock(async () => {
    const db = getDb();
    const current = await getBoardRow(id);
    if (!current) throw new AppError("NOT_FOUND", "记分牌不存在");
    if (current.owner_id !== ownerId) {
      throw new AppError("FORBIDDEN", "只有创建者可以计分");
    }
    if (expectedUpdatedAt && current.updated_at !== expectedUpdatedAt) {
      return null;
    }
    if (current.archived_at) {
      throw new AppError("ARCHIVED", "这块记分牌已删除，请先恢复再计分");
    }

    await db.prepare(
      "UPDATE boards SET events = ?, updated_at = ? WHERE id = ? AND owner_id = ?",
    ).run(JSON.stringify(events), nowIso(), id, ownerId);
    return toBoard((await getBoardRow(id))!);
  });
}

export async function devArchiveBoard(
  id: string,
  ownerId: string,
): Promise<BoardRecord> {
  return withLock(async () => {
    const current = await getBoardRow(id);
    if (!current) throw new AppError("NOT_FOUND", "记分牌不存在");
    if (current.owner_id !== ownerId) {
      throw new AppError("FORBIDDEN", "只有创建者可以删除记分牌");
    }

    const now = nowIso();
    await getDb()
      .prepare(
        "UPDATE boards SET archived_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?",
      )
      .run(now, now, id, ownerId);
    return toBoard((await getBoardRow(id))!);
  });
}

export async function devRestoreBoard(
  id: string,
  ownerId: string,
): Promise<BoardRecord> {
  return withLock(async () => {
    const current = await getBoardRow(id);
    if (!current) throw new AppError("NOT_FOUND", "记分牌不存在");
    if (current.owner_id !== ownerId) {
      throw new AppError("FORBIDDEN", "只有创建者可以恢复记分牌");
    }

    await getDb()
      .prepare(
        "UPDATE boards SET archived_at = NULL, updated_at = ? WHERE id = ? AND owner_id = ?",
      )
      .run(nowIso(), id, ownerId);
    return toBoard((await getBoardRow(id))!);
  });
}

export async function devDeleteBoard(
  id: string,
  ownerId: string,
): Promise<void> {
  return withLock(async () => {
    const current = await getBoardRow(id);
    if (!current) throw new AppError("NOT_FOUND", "记分牌不存在");
    if (current.owner_id !== ownerId) {
      throw new AppError("FORBIDDEN", "只有创建者可以删除记分牌");
    }
    await getDb()
      .prepare("DELETE FROM boards WHERE id = ? AND owner_id = ?")
      .run(id, ownerId);
  });
}

// ========== 论坛 ==========

type ThreadRow = {
  id: string;
  author_id: string;
  author_name: string;
  title: string;
  content: string;
  like_count: number;
  liked_by: string;
  ip_location: string | null;
  created_at: string;
  updated_at: string;
};

type CommentRow = {
  id: string;
  thread_id: string;
  author_id: string;
  author_name: string;
  parent_id: string | null;
  reply_to_id?: string | null;
  reply_to_author_name?: string | null;
  content: string;
  like_count: number;
  liked_by: string;
  ip_location: string | null;
  created_at: string;
  edited_at?: string | null;
};

type CommentReportRow = {
  id: string;
  comment_id: string;
  thread_id: string;
  reporter_id: string;
  reporter_name: string;
  reason: string;
  detail: string;
  status: string;
  created_at: string;
  handled_at: string | null;
  handled_by: string | null;
};

type AttachmentRefRow = Pick<
  ForumAttachmentRow,
  "storage_provider" | "storage_key" | "thumb_key"
>;

function attachmentStorageRefs(
  rows: AttachmentRefRow[],
): AttachmentStorageRef[] {
  return rows.flatMap((row) => [
    { provider: row.storage_provider, key: row.storage_key },
    { provider: row.storage_provider, key: row.thumb_key },
  ]);
}

async function listAttachmentsForThreads(
  db: MysqlDb,
  threadIds: string[],
): Promise<ForumAttachmentRow[]> {
  if (threadIds.length === 0) return [];
  const placeholders = threadIds.map(() => "?").join(",");
  return await db
    .prepare(
      `SELECT * FROM forum_attachments
       WHERE thread_id IN (${placeholders})
       ORDER BY sort_order ASC`,
    )
    .all(...threadIds) as unknown as ForumAttachmentRow[];
}

async function listAttachmentsForComments(
  db: MysqlDb,
  commentIds: string[],
): Promise<ForumAttachmentRow[]> {
  if (commentIds.length === 0) return [];
  const placeholders = commentIds.map(() => "?").join(",");
  return await db
    .prepare(
      `SELECT * FROM forum_attachments
       WHERE comment_id IN (${placeholders})
       ORDER BY sort_order ASC`,
    )
    .all(...commentIds) as unknown as ForumAttachmentRow[];
}

async function listAttachmentsForThread(
  db: MysqlDb,
  threadId: string,
): Promise<ForumAttachmentRow[]> {
  return await db
    .prepare(
      `SELECT * FROM forum_attachments
       WHERE thread_id = ?
       ORDER BY sort_order ASC`,
    )
    .all(threadId) as unknown as ForumAttachmentRow[];
}

async function listAttachmentsForComment(
  db: MysqlDb,
  commentId: string,
): Promise<ForumAttachmentRow[]> {
  return await db
    .prepare(
      `SELECT * FROM forum_attachments
       WHERE comment_id = ?
       ORDER BY sort_order ASC`,
    )
    .all(commentId) as unknown as ForumAttachmentRow[];
}

function groupAttachments(
  rows: ForumAttachmentRow[],
  key: "thread_id" | "comment_id",
): Map<string, ForumAttachmentRow[]> {
  const grouped = new Map<string, ForumAttachmentRow[]>();
  for (const row of rows) {
    const id = row[key];
    if (!id) continue;
    const current = grouped.get(id) ?? [];
    current.push(row);
    grouped.set(id, current);
  }
  return grouped;
}

async function linkAttachments(
  db: MysqlDb,
  ids: string[],
  target: { threadId: string } | { commentId: string },
  authorId: string,
  startOrder = 0,
): Promise<void> {
  if (ids.length === 0) return;
  const threadId = "threadId" in target ? target.threadId : null;
  const commentId = "commentId" in target ? target.commentId : null;
  const update = db.prepare(
    `UPDATE forum_attachments
     SET thread_id = ?, comment_id = ?, sort_order = ?
     WHERE id = ? AND author_id = ?
       AND thread_id IS NULL AND comment_id IS NULL`,
  );
  for (const [index, id] of ids.entries()) {
    const result = await update.run(
      threadId,
      commentId,
      startOrder + index,
      id,
      authorId,
    );
    if (result.changes !== 1) {
      throw new AppError("BAD_REQUEST", "图片不存在或已被使用");
    }
  }
}

async function collectAttachmentRefs(
  db: MysqlDb,
  where: string,
  ...params: string[]
): Promise<AttachmentStorageRef[]> {
  const rows = await db
    .prepare(
      `SELECT storage_provider, storage_key, thumb_key
       FROM forum_attachments WHERE ${where}`,
    )
    .all(...params) as unknown as AttachmentRefRow[];
  return attachmentStorageRefs(rows);
}

/** 游客清理前收集将被级联删除的图片存储信息（含暂存图与帖子下他人评论的图）。 */
async function collectGuestAttachmentRefs(
  db: MysqlDb,
  authorId: string,
  threadIds: string[],
  commentIds: string[],
): Promise<AttachmentStorageRef[]> {
  const select = `SELECT storage_provider, storage_key, thumb_key FROM forum_attachments WHERE `;
  const rows = await db
    .prepare(`${select}author_id = ?`)
    .all(authorId) as unknown as AttachmentRefRow[];
  if (threadIds.length > 0) {
    const placeholders = threadIds.map(() => "?").join(",");
    rows.push(
      ...(await db
        .prepare(`${select}thread_id IN (${placeholders})`)
        .all(...threadIds) as unknown as AttachmentRefRow[]),
    );
  }
  if (commentIds.length > 0) {
    const placeholders = commentIds.map(() => "?").join(",");
    rows.push(
      ...(await db
        .prepare(`${select}comment_id IN (${placeholders})`)
        .all(...commentIds) as unknown as AttachmentRefRow[]),
    );
  }
  return attachmentStorageRefs(rows);
}

function toThread(
  row: ThreadRow,
  replyCount: number,
  attachments: ForumAttachmentRow[],
): ThreadRecord {
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: row.author_name,
    title: row.title,
    content: row.content,
    likeCount: row.like_count,
    replyCount: Math.max(0, replyCount),
    likedBy: JSON.parse(row.liked_by || "[]") as string[],
    ipLocation: row.ip_location ?? null,
    attachments: attachments.map(attachmentRowToDto),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toComment(
  row: CommentRow,
  attachments: ForumAttachmentRow[],
): CommentRecord {
  return {
    id: row.id,
    threadId: row.thread_id,
    authorId: row.author_id,
    authorName: row.author_name,
    parentId: row.parent_id,
    parentAuthorName: null,
    replyToId: row.reply_to_id ?? null,
    replyToAuthorName: row.reply_to_author_name ?? null,
    content: row.content,
    likeCount: row.like_count,
    likedBy: JSON.parse(row.liked_by || "[]") as string[],
    ipLocation: row.ip_location ?? null,
    attachments: attachments.map(attachmentRowToDto),
    createdAt: row.created_at,
    editedAt: row.edited_at ?? null,
  };
}

async function getThreadRow(id: string): Promise<ThreadRow | null> {
  const row = await getDb()
    .prepare("SELECT * FROM threads WHERE id = ?")
    .get(id) as unknown as ThreadRow | undefined;
  return row ?? null;
}

async function threadReplyCount(id: string): Promise<number> {
  const row = await getDb()
    .prepare("SELECT COUNT(*) AS c FROM comments WHERE thread_id = ?")
    .get(id) as unknown as { c: number };
  return Number(row?.c ?? 0);
}

export async function devListThreads(
  keyword: string,
  limit: number,
): Promise<ThreadRecord[]> {
  return withLock(async () => {
    const db = getDb();
    const like = `%${keyword.trim()}%`;
    // 同一毫秒内的帖子用 id 做次级排序，保证顺序稳定（MySQL 没有 SQLite 的 rowid）。
    const rows = await db
      .prepare(
        `SELECT * FROM threads
         WHERE ? = '' OR title LIKE ? OR content LIKE ?
         ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
      .all(keyword.trim(), like, like, limit) as unknown as ThreadRow[];
    const attachments = await listAttachmentsForThreads(
      db,
      rows.map((row) => row.id),
    );
    const grouped = groupAttachments(attachments, "thread_id");
    return await Promise.all(
      rows.map(async (row) =>
        toThread(row, await threadReplyCount(row.id), grouped.get(row.id) ?? []),
      ),
    );
  });
}

export async function devCreateThread(
  authorId: string,
  authorName: string,
  title: string,
  content: string,
  meta: ContentMeta,
  attachmentIds: string[],
  meetup: MeetupInput | null = null,
): Promise<ThreadRecord> {
  return withLock(async () => {
    const db = getDb();
    const id = crypto.randomUUID();
    const now = nowIso();
    await db.exec("BEGIN IMMEDIATE");
    try {
      if (meetup) {
        const author = await db.prepare("SELECT is_guest FROM users WHERE id = ?").get(authorId) as { is_guest: number } | undefined;
        if (!author || author.is_guest === 1) throw new AppError("FORBIDDEN", "游客不能发布约球帖");
      }
      await db.prepare(
        `INSERT INTO threads
           (id, author_id, author_name, title, content, ip_location, like_count, liked_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, '[]', ?, ?)`,
      ).run(id, authorId, authorName, title, content, meta.ipLocation, now, now);
      if (meetup) {
        await db.prepare(
          `INSERT INTO meetup_posts
           (thread_id, start_at, venue, game_type, skill_level, spots_total, fee_note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(id, meetup.startAt, meetup.venue, meetup.gameType,
          meetup.skillLevel, meetup.spotsTotal, meetup.feeNote, now);
      }
      await linkAttachments(db, attachmentIds, { threadId: id }, authorId);
      if (meta.ip) {
        await db.prepare(
          `INSERT INTO thread_ip_records (thread_id, ip, ip_text, created_at)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             ip = VALUES(ip), ip_text = VALUES(ip_text)`,
        ).run(id, meta.ip, meta.ipLocationDetail ?? "", now);
      }
      await db.exec("COMMIT");
    } catch (error) {
      await db.exec("ROLLBACK");
      throw error;
    }
    return toThread(
      (await getThreadRow(id))!,
      0,
      await listAttachmentsForThread(db, id),
    );
  });
}

export async function devGetThread(id: string): Promise<ThreadRecord | null> {
  return withLock(async () => {
    const db = getDb();
    const row = await getThreadRow(id);
    return row
      ? toThread(row, await threadReplyCount(id), await listAttachmentsForThread(db, id))
      : null;
  });
}

export async function devDeleteThread(
  id: string,
  ownerId: string,
  isAdmin = false,
): Promise<void> {
  return withLock(async () => {
    const current = await getThreadRow(id);
    if (!current) throw new AppError("NOT_FOUND", "帖子不存在");
    if (current.author_id !== ownerId && !isAdmin) {
      throw new AppError("FORBIDDEN", "只有发帖人或管理员可以删除帖子");
    }
    // 先删评论再删帖子：外键级联已配置，显式按序删除更可控。
    await getDb()
      .prepare("DELETE FROM comments WHERE thread_id = ?")
      .run(id);
    if (isAdmin) {
      await getDb().prepare("DELETE FROM threads WHERE id = ?").run(id);
    } else {
      await getDb()
        .prepare("DELETE FROM threads WHERE id = ? AND author_id = ?")
        .run(id, ownerId);
    }
  });
}

export async function devUpdateThread(
  id: string,
  ownerId: string,
  input: {
    title: string;
    content: string;
    attachmentIds: string[];
    keepAttachmentIds: string[];
    meetup?: MeetupInput | null;
  },
): Promise<ThreadRecord> {
  const { refs, thread } = await withLock(async () => {
    const db = getDb();
    const current = await getThreadRow(id);
    if (!current) throw new AppError("NOT_FOUND", "帖子不存在");
    if (current.author_id !== ownerId) {
      throw new AppError("FORBIDDEN", "只有发帖人可以编辑帖子");
    }
    const existingMeetup = await db.prepare(
      "SELECT joined_count FROM meetup_posts WHERE thread_id = ?",
    ).get(id) as { joined_count: number } | undefined;
    if (input.meetup && !existingMeetup) {
      throw new AppError("BAD_REQUEST", "普通帖子不能改成约球帖");
    }
    if (input.meetup && existingMeetup && input.meetup.spotsTotal < existingMeetup.joined_count) {
      throw new AppError("CONFLICT", "招募人数不能少于已参加人数");
    }

    const existing = await listAttachmentsForThread(db, id);
    const existingIds = new Set(existing.map((row) => row.id));
    for (const keepId of input.keepAttachmentIds) {
      if (!existingIds.has(keepId)) {
        throw new AppError("BAD_REQUEST", "图片不属于这个帖子");
      }
    }
    const keepSet = new Set(input.keepAttachmentIds);
    const removed = existing.filter((row) => !keepSet.has(row.id));

    await db.exec("BEGIN IMMEDIATE");
    try {
      if (removed.length > 0) {
        const placeholders = removed.map(() => "?").join(",");
        await db.prepare(
          `DELETE FROM forum_attachments
           WHERE thread_id = ? AND id IN (${placeholders})`,
        ).run(id, ...removed.map((row) => row.id));
      }
      const order = db.prepare(
        "UPDATE forum_attachments SET sort_order = ? WHERE id = ? AND thread_id = ?",
      );
      for (const [index, attachmentId] of input.keepAttachmentIds.entries()) {
        await order.run(index, attachmentId, id);
      }
      await linkAttachments(
        db,
        input.attachmentIds,
        { threadId: id },
        ownerId,
        input.keepAttachmentIds.length,
      );
      await db.prepare(
        "UPDATE threads SET title = ?, content = ?, updated_at = ? WHERE id = ?",
      ).run(input.title, input.content, nowIso(), id);
      if (input.meetup) {
        await db.prepare(
          `UPDATE meetup_posts SET start_at = ?, venue = ?, game_type = ?,
           skill_level = ?, spots_total = ?, fee_note = ? WHERE thread_id = ?`,
        ).run(input.meetup.startAt, input.meetup.venue, input.meetup.gameType,
          input.meetup.skillLevel, input.meetup.spotsTotal, input.meetup.feeNote, id);
      }
      await db.exec("COMMIT");
    } catch (error) {
      await db.exec("ROLLBACK");
      throw error;
    }

    return {
      refs: attachmentStorageRefs(removed),
      thread: toThread(
        (await getThreadRow(id))!,
        await threadReplyCount(id),
        await listAttachmentsForThread(db, id),
      ),
    };
  });
  await removeImageObjects(refs);
  return thread;
}

export async function devListMyThreads(
  authorId: string,
  limit: number,
): Promise<ThreadRecord[]> {
  return withLock(async () => {
    const db = getDb();
    const rows = await db
      .prepare(
        `SELECT * FROM threads WHERE author_id = ?
         ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
      .all(authorId, limit) as unknown as ThreadRow[];
    const grouped = groupAttachments(
      await listAttachmentsForThreads(
        db,
        rows.map((row) => row.id),
      ),
      "thread_id",
    );
    return await Promise.all(
      rows.map(async (row) =>
        toThread(row, await threadReplyCount(row.id), grouped.get(row.id) ?? []),
      ),
    );
  });
}

type MeetupRow = {
  thread_id: string;
  start_at: string;
  venue: string;
  game_type: "singles" | "doubles";
  skill_level: MeetupInput["skillLevel"];
  spots_total: number;
  joined_count: number;
  fee_note: string;
  is_closed: number;
};

function toMeetup(row: MeetupRow): MeetupSummary {
  return {
    startAt: row.start_at,
    venue: row.venue,
    gameType: row.game_type,
    skillLevel: row.skill_level,
    spotsTotal: row.spots_total,
    joinedCount: row.joined_count,
    feeNote: row.fee_note,
    isClosed: row.is_closed === 1,
  };
}

export async function devListMeetups(threadIds: string[]): Promise<Map<string, MeetupSummary>> {
  if (threadIds.length === 0) return new Map();
  return withLock(async () => {
    const marks = threadIds.map(() => "?").join(",");
    const rows = await getDb().prepare(
      `SELECT * FROM meetup_posts WHERE thread_id IN (${marks})`,
    ).all(...threadIds) as unknown as MeetupRow[];
    return new Map(rows.map((row) => [row.thread_id, toMeetup(row)]));
  });
}

export async function devHasMeetupSignup(threadId: string, userId: string): Promise<boolean> {
  return withLock(async () => Boolean(await getDb().prepare(
    "SELECT 1 FROM meetup_signups WHERE thread_id = ? AND user_id = ?",
  ).get(threadId, userId)));
}

export async function devJoinMeetup(threadId: string, userId: string): Promise<MeetupSummary> {
  return withLock(async () => {
    const db = getDb();
    await db.exec("BEGIN IMMEDIATE");
    try {
      const user = await db.prepare("SELECT is_guest FROM users WHERE id = ?").get(userId) as { is_guest: number } | undefined;
      if (!user || user.is_guest === 1) throw new AppError("FORBIDDEN", "游客不能参加约球");
      const row = await db.prepare(
        `SELECT m.*, t.author_id FROM meetup_posts m
         JOIN threads t ON t.id = m.thread_id WHERE m.thread_id = ?`,
      ).get(threadId) as (MeetupRow & { author_id: string }) | undefined;
      if (!row) throw new AppError("NOT_FOUND", "约球帖不存在");
      if (row.author_id === userId) throw new AppError("BAD_REQUEST", "发起人无需报名");
      const existing = await db.prepare(
        "SELECT 1 FROM meetup_signups WHERE thread_id = ? AND user_id = ?",
      ).get(threadId, userId);
      if (!existing) {
        if (row.is_closed || Date.parse(row.start_at) <= Date.now() || row.joined_count >= row.spots_total) {
          throw new AppError("CONFLICT", "约球已结束或名额已满");
        }
        await db.prepare(
          "INSERT INTO meetup_signups (thread_id, user_id, joined_at) VALUES (?, ?, ?)",
        ).run(threadId, userId, nowIso());
      }
      const updated = await db.prepare("SELECT * FROM meetup_posts WHERE thread_id = ?")
        .get(threadId) as MeetupRow;
      await db.exec("COMMIT");
      return toMeetup(updated);
    } catch (error) {
      await db.exec("ROLLBACK");
      throw error;
    }
  });
}

export async function devLeaveMeetup(threadId: string, userId: string): Promise<MeetupSummary> {
  return withLock(async () => {
    const db = getDb();
    await db.exec("BEGIN IMMEDIATE");
    try {
      const row = await db.prepare("SELECT * FROM meetup_posts WHERE thread_id = ?")
        .get(threadId) as MeetupRow | undefined;
      if (!row) throw new AppError("NOT_FOUND", "约球帖不存在");
      await db.prepare("DELETE FROM meetup_signups WHERE thread_id = ? AND user_id = ?")
        .run(threadId, userId);
      const updated = await db.prepare("SELECT * FROM meetup_posts WHERE thread_id = ?")
        .get(threadId) as MeetupRow;
      await db.exec("COMMIT");
      return toMeetup(updated);
    } catch (error) {
      await db.exec("ROLLBACK");
      throw error;
    }
  });
}

export async function devCloseMeetup(threadId: string, ownerId: string): Promise<MeetupSummary> {
  return withLock(async () => {
    const db = getDb();
    const row = await db.prepare(
      `SELECT m.*, t.author_id FROM meetup_posts m
       JOIN threads t ON t.id = m.thread_id WHERE m.thread_id = ?`,
    ).get(threadId) as (MeetupRow & { author_id: string }) | undefined;
    if (!row) throw new AppError("NOT_FOUND", "约球帖不存在");
    if (row.author_id !== ownerId) throw new AppError("FORBIDDEN", "只有发起人可以关闭招募");
    await db.prepare("UPDATE meetup_posts SET is_closed = 1 WHERE thread_id = ?").run(threadId);
    return { ...toMeetup(row), isClosed: true };
  });
}

export async function devToggleThreadLike(
  id: string,
  userId: string,
): Promise<ThreadRecord> {
  return withLock(async () => {
    const db = getDb();
    const current = await getThreadRow(id);
    if (!current) throw new AppError("NOT_FOUND", "帖子不存在");
    const liked = JSON.parse(current.liked_by || "[]") as string[];
    const index = liked.indexOf(userId);
    const likedNow = index === -1;
    if (likedNow) liked.push(userId);
    else liked.splice(index, 1);
    await db.prepare(
      `UPDATE threads
       SET liked_by = ?, like_count = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      JSON.stringify(liked),
      Math.max(0, current.like_count + (likedNow ? 1 : -1)),
      nowIso(),
      id,
    );
    return toThread(
      (await getThreadRow(id))!,
      await threadReplyCount(id),
      await listAttachmentsForThread(db, id),
    );
  });
}

export async function devListComments(
  threadId: string,
): Promise<CommentRecord[]> {
  return withLock(async () => {
    const db = getDb();
    const rows = await db
      .prepare(
        `SELECT c.*, p.author_name AS parent_author_name
         FROM comments c
         LEFT JOIN comments p ON p.id = c.parent_id
         WHERE c.thread_id = ?
         ORDER BY c.created_at ASC, c.id ASC`,
      )
      .all(threadId) as unknown as Array<
        CommentRow & { parent_author_name: string | null }
      >;
    const grouped = groupAttachments(
      await listAttachmentsForComments(
        db,
        rows.map((row) => row.id),
      ),
      "comment_id",
    );
    return rows.map((row) => ({
      ...toComment(row, grouped.get(row.id) ?? []),
      parentAuthorName: row.parent_author_name ?? null,
    }));
  });
}

export async function devListCommentsPage(
  threadId: string,
  requestedPage: number,
  pageSize: number,
  sort: CommentSort = "oldest",
): Promise<{
  comments: CommentRecord[];
  total: number;
  totalRoots: number;
  page: number;
  totalPages: number;
}> {
  return withLock(async () => {
    const db = getDb();
    const counts = await db.prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN parent_id IS NULL THEN 1 ELSE 0 END) AS roots
       FROM comments WHERE thread_id = ?`,
    ).get(threadId) as { total: number; roots: number | null };
    const totalRoots = counts.roots ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalRoots / pageSize));
    const page = Math.min(requestedPage, totalPages);
    // 只对主楼排序，子楼始终按时间正序，保持对话的阅读顺序。
    const rootOrder = {
      oldest: "created_at ASC, id ASC",
      newest: "created_at DESC, id DESC",
      hot: "like_count DESC, created_at ASC, id ASC",
    }[sort];
    const rootRows = await db.prepare(
      `SELECT id FROM comments
       WHERE thread_id = ? AND parent_id IS NULL
       ORDER BY ${rootOrder} LIMIT ? OFFSET ?`,
    ).all(threadId, pageSize, (page - 1) * pageSize) as Array<{ id: string }>;
    const rootIds = rootRows.map((row) => row.id);
    if (rootIds.length === 0) {
      return { comments: [], total: counts.total, totalRoots, page, totalPages };
    }
    const placeholders = rootIds.map(() => "?").join(", ");
    const rows = await db.prepare(
      `SELECT c.*, p.author_name AS parent_author_name
       FROM comments c LEFT JOIN comments p ON p.id = c.parent_id
       WHERE c.thread_id = ? AND (c.id IN (${placeholders}) OR c.parent_id IN (${placeholders}))
       ORDER BY c.created_at ASC, c.id ASC`,
    ).all(threadId, ...rootIds, ...rootIds) as Array<CommentRow & { parent_author_name: string | null }>;
    const grouped = groupAttachments(
      await listAttachmentsForComments(db, rows.map((row) => row.id)),
      "comment_id",
    );
    const toRecord = (row: CommentRow & { parent_author_name: string | null }) => ({
      ...toComment(row, grouped.get(row.id) ?? []),
      parentAuthorName: row.parent_author_name ?? null,
    });
    // 主楼按选定的排序输出，子楼按时间正序跟在后面，前端按 parentId 归组。
    const rank = new Map(rootIds.map((id, index) => [id, index]));
    const roots = rows
      .filter((row) => !row.parent_id)
      .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
    const children = rows.filter((row) => Boolean(row.parent_id));
    return {
      comments: [...roots, ...children].map(toRecord),
      total: counts.total,
      totalRoots,
      page,
      totalPages,
    };
  });
}

export async function devCreateComment(
  input: {
    threadId: string;
    authorId: string;
    authorName: string;
    content: string;
    parentId: string | null;
    attachmentIds: string[];
    meta: ContentMeta;
  },
): Promise<CommentRecord> {
  return withLock(async () => {
    const db = getDb();
    const thread = await getThreadRow(input.threadId);
    if (!thread) throw new AppError("NOT_FOUND", "帖子不存在");
    let parentId: string | null = null;
    let replyToId: string | null = null;
    let replyToAuthorName: string | null = null;
    if (input.parentId) {
      const parent = await db
        .prepare("SELECT * FROM comments WHERE id = ? AND thread_id = ?")
        .get(input.parentId, input.threadId) as unknown as
        | CommentRow
        | undefined;
      if (!parent) throw new AppError("NOT_FOUND", "被回复的评论不存在");
      // 楼中楼只保留两层：回复子楼时挂到它的父评论下，但记住真正被回复的人。
      parentId = parent.parent_id ?? parent.id;
      replyToId = parent.id;
      replyToAuthorName = parent.author_name;
    }
    const id = crypto.randomUUID();
    const now = nowIso();
    await db.exec("BEGIN IMMEDIATE");
    try {
      await db.prepare(
        `INSERT INTO comments
           (id, thread_id, author_id, author_name, parent_id, reply_to_id,
            reply_to_author_name, content, ip_location, like_count, liked_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '[]', ?)`,
      ).run(
        id,
        input.threadId,
        input.authorId,
        input.authorName,
        parentId,
        replyToId,
        replyToAuthorName,
        input.content,
        input.meta.ipLocation,
        now,
      );
      await linkAttachments(db, input.attachmentIds, { commentId: id }, input.authorId);
      if (input.meta.ip) {
        await db.prepare(
          `INSERT INTO comment_ip_records (comment_id, ip, ip_text, created_at)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             ip = VALUES(ip), ip_text = VALUES(ip_text)`,
        ).run(
          id,
          input.meta.ip,
          input.meta.ipLocationDetail ?? "",
          now,
        );
      }
      await db.exec("COMMIT");
    } catch (error) {
      await db.exec("ROLLBACK");
      throw error;
    }
    const row = await db
      .prepare(
        `SELECT c.*, p.author_name AS parent_author_name
         FROM comments c
         LEFT JOIN comments p ON p.id = c.parent_id
         WHERE c.id = ?`,
      )
      .get(id) as unknown as CommentRow & { parent_author_name: string | null };
    return {
      ...toComment(row, await listAttachmentsForComment(db, id)),
      parentAuthorName: row.parent_author_name ?? null,
    };
  });
}

export async function devDeleteComment(
  id: string,
  ownerId: string,
  isAdmin = false,
): Promise<void> {
  return withLock(async () => {
    const current = await getDb()
      .prepare("SELECT * FROM comments WHERE id = ?")
      .get(id) as unknown as CommentRow | undefined;
    if (!current) throw new AppError("NOT_FOUND", "评论不存在");
    if (current.author_id !== ownerId && !isAdmin) {
      throw new AppError("FORBIDDEN", "只有评论作者或管理员可以删除评论");
    }
    // 子楼跟随父评论删除；回复数在读取时统计，无需维护。
    await getDb()
      .prepare("DELETE FROM comments WHERE parent_id = ?")
      .run(id);
    if (isAdmin) {
      await getDb().prepare("DELETE FROM comments WHERE id = ?").run(id);
    } else {
      await getDb()
        .prepare("DELETE FROM comments WHERE id = ? AND author_id = ?")
        .run(id, ownerId);
    }
  });
}

export async function devUpdateComment(
  id: string,
  ownerId: string,
  input: {
    content: string;
    attachmentIds: string[];
    keepAttachmentIds: string[];
  },
): Promise<CommentRecord> {
  const { refs, comment } = await withLock(async () => {
    const db = getDb();
    const current = await db
      .prepare("SELECT * FROM comments WHERE id = ?")
      .get(id) as unknown as CommentRow | undefined;
    if (!current) throw new AppError("NOT_FOUND", "评论不存在");
    if (current.author_id !== ownerId) {
      throw new AppError("FORBIDDEN", "只有评论作者可以编辑评论");
    }

    const existing = await listAttachmentsForComment(db, id);
    const existingIds = new Set(existing.map((row) => row.id));
    for (const keepId of input.keepAttachmentIds) {
      if (!existingIds.has(keepId)) {
        throw new AppError("BAD_REQUEST", "图片不属于这条评论");
      }
    }
    const keepSet = new Set(input.keepAttachmentIds);
    const removed = existing.filter((row) => !keepSet.has(row.id));

    await db.exec("BEGIN IMMEDIATE");
    try {
      if (removed.length > 0) {
        const placeholders = removed.map(() => "?").join(",");
        await db.prepare(
          `DELETE FROM forum_attachments
           WHERE comment_id = ? AND id IN (${placeholders})`,
        ).run(id, ...removed.map((row) => row.id));
      }
      // 按提交顺序重排保留的旧图，新图紧接在后面。
      const order = db.prepare(
        "UPDATE forum_attachments SET sort_order = ? WHERE id = ? AND comment_id = ?",
      );
      for (const [index, attachmentId] of input.keepAttachmentIds.entries()) {
        await order.run(index, attachmentId, id);
      }
      await linkAttachments(
        db,
        input.attachmentIds,
        { commentId: id },
        ownerId,
        input.keepAttachmentIds.length,
      );
      await db.prepare("UPDATE comments SET content = ?, edited_at = ? WHERE id = ?").run(
        input.content,
        nowIso(),
        id,
      );
      await db.exec("COMMIT");
    } catch (error) {
      await db.exec("ROLLBACK");
      throw error;
    }

    const row = await db
      .prepare(
        `SELECT c.*, p.author_name AS parent_author_name
         FROM comments c
         LEFT JOIN comments p ON p.id = c.parent_id
         WHERE c.id = ?`,
      )
      .get(id) as unknown as CommentRow & {
      parent_author_name: string | null;
    };
    return {
      refs: attachmentStorageRefs(removed),
      comment: {
        ...toComment(row, await listAttachmentsForComment(db, id)),
        parentAuthorName: row.parent_author_name ?? null,
      },
    };
  });
  await removeImageObjects(refs);
  return comment;
}

export async function devToggleCommentLike(
  id: string,
  userId: string,
): Promise<CommentRecord> {
  return withLock(async () => {
    const db = getDb();
    const current = await db
      .prepare("SELECT * FROM comments WHERE id = ?")
      .get(id) as unknown as CommentRow | undefined;
    if (!current) throw new AppError("NOT_FOUND", "评论不存在");
    const liked = JSON.parse(current.liked_by || "[]") as string[];
    const index = liked.indexOf(userId);
    const likedNow = index === -1;
    if (likedNow) liked.push(userId);
    else liked.splice(index, 1);
    await db.prepare(
      "UPDATE comments SET liked_by = ?, like_count = ? WHERE id = ?",
    ).run(
      JSON.stringify(liked),
      Math.max(0, current.like_count + (likedNow ? 1 : -1)),
      id,
    );
    const row = await db
      .prepare(
        `SELECT c.*, p.author_name AS parent_author_name
         FROM comments c LEFT JOIN comments p ON p.id = c.parent_id
         WHERE c.id = ?`,
      )
      .get(id) as unknown as CommentRow & { parent_author_name: string | null };
    return {
      ...toComment(row, await listAttachmentsForComment(db, id)),
      parentAuthorName: row.parent_author_name ?? null,
    };
  });
}

export async function devCreateCommentReport(input: {
  commentId: string;
  threadId: string;
  reporterId: string;
  reporterName: string;
  reason: CommentReportReason;
  detail: string;
}): Promise<void> {
  return withLock(async () => {
    const db = getDb();
    const comment = await db
      .prepare("SELECT id FROM comments WHERE id = ? AND thread_id = ?")
      .get(input.commentId, input.threadId);
    if (!comment) throw new AppError("NOT_FOUND", "评论不存在");
    await db.prepare(
      `INSERT IGNORE INTO comment_reports
         (id, comment_id, thread_id, reporter_id, reporter_name, reason, detail, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    ).run(
      crypto.randomUUID(),
      input.commentId,
      input.threadId,
      input.reporterId,
      input.reporterName,
      input.reason,
      input.detail,
      nowIso(),
    );
  });
}

export async function devListCommentReports(
  status: CommentReportStatus | "all" = "all",
): Promise<CommentReportRecord[]> {
  return withLock(async () => {
    const rows = await getDb()
      .prepare(
        `SELECT r.*, c.author_name AS comment_author_name,
                c.content AS comment_content
         FROM comment_reports r
         LEFT JOIN comments c ON c.id = r.comment_id
         WHERE (? = 'all' OR r.status = ?)
         ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END,
                  r.created_at DESC
         LIMIT 200`,
      )
      .all(status, status) as Array<
        CommentReportRow & {
          comment_author_name: string | null;
          comment_content: string | null;
        }
      >;
    return rows.map((row) => ({
      id: row.id,
      commentId: row.comment_id,
      threadId: row.thread_id,
      commentAuthorName: row.comment_author_name ?? "（已删除）",
      commentContent: row.comment_content ?? "",
      commentExists: row.comment_author_name !== null,
      reporterId: row.reporter_id,
      reporterName: row.reporter_name,
      reason: row.reason as CommentReportReason,
      detail: row.detail,
      status: row.status as CommentReportStatus,
      createdAt: row.created_at,
      handledAt: row.handled_at,
      handledBy: row.handled_by,
    }));
  });
}

export async function devHandleCommentReport(
  id: string,
  handlerId: string,
  status: Extract<CommentReportStatus, "resolved" | "dismissed">,
): Promise<void> {
  return withLock(async () => {
    const result = await getDb()
      .prepare(
        `UPDATE comment_reports
         SET status = ?, handled_at = ?, handled_by = ?
         WHERE id = ? AND status = 'pending'`,
      )
      .run(status, nowIso(), handlerId, id);
    if (result.changes === 0) {
      throw new AppError("CONFLICT", "该举报不存在或已处理");
    }
  });
}

export async function devGetAttachment(
  id: string,
): Promise<ForumAttachmentRow | null> {
  return withLock(async () => {
    const row = await getDb()
      .prepare("SELECT * FROM forum_attachments WHERE id = ?")
      .get(id) as unknown as ForumAttachmentRow | undefined;
    return row ?? null;
  });
}

export async function devCollectThreadAttachmentRefs(
  threadId: string,
): Promise<AttachmentStorageRef[]> {
  return withLock(async () => {
    const refs = await collectAttachmentRefs(
      getDb(),
      "thread_id = ?",
      threadId,
    );
    // 帖子下的评论图片随评论级联删除，一并收集用于清理存储。
    const commentIds = await getDb()
      .prepare("SELECT id FROM comments WHERE thread_id = ?")
      .all(threadId) as unknown as Array<{ id: string }>;
    if (commentIds.length === 0) return refs;
    const placeholders = commentIds.map(() => "?").join(",");
    refs.push(
      ...await collectAttachmentRefs(
        getDb(),
        `comment_id IN (${placeholders})`,
        ...commentIds.map((row) => row.id),
      ),
    );
    return refs;
  });
}

export async function devCollectCommentAttachmentRefs(
  commentId: string,
): Promise<AttachmentStorageRef[]> {
  return withLock(async () => {
    const db = getDb();
    const own = await collectAttachmentRefs(db, "comment_id = ?", commentId);
    const childIds = await db
      .prepare("SELECT id FROM comments WHERE parent_id = ?")
      .all(commentId) as unknown as Array<{ id: string }>;
    if (childIds.length === 0) return own;
    const placeholders = childIds.map(() => "?").join(",");
    return [
      ...own,
      ...await collectAttachmentRefs(
        db,
        `comment_id IN (${placeholders})`,
        ...childIds.map((row) => row.id),
      ),
    ];
  });
}

export async function devCountStagedAttachments(
  userId: string,
): Promise<number> {
  return withLock(async () => {
    const row = await getDb()
      .prepare(
        `SELECT COUNT(*) AS c FROM forum_attachments
         WHERE author_id = ? AND thread_id IS NULL AND comment_id IS NULL`,
      )
      .get(userId) as unknown as { c: number };
    return Number(row?.c ?? 0);
  });
}

export async function devCountRecentAttachments(
  userId: string,
  since: string,
): Promise<number> {
  return withLock(async () => {
    const row = await getDb()
      .prepare(
        "SELECT COUNT(*) AS c FROM forum_attachments WHERE author_id = ? AND created_at >= ?",
      )
      .get(userId, since) as unknown as { c: number };
    return Number(row?.c ?? 0);
  });
}

export async function devCreateStagedAttachment(
  row: ForumAttachmentRow,
): Promise<void> {
  return withLock(async () => {
    await getDb()
      .prepare(
        `INSERT INTO forum_attachments
           (id, author_id, thread_id, comment_id, storage_provider, storage_key,
            thumb_key, mime_type, size_bytes, width, height, thumb_width,
            thumb_height, sort_order, created_at)
         VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(
        row.id,
        row.author_id,
        row.storage_provider,
        row.storage_key,
        row.thumb_key,
        row.mime_type,
        row.size_bytes,
        row.width,
        row.height,
        row.thumb_width,
        row.thumb_height,
        row.created_at,
      );
  });
}

/** 删除并返回一条暂存图片行；不存在或已使用时返回 null。 */
export async function devDeleteStagedAttachment(
  userId: string,
  id: string,
): Promise<ForumAttachmentRow | null> {
  return withLock(async () => {
    const db = getDb();
    const row = await db
      .prepare(
        `SELECT * FROM forum_attachments
         WHERE id = ? AND author_id = ? AND thread_id IS NULL AND comment_id IS NULL`,
      )
      .get(id, userId) as unknown as ForumAttachmentRow | undefined;
    if (!row) return null;
    await db.prepare("DELETE FROM forum_attachments WHERE id = ?").run(id);
    return row;
  });
}

export async function devCollectStagedAttachments(
  cutoff: string,
  limit: number,
): Promise<ForumAttachmentRow[]> {
  return withLock(async () => {
    const rows = await getDb()
      .prepare(
        `SELECT * FROM forum_attachments
         WHERE thread_id IS NULL AND comment_id IS NULL AND created_at < ?
         ORDER BY created_at ASC LIMIT ?`,
      )
      .all(cutoff, limit) as unknown as ForumAttachmentRow[];
    return rows;
  });
}

export async function devDeleteAttachmentRows(
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  return withLock(async () => {
    const db = getDb();
    const placeholders = ids.map(() => "?").join(",");
    // 只删仍未挂载的行：清理期间刚被发布使用的图片不能误删。
    await db.prepare(
      `DELETE FROM forum_attachments
       WHERE id IN (${placeholders})
         AND thread_id IS NULL AND comment_id IS NULL`,
    ).run(...ids);
  });
}

type PlaySessionRow = {
  id: string;
  played_on: string;
  duration_minutes: number;
  mood: PlaySession["mood"];
  note: string;
  created_at: string;
  updated_at: string;
};

function toPlaySession(row: PlaySessionRow): PlaySession {
  return {
    id: row.id,
    playedOn: row.played_on,
    durationMinutes: row.duration_minutes,
    mood: row.mood,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function playSessionWrite<T>(job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    const duplicate =
      code === "ER_DUP_ENTRY" ||
      (error instanceof Error && /Duplicate entry/i.test(error.message));
    if (duplicate) {
      throw new AppError("CONFLICT", "这一天已经记录过了，可以打开当天记录修改");
    }
    throw error;
  }
}

export async function devListPlaySessions(
  ownerId: string,
  start: string,
  end: string,
): Promise<PlaySession[]> {
  return withLock(async () => {
    const rows = await getDb().prepare(
      `SELECT * FROM play_sessions WHERE owner_id = ? AND played_on >= ? AND played_on < ?
       ORDER BY played_on ASC`,
    ).all(ownerId, start, end) as unknown as PlaySessionRow[];
    return rows.map(toPlaySession);
  });
}

export async function devCreatePlaySession(ownerId: string, input: PlaySessionInput): Promise<PlaySession> {
  return withLock(() => playSessionWrite(async () => {
    const id = crypto.randomUUID();
    const now = nowIso();
    const db = getDb();
    await db.prepare(
      `INSERT INTO play_sessions
       (id, owner_id, played_on, duration_minutes, mood, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, ownerId, input.playedOn, input.durationMinutes, input.mood, input.note, now, now);
    return toPlaySession(await db.prepare("SELECT * FROM play_sessions WHERE id = ?").get(id) as PlaySessionRow);
  }));
}

export async function devUpdatePlaySession(
  id: string,
  ownerId: string,
  input: PlaySessionInput,
): Promise<PlaySession> {
  return withLock(() => playSessionWrite(async () => {
    const db = getDb();
    const result = await db.prepare(
      `UPDATE play_sessions SET played_on = ?, duration_minutes = ?, mood = ?, note = ?, updated_at = ?
       WHERE id = ? AND owner_id = ?`,
    ).run(input.playedOn, input.durationMinutes, input.mood, input.note, nowIso(), id, ownerId);
    if (result.changes === 0) throw new AppError("NOT_FOUND", "打球记录不存在");
    return toPlaySession(await db.prepare("SELECT * FROM play_sessions WHERE id = ?").get(id) as PlaySessionRow);
  }));
}

export async function devDeletePlaySession(id: string, ownerId: string): Promise<void> {
  return withLock(async () => {
    const result = await getDb().prepare("DELETE FROM play_sessions WHERE id = ? AND owner_id = ?").run(id, ownerId);
    if (result.changes === 0) throw new AppError("NOT_FOUND", "打球记录不存在");
  });
}
