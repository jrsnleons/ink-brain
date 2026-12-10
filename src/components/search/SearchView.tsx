"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { HwInput } from "@/components/handwriting/HandwritingField";
import { GraphIcon } from "@/components/note/noteIcons";
import { PageTitle } from "@/components/shell/Placeholder";
import { SearchIcon } from "@/components/shell/icons";
import { Segmented } from "@/components/ui/Segmented";
import { useAuth } from "@/lib/auth";
import { getSearchStore, type SearchHit } from "@/lib/data";
import { staggerProps } from "@/lib/motion";
import { shortDate } from "@/lib/prayers";
import { AskPanel } from "./AskPanel";
import { FILTERS, Highlighted, TYPE_COLOR, TYPE_LABEL, clock, groupByNote, noteHref, type Filter } from "./format";

const DEBOUNCE_MS = 250;
const LIMIT = 100;

type Status = "idle" | "loading" | "done" | "error";

function isTyping(el: EventTarget | null): boolean {
  const t = el as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
}

export function SearchView() {
  const params = useSearchParams();
  const { status: auth } = useAuth();
  const initial = params.get("q") ?? "";
  const [input, setInput] = useState(initial);
  const [query, setQuery] = useState(initial.trim());
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [status, setStatus] = useState<Status>(initial.trim() ? "loading" : "idle");
  const [filter, setFilter] = useState<Filter>("all");
  const [tab, setTab] = useState<"results" | "ask">("results");
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  // Debounce typing into the query that is actually searched.
  useEffect(() => {
    const t = setTimeout(() => setQuery(input.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [input]);

  // Keep ?q= in the address bar without adding history entries.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (query) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    window.history.replaceState(window.history.state, "", url);
  }, [query]);

  useEffect(() => {
    if (auth === "loading") return;
    const id = ++seq.current;
    if (!query) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when the query is cleared
      setHits([]);
      setStatus("idle");
      return;
    }
    setStatus("loading");
    getSearchStore()
      .search(query, { limit: LIMIT })
      .then((r) => {
        if (id !== seq.current) return;
        setHits(r);
        setStatus("done");
      })
      .catch((e) => {
        console.error(e);
        if (id === seq.current) setStatus("error");
      });
  }, [query, auth]);

  // "/" (or Ctrl/Cmd+K) focuses the search field.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const slash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target);
      const k = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k";
      if (!slash && !k) return;
      e.preventDefault();
      setTab("results");
      inputRef.current?.focus();
      inputRef.current?.select();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: hits.length, journal: 0, quick: 0, freeform: 0, video: 0 };
    for (const h of hits) if (h.note_type in c) c[h.note_type as Filter] += 1;
    return c;
  }, [hits]);
  const shown = useMemo(() => (filter === "all" ? hits : hits.filter((h) => h.note_type === filter)), [hits, filter]);
  const groups = useMemo(() => groupByNote(shown), [shown]);

  return (
    <div className="flex flex-col gap-4 @wide:gap-[18px]">
      <div className="flex items-center gap-3">
        <PageTitle>Search</PageTitle>
        <Link
          href="/graph/"
          className="ml-auto flex h-11 items-center gap-2 rounded-full border border-border-strong bg-surface px-4 text-sm font-medium text-text"
        >
          <GraphIcon size={16} />
          Graph
        </Link>
      </div>

      <label className="flex h-[52px] items-center gap-3 rounded-[14px] border-[1.5px] border-accent bg-surface px-[18px] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
        <SearchIcon size={20} strokeWidth={2} className="shrink-0 text-text-muted" />
        <span className="sr-only">Search your notes</span>
        <HwInput
          ref={inputRef}
          type="search"
          autoFocus
          label="Search your notes"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Search your notes"
          enterKeyHint="search"
          autoComplete="off"
          wrapperClassName="relative block min-w-0 flex-1"
          className="h-[48px] w-full min-w-0 bg-transparent text-[17px] text-text placeholder:text-text-muted [&::-webkit-search-cancel-button]:hidden"
          style={{ outline: "none" }}
        />
        <span className="hidden text-[13px] text-text-muted xl:inline">Searches handwriting, text, verses &amp; video notes</span>
      </label>

      <div role="group" aria-label="Filter results" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const on = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(f.id)}
              className={`m-chip flex h-11 items-center gap-2 rounded-full border px-3.5 text-sm font-medium ${
                on ? "border-accent bg-accent text-on-accent" : "border-border-strong bg-surface text-text"
              }`}
            >
              {f.label}
              {query && status === "done" && <span className="text-xs opacity-80">{counts[f.id]}</span>}
            </button>
          );
        })}
      </div>

      <Segmented<"results" | "ask">
        mode="tab"
        label="Search or ask"
        value={tab}
        onChange={setTab}
        options={[
          { id: "results", label: "Results" },
          { id: "ask", label: "Ask your notes" },
        ]}
        className="flex gap-1 rounded-full border border-border bg-surface p-1 @[60rem]:hidden"
        buttonClassName="h-11 flex-1 rounded-full text-sm font-medium"
        activeClassName="text-on-accent"
        inactiveClassName="text-text-muted"
        thumbClassName="rounded-full bg-accent"
      />

      <div className="flex flex-col gap-6 @[60rem]:flex-row @[60rem]:items-start">
        <div className={`min-w-0 flex-1 flex-col gap-3 ${tab === "ask" ? "hidden @[60rem]:flex" : "flex"}`} data-testid="results">
          {status === "idle" && (
            <p className="m-0 rounded-2xl border border-border-soft bg-surface px-5 py-10 text-center text-sm text-text-muted">
              Type to search your handwriting, text and video notes.
              <span className="mt-1 block text-xs">Press / to jump here from anywhere on this page.</span>
            </p>
          )}
          {status === "loading" && hits.length === 0 && (
            <div role="status" aria-label="Searching" data-testid="results-skeleton" className="flex flex-col gap-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="m-skeleton flex flex-col gap-2 rounded-[14px] border border-border bg-surface p-4">
                  <span className="h-3.5 w-1/3 rounded bg-[#1A1A1A]" />
                  <span className="h-3.5 w-5/6 rounded bg-[#141414]" />
                </div>
              ))}
            </div>
          )}
          {status === "error" && (
            <p role="alert" className="m-0 text-sm text-text-muted">
              Search failed. Try again.
            </p>
          )}
          {((status === "done" && shown.length > 0) || (status === "loading" && hits.length > 0)) && (
            <span className="text-[13px] text-text-muted" aria-live="polite" data-testid="result-count">
              {shown.length} {shown.length === 1 ? "result" : "results"} for “{query}”
            </span>
          )}
          {status === "done" && shown.length === 0 && (
            <div data-testid="no-results" className="flex flex-col items-center gap-2 rounded-2xl border border-border-soft bg-surface px-5 py-10 text-center">
              <p className="m-0 font-serif text-lg font-semibold">No results for “{query}”</p>
              <p className="m-0 max-w-sm text-sm text-text-muted">
                {filter !== "all" && hits.length > 0
                  ? "Nothing in this filter. Try All."
                  : "Try fewer or shorter words. Search matches the start of words, so “sti” finds “still”."}
              </p>
            </div>
          )}
          {groups.map((g, gi) => {
            const titleHit = g.hits.find((h) => h.kind === "note");
            const blockHits = g.hits.filter((h) => h.kind === "block");
            return (
              <article
                key={g.note_id}
                data-testid="result-card"
                style={staggerProps(gi).style}
                className={`flex flex-col gap-1 rounded-[14px] border border-border bg-surface p-2 @wide:p-2.5 ${staggerProps(gi).className ?? ""}`}
              >
                <Link href={noteHref(g.note_id)} className="flex min-h-11 items-center gap-2 rounded-xl px-2.5 hover:bg-surface-2">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: TYPE_COLOR[g.note_type] }} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {titleHit ? <Highlighted text={titleHit.snippet} /> : g.note_title.trim() || "Untitled"}
                  </span>
                  <span className="shrink-0 text-xs text-text-muted">
                    {TYPE_LABEL[g.note_type]} · {shortDate(g.updated_at)}
                  </span>
                </Link>
                {blockHits.map((h) => (
                  <Link
                    key={h.block_id}
                    href={noteHref(h.note_id, true)}
                    className="flex min-h-11 flex-col gap-1.5 rounded-xl px-2.5 py-2 hover:bg-surface-2"
                  >
                    <span className="font-serif text-[17px] leading-[26px] text-[#ECE6D6]">
                      <Highlighted text={h.snippet} />
                    </span>
                    {h.video_time_s !== null && (
                      <span className="w-fit rounded-full border border-border-strong px-2 text-xs leading-5 text-text-muted">
                        Written at {clock(h.video_time_s)}
                      </span>
                    )}
                  </Link>
                ))}
              </article>
            );
          })}
        </div>

        <aside className={`w-full shrink-0 @[60rem]:block @[60rem]:w-80 ${tab === "results" ? "hidden" : "block"}`}>
          <AskPanel />
        </aside>
      </div>
    </div>
  );
}
