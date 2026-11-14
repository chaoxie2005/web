import { supabaseUrl } from "@/lib/env";
import type { ForumAttachment, ForumAttachmentRow } from "@/lib/types";

export const FORUM_BUCKET =
  process.env.SUPABASE_FORUM_BUCKET || "forum-images";

function encodeStorageKey(key: string): string {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function localMediaUrl(id: string, variant: "main" | "thumb"): string {
  return `/api/forum/media/${id}${variant === "thumb" ? "?v=thumb" : ""}`;
}

export function supabaseMediaUrl(key: string): string {
  return `${supabaseUrl()}/storage/v1/object/public/${FORUM_BUCKET}/${encodeStorageKey(key)}`;
}

export function attachmentRowToDto(row: ForumAttachmentRow): ForumAttachment {
  return {
    id: row.id,
    url:
      row.storage_provider === "local"
        ? localMediaUrl(row.id, "main")
        : supabaseMediaUrl(row.storage_key),
    thumbUrl:
      row.storage_provider === "local"
        ? localMediaUrl(row.id, "thumb")
        : supabaseMediaUrl(row.thumb_key),
    mimeType: row.mime_type,
    size: row.size_bytes,
    width: row.width,
    height: row.height,
  };
}
