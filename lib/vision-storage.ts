import fs from "node:fs/promises";
import path from "node:path";

import { supabaseConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { supabaseAdmin } from "@/lib/supabase/admin";

const BUCKET = "vision-clips";
const ROOT = path.join(
  process.env.UPLOADS_PATH ? path.resolve(process.env.UPLOADS_PATH) : path.join(process.cwd(), ".data", "uploads"),
  "vision",
);

function localPath(key: string): string {
  if (!/^[a-f0-9-]{36}\.(webm|mp4)$/.test(key)) throw new AppError("BAD_REQUEST", "录像路径无效");
  return path.join(ROOT, key);
}

export async function saveVisionClip(key: string, data: Buffer, mimeType: string): Promise<void> {
  if (!supabaseConfigured()) {
    await fs.mkdir(ROOT, { recursive: true });
    await fs.writeFile(localPath(key), data, { flag: "wx" });
    return;
  }
  const { error } = await supabaseAdmin().storage.from(BUCKET).upload(key, data, {
    contentType: mimeType, upsert: false, cacheControl: "0",
  });
  if (error) throw new Error(error.message);
}

export async function readVisionClip(key: string): Promise<Buffer> {
  if (!supabaseConfigured()) return fs.readFile(localPath(key));
  const { data, error } = await supabaseAdmin().storage.from(BUCKET).download(key);
  if (error || !data) throw new AppError("NOT_FOUND", "录像已失效");
  return Buffer.from(await data.arrayBuffer());
}

export async function removeVisionClips(keys: string[]): Promise<void> {
  if (!keys.length) return;
  if (!supabaseConfigured()) {
    await Promise.all(keys.map((key) => fs.unlink(localPath(key)).catch(() => undefined)));
    return;
  }
  const { error } = await supabaseAdmin().storage.from(BUCKET).remove(keys);
  if (error) console.error("[vision] 清理录像失败", error.message);
}
