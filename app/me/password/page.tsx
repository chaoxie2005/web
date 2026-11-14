import Link from "next/link";
import { redirect } from "next/navigation";

import { ChangePasswordForm } from "@/components/change-password-form";
import { IconArrowLeft } from "@/components/icons";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "修改密码" };

export default async function ChangePasswordPage() {
  const user = await requireUser("/me/password");
  if (user.isGuest || !user.email) redirect("/me");

  return (
    <div className="shell max-w-xl py-8 sm:py-10">
      <Link
        href="/me"
        className="inline-flex items-center gap-1.5 text-xs text-fog transition hover:text-chalk"
      >
        <IconArrowLeft className="h-3.5 w-3.5" />
        返回我的
      </Link>

      <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
        修改密码
      </h1>
      <p className="mt-2 text-xs text-fog">
        修改后请使用新密码登录，其他设备可能需要重新登录。
      </p>

      <section className="panel mt-6 p-5 sm:p-6" aria-label="密码设置">
        <ChangePasswordForm />
      </section>
    </div>
  );
}
