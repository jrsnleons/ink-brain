"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { NoteEditor } from "@/components/canvas/NoteEditor";

function NoteRoute() {
  const params = useSearchParams();
  const id = params.get("id");
  const view = params.get("view") === "text" ? "text" : "ink";
  if (!id) {
    return (
      <div className="flex h-full flex-1 flex-col items-center justify-center gap-3 bg-black text-[#EDEDED]">
        <p className="font-serif text-xl font-semibold">Note not found</p>
        <Link href="/" className="flex h-11 items-center rounded-xl border border-[#2A2A2A] px-4 text-sm font-medium hover:bg-[#141414]">
          Back to home
        </Link>
      </div>
    );
  }
  return <NoteEditor key={id} noteId={id} initialView={view} />;
}

export default function NotePage() {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-black">
      <Suspense fallback={<div className="flex-1 bg-black" />}>
        <NoteRoute />
      </Suspense>
    </div>
  );
}
