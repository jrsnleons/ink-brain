import type { ReactNode } from "react";

export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="m-0 font-serif text-[26px] font-medium leading-tight tracking-[-0.01em] @wide:text-[32px]">{children}</h1>
  );
}

export function Placeholder({ title, phase }: { title: string; phase: number }) {
  return (
    <div className="flex flex-col gap-2">
      <PageTitle>{title}</PageTitle>
      <p className="text-sm text-text-muted">Coming in phase {phase}</p>
    </div>
  );
}
