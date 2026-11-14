import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";
import { createPlaySession, listPlaySessions } from "@/lib/play-calendar";

export async function GET(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const month = new URL(request.url).searchParams.get("month");
    return ok({ sessions: await listPlaySessions(user.id, month) });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const session = await createPlaySession(user.id, await readJson(request));
    return ok({ session }, 201);
  } catch (error) {
    return fail(error);
  }
}
