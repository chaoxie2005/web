import { revalidatePath } from "next/cache";

import { grantAdmin, revokeAdmin } from "@/lib/admin-store";
import { getSessionUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fail, ok, readJson } from "@/lib/http";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function requireAdmin() {
  const user = await getSessionUser();
  if (!user) throw new AppError("UNAUTHORIZED", "请先登录");
  if (!user.isAdmin) throw new AppError("FORBIDDEN", "只有管理员可以操作");
  return user;
}

function normalizeEmail(value: unknown): string {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email)) {
    throw new AppError("BAD_REQUEST", "请输入有效的邮箱地址");
  }
  return email;
}

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const body = await readJson(request);
    const email = normalizeEmail(body.email);
    await grantAdmin(email);
    revalidatePath("/admin/admins");
    return ok({ granted: true });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAdmin();
    const url = new URL(request.url);
    const email = normalizeEmail(url.searchParams.get("email"));
    if (user.email && email === user.email.trim().toLowerCase()) {
      throw new AppError("BAD_REQUEST", "不能移除自己的管理员权限");
    }
    await revokeAdmin(email);
    revalidatePath("/admin/admins");
    return ok({ revoked: true });
  } catch (error) {
    return fail(error);
  }
}
