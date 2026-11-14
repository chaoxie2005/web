import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fail } from "@/lib/http";
import { getVisionClip } from "@/lib/vision";

type Context = { params: Promise<{ id: string; clipId: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id, clipId } = await context.params;
    const { data, mimeType } = await getVisionClip(id, user.id, clipId);
    let start = 0;
    let end = data.length - 1;
    const range = request.headers.get("range");
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${data.length}` } });
      if (match[1]) {
        start = Number(match[1]);
        end = match[2] ? Number(match[2]) : end;
      } else if (match[2]) {
        start = Math.max(0, data.length - Number(match[2]));
      }
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= data.length) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${data.length}` } });
      }
      end = Math.min(end, data.length - 1);
    }
    return new Response(new Uint8Array(data.subarray(start, end + 1)), {
      status: range ? 206 : 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(end - start + 1),
        "Accept-Ranges": "bytes",
        ...(range ? { "Content-Range": `bytes ${start}-${end}/${data.length}` } : {}),
        "Cache-Control": "private, no-store",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) { return fail(error); }
}
