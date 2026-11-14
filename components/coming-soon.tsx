import Link from "next/link";

import { IconChevronRight } from "@/components/icons";

export function ComingSoon({
  eyebrow,
  title,
  description,
  items,
}: {
  eyebrow: string;
  title: string;
  description: string;
  items: string[];
}) {
  return (
    <div className="shell max-w-3xl py-10 sm:py-14">
      <div className="panel relative overflow-hidden p-7 sm:p-10">
        <div className="court-lines pointer-events-none absolute inset-0 opacity-50" />
        <div className="relative">
          <span className="chip">
            <span className="h-1.5 w-1.5 rounded-full bg-volt" />
            {eyebrow}
          </span>
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-4xl">
            {title}
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-fog">
            {description}
          </p>

          <ul className="mt-7 space-y-3 text-sm text-fog">
            {items.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-volt" />
                {item}
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/boards/new" className="btn btn-primary btn-sm">
              先去记一局
              <IconChevronRight className="h-4 w-4" />
            </Link>
            <Link href="/" className="btn btn-ghost btn-sm">
              回到首页
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
