import { ForumToolbar } from "@/components/forum-toolbar";
import { ThreadCard } from "@/components/thread-card";
import { getSessionUser } from "@/lib/auth";
import { listThreads } from "@/lib/forum";

export const dynamic = "force-dynamic";
export const metadata = { title: "球友论坛" };

export default async function ForumPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getSessionUser();
  const params = await searchParams;
  const keyword = (typeof params.q === "string" ? params.q : "").trim();
  const threads = await listThreads(keyword);

  return (
    <div className="shell py-5 sm:py-10">
      <div>
        <h1 className="court-heading text-2xl font-black tracking-tight sm:text-3xl text-chalk">
          球友论坛
        </h1>
        <p className="mt-2 text-xs text-fog">
          {keyword
            ? `「${keyword}」相关帖子，共 ${threads.length} 条。`
            : threads.length > 0
              ? `共 ${threads.length} 条帖子，聊聊装备、约球、复盘比赛。`
              : "还没有帖子，发第一帖吧。"}
        </p>
      </div>

      <div className="mt-5">
        <ForumToolbar isAuthed={Boolean(user)} isGuest={user?.isGuest ?? false} initialKeyword={keyword} />
      </div>

      {threads.length === 0 ? (
        <div className="panel mt-6 flex flex-col items-center gap-3 px-6 py-16 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-3xl bg-court-800 text-xl font-black text-fog ring-1 ring-line">
            帖
          </span>
          <p className="text-sm font-semibold">
            {keyword ? "没有搜到相关帖子" : "论坛还空着"}
          </p>
          <p className="text-xs text-fog">
            {keyword
              ? "换个关键词试试，或者直接发一个新帖。"
              : "约球、聊装备、复盘比赛，都可以从这里开始。"}
          </p>
        </div>
      ) : (
        <div className="stagger mt-6 grid gap-3 lg:grid-cols-2">
          {threads.map((thread) => (
            <ThreadCard
              key={thread.id}
              thread={thread}
              currentUserId={user?.id ?? null}
              isAdmin={user?.isAdmin ?? false}
            />
          ))}
        </div>
      )}
    </div>
  );
}
