import Link from "next/link";

export default function NotFound() {
  return (
    <div className="shell flex min-h-[70vh] flex-col items-center justify-center text-center">
      <span className="grid h-16 w-16 place-items-center rounded-3xl bg-volt text-2xl font-black text-ink">
        羽
      </span>
      <h1 className="mt-6 text-2xl font-extrabold tracking-tight">
        这球出界了
      </h1>
      <p className="mt-2 text-sm text-fog">
        你找的页面不存在，或者这块记分牌已经被删除。
      </p>
      <div className="mt-6 flex gap-3">
        <Link href="/boards" className="btn btn-primary btn-sm">
          我的记分牌
        </Link>
        <Link href="/" className="btn btn-ghost btn-sm">
          回到首页
        </Link>
      </div>
    </div>
  );
}
