"use client";

import { Suspense } from "react";
import { SearchView } from "@/components/search/SearchView";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <SearchView />
    </Suspense>
  );
}
