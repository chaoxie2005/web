import { NextResponse } from "next/server";

import { getAttachment } from "@/lib/forum";
import { AppError } from "@/lib/errors";
import { fail } from "@/lib/http";
import { readLocalImage } from "@/lib/forum-storage";

const CACHE_HEADERS = {
  "Cache-Control": "public, max-age=31536000, immutable",
} as const;

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const row = await getAttachment(id);
    if (!row || row.storage_provider !== "local") {
      throw new AppError("NOT_FOUND", "图片不存在");
    }
    const url = new URL(request.url);
    const variant =
      url.searchParams.get("v") === "thumb" ? "thumb" : "main";
    const key = variant === "thumb" ? row.thumb_key : row.storage_key;
    const buffer = await readLocalImage(key);
    const extension = key.split(".").pop() ?? "webp";
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": MIME_BY_EXTENSION[extension] ?? "image/webp",
        "Content-Length": String(buffer.byteLength),
        ...CACHE_HEADERS,
      },
    });
  } catch (error) {
    return fail(error);
  }
}
