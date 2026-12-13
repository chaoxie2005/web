import Link from "next/link";

import { CreateBoardForm } from "@/components/create-board-form";
import { IconArrowLeft } from "@/components/icons";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "新建记分牌" };

export default async function NewBoardPage() {
  await requireUser("/boards/new");

  return (
    <div className="shell max-w-2xl py-5 sm:py-10">
      <Link
        href="/boards"
        className="inline-flex items-center gap-1.5 text-xs text-fog transition hover:text-chalk"
      >
        <IconArrowLeft className="h-3.5 w-3.5" />
        返回记分牌列表
      </Link>

      <h1 className="court-heading mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
        开一块新记分牌
      </h1>
      <p className="mt-2 text-xs text-fog">
        设置好赛制就能开始计分，比赛信息之后还能改。
      </p>

      <div className="mt-6">
        <CreateBoardForm />
      </div>
    </div>
  );
}
