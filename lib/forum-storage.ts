import fs from "node:fs/promises";
import path from "node:path";

import { supabaseConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { FORUM_BUCKET } from "@/lib/forum-media";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type {
  AttachmentStorageRef,
  ForumStorageProvider,
} from "@/lib/types";

const UPLOAD_ROOT = process.env.UPLOADS_PATH
  ? path.resolve(process.env.UPLOADS_PATH)
  : path.join(process.cwd(), ".data", "uploads");

const FORUM_UPLOAD_DIR = path.join(UPLOAD_ROOT, "forum");

export function currentStorageProvider(): ForumStorageProvider {
  return supabaseConfigured() ? "supabase" : "local";
}

export function assertImageUploadConfigured(): void {
  if (
    currentStorageProvider() === "supabase" &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    throw new AppError(
      "BAD_REQUEST",
      "图片上传暂不可用：未配置 SUPABASE_SERVICE_ROLE_KEY",
    );
  }
}

function localPath(key: string): string {
  if (!/^[a-zA-Z0-9._-]+$/.test(key)) {
    throw new Error("非法的本地图片路径");
  }
  return path.join(FORUM_UPLOAD_DIR, key);
}

export async function saveImageObjects(
  provider: ForumStorageProvider,
  keys: { main: string; thumb: string },
  files: {
    main: Buffer;
    thumb: Buffer;
    mainType: string;
    thumbType: string;
  },
): Promise<void> {
  if (provider === "local") {
    await fs.mkdir(FORUM_UPLOAD_DIR, { recursive: true });
    const mainPath = localPath(keys.main);
    const thumbPath = localPath(keys.thumb);
    await fs.writeFile(mainPath, files.main);
    try {
      await fs.writeFile(thumbPath, files.thumb);
    } catch (error) {
      await fs.unlink(mainPath).catch(() => undefined);
      throw error;
    }
    return;
  }

  const admin = supabaseAdmin();
  const bucket = admin.storage.from(FORUM_BUCKET);
  const mainResult = await bucket.upload(keys.main, files.main, {
    contentType: files.mainType,
    cacheControl: "31536000",
    upsert: false,
  });
  if (mainResult.error) throw new Error(mainResult.error.message);

  const thumbResult = await bucket.upload(keys.thumb, files.thumb, {
    contentType: files.thumbType,
    cacheControl: "31536000",
    upsert: false,
  });
  if (thumbResult.error) {
    await bucket.remove([keys.main]);
    throw new Error(thumbResult.error.message);
  }
}

export async function removeImageObjects(
  refs: AttachmentStorageRef[],
): Promise<void> {
  const localKeys = refs
    .filter((ref) => ref.provider === "local")
    .map((ref) => ref.key);
  const supabaseKeys = refs
    .filter((ref) => ref.provider === "supabase")
    .map((ref) => ref.key);

  for (const key of localKeys) {
    try {
      await fs.unlink(localPath(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        console.error("[forum-media] 删除本地图片失败", key, error);
      }
    }
  }

  if (supabaseKeys.length > 0) {
    try {
      const { error } = await supabaseAdmin()
        .storage.from(FORUM_BUCKET)
        .remove(supabaseKeys);
      if (error) {
        console.error("[forum-media] 删除 Storage 图片失败", error.message);
      }
    } catch (error) {
      console.error(
        "[forum-media] 删除 Storage 图片失败",
        error instanceof Error ? error.message : error,
      );
    }
  }
}

export async function readLocalImage(key: string): Promise<Buffer> {
  return fs.readFile(localPath(key));
}
