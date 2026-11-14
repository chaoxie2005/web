import Link from "next/link";

import { IconArrowLeft } from "@/components/icons";
import { MyThreadsManager } from "@/components/my-threads-manager";
import { requireUser } from "@/lib/auth";
import { listMyThreads } from "@/lib/forum";

export const dynamic = "force-dynamic";
export const metadata = { title: "我的帖子" };

export default async function MyPostsPage() {
  const user = await requireUser("/me/posts");
  const threads = await listMyThreads(user.id);

  return (
    <div className="shell max-w-3xl py-8 sm:py-10">
      <Link
        href="/me"
        className="inline-flex items-center gap-1.5 text-xs text-fog transition hover:text-chalk"
      >
        <IconArrowLeft className="h-3.5 w-3.5" />
        返回我的
      </Link>

      <div className="mt-4">
        <h1 className="text-2xl font-black tracking-tight text-chalk">我的帖子</h1>
        <p className="mt-2 text-xs text-fog">
          管理你发布的帖子：编辑标题与正文、调整图片、删除。
        </p>
      </div>

      <div className="mt-6">
        <MyThreadsManager threads={threads} isGuest={user.isGuest} />
      </div>
    </div>
  );
}
