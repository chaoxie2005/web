import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminCommentReports } from "@/components/admin-comment-reports";
import { AdminThreadList } from "@/components/admin-thread-list";
import { IconArrowLeft } from "@/components/icons";
import { requireUser } from "@/lib/auth";
import { listCommentReports, listThreads } from "@/lib/forum";

export const dynamic = "force-dynamic";
export const metadata = { title: "管理后台" };

export default async function AdminPage() {
  const user = await requireUser("/admin");
  if (!user.isAdmin) notFound();

  const [threads, reports] = await Promise.all([
    listThreads(""),
    listCommentReports(),
  ]);

  return (
    <div className="shell max-w-4xl py-8 sm:py-10">
      <Link
        href="/me"
        className="inline-flex items-center gap-1.5 text-xs text-fog transition hover:text-chalk"
      >
        <IconArrowLeft className="h-3.5 w-3.5" />
        返回我的
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-chalk">
            管理后台
          </h1>
          <p className="mt-2 text-xs text-fog">
            超级管理员可以删除任意帖子（连带评论与图片）；评论也可以直接在帖子页删除。
          </p>
        </div>
        <Link href="/admin/admins" className="btn btn-ghost btn-sm shrink-0">
          管理员管理
        </Link>
      </div>

      <div className="mt-6">
        <AdminThreadList threads={threads} />
      </div>

      <AdminCommentReports reports={reports} />
    </div>
  );
}
