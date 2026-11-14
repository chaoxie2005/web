import Link from "next/link";

export function Pagination({
  basePath,
  page,
  totalPages,
  label,
  query,
  anchor,
}: {
  basePath: string;
  page: number;
  totalPages: number;
  label: string;
  query?: Record<string, string>;
  anchor?: string;
}) {
  if (totalPages <= 1) return null;

  const hrefFor = (target: number) => {
    const params = new URLSearchParams(query);
    if (target > 1) params.set("page", String(target));
    const search = params.toString();
    return `${basePath}${search ? `?${search}` : ""}${anchor ? `#${anchor}` : ""}`;
  };
  const numbers = [...new Set([1, page - 1, page, page + 1, totalPages])]
    .filter((value) => value >= 1 && value <= totalPages)
    .sort((a, b) => a - b);
  const linkClass = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line/70 px-3 text-sm text-fog transition hover:border-volt/50 hover:text-chalk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-volt";

  return (
    <nav aria-label={`${label}分页`} className="mt-6 flex flex-wrap items-center justify-center gap-2">
      {page > 1 && <Link className={linkClass} href={hrefFor(page - 1)}>上一页</Link>}
      {numbers.map((number, index) => (
        <span key={number} className="contents">
          {index > 0 && number - numbers[index - 1] > 1 && (
            <span aria-hidden="true" className="px-1 text-fog/60">…</span>
          )}
          <Link
            href={hrefFor(number)}
            aria-label={`${label}第 ${number} 页`}
            aria-current={number === page ? "page" : undefined}
            className={`${linkClass} ${number === page ? "border-volt/60 bg-volt/10 font-semibold text-volt" : ""}`}
          >
            {number}
          </Link>
        </span>
      ))}
      {page < totalPages && <Link className={linkClass} href={hrefFor(page + 1)}>下一页</Link>}
      <span className="w-full text-center text-xs text-fog/60 sm:ml-2 sm:w-auto">
        第 {page} / {totalPages} 页
      </span>
    </nav>
  );
}
