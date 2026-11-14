import fs from "node:fs/promises";
import path from "node:path";
import type { AttachmentStorageRef, ForumStorageProvider } from "@/lib/types";

// 论坛图片存本地磁盘（MySQL 单机部署）。UPLOADS_PATH 可改目录。
const UPLOAD_ROOT = process.env.UPLOADS_PATH
  ? path.resolve(process.env.UPLOADS_PATH)
  : path.join(process.cwd(), ".data", "uploads");
const FORUM_UPLOAD_DIR = path.join(UPLOAD_ROOT, "forum");

export function currentStorageProvider(): ForumStorageProvider {
  return "local";
}

export function assertImageUploadConfigured(): void {
  // 本地磁盘模式不需要额外配置。
}

function localPath(key: string): string {
  if (!/^[a-zA-Z0-9._-]+$/.test(key)) {
    throw new Error("非法的本地图片路径");
  }
  return path.join(FORUM_UPLOAD_DIR, key);
}

export async function saveImageObjects(
  _provider: ForumStorageProvider,
  keys: { main: string; thumb: string },
  files: {
    main: Buffer;
    thumb: Buffer;
    mainType: string;
    thumbType: string;
  },
): Promise<void> {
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
}

export async function removeImageObjects(
  refs: AttachmentStorageRef[],
): Promise<void> {
  for (const ref of refs) {
    if (ref.provider !== "local") continue;
    try {
      await fs.unlink(localPath(ref.key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        console.error("[forum-media] 删除本地图片失败", ref.key, error);
      }
    }
  }
}

export async function readLocalImage(key: string): Promise<Buffer> {
  return fs.readFile(localPath(key));
}
