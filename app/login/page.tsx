import { redirect } from "next/navigation";

import { AuthPanel } from "@/components/auth-panel";
import { getSessionUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";

export const metadata = { title: "登录" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; reset?: string }>;
}) {
  const { next = "/boards", error, reset } = await searchParams;
  const user = await getSessionUser();
  const target = safeNext(next);
  if (user) redirect(target);

  return (
    <div className="shell grid min-h-[calc(100dvh-4rem)] items-center gap-12 py-10 lg:grid-cols-2">
      <section className="relative hidden lg:block">
        <div className="court-lines absolute inset-0 rounded-4xl" />
        <div className="relative p-6">
          <h2 className="text-4xl font-black leading-tight tracking-tight text-chalk">
            一块记分牌，
            <br />
            <span className="text-volt">省下十次争吵。</span>
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-fog">
            21 分制自动结算、局分与发球权自动切换、红黄牌、一键撤回。
            手机当遥控器，另一块屏当大屏，比赛结束直接生成战绩。
          </p>
          <ul className="mt-8 space-y-3 text-sm text-fog">
            {[
              "无需注册也能先开一局",
              "比分链接发群里，谁都能看",
              "每场比赛都有完整操作记录",
            ].map((item) => (
              <li key={item} className="flex items-center gap-3">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-volt/15 text-xs text-volt">
                  ✓
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="flex justify-center">
        <AuthPanel
          next={target}
          confirmFailed={error === "confirm"}
          resetSuccess={reset === "1"}
        />
      </div>
    </div>
  );
}
