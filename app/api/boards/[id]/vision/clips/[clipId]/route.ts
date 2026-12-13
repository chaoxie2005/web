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
    const range = request.headers.get("range");
    const clip = await getVisionClip(id, user.id, clipId, range);
    if (!clip.data) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${clip.size}` } });
    const { data, size, start, end, mimeType } = clip;
    return new Response(data, {
      status: range ? 206 : 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(data.length),
        "Accept-Ranges": "bytes",
        ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
        "Cache-Control": "private, no-store",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) { return fail(error); }
}
