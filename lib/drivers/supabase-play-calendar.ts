import { AppError } from "@/lib/errors";
import { getSupabaseServer } from "@/lib/supabase/server";
import type { PlaySession, PlaySessionInput } from "@/lib/types";

type Row = {
  id: string;
  played_on: string;
  duration_minutes: number;
  mood: PlaySession["mood"];
  note: string;
  created_at: string;
  updated_at: string;
};

function toSession(row: Row): PlaySession {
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

function throwWriteError(error: { code?: string; message: string }): never {
  if (error.code === "23505") {
    throw new AppError("CONFLICT", "这一天已经记录过了，可以打开当天记录修改");
  }
  if (error.code === "PGRST205" || error.code === "42P01") {
    throw new AppError("CONFLICT", "云端打球日历数据表尚未初始化，请先执行数据库脚本");
  }
  throw new Error(error.message);
}

export async function sbListPlaySessions(ownerId: string, start: string, end: string): Promise<PlaySession[]> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase.from("play_sessions").select("*")
    .eq("owner_id", ownerId).gte("played_on", start).lt("played_on", end)
    .order("played_on", { ascending: true });
  if (error) throwWriteError(error);
  return ((data ?? []) as Row[]).map(toSession);
}

export async function sbCreatePlaySession(ownerId: string, input: PlaySessionInput): Promise<PlaySession> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase.from("play_sessions").insert({
    owner_id: ownerId,
    played_on: input.playedOn,
    duration_minutes: input.durationMinutes,
    mood: input.mood,
    note: input.note,
  }).select("*").single();
  if (error) throwWriteError(error);
  return toSession(data as Row);
}

export async function sbUpdatePlaySession(id: string, ownerId: string, input: PlaySessionInput): Promise<PlaySession> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase.from("play_sessions").update({
    played_on: input.playedOn,
    duration_minutes: input.durationMinutes,
    mood: input.mood,
    note: input.note,
    updated_at: new Date().toISOString(),
  }).eq("id", id).eq("owner_id", ownerId).select("*").maybeSingle();
  if (error) throwWriteError(error);
  if (!data) throw new AppError("NOT_FOUND", "打球记录不存在");
  return toSession(data as Row);
}

export async function sbDeletePlaySession(id: string, ownerId: string): Promise<void> {
  const supabase = await getSupabaseServer();
  const { data, error } = await supabase.from("play_sessions").delete()
    .eq("id", id).eq("owner_id", ownerId).select("id").maybeSingle();
  if (error) throwWriteError(error);
  if (!data) throw new AppError("NOT_FOUND", "打球记录不存在");
}
