import type { ReactNode } from "react";

function icon(children: ReactNode, size = 18, strokeWidth = 2) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

type P = { size?: number; strokeWidth?: number };

export const TextLinesIcon = (p: P) => icon(<path d="M4 6h16M4 12h16M4 18h10" />, p.size, p.strokeWidth);
export const InkPenIcon = (p: P) => icon(<path d="M3 21c3-1 5-3 7-6l6-9 2 1-5 10c-2 3-5 4-10 4z" />, p.size, p.strokeWidth);
export const ConvertIcon = (p: P) =>
  icon(
    <>
      <path d="M4 7h9M4 12h6" />
      <path d="M4 17h4" />
      <path d="m14 15 2 2 4-5" />
      <path d="M15 4v3m-1.5-1.5h3" />
    </>,
    p.size,
    p.strokeWidth,
  );
export const MoreIcon = (p: P) =>
  icon(
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>,
    p.size,
    p.strokeWidth,
  );
export const CloseIcon = (p: P) => icon(<path d="M7 7l10 10M17 7 7 17" />, p.size ?? 14, p.strokeWidth ?? 2.2);
export const PlusSmallIcon = (p: P) => icon(<path d="M12 5v14M5 12h14" />, p.size ?? 12, p.strokeWidth ?? 2.4);
export const LinkIcon = (p: P) =>
  icon(
    <>
      <path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" />
      <path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />
    </>,
    p.size ?? 14,
    p.strokeWidth,
  );
export const SlidersIcon = (p: P) =>
  icon(
    <>
      <rect x="4" y="4" width="7" height="6" rx="1.5" strokeDasharray="2.5 2.5" />
      <rect x="13" y="12" width="7" height="8" rx="1.5" strokeDasharray="2.5 2.5" />
    </>,
    p.size,
    p.strokeWidth,
  );
export const RefreshIcon = (p: P) =>
  icon(
    <>
      <path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4" />
    </>,
    p.size,
    p.strokeWidth,
  );
export const TagIcon = (p: P) =>
  icon(
    <>
      <path d="M3 12V4h8l10 10-8 8z" />
      <circle cx="7.5" cy="8.5" r="1.2" />
    </>,
    p.size,
    p.strokeWidth,
  );
export const CheckSmallIcon = (p: P) => icon(<path d="M20 6 9 17l-5-5" />, p.size ?? 14, p.strokeWidth ?? 2.4);
export const FocusIcon = (p: P) => icon(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />, p.size, p.strokeWidth);
export const GraphIcon = (p: P) =>
  icon(
    <>
      <circle cx="6" cy="6" r="2.2" />
      <circle cx="18" cy="8" r="2.2" />
      <circle cx="12" cy="18" r="2.2" />
      <path d="M8 7l8 1M7 8l4 8M17 10l-4 6" />
    </>,
    p.size,
    p.strokeWidth,
  );
