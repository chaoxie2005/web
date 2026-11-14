import { revalidatePath } from "next/cache";

import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fail, ok } from "@/lib/http";
import {
  closeMeetup,
  getMeetupSummary,
  hasMeetupSignup,
  joinMeetup,
  leaveMeetup,
} from "@/lib/meetups";

type Context = { params: Promise<{ id: string }> };

function refresh(threadId: string) {
  revalidatePath("/forum");
  revalidatePath(`/forum/${threadId}`);
  revalidatePath("/me/posts");
}

export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const meetup = await getMeetupSummary(id);
    if (!meetup) throw new AppError("NOT_FOUND", "约球帖不存在");
    const user = await getSessionUser();
    const joined = user ? await hasMeetupSignup(id, user.id) : false;
    return ok({ meetup, joined });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(_request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录再参加约球");
    if (user.isGuest) throw new AppError("FORBIDDEN", "游客不能参加约球，请使用正式账号");
    const { id } = await context.params;
    const meetup = await joinMeetup(id, user.id);
    refresh(id);
    return ok({ meetup, joined: true });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id } = await context.params;
    const meetup = await leaveMeetup(id, user.id);
    refresh(id);
    return ok({ meetup, joined: false });
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(_request: Request, context: Context) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
    const { id } = await context.params;
    const meetup = await closeMeetup(id, user.id);
    refresh(id);
    return ok({ meetup });
  } catch (error) {
    return fail(error);
  }
}
