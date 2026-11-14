import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";
import { joinVision, pollVisionCamera } from "@/lib/vision";

type Context = { params: Promise<{ id: string }> };
function cameraToken(request: Request): string {
  const value = request.headers.get("authorization") ?? "";
  if (!value.startsWith("Bearer ")) throw new AppError("FORBIDDEN", "请先加入摄像机");
  return value.slice(7);
}

export async function GET(request: Request, context: Context) {
  try {
    return ok(await pollVisionCamera((await context.params).id, cameraToken(request)));
  } catch (error) { return fail(error); }
}

export async function POST(request: Request, context: Context) {
  try {
    const body = await readJson(request);
    const inviteToken = typeof body.inviteToken === "string" ? body.inviteToken : "";
    const name = typeof body.name === "string" ? body.name : "";
    return ok(await joinVision((await context.params).id, inviteToken, name), 201);
  } catch (error) { return fail(error); }
}
