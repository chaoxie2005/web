import crypto from "node:crypto";

import sharp from "sharp";

import {
  devCollectStagedAttachments,
  devCountRecentAttachments,
  devCountStagedAttachments,
  devCreateStagedAttachment,
  devDeleteAttachmentRows,
  devDeleteStagedAttachment,
} from "@/lib/dev-store";
import {
  sbCollectStagedAttachments,
  sbCountRecentAttachments,
  sbCountStagedAttachments,
  sbCreateStagedAttachment,
  sbDeleteAttachmentRows,
  sbDeleteStagedAttachment,
} from "@/lib/drivers/supabase";
import { supabaseConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import {
  FORUM_MAX_IMAGE_BYTES,
  FORUM_MAX_IMAGE_MB,
} from "@/lib/forum-limits";
import { attachmentRowToDto } from "@/lib/forum-media";
import {
  assertImageUploadConfigured,
  currentStorageProvider,
  removeImageObjects,
  saveImageObjects,
} from "@/lib/forum-storage";
import type {
  ForumAttachment,
  ForumAttachmentRow,
  SessionUser,
} from "@/lib/types";

const MAX_IMAGE_PIXELS = 40_000_000;
const MAX_SCALED_DIMENSION = 2048;
const THUMB_DIMENSION = 480;
const MAX_STAGED_PER_USER = 30;
const MAX_UPLOADS_PER_WINDOW = 30;
const UPLOAD_WINDOW_MS = 10 * 60 * 1000;
const STAGED_TTL_MS = 24 * 60 * 60 * 1000;

type ImageKind = "jpeg" | "png" | "webp" | "gif";

type ImageProbe = {
  width?: number;
  height?: number;
  pages?: number;
};

type ProcessedImage = {
  main: Buffer;
  thumb: Buffer;
  mimeType: string;
  extension: string;
  width: number;
  height: number;
  thumbWidth: number;
  thumbHeight: number;
};

const MIME_BY_KIND: Record<ImageKind, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

const EXT_BY_KIND: Record<ImageKind, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  gif: "gif",
};

function detectImageKind(buffer: Buffer): ImageKind | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    )
  ) {
    return "png";
  }
  if (
    buffer.length >= 4 &&
    buffer.subarray(0, 4).toString("ascii") === "GIF8"
  ) {
    return "gif";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

async function processImage(
  buffer: Buffer,
  kind: ImageKind,
): Promise<ProcessedImage> {
  let probe: ImageProbe;
  try {
    probe = await sharp(buffer, {
      animated: true,
      limitInputPixels: MAX_IMAGE_PIXELS,
    }).metadata();
  } catch {
    throw new AppError("BAD_REQUEST", "无法识别的图片文件");
  }

  if (!probe.width || !probe.height) {
    throw new AppError("BAD_REQUEST", "无法读取图片尺寸");
  }
  if (probe.width * probe.height > MAX_IMAGE_PIXELS) {
    throw new AppError("BAD_REQUEST", "图片像素过大，请压缩后重试");
  }

  const animated = (probe.pages ?? 1) > 1;
  if (animated) {
    const thumb = await sharp(buffer, {
      limitInputPixels: MAX_IMAGE_PIXELS,
    })
      .resize({
        width: THUMB_DIMENSION,
        height: THUMB_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 75 })
      .toBuffer({ resolveWithObject: true });

    return {
      main: buffer,
      thumb: thumb.data,
      mimeType: MIME_BY_KIND[kind],
      extension: EXT_BY_KIND[kind],
      width: probe.width,
      height: probe.height,
      thumbWidth: thumb.info.width,
      thumbHeight: thumb.info.height,
    };
  }

  const image = sharp(buffer, {
    limitInputPixels: MAX_IMAGE_PIXELS,
  }).rotate();
  const main = await image
    .clone()
    .resize({
      width: MAX_SCALED_DIMENSION,
      height: MAX_SCALED_DIMENSION,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  const thumb = await image
    .clone()
    .resize({
      width: THUMB_DIMENSION,
      height: THUMB_DIMENSION,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 75 })
    .toBuffer({ resolveWithObject: true });

  if (main.data.byteLength > FORUM_MAX_IMAGE_BYTES) {
    throw new AppError(
      "PAYLOAD_TOO_LARGE",
      "图片处理后仍然过大，请换一张图片",
    );
  }

  return {
    main: main.data,
    thumb: thumb.data,
    mimeType: "image/webp",
    extension: "webp",
    width: main.info.width,
    height: main.info.height,
    thumbWidth: thumb.info.width,
    thumbHeight: thumb.info.height,
  };
}

async function countStaged(userId: string): Promise<number> {
  return supabaseConfigured()
    ? await sbCountStagedAttachments(userId)
    : await devCountStagedAttachments(userId);
}

async function countRecent(userId: string, since: string): Promise<number> {
  return supabaseConfigured()
    ? await sbCountRecentAttachments(userId, since)
    : await devCountRecentAttachments(userId, since);
}

async function createStagedRow(row: ForumAttachmentRow): Promise<void> {
  if (supabaseConfigured()) {
    await sbCreateStagedAttachment(row);
  } else {
    await devCreateStagedAttachment(row);
  }
}

async function collectStaged(cutoff: string): Promise<ForumAttachmentRow[]> {
  return supabaseConfigured()
    ? await sbCollectStagedAttachments(cutoff, 20)
    : await devCollectStagedAttachments(cutoff, 20);
}

async function deleteAttachmentRows(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  if (supabaseConfigured()) {
    await sbDeleteAttachmentRows(ids);
  } else {
    await devDeleteAttachmentRows(ids);
  }
}

export async function cleanupStagedAttachments(): Promise<void> {
  try {
    const cutoff = new Date(Date.now() - STAGED_TTL_MS).toISOString();
    const rows = await collectStaged(cutoff);
    if (rows.length === 0) return;
    const refs = rows.flatMap((row) => [
      { provider: row.storage_provider, key: row.storage_key },
      { provider: row.storage_provider, key: row.thumb_key },
    ]);
    await removeImageObjects(refs);
    await deleteAttachmentRows(rows.map((row) => row.id));
  } catch (error) {
    console.error(
      "[forum-media] 清理暂存图片失败",
      error instanceof Error ? error.message : error,
    );
  }
}

export async function createUploadedAttachment(
  user: SessionUser,
  file: File,
): Promise<ForumAttachment> {
  assertImageUploadConfigured();

  if (file.size > FORUM_MAX_IMAGE_BYTES) {
    throw new AppError(
      "PAYLOAD_TOO_LARGE",
      `单张图片不能超过 ${FORUM_MAX_IMAGE_MB}MB`,
    );
  }

  await cleanupStagedAttachments();

  const staged = await countStaged(user.id);
  if (staged >= MAX_STAGED_PER_USER) {
    throw new AppError(
      "BAD_REQUEST",
      "暂存图片过多，请先发布或删除已有图片",
    );
  }
  const recentSince = new Date(Date.now() - UPLOAD_WINDOW_MS).toISOString();
  const recent = await countRecent(user.id, recentSince);
  if (recent >= MAX_UPLOADS_PER_WINDOW) {
    throw new AppError("CONFLICT", "上传太频繁，请稍后再试");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.byteLength > FORUM_MAX_IMAGE_BYTES) {
    throw new AppError("PAYLOAD_TOO_LARGE", "图片大小超出限制");
  }
  const kind = detectImageKind(buffer);
  if (!kind) {
    throw new AppError("BAD_REQUEST", "仅支持 JPG、PNG、WebP、GIF 图片");
  }

  const processed = await processImage(buffer, kind);
  const provider = currentStorageProvider();
  const id = crypto.randomUUID();
  const storageKey =
    provider === "local"
      ? `${id}-main.${processed.extension}`
      : `forum/${user.id}/${id}-main.${processed.extension}`;
  const thumbKey =
    provider === "local"
      ? `${id}-thumb.webp`
      : `forum/${user.id}/${id}-thumb.webp`;

  await saveImageObjects(
    provider,
    { main: storageKey, thumb: thumbKey },
    {
      main: processed.main,
      thumb: processed.thumb,
      mainType: processed.mimeType,
      thumbType: "image/webp",
    },
  );

  const row: ForumAttachmentRow = {
    id,
    author_id: user.id,
    thread_id: null,
    comment_id: null,
    storage_provider: provider,
    storage_key: storageKey,
    thumb_key: thumbKey,
    mime_type: processed.mimeType,
    size_bytes: processed.main.byteLength,
    width: processed.width,
    height: processed.height,
    thumb_width: processed.thumbWidth,
    thumb_height: processed.thumbHeight,
    sort_order: 0,
    created_at: new Date().toISOString(),
  };

  try {
    await createStagedRow(row);
  } catch (error) {
    await removeImageObjects([
      { provider, key: storageKey },
      { provider, key: thumbKey },
    ]);
    throw error;
  }

  return attachmentRowToDto(row);
}

export async function deleteStagedAttachment(
  userId: string,
  id: string,
): Promise<void> {
  const row = supabaseConfigured()
    ? await sbDeleteStagedAttachment(userId, id)
    : await devDeleteStagedAttachment(userId, id);
  if (!row) throw new AppError("NOT_FOUND", "图片不存在或已使用");
  await removeImageObjects([
    { provider: row.storage_provider, key: row.storage_key },
    { provider: row.storage_provider, key: row.thumb_key },
  ]);
}
