"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { HwTextarea } from "@/components/handwriting/HandwritingField";
import { AiError } from "@/lib/ai/client";
import type { AskResponse } from "@/lib/ai/types";
import { getKnowledgeStore, getSearchStore, getStore } from "@/lib/data";
import { getAsker } from "./asker";
import { collectLocalSources } from "./askSources";
import { noteHref } from "./format";
import { getSupabase } from "@/lib/supabase/client";
import { imeEnterGuard, isComposingKey } from "@/lib/ime";

export const ASK_MAX_LENGTH = 500;

type State =
  | { s: "idle" }
  | { s: "loading" }
  | { s: "done"; question: string; res: AskResponse }
  | { s: "error"; code: AiError["code"] | "other"; message: string };

const SparkIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />
  </svg>
);

/** "Ask your notes": a question, an answer from the notes only, and numbered links to the notes it used. */
export function AskPanel({ initialQuestion = "" }: { initialQuestion?: string }) {
  const [question, setQuestion] = useState(initialQuestion);
  const [state, setState] = useState<State>({ s: "idle" });
  const run = useRef(0);

  async function ask() {
    const q = question.trim();
    if (!q || state.s === "loading") return;
    if (q.length > ASK_MAX_LENGTH) {
      setState({ s: "error", code: "bad_request", message: `That question is too long (${q.length} of ${ASK_MAX_LENGTH} characters). Shorten it and try again` });
      return;
    }
    const id = ++run.current;
    setState({ s: "loading" });
    try {
      // On this device (not signed in) there is no server search: find excerpts here and send them along.
      const sources =
        getStore().kind === "local"
          ? await collectLocalSources(q, getSearchStore(), (noteId) => getKnowledgeStore().listBlocks(noteId))
          : undefined;
      const res = await getAsker()({ question: q, ...(sources ? { sources } : {}) });
      if (id === run.current) setState({ s: "done", question: q, res });
    } catch (e) {
      if (id !== run.current) return;
      if (e instanceof AiError) setState({ s: "error", code: e.code, message: e.message });
      else setState({ s: "error", code: "other", message: "Could not get an answer. Try again" });
    }
  }

  const cited =
    state.s === "done" ? state.res.cited.flatMap((cid) => state.res.sources.find((x) => x.id === cid) ?? []) : [];
  const noteCount = state.s === "done" ? new Set(state.res.sources.map((x) => x.note_id)).size : 0;

  return (
    <section
      aria-labelledby="ask-title"
      className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-[18px]"
      data-testid="ask-panel"
    >
      <h2
        id="ask-title"
        className="m-0 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-accent"
      >
        <SparkIcon />
        Ask your notes
      </h2>
      <form
        className="flex flex-col gap-2.5"
        onKeyDown={imeEnterGuard}
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <HwTextarea
          label="Your question"
          aria-label="Your question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !isComposingKey(e)) {
              e.preventDefault();
              void ask();
            }
          }}
          maxLength={ASK_MAX_LENGTH}
          rows={3}
          placeholder="What have I learned about being still?"
          className="w-full resize-none rounded-xl border border-border-strong bg-surface-2 px-3.5 py-3 text-sm leading-[22px] text-text placeholder:text-text-muted"
        />
        <button
          type="submit"
          disabled={!question.trim() || state.s === "loading"}
          className="flex h-11 items-center justify-center rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
        >
          {state.s === "loading" ? "Reading your notes…" : "Ask"}
        </button>
      </form>

      <div aria-live="polite" className="flex flex-col gap-3">
        {state.s === "loading" && (
          <div data-testid="ask-waiting" className="m-fade-in flex flex-col gap-2" role="status">
            <span className="m-pulse-soft flex items-center gap-2 text-sm text-accent">
              <SparkIcon />
              Reading your notes…
            </span>
            <span className="m-skeleton h-3 w-full rounded bg-[#141414]" aria-hidden="true" />
            <span className="m-skeleton h-3 w-4/5 rounded bg-[#141414]" aria-hidden="true" />
          </div>
        )}
        {state.s === "done" && (
          <div className="m-rise-in flex flex-col gap-3">
            <p className="m-0 text-sm font-semibold">{state.question}</p>
            <p className="m-0 whitespace-pre-wrap text-sm leading-[22px]" data-testid="ask-answer">
              {state.res.answer}
            </p>
            {noteCount > 0 && (
              <span className="text-xs text-text-muted">
                From {noteCount} {noteCount === 1 ? "note" : "notes"} · answered by Claude
              </span>
            )}
            {cited.length > 0 && (
              <ol className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Sources">
                {cited.map((src, i) => (
                  <li key={src.id}>
                    <Link
                      href={noteHref(src.note_id, true)}
                      className="flex min-h-11 items-center gap-1.5 rounded-full border border-border-strong bg-surface-2 px-3 text-xs leading-[26px]"
                    >
                      <span className="flex size-[18px] items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-on-accent">
                        {i + 1}
                      </span>
                      <span className="max-w-[200px] truncate">{src.note_title.trim() || "Untitled"}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
        {state.s === "error" && (
          <div role="alert" className="m-rise-in flex flex-col gap-2 text-sm" data-testid="ask-error">
            <p className="m-0">{state.message}</p>
            {state.code === "unauthorized" && !!getSupabase() && (
              <Link
                href="/sign-in/"
                className="flex h-11 items-center justify-center rounded-xl border border-border-strong px-4 font-medium"
              >
                Unlock Inkbrain
              </Link>
            )}
          </div>
        )}
      </div>
      <p className="m-0 text-xs text-text-muted">Answers come only from your notes.</p>
    </section>
  );
}
