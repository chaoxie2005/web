import { AppError } from "@/lib/errors";
import { fail, ok } from "@/lib/http";
import { uploadVisionClip } from "@/lib/vision";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  try {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > 4_300_000) throw new AppError("PAYLOAD_TOO_LARGE", "录像超过 4 MB");
    const bearer = request.headers.get("authorization") ?? "";
    if (!bearer.startsWith("Bearer ")) throw new AppError("FORBIDDEN", "请先加入摄像机");
    const form = await request.formData();
    const video = form.get("video");
    if (!(video instanceof File)) throw new AppError("BAD_REQUEST", "缺少录像文件");
    if (video.size > 4 * 1024 * 1024) throw new AppError("PAYLOAD_TOO_LARGE", "录像超过 4 MB");
    const reviewId = String(form.get("reviewId") ?? "");
    const part = Number(form.get("part"));
    const recordedAt = String(form.get("recordedAt") ?? "");
    const clip = await uploadVisionClip((await context.params).id, bearer.slice(7), {
      reviewId, part, recordedAt, mimeType: video.type, data: Buffer.from(await video.arrayBuffer()),
    });
    return ok({ clip }, 201);
  } catch (error) { return fail(error); }
}
