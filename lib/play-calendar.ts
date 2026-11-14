import {
  devCreatePlaySession,
  devDeletePlaySession,
  devListPlaySessions,
  devUpdatePlaySession,
} from "@/lib/dev-store";
import {
  sbCreatePlaySession,
  sbDeletePlaySession,
  sbListPlaySessions,
  sbUpdatePlaySession,
} from "@/lib/drivers/supabase-play-calendar";
import { supabaseConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { PlaySession, PlaySessionInput, PlayMood } from "@/lib/types";

const moods = new Set<PlayMood>(["great", "good", "okay", "tired"]);

export function monthBounds(value: unknown): { start: string; end: string } {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new AppError("BAD_REQUEST", "月份格式应为 YYYY-MM");
  }
  const [year, month] = value.split("-").map(Number);
  if (year < 2000 || year > 2100) throw new AppError("BAD_REQUEST", "月份超出可用范围");
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return { start: `${value}-01`, end: `${nextYear}-${String(nextMonth).padStart(2, "0")}-01` };
}

export function normalizePlaySessionInput(value: unknown): PlaySessionInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError("BAD_REQUEST", "请填写打球记录");
  }
  const input = value as Record<string, unknown>;
  const playedOn = input.playedOn;
  if (typeof playedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(playedOn)) {
    throw new AppError("BAD_REQUEST", "请选择有效的打球日期");
  }
  const date = new Date(`${playedOn}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== playedOn) {
    throw new AppError("BAD_REQUEST", "请选择有效的打球日期");
  }
  // 客户端按本地时区给出「今天」，避免服务端用 UTC 日期判断时
  // 在负偏移时区误放进未来日期、或在东八区凌晨误拦下本地今天。
  // 同时保留 UTC 明天作为硬上限，防止客户端伪造 today 写入任意未来日期。
  const utcTomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const clientToday = input.today;
  const upperBound =
    typeof clientToday === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(clientToday) &&
    clientToday <= utcTomorrow
      ? clientToday
      : utcTomorrow;
  if (playedOn < "2000-01-01" || playedOn > upperBound) {
    throw new AppError("BAD_REQUEST", "只能记录今天或过去的打球日期");
  }
  const durationMinutes = input.durationMinutes;
  if (typeof durationMinutes !== "number" || !Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 480) {
    throw new AppError("BAD_REQUEST", "打球时长需为 1–480 分钟");
  }
  if (!moods.has(input.mood as PlayMood)) {
    throw new AppError("BAD_REQUEST", "请选择当天的打球状态");
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (Array.from(note).length > 100) throw new AppError("BAD_REQUEST", "感想最多 100 字");
  return { playedOn, durationMinutes, mood: input.mood as PlayMood, note };
}

export async function listPlaySessions(ownerId: string, month: unknown): Promise<PlaySession[]> {
  const { start, end } = monthBounds(month);
  return supabaseConfigured()
    ? sbListPlaySessions(ownerId, start, end)
    : devListPlaySessions(ownerId, start, end);
}

export async function createPlaySession(ownerId: string, value: unknown): Promise<PlaySession> {
  const input = normalizePlaySessionInput(value);
  return supabaseConfigured()
    ? sbCreatePlaySession(ownerId, input)
    : devCreatePlaySession(ownerId, input);
}

export async function updatePlaySession(id: string, ownerId: string, value: unknown): Promise<PlaySession> {
  const input = normalizePlaySessionInput(value);
  return supabaseConfigured()
    ? sbUpdatePlaySession(id, ownerId, input)
    : devUpdatePlaySession(id, ownerId, input);
}

export async function deletePlaySession(id: string, ownerId: string): Promise<void> {
  if (supabaseConfigured()) await sbDeletePlaySession(id, ownerId);
  else await devDeletePlaySession(id, ownerId);
}
