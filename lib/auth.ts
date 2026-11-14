import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminEmail } from "@/lib/admin";
import { devGetUser } from "@/lib/mysql-store";
import type { SessionUser } from "@/lib/types";
export const DEV_COOKIE = "bd_dev_uid";
export async function getSessionUser(): Promise<SessionUser | null> {
    const store = await cookies();
    const userId = store.get(DEV_COOKIE)?.value;
    if (!userId)
        return null;
    const user = await devGetUser(userId);
    if (!user)
        return null;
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
