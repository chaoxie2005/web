import { revalidatePath } from "next/cache";

import { getSessionUser } from "@/lib/auth";
import { createThread, listThreads } from "@/lib/forum";
import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";
import { getClientIp } from "@/lib/request-ip";
import {
  resolveIpLocation,
  resolveIpLocationDetail,
} from "@/lib/ip-location";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const keyword = url.searchParams.get("q") ?? "";
    const threads = await listThreads(keyword);
    return ok({ threads });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const body = await readJson(request);
    if (user.isGuest && body.meetup != null) {
      throw new AppError("FORBIDDEN", "游客不能发布约球帖，请使用正式账号");
    }
    const ip = getClientIp(request);
    const ipLocation = resolveIpLocation(ip);
    const ipLocationDetail = resolveIpLocationDetail(ip);
    const thread = await createThread(user.id, user.name, body, {
      ip,
      ipLocation,
      ipLocationDetail,
    });
    revalidatePath("/forum");
    return ok({ thread }, 201);
  } catch (error) {
    return fail(error);
  }
}
