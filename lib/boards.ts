import {
  devArchiveBoard,
  devCreateBoard,
  devDeleteBoard,
  devGetBoard,
  devListAllBoards,
  devListArchivedBoards,
  devListBoards,
  devListBoardsPage,
  devRestoreBoard,
  devSetEvents,
  devUpdateBoardMeta,
} from "@/lib/dev-store";
import {
  sbArchiveBoard,
  sbCreateBoard,
  sbDeleteBoard,
  sbGetBoard,
  sbListAllBoards,
  sbListArchivedBoards,
  sbListBoards,
  sbListBoardsPage,
  sbRestoreBoard,
  sbSetEvents,
  sbUpdateBoardMeta,
} from "@/lib/drivers/supabase";
import { supabaseConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { deriveState, normalizeNewBoard, normalizePatch } from "@/lib/scoring";
import type {
  BoardEvent,
  BoardRecord,
  BoardSnapshot,
  NewBoardInput,
} from "@/lib/types";

function toSnapshot(board: BoardRecord): BoardSnapshot {
  const { ownerId: _ownerId, ...snapshot } = board;
  return snapshot;
}

export async function listMyBoards(
  ownerId: string,
): Promise<BoardSnapshot[]> {
  const boards = supabaseConfigured()
    ? await sbListBoards(ownerId)
    : await devListBoards(ownerId);
  return boards.map(toSnapshot);
}

export const BOARD_PAGE_SIZE = 12;

export async function listMyBoardsPage(
  ownerId: string,
  requestedPage: number,
): Promise<{
  boards: BoardSnapshot[];
  total: number;
  page: number;
  totalPages: number;
}> {
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
    ? requestedPage
    : 1;
  const result = supabaseConfigured()
    ? await sbListBoardsPage(ownerId, page, BOARD_PAGE_SIZE)
    : await devListBoardsPage(ownerId, page, BOARD_PAGE_SIZE);
  return { ...result, boards: result.boards.map(toSnapshot) };
}

export async function listArchivedBoards(
  ownerId: string,
): Promise<BoardSnapshot[]> {
  const boards = supabaseConfigured()
    ? await sbListArchivedBoards(ownerId)
    : await devListArchivedBoards(ownerId);
  return boards.map(toSnapshot);
}

export async function listAllBoards(
  ownerId: string,
): Promise<BoardSnapshot[]> {
  const boards = supabaseConfigured()
    ? await sbListAllBoards(ownerId)
    : await devListAllBoards(ownerId);
  return boards.map(toSnapshot);
}

export async function getBoardRecord(
  id: string,
): Promise<BoardRecord | null> {
  return supabaseConfigured() ? sbGetBoard(id) : devGetBoard(id);
}

export async function getBoardSnapshot(
  id: string,
): Promise<BoardSnapshot | null> {
  const board = await getBoardRecord(id);
  return board ? toSnapshot(board) : null;
}

export async function createBoard(
  ownerId: string,
  input: Partial<NewBoardInput>,
  creatorName = "",
): Promise<BoardSnapshot> {
  const clean = normalizeNewBoard(input);
  const board = supabaseConfigured()
    ? await sbCreateBoard(ownerId, clean, creatorName)
    : await devCreateBoard(ownerId, clean, creatorName);
  return toSnapshot(board);
}

export async function updateBoardMeta(
  id: string,
  ownerId: string,
  patch: Record<string, unknown>,
): Promise<BoardSnapshot> {
  const current = await getBoardRecord(id);
  if (!current) throw new AppError("NOT_FOUND", "记分牌不存在");
  if (current.ownerId !== ownerId) {
    throw new AppError("FORBIDDEN", "只有创建者可以修改记分牌");
  }
  if (current.archivedAt) {
    throw new AppError("ARCHIVED", "这块记分牌已删除，请先恢复再修改");
  }

  const clean = normalizePatch({ ...current, ...patch });
  if (
    current.events.length > 0 &&
    (clean.winnerReward !== (current.winnerReward ?? "") ||
      clean.loserPenalty !== (current.loserPenalty ?? ""))
  ) {
    throw new AppError("BAD_REQUEST", "比赛开始后不能修改赛前约定");
  }
  if (
    current.events.length > 0 &&
    clean.requireConfirm !== (current.requireConfirm === true)
  ) {
    throw new AppError("BAD_REQUEST", "比赛开始后不能修改局末确认规则");
  }
  const board = supabaseConfigured()
    ? await sbUpdateBoardMeta(id, ownerId, clean)
    : await devUpdateBoardMeta(id, ownerId, clean);
  return toSnapshot(board);
}

export async function deleteBoard(
  id: string,
  ownerId: string,
): Promise<void> {
  const current = await getBoardRecord(id);
  if (!current) throw new AppError("NOT_FOUND", "记分牌不存在");
  if (current.ownerId !== ownerId) {
    throw new AppError("FORBIDDEN", "只有创建者可以删除记分牌");
  }
  if (!current.archivedAt) {
    throw new AppError("BAD_REQUEST", "只能彻底删除已删除的记分牌");
  }

  if (supabaseConfigured()) {
    await sbDeleteBoard(id, ownerId);
  } else {
    await devDeleteBoard(id, ownerId);
  }
}

export async function archiveBoard(
  id: string,
  ownerId: string,
): Promise<BoardSnapshot> {
  const board = supabaseConfigured()
    ? await sbArchiveBoard(id, ownerId)
    : await devArchiveBoard(id, ownerId);
  return toSnapshot(board);
}

export async function restoreBoard(
  id: string,
  ownerId: string,
): Promise<BoardSnapshot> {
  const board = supabaseConfigured()
    ? await sbRestoreBoard(id, ownerId)
    : await devRestoreBoard(id, ownerId);
  return toSnapshot(board);
}

async function writeEvents(
  id: string,
  ownerId: string,
  events: BoardEvent[],
  expectedUpdatedAt: string,
): Promise<BoardSnapshot | null> {
  const board = supabaseConfigured()
    ? await sbSetEvents(id, ownerId, events, expectedUpdatedAt)
    : await devSetEvents(id, ownerId, events, expectedUpdatedAt);
  return board ? toSnapshot(board) : null;
}

/**
 * 追加事件。带一次乐观并发重试：
 * 手机连点时不会丢掉某一次加分。
 */
export async function appendEvent(
  id: string,
  ownerId: string,
  event: BoardEvent,
): Promise<BoardSnapshot> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await getBoardRecord(id);
    if (!current) throw new AppError("NOT_FOUND", "记分牌不存在");
    if (current.ownerId !== ownerId) {
      throw new AppError("FORBIDDEN", "只有创建者可以计分");
    }
    if (current.archivedAt) {
      throw new AppError("ARCHIVED", "这块记分牌已删除，请先恢复再计分");
    }

    if (event.type === "point" && event.visionReviewId && current.events.some(
      (item) => item.type === "point" && item.visionReviewId === event.visionReviewId,
    )) {
      return toSnapshot(current);
    }

    const state = deriveState(current);
    if (state.status === "finished") {
      throw new AppError("FINISHED", "比赛已结束，先撤回一步才能继续计分");
    }
    if (event.type === "confirm") {
      if (!state.pendingGame) {
        throw new AppError("BAD_REQUEST", "当前没有待确认的局");
      }
    } else if (state.pendingGame) {
      throw new AppError(
        "CONFIRM_REQUIRED",
        "本局已结束，请先确认本局结果",
      );
    }

    const next = await writeEvents(
      id,
      ownerId,
      [...current.events, event],
      current.updatedAt,
    );
    if (next) return next;
  }

  throw new AppError("CONFLICT", "操作太密集了，请再点一次");
}

export async function undoLastEvent(
  id: string,
  ownerId: string,
): Promise<BoardSnapshot> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await getBoardRecord(id);
    if (!current) throw new AppError("NOT_FOUND", "记分牌不存在");
    if (current.ownerId !== ownerId) {
      throw new AppError("FORBIDDEN", "只有创建者可以撤回");
    }
    if (current.archivedAt) {
      throw new AppError("ARCHIVED", "这块记分牌已删除，请先恢复再撤回");
    }
    if (current.events.length === 0) {
      throw new AppError("BAD_REQUEST", "还没有可撤回的操作");
    }

    const next = await writeEvents(
      id,
      ownerId,
      current.events.slice(0, -1),
      current.updatedAt,
    );
    if (next) return next;
  }

  throw new AppError("CONFLICT", "操作太密集了，请再试一次");
}
