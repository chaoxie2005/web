"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { DEV_COOKIE, getSessionUser } from "@/lib/auth";
import {
  devCheckPassword,
  devCreateEmailUser,
  devCreateGuestUser,
  devDeleteGuestUser,
  devSetName,
  devSetPassword,
} from "@/lib/dev-store";
import { verifyCode } from "@/lib/email-codes";
import { supabaseConfigured } from "@/lib/env";
import { messageOf } from "@/lib/errors";
import { collectGuestAttachmentRefs } from "@/lib/forum";
import { removeImageObjects } from "@/lib/forum-storage";
import { safeNext } from "@/lib/safe-next";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getSupabaseServer } from "@/lib/supabase/server";
import { closeVision } from "@/lib/vision";
import type { SessionUser } from "@/lib/types";

export type AuthState = { error?: string; notice?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function setDevCookie(userId: string): Promise<void> {
  const store = await cookies();
  store.set(DEV_COOKIE, userId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    secure: false,
  });
}

export async function loginAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));

  if (!EMAIL_RE.test(email)) return { error: "请输入有效的邮箱地址" };
  if (!password) return { error: "请输入密码" };

  if (supabaseConfigured()) {
    const supabase = await getSupabaseServer();
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      return {
        error: /invalid login/i.test(error.message)
          ? "邮箱或密码不正确"
          : error.message,
      };
    }
  } else {
    try {
      const user = await devCheckPassword(email, password);
      await setDevCookie(user.id);
    } catch (error) {
      return { error: messageOf(error) };
    }
  }

  redirect(next);
}

export async function registerAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();
  const next = safeNext(formData.get("next"));

  if (!EMAIL_RE.test(email)) return { error: "请输入有效的邮箱地址" };
  if (password.length < 6) return { error: "密码至少 6 位" };
  if (!/^\d{6}$/.test(code)) return { error: "请输入 6 位邮箱验证码" };
  if (!verifyCode(email, "register", code)) {
    return { error: "验证码错误或已过期，请重新获取" };
  }

  if (supabaseConfigured()) {
    const supabase = await getSupabaseServer();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: name || email.split("@")[0] } },
    });
    if (error) {
      return {
        error: /already registered/i.test(error.message)
          ? "该邮箱已注册，请直接登录"
          : error.message,
      };
    }
    if (!data.session) {
      return {
        notice: "注册成功！请到邮箱点击确认链接后再登录。",
      };
    }
  } else {
    try {
      const user = await devCreateEmailUser(
        email,
        password,
        name || email.split("@")[0],
      );
      await setDevCookie(user.id);
    } catch (error) {
      return { error: messageOf(error) };
    }
  }

  redirect(next);
}

export async function guestAction(): Promise<AuthState> {
  if (supabaseConfigured()) {
    const supabase = await getSupabaseServer();
    const { error } = await supabase.auth.signInAnonymously({
      options: { data: { display_name: "游客球友" } },
    });
    if (error) {
      return {
        error: /anonymous/i.test(error.message)
          ? "Supabase 未开启匿名登录，请到 Authentication → Providers 中打开 Anonymous Sign-Ins"
          : error.message,
      };
    }
  } else {
    const user = await devCreateGuestUser();
    await setDevCookie(user.id);
  }
  redirect("/boards");
}

export async function logoutAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  let guestDeleted = false;
  try {
    const supabase = supabaseConfigured() ? await getSupabaseServer() : null;
    let user: Pick<SessionUser, "id" | "isGuest" | "email"> | null;
    if (supabase) {
      const { data, error } = await supabase.auth.getUser();
      // 网络故障不等于未登录，不能在无法确认身份时丢弃游客会话。
      if (error && error.name !== "AuthSessionMissingError") {
        return { error: "无法确认登录状态，请稍后重试，尚未清理游客数据" };
      }
      user = data.user
        ? {
            id: data.user.id,
            isGuest: Boolean(data.user.is_anonymous),
            email: data.user.email ?? null,
          }
        : null;
    } else {
      user = await getSessionUser();
    }
    // 表单里的身份只用于检测旧页面，删除目标始终取自服务端会话。
    if (user && formData.get("expectedUserId") !== user.id) {
      return { error: "登录身份已变化，请刷新页面后重试" };
    }
    if (user?.isGuest) {
      if (user.email) return { error: "账号信息已变化，请刷新页面后重试" };
      if (formData.get("confirmGuestDeletion") !== "yes") {
        return { error: "请先确认清空游客账号及全部数据，删除后无法恢复" };
      }
    }

    if (supabase) {
      if (user?.isGuest) {
        const admin = supabaseAdmin();
        const { data, error: lookupError } =
          await admin.auth.admin.getUserById(user.id);
        if (lookupError) throw new Error(lookupError.message);
        if (!data.user?.is_anonymous || data.user.email) {
          return { error: "该账号已不是游客，未删除数据，请刷新页面后重试" };
        }
        // 图片行会随账号级联删除，文件本体需要先记下再清理。
        const refs = await collectGuestAttachmentRefs(user.id);
        const { data: visionSessions, error: visionError } = await admin.from("vision_sessions").select("board_id").eq("owner_id", user.id);
        if (visionError && !["PGRST205", "42P01"].includes(visionError.code)) throw new Error(visionError.message);
        for (const session of visionSessions ?? []) await closeVision(session.board_id, user.id);
        // 硬删除匿名账号，boards.owner_id 的外键级联清理全部比赛及事件。
        const { error } = await admin.auth.admin.deleteUser(user.id, false);
        if (error) throw new Error(error.message);
        await removeImageObjects(refs);
        guestDeleted = true;
      }
      const { error } = await supabase.auth.signOut();
      if (error) throw new Error(error.message);
    } else {
      const store = await cookies();
      if (user?.isGuest) {
        await devDeleteGuestUser(user.id);
        guestDeleted = true;
      }
      store.delete(DEV_COOKIE);
    }
  } catch (error) {
    return {
      error: guestDeleted
        ? "游客数据已清空，退出状态同步失败，请刷新页面完成退出"
        : `退出失败：${messageOf(error)}`,
    };
  }
  revalidatePath("/", "layout");
  redirect("/");
}

export async function bindEmailAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  if (!supabaseConfigured()) {
    return {
      error: "本地模式不支持绑定邮箱，配置 Supabase 后即可使用",
    };
  }

  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!EMAIL_RE.test(email)) return { error: "请输入有效的邮箱地址" };
  if (password.length < 6) return { error: "密码至少 6 位" };

  const supabase = await getSupabaseServer();
  const { error } = await supabase.auth.updateUser({ email, password });
  if (error) return { error: error.message };

  return {
    notice: "已提交绑定，若开启邮箱验证请到邮箱确认。",
  };
}

async function resetSupabasePassword(
  email: string,
  password: string,
): Promise<void> {
  const admin = supabaseAdmin();
  const perPage = 1000;
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(error.message);

    const target = data.users.find(
      (user) => user.email?.toLowerCase() === email,
    );
    if (target) {
      const { error: updateError } = await admin.auth.admin.updateUserById(
        target.id,
        { password },
      );
      if (updateError) throw new Error(updateError.message);
      return;
    }
    if (data.users.length < perPage) break;
  }
  throw new Error("该邮箱还没有注册");
}

export async function resetPasswordAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const code = String(formData.get("code") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (!EMAIL_RE.test(email)) return { error: "请输入有效的邮箱地址" };
  if (password.length < 6) return { error: "新密码至少 6 位" };
  if (password !== confirm) return { error: "两次输入的密码不一致" };
  if (!/^\d{6}$/.test(code)) return { error: "请输入 6 位邮箱验证码" };
  if (!verifyCode(email, "reset", code)) {
    return { error: "验证码错误或已过期，请重新获取" };
  }

  try {
    if (supabaseConfigured()) {
      await resetSupabasePassword(email, password);
    } else {
      await devSetPassword(email, password);
    }
  } catch (error) {
    return { error: messageOf(error) };
  }

  // 重置后退出当前会话，确保回到登录页用新密码登录
  if (supabaseConfigured()) {
    const supabase = await getSupabaseServer();
    await supabase.auth.signOut();
  } else {
    const store = await cookies();
    store.delete(DEV_COOKIE);
  }

  redirect("/login?reset=1");
}

export async function changePasswordAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const user = await getSessionUser();
  if (!user) return { error: "请先登录" };
  if (!user.email) return { error: "游客无需密码，请使用正式账号修改密码" };

  const current = String(formData.get("current") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (!current) return { error: "请输入当前密码" };
  if (password.length < 6) return { error: "新密码至少 6 位" };
  if (password !== confirm) return { error: "两次输入的新密码不一致" };
  if (password === current) return { error: "新密码不能和当前密码相同" };

  if (supabaseConfigured()) {
    const supabase = await getSupabaseServer();
    const { error } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: current,
    });
    if (error) return { error: "当前密码不正确" };

    const { error: updateError } = await supabase.auth.updateUser({
      password,
    });
    if (updateError) return { error: updateError.message };
  } else {
    try {
      await devCheckPassword(user.email, current);
    } catch {
      return { error: "当前密码不正确" };
    }
    try {
      await devSetPassword(user.email, password);
    } catch (error) {
      return { error: messageOf(error) };
    }
  }

  return { notice: "密码已更新，下次请用新密码登录" };
}

export async function updateNameAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const user = await getSessionUser();
  if (!user) return { error: "请先登录" };

  const raw = String(formData.get("name") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const chars = Array.from(raw);
  if (chars.length === 0) return { error: "昵称不能为空" };
  if (chars.length > 20) return { error: "昵称最多 20 个字" };
  const name = chars.join("");

  if (name === user.name) {
    return { notice: "昵称没有变化" };
  }

  if (supabaseConfigured()) {
    const supabase = await getSupabaseServer();
    const { error } = await supabase.auth.updateUser({
      data: { display_name: name },
    });
    if (error) return { error: error.message };
  } else {
    try {
      await devSetName(user.id, name);
    } catch (error) {
      return { error: messageOf(error) };
    }
  }

  revalidatePath("/", "layout");
  return { notice: "昵称已更新" };
}
