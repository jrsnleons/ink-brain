import type { ReactNode } from "react";

type IconProps = { size?: number; className?: string; strokeWidth?: number };

function base(children: ReactNode, { size = 18, className, strokeWidth = 1.9 }: IconProps) {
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
      className={className}
    >
      {children}
    </svg>
  );
}

export const HomeIcon = (p: IconProps) =>
  base(<><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /></>, p);
export const JournalIcon = (p: IconProps) =>
  base(<><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M9 8h6M9 12h6" /></>, p);
export const JournalTabIcon = (p: IconProps) =>
  base(<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" />, p);
export const PrayersIcon = (p: IconProps) =>
  base(<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z" />, p);
export const FreeformIcon = (p: IconProps) =>
  base(
    <>
      {[6, 12, 18].flatMap((y) => [6, 12, 18].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" />))}
    </>,
    p,
  );
export const WatchIcon = (p: IconProps) =>
  base(<><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m10 9 5 3-5 3z" /></>, p);
export const SearchIcon = (p: IconProps) =>
  base(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>, p);
export const TagsIcon = (p: IconProps) =>
  base(<><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.2" /></>, p);
export const SettingsIcon = (p: IconProps) =>
  base(
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4.9a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.5a7 7 0 0 0-2 1.2l-2.4-.9-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-.9a7 7 0 0 0 2 1.2L10 21h4l.5-2.5a7 7 0 0 0 2-1.2l2.4.9 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z" />
    </>,
    p,
  );
export const PlusIcon = ({ strokeWidth = 2.4, ...p }: IconProps) =>
  base(<path d="M12 5v14M5 12h14" />, { strokeWidth, ...p });
export const CheckIcon = ({ strokeWidth = 2, ...p }: IconProps) =>
  base(<path d="M20 6 9 17l-5-5" />, { strokeWidth, ...p });
export const LockIcon = (p: IconProps) =>
  base(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>, { strokeWidth: 2, ...p });
export const PenIcon = ({ strokeWidth = 2, ...p }: IconProps) =>
  base(<path d="M3 21c3-1 5-3 7-6l6-9 2 1-5 10c-2 3-5 4-10 4z" />, { strokeWidth, ...p });
export const DeviceIcon = ({ strokeWidth = 2, ...p }: IconProps) =>
  base(<><rect x="4" y="3" width="16" height="18" rx="3" /><path d="M11 18h2" /></>, { strokeWidth, ...p });

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="#A78BFA"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 20c3-1 5-3 7-6l6-9 2 1-5 10c-2 3-5 4-10 4z" />
      <path d="M14 16c2 1 4 2 6 1" />
    </svg>
  );
}

export const SidebarIcon = (p: IconProps) =>
  base(<><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16" /></>, p);
