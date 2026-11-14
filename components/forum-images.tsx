import type { ForumAttachment } from "@/lib/types";

export function ForumImages({
  attachments,
  className = "",
}: {
  attachments: ForumAttachment[];
  className?: string;
}) {
  if (attachments.length === 0) return null;
  const columns =
    attachments.length === 1
      ? "grid-cols-1"
      : attachments.length === 2
        ? "grid-cols-2"
        : "grid-cols-3";

  return (
    <div className={`grid gap-1.5 ${columns} ${className}`}>
      {attachments.map((attachment) => (
        <a
          key={attachment.id}
          href={attachment.url}
          target="_blank"
          rel="noreferrer noopener"
          className="group relative block overflow-hidden rounded-xl border border-line/60 bg-court-950/60"
        >
          {/* 缩略图由服务端生成，原图走同一接口的全尺寸版本。 */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={attachment.thumbUrl}
            alt=""
            loading="lazy"
            width={attachment.width}
            height={attachment.height}
            className={
              attachments.length === 1
                ? "max-h-[420px] w-full object-contain"
                : "aspect-square w-full object-cover transition duration-200 group-hover:scale-[1.02]"
            }
          />
        </a>
      ))}
    </div>
  );
}
