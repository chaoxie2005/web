import { getSupabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { AppError } from "@/lib/errors";
import { attachmentRowToDto } from "@/lib/forum-media";
import { removeImageObjects } from "@/lib/forum-storage";
import { normalizeAgreementText, normalizeRestSeconds } from "@/lib/scoring";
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
  Side,
  ThreadRecord,
} from "@/lib/types";

type BoardRow = {
  id: string;
  owner_id: string;
  name: string;
  creator_name?: string | null;
  player_a: string;
  player_b: string;
  target_score: number;
  best_of: number;
  first_server: string;
  require_confirm: boolean | null;
  rest_seconds?: number | null;
  winner_reward?: string;
  loser_penalty?: string;
  archived_at: string | null;
  events: BoardEvent[];
  created_at: string;
  updated_at: string;
};

function toRecord(row: BoardRow): BoardRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    creatorName: row.creator_name ?? "",
    playerA: row.player_a,
    playerB: row.player_b,
    targetScore: row.target_score,
    bestOf: row.best_of,
    firstServer: (row.first_server === "B" ? "B" : "A") as Side,
    requireConfirm: row.require_confirm === true,
    restSeconds: normalizeRestSeconds(row.rest_seconds),
    winnerReward: row.winner_reward ?? "",
    loserPenalty: row.loser_penalty ?? "",
    archivedAt: row.archived_at ?? null,
    events: Array.isArray(row.events) ? row.events : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function findRow(id: string): Promise<BoardRow | null> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase
    .from("boards")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as BoardRow | null) ?? null;
}

export async function sbListBoards(ownerId: string): Promise<BoardRecord[]> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase
    .from("boards")
    .select("*")
    .eq("owner_id", ownerId)
    .is("archived_at", null)
    .order("updated_at", { ascending: false })
    .limit(60);
  if (error) throw new Error(error.message);
  return ((data ?? []) as BoardRow[]).map(toRecord);
}

export async function sbListBoardsPage(
  ownerId: string,
  requestedPage: number,
  pageSize: number,
): Promise<{ boards: BoardRecord[]; total: number; page: number; totalPages: number }> {
  const supabase = await getSupabaseServer();
  const { count, error: countError } = await supabase
    .from("boards")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId)
    .is("archived_at", null);
  if (countError) throw new Error(countError.message);
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const from = (page - 1) * pageSize;
  const { data, error } = await supabase
    .from("boards")
    .select("*")
    .eq("owner_id", ownerId)
    .is("archived_at", null)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + pageSize - 1);
  if (error) throw new Error(error.message);
  return { boards: ((data ?? []) as BoardRow[]).map(toRecord), total, page, totalPages };
}

export async function sbListArchivedBoards(
  ownerId: string,
): Promise<BoardRecord[]> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase
    .from("boards")
    .select("*")
    .eq("owner_id", ownerId)
    .not("archived_at", "is", null)
    .order("archived_at", { ascending: false })
    .limit(60);
  if (error) throw new Error(error.message);
  return ((data ?? []) as BoardRow[]).map(toRecord);
}

export async function sbListAllBoards(
  ownerId: string,
): Promise<BoardRecord[]> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase
    .from("boards")
    .select("*")
    .eq("owner_id", ownerId)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return ((data ?? []) as BoardRow[]).map(toRecord);
}

export async function sbGetBoard(id: string): Promise<BoardRecord | null> {
  const row = await findRow(id);
  return row ? toRecord(row) : null;
}

export async function sbCreateBoard(
  ownerId: string,
  input: NewBoardInput,
  creatorName = "",
): Promise<BoardRecord> {
  const supabase = await getSupabaseServer();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("boards")
    .insert({
      owner_id: ownerId,
      name: input.name,
      creator_name: creatorName,
      player_a: input.playerA,
      player_b: input.playerB,
      target_score: input.targetScore,
      best_of: input.bestOf,
      first_server: input.firstServer,
      require_confirm: input.requireConfirm,
      rest_seconds: normalizeRestSeconds(input.restSeconds),
      winner_reward: normalizeAgreementText(input.winnerReward, "胜者奖励"),
      loser_penalty: normalizeAgreementText(input.loserPenalty, "败者惩罚"),
      events: [],
      created_at: now,
      updated_at: now,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return toRecord(data as BoardRow);
}

export async function sbUpdateBoardMeta(
  id: string,
  ownerId: string,
  patch: Required<BoardMetaPatch>,
): Promise<BoardRecord> {
  const row = await findRow(id);
  if (!row) throw new AppError("NOT_FOUND", "记分牌不存在");
  if (row.owner_id !== ownerId) {
    throw new AppError("FORBIDDEN", "只有创建者可以修改记分牌");
  }
  if (row.archived_at) {
    throw new AppError("ARCHIVED", "这块记分牌已删除，请先恢复再修改");
  }

  const changesRule = patch.requireConfirm !== (row.require_confirm === true);
  const winnerReward = normalizeAgreementText(patch.winnerReward, "胜者奖励");
  const loserPenalty = normalizeAgreementText(patch.loserPenalty, "败者惩罚");
  const changesAgreement = winnerReward !== (row.winner_reward ?? "") || loserPenalty !== (row.loser_penalty ?? "");
  if (changesAgreement && row.events.length > 0) {
    throw new AppError("BAD_REQUEST", "比赛开始后不能修改赛前约定");
  }
  if (changesRule && row.events.length > 0) {
    throw new AppError("BAD_REQUEST", "比赛开始后不能修改局末确认规则");
  }

  const supabase = await getSupabaseServer();
  let query = supabase
    .from("boards")
    .update({
      name: patch.name,
      player_a: patch.playerA,
      player_b: patch.playerB,
      require_confirm: patch.requireConfirm,
      rest_seconds: normalizeRestSeconds(patch.restSeconds),
      winner_reward: winnerReward,
      loser_penalty: loserPenalty,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("owner_id", ownerId)
    .eq("updated_at", row.updated_at);
  if (changesRule || changesAgreement) query = query.eq("events", "[]");

  const { data, error } = await query.select("*").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new AppError("CONFLICT", "比赛状态已变化，请刷新后重试");
  return toRecord(data as BoardRow);
}

export async function sbSetEvents(
  id: string,
  ownerId: string,
  events: BoardEvent[],
  expectedUpdatedAt?: string,
): Promise<BoardRecord | null> {
  const row = await findRow(id);
  if (!row) throw new AppError("NOT_FOUND", "记分牌不存在");
  if (row.owner_id !== ownerId) {
    throw new AppError("FORBIDDEN", "只有创建者可以计分");
  }
  if (row.archived_at) {
    throw new AppError("ARCHIVED", "这块记分牌已删除，请先恢复再计分");
  }

  const supabase = await getSupabaseServer();
  let query = supabase
    .from("boards")
    .update({ events, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("owner_id", ownerId);

  if (expectedUpdatedAt) {
    query = query.eq("updated_at", expectedUpdatedAt);
  }

  const { data, error } = await query.select("*").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return toRecord(data as BoardRow);
}

export async function sbArchiveBoard(
  id: string,
  ownerId: string,
): Promise<BoardRecord> {
  const row = await findRow(id);
  if (!row) throw new AppError("NOT_FOUND", "记分牌不存在");
  if (row.owner_id !== ownerId) {
    throw new AppError("FORBIDDEN", "只有创建者可以删除记分牌");
  }

  const now = new Date().toISOString();
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase
    .from("boards")
    .update({ archived_at: now, updated_at: now })
    .eq("id", id)
    .eq("owner_id", ownerId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return toRecord(data as BoardRow);
}

export async function sbRestoreBoard(
  id: string,
  ownerId: string,
): Promise<BoardRecord> {
  const row = await findRow(id);
  if (!row) throw new AppError("NOT_FOUND", "记分牌不存在");
  if (row.owner_id !== ownerId) {
    throw new AppError("FORBIDDEN", "只有创建者可以恢复记分牌");
  }

  const supabase = await getSupabaseServer();
  const { data, error } = await supabase
    .from("boards")
    .update({ archived_at: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("owner_id", ownerId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return toRecord(data as BoardRow);
}

export async function sbDeleteBoard(
  id: string,
  ownerId: string,
): Promise<void> {
  const row = await findRow(id);
  if (!row) throw new AppError("NOT_FOUND", "记分牌不存在");
  if (row.owner_id !== ownerId) {
    throw new AppError("FORBIDDEN", "只有创建者可以删除记分牌");
  }

  const supabase = await getSupabaseServer();
  const { error } = await supabase
    .from("boards")
    .delete()
    .eq("id", id)
    .eq("owner_id", ownerId);
  if (error) throw new Error(error.message);
}

// ========== 论坛 ==========

type ThreadRow = {
  id: string;
  author_id: string;
  author_name: string;
  title: string;
  content: string;
  like_count: number;
  liked_by: string[] | null;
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
  liked_by: string[] | null;
  ip_location: string | null;
  created_at: string;
  edited_at?: string | null;
};

function toThread(
  row: ThreadRow,
  replyCount: number,
  attachments: ForumAttachmentRow[] = [],
): ThreadRecord {
  return {
    id: row.id,
    authorId: row.author_id,
    authorName: row.author_name,
    title: row.title,
    content: row.content,
    likeCount: row.like_count,
    replyCount: Math.max(0, replyCount),
    likedBy: Array.isArray(row.liked_by) ? row.liked_by : [],
    ipLocation: row.ip_location ?? null,
    attachments: attachments.map(attachmentRowToDto),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toComment(row: CommentRow, attachments: ForumAttachmentRow[] = []): CommentRecord {
  return {
    id: row.id,
    threadId: row.thread_id,
    authorId: row.author_id,
    authorName: row.author_name,
    parentId: row.parent_id ?? null,
    parentAuthorName: null,
    replyToId: row.reply_to_id ?? null,
    replyToAuthorName: row.reply_to_author_name ?? null,
    content: row.content,
    likeCount: row.like_count,
    likedBy: Array.isArray(row.liked_by) ? row.liked_by : [],
    ipLocation: row.ip_location ?? null,
    attachments: attachments.map(attachmentRowToDto),
    createdAt: row.created_at,
    editedAt: row.edited_at ?? null,
  };
}

async function listThreadAttachments(
  threadIds: string[],
): Promise<Map<string, ForumAttachmentRow[]>> {
  const grouped = new Map<string, ForumAttachmentRow[]>();
  if (threadIds.length === 0) return grouped;
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase
    .from("forum_attachments")
    .select("*")
    .in("thread_id", threadIds)
    .order("sort_order", { ascending: true });
  if (error) throw new Error(error.message);
  for (const row of (data ?? []) as ForumAttachmentRow[]) {
    if (!row.thread_id) continue;
    const current = grouped.get(row.thread_id) ?? [];
    current.push(row);
    grouped.set(row.thread_id, current);
  }
  return grouped;
}

async function listCommentAttachments(
  commentIds: string[],
): Promise<Map<string, ForumAttachmentRow[]>> {
  const grouped = new Map<string, ForumAttachmentRow[]>();
  if (commentIds.length === 0) return grouped;
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase
    .from("forum_attachments")
    .select("*")
    .in("comment_id", commentIds)
    .order("sort_order", { ascending: true });
  if (error) throw new Error(error.message);
  for (const row of (data ?? []) as ForumAttachmentRow[]) {
    if (!row.comment_id) continue;
    const current = grouped.get(row.comment_id) ?? [];
    current.push(row);
    grouped.set(row.comment_id, current);
  }
  return grouped;
}

async function linkAttachments(
  ids: string[],
  target: { threadId: string } | { commentId: string },
  authorId: string,
  startOrder = 0,
): Promise<void> {
  if (ids.length === 0) return;
  // 写入/删除图片记录只走服务端（RLS 不开放 authenticated 的 update/delete）。
  const supabase = supabaseAdmin();
  const threadId = "threadId" in target ? target.threadId : null;
  const commentId = "commentId" in target ? target.commentId : null;
  // 一次更新全部图片；changes 不足说明有图片不存在或已被使用。
  const { data, error } = await supabase
    .from("forum_attachments")
    .update(
      "threadId" in target
        ? { thread_id: threadId, comment_id: null }
        : { thread_id: null, comment_id: commentId },
    )
    .in("id", ids)
    .eq("author_id", authorId)
    .is("thread_id", null)
    .is("comment_id", null)
    .select("id");
  if (error) throw new Error(error.message);
  if (data.length !== ids.length) {
    throw new AppError("BAD_REQUEST", "图片不存在或已被使用");
  }
  // 按请求顺序重写 sort_order，保证前端顺序与提交顺序一致。
  for (let index = 0; index < ids.length; index += 1) {
    const { error: orderError } = await supabase
      .from("forum_attachments")
      .update({ sort_order: startOrder + index })
      .eq("id", ids[index]);
    if (orderError) throw new Error(orderError.message);
  }
}

function attachmentRefs(rows: ForumAttachmentRow[]): AttachmentStorageRef[] {
  return rows.flatMap((row) => [
    { provider: row.storage_provider, key: row.storage_key },
    { provider: row.storage_provider, key: row.thumb_key },
  ]);
}

async function findThread(id: string): Promise<ThreadRow | null> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase
    .from("threads")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as ThreadRow | null) ?? null;
}

async function sbReplyCount(threadId: string): Promise<number> {
  const supabase = await getSupabaseServer();
  const { count, error } = await supabase
    .from("comments")
    .select("id", { count: "exact", head: true })
    .eq("thread_id", threadId);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function sbListThreads(
  keyword: string,
  limit: number,
): Promise<ThreadRecord[]> {
  const supabase = await getSupabaseServer();
  const clean = keyword.trim();
  let query = supabase
    .from("threads")
    .select("*")
    // id 仅作同一时间戳下的次序稳定器，不表达业务含义。
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (clean) {
    query = query.or(
      `title.ilike.%${clean}%,content.ilike.%${clean}%`,
    );
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as ThreadRow[];
  const [counts, attachments] = await Promise.all([
    Promise.all(rows.map((row) => sbReplyCount(row.id))),
    listThreadAttachments(rows.map((row) => row.id)),
  ]);
  return rows.map((row, i) =>
    toThread(row, counts[i] ?? 0, attachments.get(row.id) ?? []),
  );
}

async function recordPrivateIp(
  table: "thread_ip_records" | "comment_ip_records",
  row: Record<string, string>,
): Promise<void> {
  if (!row.ip) return;
  try {
    const admin = supabaseAdmin();
    const { error } = await admin.from(table).upsert(row);
    if (error) throw new Error(error.message);
  } catch (error) {
    console.error(
      `[ip] 保存原始 IP 失败（${table}）`,
      error instanceof Error ? error.message : error,
    );
  }
}

export async function sbCreateThread(
  authorId: string,
  authorName: string,
  title: string,
  content: string,
  meta: ContentMeta,
  attachmentIds: string[] = [],
  meetup: MeetupInput | null = null,
): Promise<ThreadRecord> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase
    .from("threads")
    .insert({
      author_id: authorId,
      author_name: authorName,
      title,
      content,
      ip_location: meta.ipLocation,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  const row = data as ThreadRow;
  try {
    if (meetup) {
      const { error: meetupError } = await supabaseAdmin().from("meetup_posts").insert({
        thread_id: row.id,
        start_at: meetup.startAt,
        venue: meetup.venue,
        game_type: meetup.gameType,
        skill_level: meetup.skillLevel,
        spots_total: meetup.spotsTotal,
        fee_note: meetup.feeNote,
      });
      if (meetupError) {
        if (meetupError.code === "PGRST205" || meetupError.code === "42P01") {
          throw new AppError("CONFLICT", "云端约球数据表尚未初始化，请先执行数据库脚本");
        }
        throw new Error(meetupError.message);
      }
    }
    await linkAttachments(attachmentIds, { threadId: row.id }, authorId);
  } catch (linkError) {
    // 图片不可用时撤销刚插入的帖子，避免留下没有正文的空帖。
    await supabase.from("threads").delete().eq("id", row.id).eq("author_id", authorId);
    throw linkError;
  }
  if (meta.ip) {
    await recordPrivateIp("thread_ip_records", {
      thread_id: row.id,
      ip: meta.ip,
      ip_text: meta.ipLocationDetail ?? "",
    });
  }
  const attachments = await listThreadAttachments([row.id]);
  return toThread(row, 0, attachments.get(row.id) ?? []);
}

export async function sbUpdateThread(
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
  const supabase = await getSupabaseServer();
  const current = await findThread(id);
  if (!current) throw new AppError("NOT_FOUND", "帖子不存在");
  if (current.author_id !== ownerId) {
    throw new AppError("FORBIDDEN", "只有发帖人可以编辑帖子");
  }
  if (input.meetup) {
    const { data: existingMeetup, error: meetupError } = await supabaseAdmin()
      .from("meetup_posts").select("joined_count").eq("thread_id", id).maybeSingle();
    if (meetupError) throw new Error(meetupError.message);
    if (!existingMeetup) throw new AppError("BAD_REQUEST", "普通帖子不能改成约球帖");
    if (input.meetup.spotsTotal < existingMeetup.joined_count) {
      throw new AppError("CONFLICT", "招募人数不能少于已参加人数");
    }
  }

  const { data: existingRows, error: existingError } = await supabase
    .from("forum_attachments")
    .select("*")
    .eq("thread_id", id);
  if (existingError) throw new Error(existingError.message);
  const existing = (existingRows ?? []) as ForumAttachmentRow[];
  const existingIds = new Set(existing.map((item) => item.id));
  for (const keepId of input.keepAttachmentIds) {
    if (!existingIds.has(keepId)) {
      throw new AppError("BAD_REQUEST", "图片不属于这个帖子");
    }
  }
  const keepSet = new Set(input.keepAttachmentIds);
  const removed = existing.filter((item) => !keepSet.has(item.id));

  const admin = supabaseAdmin();
  // 先确认新增图片仍是自己的暂存图，避免删完旧图后才发现失败。
  if (input.attachmentIds.length > 0) {
    const { data: staged, error: stagedError } = await admin
      .from("forum_attachments")
      .select("id")
      .in("id", input.attachmentIds)
      .eq("author_id", ownerId)
      .is("thread_id", null)
      .is("comment_id", null);
    if (stagedError) throw new Error(stagedError.message);
    if ((staged ?? []).length !== input.attachmentIds.length) {
      throw new AppError("BAD_REQUEST", "图片不存在或已被使用");
    }
  }

  const { data: updated, error: updateError } = await supabase
    .from("threads")
    .update({
      title: input.title,
      content: input.content,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("author_id", ownerId)
    .select("*")
    .single();
  if (updateError) throw new Error(updateError.message);

  if (input.meetup) {
    const { data: savedMeetup, error: meetupError } = await supabaseAdmin()
      .from("meetup_posts")
      .update({
        start_at: input.meetup.startAt,
        venue: input.meetup.venue,
        game_type: input.meetup.gameType,
        skill_level: input.meetup.skillLevel,
        spots_total: input.meetup.spotsTotal,
        fee_note: input.meetup.feeNote,
      })
      .eq("thread_id", id)
      .lte("joined_count", input.meetup.spotsTotal)
      .select("thread_id")
      .maybeSingle();
    if (meetupError) throw new Error(meetupError.message);
    if (!savedMeetup) throw new AppError("CONFLICT", "招募人数不能少于已参加人数");
  }

  if (removed.length > 0) {
    const { error: deleteError } = await admin
      .from("forum_attachments")
      .delete()
      .eq("thread_id", id)
      .in("id", removed.map((item) => item.id));
    if (deleteError) throw new Error(deleteError.message);
  }
  // 按提交顺序重排保留的旧图，新图紧接在后面。
  for (let index = 0; index < input.keepAttachmentIds.length; index += 1) {
    const { error: orderError } = await admin
      .from("forum_attachments")
      .update({ sort_order: index })
      .eq("id", input.keepAttachmentIds[index])
      .eq("thread_id", id);
    if (orderError) throw new Error(orderError.message);
  }
  await linkAttachments(
    input.attachmentIds,
    { threadId: id },
    ownerId,
    input.keepAttachmentIds.length,
  );

  await removeImageObjects(attachmentRefs(removed));

  const [replyCount, attachments] = await Promise.all([
    sbReplyCount(id),
    listThreadAttachments([id]),
  ]);
  return toThread(updated as ThreadRow, replyCount, attachments.get(id) ?? []);
}

export async function sbListMyThreads(
  authorId: string,
  limit: number,
): Promise<ThreadRecord[]> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase
    .from("threads")
    .select("*")
    .eq("author_id", authorId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as ThreadRow[];
  const [counts, attachments] = await Promise.all([
    Promise.all(rows.map((row) => sbReplyCount(row.id))),
    listThreadAttachments(rows.map((row) => row.id)),
  ]);
  return rows.map((row, i) =>
    toThread(row, counts[i] ?? 0, attachments.get(row.id) ?? []),
  );
}

export async function sbGetThread(id: string): Promise<ThreadRecord | null> {
  const row = await findThread(id);
  if (!row) return null;
  const [replyCount, attachments] = await Promise.all([
    sbReplyCount(id),
    listThreadAttachments([id]),
  ]);
  return toThread(row, replyCount, attachments.get(id) ?? []);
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
  is_closed: boolean;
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
    isClosed: row.is_closed,
  };
}

export async function sbListMeetups(threadIds: string[]): Promise<Map<string, MeetupSummary>> {
  if (threadIds.length === 0) return new Map();
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase.from("meetup_posts")
    .select("*").in("thread_id", threadIds);
  // 分步部署时，旧论坛仍可读取；发布约球帖会明确提示先初始化数据库。
  if (error?.code === "PGRST205" || error?.code === "42P01") return new Map();
  if (error) throw new Error(error.message);
  return new Map(((data ?? []) as MeetupRow[]).map((row) => [row.thread_id, toMeetup(row)]));
}

export async function sbHasMeetupSignup(threadId: string, userId: string): Promise<boolean> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase.from("meetup_signups")
    .select("user_id").eq("thread_id", threadId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data);
}

async function sbMeetupAfterChange(threadId: string): Promise<MeetupSummary> {
  const meetup = (await sbListMeetups([threadId])).get(threadId);
  if (!meetup) throw new AppError("NOT_FOUND", "约球帖不存在");
  return meetup;
}

export async function sbJoinMeetup(threadId: string, userId: string): Promise<MeetupSummary> {
  const supabase = await getSupabaseServer();
  const { error } = await supabase.from("meetup_signups")
    .insert({ thread_id: threadId, user_id: userId });
  if (error) {
    if (error.code === "23514" || error.code === "23505") {
      throw new AppError("CONFLICT", error.message);
    }
    if (error.code === "P0002") throw new AppError("NOT_FOUND", "约球帖不存在");
    if (error.code === "42501") throw new AppError("FORBIDDEN", "只能为自己报名");
    throw new Error(error.message);
  }
  return sbMeetupAfterChange(threadId);
}

export async function sbLeaveMeetup(threadId: string, userId: string): Promise<MeetupSummary> {
  const supabase = await getSupabaseServer();
  const { error } = await supabase.from("meetup_signups")
    .delete().eq("thread_id", threadId).eq("user_id", userId);
  if (error) throw new Error(error.message);
  return sbMeetupAfterChange(threadId);
}

export async function sbCloseMeetup(threadId: string, ownerId: string): Promise<MeetupSummary> {
  const thread = await findThread(threadId);
  if (!thread) throw new AppError("NOT_FOUND", "约球帖不存在");
  if (thread.author_id !== ownerId) throw new AppError("FORBIDDEN", "只有发起人可以关闭招募");
  const { data, error } = await supabaseAdmin().from("meetup_posts")
    .update({ is_closed: true }).eq("thread_id", threadId)
    .select("thread_id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new AppError("NOT_FOUND", "约球帖不存在");
  return sbMeetupAfterChange(threadId);
}

export async function sbDeleteThread(
  id: string,
  ownerId: string,
  isAdmin = false,
): Promise<void> {
  const row = await findThread(id);
  if (!row) throw new AppError("NOT_FOUND", "帖子不存在");
  if (row.author_id !== ownerId && !isAdmin) {
    throw new AppError("FORBIDDEN", "只有发帖人或管理员可以删除帖子");
  }
  if (isAdmin) {
    // 管理员删除别人的帖子需要绕过 RLS，走服务端 service role。
    const { error } = await supabaseAdmin()
      .from("threads")
      .delete()
      .eq("id", id);
    if (error) throw new Error(error.message);
    return;
  }
  const supabase = await getSupabaseServer();
  const { error } = await supabase
    .from("threads")
    .delete()
    .eq("id", id)
    .eq("author_id", ownerId);
  if (error) throw new Error(error.message);
}

export async function sbToggleThreadLike(
  id: string,
  _userId: string,
): Promise<ThreadRecord> {
  const row = await findThread(id);
  if (!row) throw new AppError("NOT_FOUND", "帖子不存在");
  const supabase = await getSupabaseServer();
  // 点赞改的是公共计数，走 SECURITY DEFINER 函数（RLS 不开放 update）。
  const { data, error } = await supabase.rpc("toggle_thread_like", {
    thread_id: id,
  });
  if (error) throw new Error(error.message);
  const [replyCount, attachments] = await Promise.all([
    sbReplyCount(id),
    listThreadAttachments([id]),
  ]);
  return toThread(data as ThreadRow, replyCount, attachments.get(id) ?? []);
}

async function hydrateComments(rows: CommentRow[]): Promise<CommentRecord[]> {
  if (rows.length === 0) return [];
  const supabase = await getSupabaseServer();
  // supabase-js 不方便自连接，父评论作者名与图片单独批量查。
  const parentIds = [
    ...new Set(rows.map((row) => row.parent_id).filter((v): v is string => Boolean(v))),
  ];
  const attachments = new Map<string, ForumAttachmentRow[]>();
  for (let start = 0; start < rows.length; start += 100) {
    const part = await listCommentAttachments(rows.slice(start, start + 100).map((row) => row.id));
    for (const [id, images] of part) attachments.set(id, images);
  }
  const parentNames = new Map<string, string>();
  for (let start = 0; start < parentIds.length; start += 100) {
    const { data: parents, error: parentError } = await supabase
      .from("comments")
      .select("id, author_name")
      .in("id", parentIds.slice(start, start + 100));
    if (parentError) throw new Error(parentError.message);
    for (const parent of parents ?? []) {
      parentNames.set(parent.id as string, parent.author_name as string);
    }
  }
  return rows.map((row) => ({
    ...toComment(row, attachments.get(row.id) ?? []),
    parentAuthorName: row.parent_id
      ? (parentNames.get(row.parent_id) ?? null)
      : null,
  }));
}

export async function sbListComments(threadId: string): Promise<CommentRecord[]> {
  const supabase = await getSupabaseServer();
  const rows: CommentRow[] = [];
  const batchSize = 200;
  for (let from = 0; ; from += batchSize) {
    const { data, error } = await supabase
      .from("comments")
      .select("*")
      .eq("thread_id", threadId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + batchSize - 1);
    if (error) throw new Error(error.message);
    const part = (data ?? []) as CommentRow[];
    rows.push(...part);
    if (part.length < batchSize) break;
  }
  return hydrateComments(rows);
}

export async function sbListCommentsPage(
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
  const supabase = await getSupabaseServer();
  const [allCount, rootCount] = await Promise.all([
    supabase.from("comments").select("id", { count: "exact", head: true }).eq("thread_id", threadId),
    supabase.from("comments").select("id", { count: "exact", head: true }).eq("thread_id", threadId).is("parent_id", null),
  ]);
  if (allCount.error) throw new Error(allCount.error.message);
  if (rootCount.error) throw new Error(rootCount.error.message);
  const total = allCount.count ?? 0;
  const totalRoots = rootCount.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalRoots / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const from = (page - 1) * pageSize;
  // 只对主楼排序；order 的调用顺序决定优先级，子楼始终按时间正序。
  const rootOrders: Array<[string, boolean]> =
    sort === "hot"
      ? [["like_count", false], ["created_at", true], ["id", true]]
      : sort === "newest"
        ? [["created_at", false], ["id", false]]
        : [["created_at", true], ["id", true]];
  let rootQuery = supabase
    .from("comments")
    .select("*")
    .eq("thread_id", threadId)
    .is("parent_id", null);
  for (const [field, ascending] of rootOrders) {
    rootQuery = rootQuery.order(field, { ascending });
  }
  const { data: rootData, error: rootError } = await rootQuery.range(
    from,
    from + pageSize - 1,
  );
  if (rootError) throw new Error(rootError.message);
  const roots = (rootData ?? []) as CommentRow[];
  if (roots.length === 0) {
    return { comments: [], total, totalRoots, page, totalPages };
  }
  const rootIds = roots.map((row) => row.id);
  const children: CommentRow[] = [];
  const batchSize = 200;
  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await supabase
      .from("comments")
      .select("*")
      .eq("thread_id", threadId)
      .in("parent_id", rootIds)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + batchSize - 1);
    if (error) throw new Error(error.message);
    const part = (data ?? []) as CommentRow[];
    children.push(...part);
    if (part.length < batchSize) break;
  }
  const comments = await hydrateComments([...roots, ...children]);
  return { comments, total, totalRoots, page, totalPages };
}

export async function sbCreateComment(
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
  const supabase = await getSupabaseServer();
  let parentId: string | null = null;
  let replyToId: string | null = null;
  let replyToAuthorName: string | null = null;
  if (input.parentId) {
    const { data: parent, error: parentError } = await supabase
      .from("comments")
      .select("id, parent_id, author_name")
      .eq("id", input.parentId)
      .eq("thread_id", input.threadId)
      .maybeSingle();
    if (parentError) throw new Error(parentError.message);
    if (!parent) throw new AppError("NOT_FOUND", "被回复的评论不存在");
    // 楼中楼只保留两层：回复子楼时挂到它的父评论下，但记住真正被回复的人。
    parentId = ((parent.parent_id as string | null) ?? null) ?? (parent.id as string);
    replyToId = parent.id as string;
    replyToAuthorName = (parent.author_name as string | undefined) ?? null;
  }
  const { data, error } = await supabase
    .from("comments")
    .insert({
      thread_id: input.threadId,
      author_id: input.authorId,
      author_name: input.authorName,
      parent_id: parentId,
      reply_to_id: replyToId,
      reply_to_author_name: replyToAuthorName,
      content: input.content,
      ip_location: input.meta.ipLocation,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  const row = data as CommentRow;
  try {
    await linkAttachments(
      input.attachmentIds,
      { commentId: row.id },
      input.authorId,
    );
  } catch (linkError) {
    // 图片不可用时撤销刚插入的评论。
    await supabase.from("comments").delete().eq("id", row.id).eq("author_id", input.authorId);
    throw linkError;
  }
  const attachments = await listCommentAttachments([row.id]);
  const comment = toComment(row, attachments.get(row.id) ?? []);
  if (comment.parentId) {
    const { data: parent } = await supabase
      .from("comments")
      .select("author_name")
      .eq("id", comment.parentId)
      .maybeSingle();
    comment.parentAuthorName =
      (parent?.author_name as string | undefined) ?? null;
  }
  if (input.meta.ip) {
    await recordPrivateIp("comment_ip_records", {
      comment_id: comment.id,
      ip: input.meta.ip,
      ip_text: input.meta.ipLocationDetail ?? "",
    });
  }
  return comment;
}

export async function sbDeleteComment(
  id: string,
  ownerId: string,
  isAdmin = false,
): Promise<void> {
  const supabase = await getSupabaseServer();
  const { data: comment, error: readError } = await supabase
    .from("comments")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!comment) throw new AppError("NOT_FOUND", "评论不存在");
  if ((comment.author_id as string) !== ownerId && !isAdmin) {
    throw new AppError("FORBIDDEN", "只有评论作者或管理员可以删除评论");
  }
  if (isAdmin) {
    // 管理员不受 comments_author_delete 限制，用 service role 连带子楼一起删。
    const admin = supabaseAdmin();
    const { error: childError } = await admin
      .from("comments")
      .delete()
      .eq("parent_id", id);
    if (childError) throw new Error(childError.message);
    const { error } = await admin.from("comments").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return;
  }
  // 删父评论连带子楼（子楼可能属于别人），走 SECURITY DEFINER 函数。
  const { error } = await supabase.rpc("delete_comment_with_replies", {
    comment_id: id,
  });
  if (error) throw new Error(error.message);
}

/** 游客硬删除前收集会被级联掉的图片（含暂存图、帖子下他人评论的图）。 */
export async function sbCollectGuestAttachmentRefs(
  userId: string,
): Promise<AttachmentStorageRef[]> {
  const admin = supabaseAdmin();
  const rows: ForumAttachmentRow[] = [];
  const push = (data: unknown) => {
    rows.push(...((data ?? []) as ForumAttachmentRow[]));
  };

  const { data: ownRows, error: ownError } = await admin
    .from("forum_attachments")
    .select("*")
    .eq("author_id", userId);
  if (ownError) throw new Error(ownError.message);
  push(ownRows);

  const { data: threads, error: threadError } = await admin
    .from("threads")
    .select("id")
    .eq("author_id", userId);
  if (threadError) throw new Error(threadError.message);
  const threadIds = ((threads ?? []) as Array<{ id: string }>).map((row) => row.id);

  const { data: ownComments, error: ownCommentError } = await admin
    .from("comments")
    .select("id")
    .eq("author_id", userId);
  if (ownCommentError) throw new Error(ownCommentError.message);
  const commentIds = new Set(
    ((ownComments ?? []) as Array<{ id: string }>).map((row) => row.id),
  );

  if (threadIds.length > 0) {
    const { data: threadRows, error: threadRowError } = await admin
      .from("forum_attachments")
      .select("*")
      .in("thread_id", threadIds);
    if (threadRowError) throw new Error(threadRowError.message);
    push(threadRows);

    const { data: threadComments, error: threadCommentError } = await admin
      .from("comments")
      .select("id")
      .in("thread_id", threadIds);
    if (threadCommentError) throw new Error(threadCommentError.message);
    for (const row of (threadComments ?? []) as Array<{ id: string }>) {
      commentIds.add(row.id);
    }
  }

  // 自己的评论被删除时子楼一并删除，子楼里的图片也要清理。
  if (commentIds.size > 0) {
    const { data: children, error: childError } = await admin
      .from("comments")
      .select("id")
      .in("parent_id", [...commentIds]);
    if (childError) throw new Error(childError.message);
    for (const row of (children ?? []) as Array<{ id: string }>) {
      commentIds.add(row.id);
    }
  }

  if (commentIds.size > 0) {
    const { data: commentRows, error: commentRowError } = await admin
      .from("forum_attachments")
      .select("*")
      .in("comment_id", [...commentIds]);
    if (commentRowError) throw new Error(commentRowError.message);
    push(commentRows);
  }

  return attachmentRefs(rows);
}

export async function sbUpdateComment(
  id: string,
  ownerId: string,
  input: {
    content: string;
    attachmentIds: string[];
    keepAttachmentIds: string[];
  },
): Promise<CommentRecord> {
  const supabase = await getSupabaseServer();
  const { data: current, error } = await supabase
    .from("comments")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!current) throw new AppError("NOT_FOUND", "评论不存在");
  const row = current as CommentRow;
  if (row.author_id !== ownerId) {
    throw new AppError("FORBIDDEN", "只有评论作者可以编辑评论");
  }

  const { data: existingRows, error: existingError } = await supabase
    .from("forum_attachments")
    .select("*")
    .eq("comment_id", id);
  if (existingError) throw new Error(existingError.message);
  const existing = (existingRows ?? []) as ForumAttachmentRow[];
  const existingIds = new Set(existing.map((item) => item.id));
  for (const keepId of input.keepAttachmentIds) {
    if (!existingIds.has(keepId)) {
      throw new AppError("BAD_REQUEST", "图片不属于这条评论");
    }
  }
  const keepSet = new Set(input.keepAttachmentIds);
  const removed = existing.filter((item) => !keepSet.has(item.id));

  const admin = supabaseAdmin();
  // 先确认新增图片仍是自己的暂存图，避免删完旧图后才发现失败。
  if (input.attachmentIds.length > 0) {
    const { data: staged, error: stagedError } = await admin
      .from("forum_attachments")
      .select("id")
      .in("id", input.attachmentIds)
      .eq("author_id", ownerId)
      .is("thread_id", null)
      .is("comment_id", null);
    if (stagedError) throw new Error(stagedError.message);
    if ((staged ?? []).length !== input.attachmentIds.length) {
      throw new AppError("BAD_REQUEST", "图片不存在或已被使用");
    }
  }

  const { data: updated, error: updateError } = await supabase
    .from("comments")
    .update({ content: input.content, edited_at: new Date().toISOString() })
    .eq("id", id)
    .eq("author_id", ownerId)
    .select("*")
    .single();
  if (updateError) throw new Error(updateError.message);

  if (removed.length > 0) {
    const { error: deleteError } = await admin
      .from("forum_attachments")
      .delete()
      .eq("comment_id", id)
      .in("id", removed.map((item) => item.id));
    if (deleteError) throw new Error(deleteError.message);
  }
  // 按提交顺序重排保留的旧图，新图紧接在后面。
  for (let index = 0; index < input.keepAttachmentIds.length; index += 1) {
    const { error: orderError } = await admin
      .from("forum_attachments")
      .update({ sort_order: index })
      .eq("id", input.keepAttachmentIds[index])
      .eq("comment_id", id);
    if (orderError) throw new Error(orderError.message);
  }
  await linkAttachments(
    input.attachmentIds,
    { commentId: id },
    ownerId,
    input.keepAttachmentIds.length,
  );

  await removeImageObjects(attachmentRefs(removed));

  const attachments = await listCommentAttachments([id]);
  const comment = toComment(updated as CommentRow, attachments.get(id) ?? []);
  if (comment.parentId) {
    const { data: parent } = await supabase
      .from("comments")
      .select("author_name")
      .eq("id", comment.parentId)
      .maybeSingle();
    comment.parentAuthorName =
      (parent?.author_name as string | undefined) ?? null;
  }
  return comment;
}

function supabaseDisplayName(user: {
  email?: string | null;
  user_metadata?: Record<string, unknown>;
}): string {
  const name = user.user_metadata?.display_name;
  if (typeof name === "string" && name.trim()) return name;
  return user.email?.split("@")[0] ?? "球友";
}

async function findSupabaseUserByEmail(email: string) {
  const admin = supabaseAdmin();
  const perPage = 1000;
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(error.message);
    const target = data.users.find(
      (user) => user.email?.toLowerCase() === email,
    );
    if (target) return target;
    if (data.users.length < perPage) return null;
  }
  return null;
}

/** 后台授权的管理员（读取 Supabase app_metadata.admin）。 */
export async function sbListAdmins(): Promise<
  Array<{ email: string; name: string }>
> {
  const admin = supabaseAdmin();
  const perPage = 1000;
  const admins: Array<{ email: string; name: string }> = [];
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(error.message);
    for (const user of data.users) {
      if (user.app_metadata?.admin !== true || !user.email) continue;
      admins.push({
        email: user.email.toLowerCase(),
        name: supabaseDisplayName(user),
      });
    }
    if (data.users.length < perPage) break;
  }
  return admins;
}

/** 按邮箱授权/取消授权；邮箱必须对应一个已注册的正式账号。 */
export async function sbSetUserAdmin(
  email: string,
  isAdmin: boolean,
): Promise<void> {
  const user = await findSupabaseUserByEmail(email);
  if (!user) throw new AppError("NOT_FOUND", "该邮箱还没有注册");
  if (user.is_anonymous) {
    throw new AppError("BAD_REQUEST", "游客不能设为管理员");
  }
  const admin = supabaseAdmin();
  const { error } = await admin.auth.admin.updateUserById(user.id, {
    app_metadata: { ...(user.app_metadata ?? {}), admin: isAdmin },
  });
  if (error) throw new Error(error.message);
}

export async function sbGetAttachment(
  id: string,
): Promise<ForumAttachmentRow | null> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase
    .from("forum_attachments")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as ForumAttachmentRow | null) ?? null;
}

export async function sbCollectThreadAttachmentRefs(
  threadId: string,
): Promise<AttachmentStorageRef[]> {
  const supabase = await getSupabaseServer();
  const rows: ForumAttachmentRow[] = [];
  const { data, error } = await supabase
    .from("forum_attachments")
    .select("*")
    .eq("thread_id", threadId);
  if (error) throw new Error(error.message);
  rows.push(...((data ?? []) as ForumAttachmentRow[]));
  // 帖子下的评论图片随评论级联删除，一并收集用于清理存储。
  const { data: comments, error: commentError } = await supabase
    .from("comments")
    .select("id")
    .eq("thread_id", threadId);
  if (commentError) throw new Error(commentError.message);
  const commentIds = ((comments ?? []) as Array<{ id: string }>).map((row) => row.id);
  if (commentIds.length > 0) {
    const { data: commentRows, error: rowError } = await supabase
      .from("forum_attachments")
      .select("*")
      .in("comment_id", commentIds);
    if (rowError) throw new Error(rowError.message);
    rows.push(...((commentRows ?? []) as ForumAttachmentRow[]));
  }
  return attachmentRefs(rows);
}

export async function sbCollectCommentAttachmentRefs(
  commentId: string,
): Promise<AttachmentStorageRef[]> {
  const supabase = await getSupabaseServer();
  const rows: ForumAttachmentRow[] = [];
  const { data, error } = await supabase
    .from("forum_attachments")
    .select("*")
    .eq("comment_id", commentId);
  if (error) throw new Error(error.message);
  rows.push(...((data ?? []) as ForumAttachmentRow[]));
  // 父评论的级联删除会带走子楼图片，一并收集。
  const { data: children, error: childError } = await supabase
    .from("comments")
    .select("id")
    .eq("parent_id", commentId);
  if (childError) throw new Error(childError.message);
  const childIds = ((children ?? []) as Array<{ id: string }>).map((row) => row.id);
  if (childIds.length > 0) {
    const { data: childRows, error: rowError } = await supabase
      .from("forum_attachments")
      .select("*")
      .in("comment_id", childIds);
    if (rowError) throw new Error(rowError.message);
    rows.push(...((childRows ?? []) as ForumAttachmentRow[]));
  }
  return attachmentRefs(rows);
}

export async function sbCountStagedAttachments(
  userId: string,
): Promise<number> {
  const supabase = await getSupabaseServer();
  const { count, error } = await supabase
    .from("forum_attachments")
    .select("id", { count: "exact", head: true })
    .eq("author_id", userId)
    .is("thread_id", null)
    .is("comment_id", null);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function sbCountRecentAttachments(
  userId: string,
  since: string,
): Promise<number> {
  const supabase = await getSupabaseServer();
  const { count, error } = await supabase
    .from("forum_attachments")
    .select("id", { count: "exact", head: true })
    .eq("author_id", userId)
    .gte("created_at", since);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function sbCreateStagedAttachment(
  row: ForumAttachmentRow,
): Promise<void> {
  const supabase = supabaseAdmin();
  const { error } = await supabase
    .from("forum_attachments")
    .insert({
      id: row.id,
      author_id: row.author_id,
      thread_id: null,
      comment_id: null,
      storage_provider: row.storage_provider,
      storage_key: row.storage_key,
      thumb_key: row.thumb_key,
      mime_type: row.mime_type,
      size_bytes: row.size_bytes,
      width: row.width,
      height: row.height,
      thumb_width: row.thumb_width,
      thumb_height: row.thumb_height,
      sort_order: 0,
      created_at: row.created_at,
    });
  if (error) throw new Error(error.message);
}

/** 删除并返回一条暂存图片行；不存在或已使用时返回 null。 */
export async function sbDeleteStagedAttachment(
  userId: string,
  id: string,
): Promise<ForumAttachmentRow | null> {
  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from("forum_attachments")
    .delete({ count: "exact" })
    .eq("id", id)
    .eq("author_id", userId)
    .is("thread_id", null)
    .is("comment_id", null)
    .select("*");
  if (error) throw new Error(error.message);
  const row = (data ?? []) as ForumAttachmentRow[];
  return row[0] ?? null;
}

export async function sbCollectStagedAttachments(
  cutoff: string,
  limit: number,
): Promise<ForumAttachmentRow[]> {
  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from("forum_attachments")
    .select("*")
    .is("thread_id", null)
    .is("comment_id", null)
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as ForumAttachmentRow[];
}

export async function sbDeleteAttachmentRows(
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  const supabase = supabaseAdmin();
  // 只删仍未挂载的行：清理期间刚被发布使用的图片不能误删。
  const { error } = await supabase
    .from("forum_attachments")
    .delete()
    .in("id", ids)
    .is("thread_id", null)
    .is("comment_id", null);
  if (error) throw new Error(error.message);
}

export async function sbToggleCommentLike(
  id: string,
  _userId: string,
): Promise<CommentRecord> {
  const supabase = await getSupabaseServer();
  // 与帖子点赞一致：改的是公共计数，走 SECURITY DEFINER 函数。
  const { data, error } = await supabase.rpc("toggle_comment_like", {
    comment_id: id,
  });
  if (error) throw new Error(error.message);
  const row = data as CommentRow | null;
  if (!row) throw new AppError("NOT_FOUND", "评论不存在");
  const attachments = await listCommentAttachments([id]);
  const comment = toComment(row, attachments.get(id) ?? []);
  if (comment.parentId) {
    const { data: parent } = await supabase
      .from("comments")
      .select("author_name")
      .eq("id", comment.parentId)
      .maybeSingle();
    comment.parentAuthorName =
      (parent?.author_name as string | undefined) ?? null;
  }
  return comment;
}

export async function sbCreateCommentReport(input: {
  commentId: string;
  threadId: string;
  reporterId: string;
  reporterName: string;
  reason: CommentReportReason;
  detail: string;
}): Promise<void> {
  const admin = supabaseAdmin();
  const { data: comment } = await admin
    .from("comments")
    .select("id")
    .eq("id", input.commentId)
    .eq("thread_id", input.threadId)
    .maybeSingle();
  if (!comment) throw new AppError("NOT_FOUND", "评论不存在");
  // 同一用户对同一评论重复举报时保留最初那条，避免刷屏。
  const { error } = await admin.from("comment_reports").upsert(
    {
      comment_id: input.commentId,
      thread_id: input.threadId,
      reporter_id: input.reporterId,
      reporter_name: input.reporterName,
      reason: input.reason,
      detail: input.detail,
      status: "pending",
    },
    { onConflict: "comment_id,reporter_id", ignoreDuplicates: true },
  );
  if (error) throw new Error(error.message);
}

export async function sbListCommentReports(
  status: CommentReportStatus | "all" = "all",
): Promise<CommentReportRecord[]> {
  const admin = supabaseAdmin();
  let query = admin
    .from("comment_reports")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  if (status !== "all") query = query.eq("status", status);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Array<{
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
  }>;
  const commentIds = [...new Set(rows.map((row) => row.comment_id))];
  const comments = new Map<string, { author_name: string; content: string }>();
  for (let start = 0; start < commentIds.length; start += 100) {
    const { data: found, error: readError } = await admin
      .from("comments")
      .select("id, author_name, content")
      .in("id", commentIds.slice(start, start + 100));
    if (readError) throw new Error(readError.message);
    for (const item of found ?? []) {
      comments.set(item.id as string, {
        author_name: item.author_name as string,
        content: item.content as string,
      });
    }
  }
  return rows
    .map((row) => {
      const comment = comments.get(row.comment_id);
      return {
        id: row.id,
        commentId: row.comment_id,
        threadId: row.thread_id,
        commentAuthorName: comment?.author_name ?? "（已删除）",
        commentContent: comment?.content ?? "",
        commentExists: Boolean(comment),
        reporterId: row.reporter_id,
        reporterName: row.reporter_name,
        reason: row.reason as CommentReportReason,
        detail: row.detail,
        status: row.status as CommentReportStatus,
        createdAt: row.created_at,
        handledAt: row.handled_at,
        handledBy: row.handled_by,
      };
    })
    .sort(
      (a, b) =>
        Number(a.status !== "pending") - Number(b.status !== "pending") ||
        b.createdAt.localeCompare(a.createdAt),
    );
}

export async function sbHandleCommentReport(
  id: string,
  handlerId: string,
  status: Extract<CommentReportStatus, "resolved" | "dismissed">,
): Promise<void> {
  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("comment_reports")
    .update({
      status,
      handled_at: new Date().toISOString(),
      handled_by: handlerId,
    })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) {
    throw new AppError("CONFLICT", "该举报不存在或已处理");
  }
}
