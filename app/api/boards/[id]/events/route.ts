import { getSessionUser } from "@/lib/auth";
import { appendEvent, undoLastEvent } from "@/lib/boards";
import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";
import { eventFromPayload } from "@/lib/scoring";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");

    const { id } = await context.params;
    const body = await readJson(request);
    const event = eventFromPayload(body);
    if (!event) throw new AppError("BAD_REQUEST", "无法识别这个操作");

    const board =
      event.type === "undo"
        ? await undoLastEvent(id, user.id)
        : await appendEvent(id, user.id, event);

    return ok({ board });
  } catch (error) {
    return fail(error);
  }
}
