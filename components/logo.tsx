import Link from "next/link";

import { IconChevronRight } from "@/components/icons";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="group flex items-center gap-2.5">
      <span className="grid h-9 w-9 place-items-center rounded-2xl bg-volt text-lg font-black text-[var(--color-accent-ink)] ring-1 ring-volt/25 transition motion-safe:group-hover:scale-105 motion-reduce:transform-none">
        羽
      </span>
      <span className="hidden whitespace-nowrap text-[17px] font-extrabold tracking-tight text-chalk min-[360px]:inline">
        羽球局
      </span>
    </Link>
  );
}

export function SectionLink({
  href,
  label,
}: {
  href: string;
  label: string;
}) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-xs font-medium text-fog transition hover:text-chalk"
    >
      {label}
      <IconChevronRight className="h-3.5 w-3.5" />
    </Link>
  );
}
