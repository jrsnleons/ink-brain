// Book-open icon for the Devotional nav item (24px, 1.9 stroke, same style as the shell icons).
export function DevoIcon({ size = 18, className, strokeWidth = 1.9 }: { size?: number; className?: string; strokeWidth?: number }) {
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
      <path d="M12 7c-1.6-1.5-4-2.2-8-2.2v13c4 0 6.4.7 8 2.2 1.6-1.5 4-2.2 8-2.2v-13c-4 0-6.4.7-8 2.2z" />
      <path d="M12 7v13" />
    </svg>
  );
}
