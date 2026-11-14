import {
  createUploadedAttachment,
  deleteStagedAttachment,
} from "@/lib/forum-attachments";
import { AppError } from "@/lib/errors";
import { fail, ok } from "@/lib/http";
import { getSessionUser } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const form = await request.formData();
    const entry = form.get("file");
    if (!(entry instanceof File)) {
      throw new AppError("BAD_REQUEST", "缺少图片文件");
    }
    const attachment = await createUploadedAttachment(user, entry);
    return ok({ attachment }, 201);
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    if (!id) throw new AppError("BAD_REQUEST", "缺少图片 id");
    await deleteStagedAttachment(user.id, id);
    return ok({ deleted: true });
  } catch (error) {
    return fail(error);
  }
}
