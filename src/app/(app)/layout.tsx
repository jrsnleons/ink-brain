"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { useAuth } from "@/lib/auth";

export default function AppLayout({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "signed-out") router.replace("/sign-in/");
  }, [status, router]);

  if (status === "loading" || status === "signed-out") {
    return <div className="h-dvh w-full bg-bg" aria-busy="true" />;
  }
  return <AppShell>{children}</AppShell>;
}
