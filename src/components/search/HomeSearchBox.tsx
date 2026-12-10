"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { HwInput } from "@/components/handwriting/HandwritingField";
import { SearchIcon } from "@/components/shell/icons";
import { imeEnterGuard } from "@/lib/ime";

/** The home screen's search box: Enter (or the keyboard's search key) opens /search/?q=… */
export function HomeSearchBox({ className, placeholder }: { className: string; placeholder: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <form
      role="search"
      onKeyDown={imeEnterGuard}
      className={`${className} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}
      onSubmit={(e) => {
        e.preventDefault();
        const text = q.trim();
        router.push(text ? `/search/?q=${encodeURIComponent(text)}` : "/search/");
      }}
    >
      <SearchIcon size={16} strokeWidth={2} className="shrink-0" />
      <HwInput
        type="search"
        label="Search your notes"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={placeholder}
        enterKeyHint="search"
        autoComplete="off"
        wrapperClassName="relative block min-w-0 flex-1"
        className="h-11 w-full min-w-0 bg-transparent text-sm text-text placeholder:text-text-muted [&::-webkit-search-cancel-button]:hidden"
        style={{ outline: "none" }}
      />
    </form>
  );
}
