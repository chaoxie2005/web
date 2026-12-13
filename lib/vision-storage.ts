import fs from "node:fs/promises";
import path from "node:path";
import { AppError } from "@/lib/errors";

// 多机位录像片段存本地磁盘（与 MySQL 单机部署配套）。
// 想改成对象存储时，替换下面三个函数即可。
const ROOT = path.join(
  process.env.UPLOADS_PATH
    ? path.resolve(process.env.UPLOADS_PATH)
    : path.join(process.cwd(), ".data", "uploads"),
  "vision",
);

function localPath(key: string): string {
  if (!/^[a-f0-9-]{36}\.(webm|mp4)$/.test(key))
    throw new AppError("BAD_REQUEST", "录像路径无效");
  return path.join(ROOT, key);
}

export async function saveVisionClip(
  key: string,
  data: Buffer,
  _mimeType: string,
): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  await fs.writeFile(localPath(key), data, { flag: "wx" });
}

export function clipRange(range: string | null, size: number) {
  if (range === null) return { start: 0, end: size - 1 };
  const fields = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!fields || (!fields[1] && !fields[2])) return null;
  const start = fields[1] ? Number(fields[1]) : Math.max(0, size - Number(fields[2]));
  const end = fields[1] && fields[2] ? Number(fields[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) return null;
  return { start, end: Math.min(size - 1, end) };
}

export async function readVisionClip(key: string, range: string | null) {
  const file = await fs.open(localPath(key), "r");
  try {
    const { size } = await file.stat();
    const span = clipRange(range, size);
    if (!span) return { size, data: null };
    const data = new Uint8Array(span.end - span.start + 1);
    let offset = 0;
    while (offset < data.length) {
      const { bytesRead } = await file.read(data, offset, data.length - offset, span.start + offset);
      if (!bytesRead) throw new AppError("NOT_FOUND", "录像不完整");
      offset += bytesRead;
    }
    return { ...span, data, size };
  } finally {
    await file.close();
  }
}

export async function removeVisionClips(keys: string[]): Promise<void> {
  if (!keys.length) return;
  await Promise.all(
    keys.map((key) => fs.unlink(localPath(key)).catch(() => undefined)),
  );
}
