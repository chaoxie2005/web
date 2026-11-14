import {
  devCloseMeetup,
  devHasMeetupSignup,
  devJoinMeetup,
  devLeaveMeetup,
  devListMeetups,
} from "@/lib/dev-store";
import {
  sbCloseMeetup,
  sbHasMeetupSignup,
  sbJoinMeetup,
  sbLeaveMeetup,
  sbListMeetups,
} from "@/lib/drivers/supabase";
import { supabaseConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { MeetupInput, MeetupSummary, ThreadRecord } from "@/lib/types";

const GAME_TYPES = new Set(["singles", "doubles"]);
const SKILL_LEVELS = new Set(["不限", "入门", "中级", "进阶"]);

export function normalizeMeetupInput(input: unknown): MeetupInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AppError("BAD_REQUEST", "请填写约球信息");
  }
  const data = input as Record<string, unknown>;
  const start = typeof data.startAt === "string" ? new Date(data.startAt) : new Date(NaN);
  if (!Number.isFinite(start.getTime()) || start.getTime() <= Date.now()) {
    throw new AppError("BAD_REQUEST", "约球时间必须晚于当前时间");
  }
  if (start.getTime() > Date.now() + 366 * 24 * 60 * 60 * 1000) {
    throw new AppError("BAD_REQUEST", "最多提前一年发布约球");
  }
  const venue = typeof data.venue === "string" ? data.venue.trim() : "";
  if (!venue || Array.from(venue).length > 100) {
    throw new AppError("BAD_REQUEST", "场馆名称需在 1–100 字之间");
  }
  if (!GAME_TYPES.has(data.gameType as string)) {
    throw new AppError("BAD_REQUEST", "请选择单打或双打");
  }
  if (!SKILL_LEVELS.has(data.skillLevel as string)) {
    throw new AppError("BAD_REQUEST", "请选择适合的水平");
  }
  if (!Number.isInteger(data.spotsTotal) || (data.spotsTotal as number) < 1 || (data.spotsTotal as number) > 30) {
    throw new AppError("BAD_REQUEST", "招募人数需为 1–30 人");
  }
  const feeNote = typeof data.feeNote === "string" ? data.feeNote.trim() : "";
  if (Array.from(feeNote).length > 100) {
    throw new AppError("BAD_REQUEST", "费用说明最多 100 字");
  }
  return {
    startAt: start.toISOString(),
    venue,
    gameType: data.gameType as MeetupInput["gameType"],
    skillLevel: data.skillLevel as MeetupInput["skillLevel"],
    spotsTotal: data.spotsTotal as number,
    feeNote,
  };
}

export async function attachMeetups(threads: ThreadRecord[]): Promise<ThreadRecord[]> {
  if (threads.length === 0) return threads;
  const ids = threads.map((thread) => thread.id);
  const meetups = supabaseConfigured()
    ? await sbListMeetups(ids)
    : await devListMeetups(ids);
  return threads.map((thread) => {
    const meetup = meetups.get(thread.id);
    return meetup ? { ...thread, meetup } : thread;
  });
}

export async function getMeetupSummary(threadId: string): Promise<MeetupSummary | null> {
  const meetups = supabaseConfigured()
    ? await sbListMeetups([threadId])
    : await devListMeetups([threadId]);
  return meetups.get(threadId) ?? null;
}

export async function hasMeetupSignup(threadId: string, userId: string): Promise<boolean> {
  return supabaseConfigured()
    ? sbHasMeetupSignup(threadId, userId)
    : devHasMeetupSignup(threadId, userId);
}

export async function joinMeetup(threadId: string, userId: string): Promise<MeetupSummary> {
  return supabaseConfigured()
    ? sbJoinMeetup(threadId, userId)
    : devJoinMeetup(threadId, userId);
}

export async function leaveMeetup(threadId: string, userId: string): Promise<MeetupSummary> {
  return supabaseConfigured()
    ? sbLeaveMeetup(threadId, userId)
    : devLeaveMeetup(threadId, userId);
}

export async function closeMeetup(threadId: string, ownerId: string): Promise<MeetupSummary> {
  return supabaseConfigured()
    ? sbCloseMeetup(threadId, ownerId)
    : devCloseMeetup(threadId, ownerId);
}
