"use client";

import { Suspense } from "react";
import { GraphPage } from "@/components/links/GraphPage";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <GraphPage />
    </Suspense>
  );
}
