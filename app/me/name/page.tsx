import Link from "next/link";

import { EditNameForm } from "@/components/edit-name-form";
import { IconArrowLeft } from "@/components/icons";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "修改昵称" };

export default async function EditNamePage() {
  const user = await requireUser("/me/name");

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
        修改昵称
      </h1>
      <p className="mt-2 text-xs text-fog">
        设置一个球友们熟悉的昵称，支持 1–20 个字。
      </p>

      <section className="panel mt-6 p-5 sm:p-6" aria-label="昵称设置">
        <EditNameForm current={user.name} />
      </section>
    </div>
  );
}
