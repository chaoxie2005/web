import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminAdmins } from "@/components/admin-admins";
import { IconArrowLeft } from "@/components/icons";
import { listAdmins } from "@/lib/admin-store";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "管理员管理" };

export default async function AdminAdminsPage() {
  const user = await requireUser("/admin/admins");
  if (!user.isAdmin) notFound();

  const admins = await listAdmins();

  return (
    <div className="shell max-w-3xl py-8 sm:py-10">
      <Link
        href="/admin"
        className="inline-flex items-center gap-1.5 text-xs text-fog transition hover:text-chalk"
      >
        <IconArrowLeft className="h-3.5 w-3.5" />
        返回管理后台
      </Link>

      <div className="mt-4">
        <h1 className="text-2xl font-black tracking-tight text-chalk">
          管理员管理
        </h1>
        <p className="mt-2 text-xs text-fog">
          按邮箱授权已注册的球友；内置管理员来自 `ADMIN_EMAILS`，不可在后台移除。
        </p>
      </div>

      <div className="mt-6">
        <AdminAdmins admins={admins} currentEmail={user.email} />
      </div>
    </div>
  );
}
