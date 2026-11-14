import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function IconHome(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 10.6 12 4l8 6.6V20a1 1 0 0 1-1 1h-4.6v-6H9.6v6H5a1 1 0 0 1-1-1z" />
    </svg>
  );
}

export function IconScore(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3.2" y="4.2" width="17.6" height="15.6" rx="3" />
      <path d="M12 4.2v15.6M6.8 9h1.6M15.6 9h1.6M6.8 12.4h1.6M15.6 12.4h1.6" />
    </svg>
  );
}

export function IconCalendar(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3.2" y="5.5" width="17.6" height="15" rx="2.6" />
      <path d="M7.2 3.5v4M16.8 3.5v4M3.2 10h17.6M7.5 14h2M12 14h2M7.5 17.4h2" />
    </svg>
  );
}

export function IconForum(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M20.4 12.2c0 4-3.8 7.2-8.4 7.2-1 0-2-.15-2.9-.42L4.2 20.4l1.3-3.6c-1.5-1.3-2.5-3.2-2.5-5.3 0-4 3.8-7.2 8.4-7.2s9 3.2 9 7.9Z" />
      <path d="M8.4 12h.01M12 12h.01M15.6 12h.01" strokeWidth="2.2" />
    </svg>
  );
}

export function IconUser(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="8.4" r="3.6" />
      <path d="M5 20c.9-3.3 3.6-5.2 7-5.2s6.1 1.9 7 5.2" />
    </svg>
  );
}

export function IconPlus(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 5v14M5 12h14" strokeWidth="2" />
    </svg>
  );
}

export function IconUndo(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M8.4 5.4 4.6 9.2l3.8 3.8" />
      <path d="M4.6 9.2h9.2a5.2 5.2 0 0 1 0 10.4h-3" />
    </svg>
  );
}

export function IconFlag(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M6 21V4.6M6 5.2h11.2l-2.4 3.6 2.4 3.6H6" />
    </svg>
  );
}

export function IconShare(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="18" cy="5.6" r="2.4" />
      <circle cx="6" cy="12" r="2.4" />
      <circle cx="18" cy="18.4" r="2.4" />
      <path d="m8.2 10.8 7.6-4M8.2 13.2l7.6 4" />
    </svg>
  );
}

export function IconExpand(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M9 4.4H4.4V9M15 4.4h4.6V9M9 19.6H4.4V15M15 19.6h4.6V15" />
    </svg>
  );
}

export function IconCopy(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="9" y="9" width="11" height="11" rx="2.4" />
      <path d="M15 6.6V5.4A2.4 2.4 0 0 0 12.6 3H5.4A2.4 2.4 0 0 0 3 5.4v7.2A2.4 2.4 0 0 0 5.4 15h1.2" />
    </svg>
  );
}

export function IconArrowLeft(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  );
}

export function IconChevronRight(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />
    </svg>
  );
}

export function IconTrash(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4.6 6.8h14.8M9.4 6.8V4.9c0-.5.4-.9.9-.9h3.4c.5 0 .9.4.9.9v1.9M6.8 6.8l.9 12.2c0 .6.5 1.1 1.1 1.1h6.4c.6 0 1.1-.5 1.1-1.1l.9-12.2" />
    </svg>
  );
}

export function IconLive(props: IconProps) {
  return (
    <svg viewBox="0 0 8 8" fill="currentColor" aria-hidden="true" {...props}>
      <circle cx="4" cy="4" r="4" />
    </svg>
  );
}

export function IconShield(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3.2 19 6v5.2c0 4.4-2.9 7.6-7 9.6-4.1-2-7-5.2-7-9.6V6z" />
      <path d="m9.2 12 2 2 3.6-3.8" />
    </svg>
  );
}

export function IconSpeaker(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4.2 9.4v5.2h3.2L12 18.4V5.6L7.4 9.4z" />
      <path d="M15.4 9.2a3.6 3.6 0 0 1 0 5.6M18 6.6a7.2 7.2 0 0 1 0 10.8" />
    </svg>
  );
}

export function IconSpeakerOff(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4.2 9.4v5.2h3.2L12 18.4V5.6L7.4 9.4z" />
      <path d="m15.2 9.6 4.4 4.8M19.6 9.6l-4.4 4.8" />
    </svg>
  );
}

export function IconHeart(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 19.6c-4.6-3.4-7.6-6-7.6-9.2 0-2 1.6-3.6 3.6-3.6 1.4 0 2.7.8 3.3 2a3.9 3.9 0 0 1 3.4-2c2 0 3.6 1.6 3.6 3.6 0 3.2-3 5.8-6.3 9.2Z" />
    </svg>
  );
}
