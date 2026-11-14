import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { isAdminEmail } from "@/lib/admin";
import { devGetUser } from "@/lib/dev-store";
import { supabaseConfigured } from "@/lib/env";
import { getSupabaseServer } from "@/lib/supabase/server";
import type { SessionUser } from "@/lib/types";

export const DEV_COOKIE = "bd_dev_uid";

export async function getSessionUser(): Promise<SessionUser | null> {
  if (supabaseConfigured()) {
    const supabase = await getSupabaseServer();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;

    const user = data.user;
    const metaName =
      typeof user.user_metadata?.display_name === "string"
        ? user.user_metadata.display_name
        : "";
    const name =
      metaName ||
      user.email?.split("@")[0] ||
      (user.is_anonymous ? "游客球友" : "球友");

    return {
      id: user.id,
      email: user.email ?? null,
      name,
      isGuest: Boolean(user.is_anonymous),
      isAdmin:
        isAdminEmail(user.email) || user.app_metadata?.admin === true,
    };
  }

  const store = await cookies();
  const userId = store.get(DEV_COOKIE)?.value;
  if (!userId) return null;

  const user = await devGetUser(userId);
  if (!user) return null;

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    isGuest: user.isGuest,
    isAdmin: isAdminEmail(user.email) || user.isAdmin,
  };
}

export async function requireUser(nextPath?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    const target = nextPath
      ? `/login?next=${encodeURIComponent(nextPath)}`
      : "/login";
    redirect(target);
  }
  return user;
}
