import { adminEnvEmails } from "@/lib/admin";
import { devListAdmins, devSetUserAdmin } from "@/lib/dev-store";
import { sbListAdmins, sbSetUserAdmin } from "@/lib/drivers/supabase";
import { supabaseConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";

export type AdminSource = "env" | "granted";

export type AdminEntry = {
  email: string;
  name: string;
  source: AdminSource;
};

/**
 * 合并内置管理员（环境变量）和后台授权的管理员。
 * 同一个邮箱以环境变量为准，避免出现无法移除的“已授权”副本。
 */
export async function listAdmins(): Promise<AdminEntry[]> {
  const granted = supabaseConfigured()
    ? await sbListAdmins()
    : await devListAdmins();
  const merged = new Map<string, AdminEntry>();

  for (const email of adminEnvEmails()) {
    merged.set(email, { email, name: email.split("@")[0], source: "env" });
  }
  for (const entry of granted) {
    const email = entry.email.trim().toLowerCase();
    if (merged.has(email)) continue;
    merged.set(email, { email, name: entry.name, source: "granted" });
  }

  return [...merged.values()].sort((a, b) => a.email.localeCompare(b.email));
}

export async function grantAdmin(email: string): Promise<void> {
  const clean = email.trim().toLowerCase();
  const current = await listAdmins();
  if (current.some((entry) => entry.email === clean)) {
    throw new AppError("CONFLICT", "该邮箱已经是管理员");
  }
  if (supabaseConfigured()) {
    await sbSetUserAdmin(clean, true);
  } else {
    await devSetUserAdmin(clean, true);
  }
}

export async function revokeAdmin(email: string): Promise<void> {
  const clean = email.trim().toLowerCase();
  if (adminEnvEmails().includes(clean)) {
    throw new AppError(
      "BAD_REQUEST",
      "内置管理员来自 ADMIN_EMAILS，不能在后台移除",
    );
  }
  if (supabaseConfigured()) {
    await sbSetUserAdmin(clean, false);
  } else {
    await devSetUserAdmin(clean, false);
  }
}
