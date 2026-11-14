"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DEV_COOKIE, getSessionUser } from "@/lib/auth";
import { devCheckPassword, devCreateEmailUser, devCreateGuestUser, devDeleteGuestUser, devSetName, devSetPassword, } from "@/lib/mysql-store";
import { verifyCode } from "@/lib/email-codes";
import { messageOf } from "@/lib/errors";
import { safeNext } from "@/lib/safe-next";
export type AuthState = {
    error?: string;
    notice?: string;
};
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
export async function loginAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
    const email = String(formData.get("email") ?? "")
        .trim()
        .toLowerCase();
    const password = String(formData.get("password") ?? "");
    const next = safeNext(formData.get("next"));
    if (!EMAIL_RE.test(email))
        return { error: "请输入有效的邮箱地址" };
    if (!password)
        return { error: "请输入密码" };
    {
        try {
            const user = await devCheckPassword(email, password);
            await setDevCookie(user.id);
        }
        catch (error) {
            return { error: messageOf(error) };
        }
    }
    redirect(next);
}
export async function registerAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
    const email = String(formData.get("email") ?? "")
        .trim()
        .toLowerCase();
    const password = String(formData.get("password") ?? "");
    const name = String(formData.get("name") ?? "").trim();
    const code = String(formData.get("code") ?? "").trim();
    const next = safeNext(formData.get("next"));
    if (!EMAIL_RE.test(email))
        return { error: "请输入有效的邮箱地址" };
    if (password.length < 6)
        return { error: "密码至少 6 位" };
    if (!/^\d{6}$/.test(code))
        return { error: "请输入 6 位邮箱验证码" };
    if (!(await verifyCode(email, "register", code))) {
        return { error: "验证码错误或已过期，请重新获取" };
    }
    {
        try {
            const user = await devCreateEmailUser(email, password, name || email.split("@")[0]);
            await setDevCookie(user.id);
        }
        catch (error) {
            return { error: messageOf(error) };
        }
    }
    redirect(next);
}
export async function guestAction(): Promise<AuthState> {
    {
        const user = await devCreateGuestUser();
        await setDevCookie(user.id);
    }
    redirect("/boards");
}
export async function logoutAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
    let guestDeleted = false;
    try {
        const user = await getSessionUser();
        // 表单里的身份只用于检测旧页面，删除目标始终取自服务端会话。
        if (user && formData.get("expectedUserId") !== user.id) {
            return { error: "登录身份已变化，请刷新页面后重试" };
        }
        if (user?.isGuest) {
            if (user.email)
                return { error: "账号信息已变化，请刷新页面后重试" };
            if (formData.get("confirmGuestDeletion") !== "yes") {
                return { error: "请先确认清空游客账号及全部数据，删除后无法恢复" };
            }
        }
        const store = await cookies();
        if (user?.isGuest) {
            await devDeleteGuestUser(user.id);
            guestDeleted = true;
        }
        store.delete(DEV_COOKIE);
    }
    catch (error) {
        return {
            error: guestDeleted
                ? "游客数据已清空，退出状态同步失败，请刷新页面完成退出"
                : `退出失败：${messageOf(error)}`,
        };
    }
    revalidatePath("/", "layout");
    redirect("/");
}
export async function bindEmailAction(_prev: AuthState, _formData: FormData): Promise<AuthState> {
    // 纯 MySQL 单机模式没有独立的 Auth 服务，游客绑定入口保留但不开放写入。
    // 游客如需长期账号，请直接用邮箱注册。
    return {
        error: "当前模式暂不支持游客绑定邮箱，请直接注册新账号",
    };
}
export async function resetPasswordAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
    const email = String(formData.get("email") ?? "")
        .trim()
        .toLowerCase();
    const code = String(formData.get("code") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const confirm = String(formData.get("confirm") ?? "");
    if (!EMAIL_RE.test(email))
        return { error: "请输入有效的邮箱地址" };
    if (password.length < 6)
        return { error: "新密码至少 6 位" };
    if (password !== confirm)
        return { error: "两次输入的密码不一致" };
    if (!/^\d{6}$/.test(code))
        return { error: "请输入 6 位邮箱验证码" };
    if (!(await verifyCode(email, "reset", code))) {
        return { error: "验证码错误或已过期，请重新获取" };
    }
    try {
        {
            await devSetPassword(email, password);
        }
    }
    catch (error) {
        return { error: messageOf(error) };
    }
    {
        const store = await cookies();
        store.delete(DEV_COOKIE);
    }
    redirect("/login?reset=1");
}
export async function changePasswordAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
    const user = await getSessionUser();
    if (!user)
        return { error: "请先登录" };
    if (!user.email)
        return { error: "游客无需密码，请使用正式账号修改密码" };
    const current = String(formData.get("current") ?? "");
    const password = String(formData.get("password") ?? "");
    const confirm = String(formData.get("confirm") ?? "");
    if (!current)
        return { error: "请输入当前密码" };
    if (password.length < 6)
        return { error: "新密码至少 6 位" };
    if (password !== confirm)
        return { error: "两次输入的新密码不一致" };
    if (password === current)
        return { error: "新密码不能和当前密码相同" };
    {
        try {
            await devCheckPassword(user.email, current);
        }
        catch {
            return { error: "当前密码不正确" };
        }
        try {
            await devSetPassword(user.email, password);
        }
        catch (error) {
            return { error: messageOf(error) };
        }
    }
    return { notice: "密码已更新，下次请用新密码登录" };
}
export async function updateNameAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
    const user = await getSessionUser();
    if (!user)
        return { error: "请先登录" };
    const raw = String(formData.get("name") ?? "")
        .trim()
        .replace(/\s+/g, " ");
    const chars = Array.from(raw);
    if (chars.length === 0)
        return { error: "昵称不能为空" };
    if (chars.length > 20)
        return { error: "昵称最多 20 个字" };
    const name = chars.join("");
    if (name === user.name) {
        return { notice: "昵称没有变化" };
    }
    {
        try {
            await devSetName(user.id, name);
        }
        catch (error) {
            return { error: messageOf(error) };
        }
    }
    revalidatePath("/", "layout");
    return { notice: "昵称已更新" };
}
