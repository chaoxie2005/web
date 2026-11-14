import type { ForumAttachment, ForumAttachmentRow } from "@/lib/types";

// 图片统一走 /api/forum/media/[id]，按数据库记录 id 读取本地文件。
export function localMediaUrl(id: string, variant: "main" | "thumb"): string {
  return `/api/forum/media/${id}${variant === "thumb" ? "?v=thumb" : ""}`;
}

export function attachmentRowToDto(row: ForumAttachmentRow): ForumAttachment {
  return {
    id: row.id,
    url: localMediaUrl(row.id, "main"),
    thumbUrl: localMediaUrl(row.id, "thumb"),
    mimeType: row.mime_type,
    size: row.size_bytes,
    width: row.width,
    height: row.height,
  };
}
