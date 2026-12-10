"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageTitle } from "@/components/shell/Placeholder";
import { PlusIcon } from "@/components/shell/icons";
import { AnsweredDialog, PrayerEditDialog } from "@/components/prayers/PrayerDialogs";
import { PrayerCard, type PrayerSource } from "@/components/prayers/PrayerCard";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Segmented } from "@/components/ui/Segmented";
import { Toast, type ToastState } from "@/components/ui/Toast";
import { DUR, exitMs, useListMotion } from "@/lib/motion";
import { useAuth } from "@/lib/auth";
import { getKnowledgeStore, getPrayerStore, getStore, type Prayer } from "@/lib/data";
import { answeredThisYear, categoryColor, groupAnsweredByMonth, shortDate, waitedDays, waitedLabel } from "@/lib/prayers";

type Tab = "open" | "answered";

/** block id -> the note it was written in. Built lazily by reading the blocks of each note. */
async function findSources(blockIds: string[], known: Record<string, PrayerSource>): Promise<Record<string, PrayerSource>> {
  const missing = new Set(blockIds.filter((id) => !known[id]));
  if (missing.size === 0) return known;
  const out = { ...known };
  const notes = await getStore().listNotes();
  const kstore = getKnowledgeStore();
  for (let i = 0; i < notes.length && missing.size > 0; i += 8) {
    const batch = notes.slice(i, i + 8);
    const lists = await Promise.all(batch.map((n) => kstore.listBlocks(n.id).catch(() => [])));
    lists.forEach((blocks, k) => {
      for (const b of blocks) {
        if (missing.has(b.id)) {
          out[b.id] = { noteId: batch[k].id, title: batch[k].title };
          missing.delete(b.id);
        }
      }
    });
  }
  return out;
}

export default function PrayersPage() {
  const { status } = useAuth();
  const [prayers, setPrayers] = useState<Prayer[] | null>(null);
  const [tab, setTab] = useState<Tab>("open");
  const [cat, setCat] = useState<string>("All");
  const [sources, setSources] = useState<Record<string, PrayerSource>>({});
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Prayer | null>(null);
  const [answering, setAnswering] = useState<Prayer | null>(null);
  const [deleting, setDeleting] = useState<Prayer | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  /** Cards that are collapsing out of their list (answered, reopened, deleted). */
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const toastId = useRef(0);
  const sourcesRef = useRef(sources);
  useEffect(() => {
    sourcesRef.current = sources;
  });

  const showError = useCallback((text: string) => {
    toastId.current += 1;
    setToast({ id: toastId.current, kind: "error", text });
  }, []);
  const showInfo = useCallback((text: string, kind: "success" | "info" = "success") => {
    toastId.current += 1;
    setToast({ id: toastId.current, kind, text });
  }, []);
  const closeToast = useCallback(() => setToast(null), []);

  const apply = useCallback((list: Prayer[]) => {
    setPrayers(list);
    const ids = list.flatMap((p) => (p.block_id ? [p.block_id] : []));
    findSources(ids, sourcesRef.current).then(setSources, () => {});
  }, []);

  const reload = useCallback(async () => {
    apply(await getPrayerStore().listPrayers());
  }, [apply]);

  useEffect(() => {
    if (status === "loading" || status === "signed-out") return;
    let cancelled = false;
    getPrayerStore()
      .listPrayers()
      .then((list) => {
        if (!cancelled) apply(list);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) {
          setPrayers([]);
          showError("Could not load your prayers");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [status, apply, showError]);

  /** Run a store call, then refresh. On failure show a message and refresh to undo any optimistic change. */
  const act = useCallback(
    async (fn: () => Promise<unknown>, failure: string): Promise<boolean> => {
      let ok = true;
      try {
        await fn();
      } catch (err) {
        console.error(err);
        showError(failure);
        ok = false;
      }
      await reload().catch(() => {});
      return ok;
    },
    [reload, showError],
  );

  /** Run a save for a dialog: the error is thrown (the dialog shows it and keeps its text); the list refreshes after. */
  const saveOrThrow = useCallback(
    async (fn: () => Promise<unknown>, failure: string): Promise<void> => {
      try {
        await fn();
      } catch (err) {
        throw new Error(`${failure}${err instanceof Error && err.message ? `: ${err.message}` : ""}`);
      }
      await reload().catch(() => {});
    },
    [reload],
  );

  /** Collapse the card out of its list while the store call runs, then refresh. */
  const actLeaving = useCallback(
    async (id: string, fn: () => Promise<unknown>, failure: string, done?: string) => {
      setLeaving((s) => new Set(s).add(id));
      const wait = new Promise((r) => window.setTimeout(r, exitMs(DUR.slow)));
      const ok = await act(async () => {
        const [res] = await Promise.all([fn(), wait]);
        return res;
      }, failure);
      setLeaving((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
      if (ok && done) showInfo(done);
    },
    [act, showInfo],
  );

  const prayed = (p: Prayer) => {
    setPrayers((list) => list && list.map((x) => (x.id === p.id ? { ...x, prayed_count: x.prayed_count + 1 } : x)));
    void act(() => getPrayerStore().incrementPrayed(p.id), "Could not save that. Try again");
  };

  const all = useMemo(() => prayers ?? [], [prayers]);
  const open = all.filter((p) => p.status === "open");
  const answered = all.filter((p) => p.status === "answered");
  const categories = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of all) if (p.category && !seen.has(p.category.toLowerCase())) seen.set(p.category.toLowerCase(), p.category);
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }, [all]);
  const activeCat = cat === "All" || categories.includes(cat) ? cat : "All";
  const matches = (p: Prayer) => activeCat === "All" || p.category?.toLowerCase() === activeCat.toLowerCase();
  const shownOpen = open.filter(matches);
  const groups = groupAnsweredByMonth(answered.filter(matches));
  const timeline = groupAnsweredByMonth(answered).flatMap((g) => g.items).slice(0, 6);

  const itemMotion = useListMotion(prayers === null ? null : prayers.map((p) => p.id));
  const card = (p: Prayer, index: number) => (
    <PrayerCard
      key={p.id}
      prayer={p}
      motion={itemMotion(p.id, index)}
      leaving={leaving.has(p.id)}
      source={p.block_id ? sources[p.block_id] : undefined}
      onPrayed={() => prayed(p)}
      onAnswer={() => setAnswering(p)}
      onReopen={() => void actLeaving(p.id, () => getPrayerStore().reopenPrayer(p.id), "Could not reopen this prayer", "Moved back to Still praying")}
      onEdit={() => setEditing(p)}
      onDelete={() => setDeleting(p)}
    />
  );

  const loading = prayers === null;

  return (
    <div className="flex flex-col gap-[18px]">
      <header className="flex items-end gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <PageTitle>Prayers</PageTitle>
          <span className="hidden text-[13px] text-text-muted @wide:block">
            Requests you write in your journal show up here. Mark them answered and look back on what God did.
          </span>
        </div>
        <button
          type="button"
          onClick={() => setAdding(true)}
          aria-label="New prayer request"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent @wide:h-11 @wide:w-auto @wide:gap-2 @wide:rounded-xl @wide:px-4 @wide:text-sm @wide:font-semibold"
        >
          <PlusIcon size={18} />
          <span className="hidden @wide:inline">New prayer request</span>
        </button>
      </header>

      <div className="flex gap-6">
        <section className="flex min-w-0 flex-1 flex-col gap-3.5" aria-label="Prayer list">
          <div className="flex flex-col gap-2.5 @wide:flex-row @wide:items-center @wide:gap-2.5">
            <Segmented<Tab>
              label="Show"
              value={tab}
              onChange={setTab}
              options={[
                { id: "open", label: <>Still praying <span className="text-xs text-text-muted">{open.length}</span></> },
                { id: "answered", label: <>Answered <span className="text-xs text-text-muted">{answered.length}</span></> },
              ]}
              className="flex gap-1 rounded-xl border border-[#1F1F1F] bg-[#0D0D0D] p-1"
              buttonClassName="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-medium @wide:h-9 @wide:flex-none"
              activeClassName="text-white"
              inactiveClassName="text-[#BDBDBD] hover:text-white"
              thumbClassName="rounded-lg bg-[#1F1F1F]"
            />
            {categories.length > 0 && (
              <div role="group" aria-label="Who for" className="flex flex-wrap gap-1.5">
                {["All", ...categories].map((k) => {
                  const on = k === activeCat;
                  const c = k === "All" ? "#EDEDED" : categoryColor(k);
                  return (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setCat(k)}
                      className="m-chip relative h-8 rounded-2xl border px-3 text-[13px] before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']"
                      style={{
                        color: on ? c : "#BDBDBD",
                        background: on ? `${c}1F` : "transparent",
                        borderColor: on ? `${c}66` : "#262626",
                      }}
                    >
                      {k}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {loading ? (
            <div role="status" aria-label="Loading prayers" className="flex flex-col gap-2.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="m-skeleton h-[104px] rounded-[14px] border border-[#1F1F1F] bg-[#0A0A0A]" />
              ))}
            </div>
          ) : tab === "open" ? (
            shownOpen.length > 0 ? (
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0" aria-label="Still praying">
                {shownOpen.map((p, i) => card(p, i))}
              </ul>
            ) : (
              <EmptyState
                title={open.length === 0 ? "No prayer requests yet" : "Nothing in this category"}
                body={
                  open.length === 0
                    ? "Add one here, or track a paragraph from your journal. Prayers you are still waiting on stay on Home."
                    : "Pick another category, or choose All."
                }
                action={open.length === 0 ? { label: "New prayer request", onClick: () => setAdding(true) } : undefined}
              />
            )
          ) : groups.length > 0 ? (
            <div className="flex flex-col gap-5" aria-label="Answered prayers">
              {groups.map((g) => (
                <section key={g.key} aria-label={g.label} className="flex flex-col gap-2.5">
                  <h2 className="m-0 text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">{g.label}</h2>
                  <ul className="m-0 flex list-none flex-col gap-2.5 p-0">{g.items.map((p, i) => card(p, i))}</ul>
                </section>
              ))}
            </div>
          ) : (
            <EmptyState
              title={answered.length === 0 ? "No answered prayers yet" : "Nothing in this category"}
              body={
                answered.length === 0
                  ? "When God answers one, mark it answered and write down how. You will be able to look back on it here."
                  : "Pick another category, or choose All."
              }
            />
          )}
        </section>

        <aside className="hidden w-[330px] shrink-0 flex-col gap-3.5 @[60rem]:flex" aria-label="Summary">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-0.5 rounded-[14px] border border-[#1F1F1F] bg-[#0A0A0A] p-3.5">
              <span className="font-serif text-[30px] font-semibold text-[#86D9A8]" data-testid="stat-answered">
                {answeredThisYear(all)}
              </span>
              <span className="text-xs text-text-muted">answered this year</span>
            </div>
            <div className="flex flex-col gap-0.5 rounded-[14px] border border-[#1F1F1F] bg-[#0A0A0A] p-3.5">
              <span className="font-serif text-[30px] font-semibold" data-testid="stat-open">
                {open.length}
              </span>
              <span className="text-xs text-text-muted">still praying</span>
            </div>
          </div>
          <section className="flex flex-col rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-[18px]" aria-labelledby="timeline-title">
            <h2 id="timeline-title" className="m-0 mb-3.5 font-serif text-lg font-semibold">
              Answered prayers
            </h2>
            {timeline.length === 0 ? (
              <p className="m-0 text-[13px] text-text-muted">Answered prayers will build a timeline here.</p>
            ) : (
              <ol className="m-0 flex list-none flex-col p-0" data-testid="timeline">
                {timeline.map((p, i) => {
                  const w = waitedDays(p);
                  return (
                    <li key={p.id} className="flex gap-3">
                      <div className="flex w-3 flex-col items-center">
                        <span className="mt-[3px] size-3 rounded-full bg-[#86D9A8]" />
                        {i < timeline.length - 1 && <span className="my-1 w-0.5 flex-1 bg-[#1F1F1F]" />}
                      </div>
                      <div className="flex flex-1 flex-col gap-[3px] pb-4">
                        <span className="text-xs font-semibold text-text-muted">
                          {p.answered_at ? shortDate(p.answered_at) : ""}
                          {w !== null ? ` · waited ${waitedLabel(w)}` : ""}
                        </span>
                        <span className="text-sm font-medium">{p.text}</span>
                        {p.answer_note && <span className="text-[13px] leading-[19px] text-[#BDBDBD]">{p.answer_note}</span>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </aside>
      </div>

      {adding && (
        <PrayerEditDialog
          mode="add"
          categories={categories}
          onClose={() => setAdding(false)}
          onSave={async (v) => {
            await saveOrThrow(() => getPrayerStore().createPrayer(v), "Could not add the prayer");
            setTab("open");
          }}
        />
      )}
      {editing && (
        <PrayerEditDialog
          mode="edit"
          initial={{ text: editing.text, category: editing.category }}
          categories={categories}
          onClose={() => setEditing(null)}
          onSave={async (v) => {
            const id = editing.id;
            await saveOrThrow(() => getPrayerStore().updatePrayer(id, v), "Could not save your changes");
          }}
        />
      )}
      {answering && (
        <AnsweredDialog
          prayerText={answering.text}
          onClose={() => setAnswering(null)}
          onSave={async (note) => {
            const id = answering.id;
            // The dialog stays open until this succeeds, then the card collapses out of the list.
            await getPrayerStore()
              .markAnswered(id, note)
              .catch((err) => {
                throw new Error(`Could not mark this answered. ${err instanceof Error && err.message ? err.message : "Try again"}`);
              });
            void actLeaving(id, async () => {}, "Could not refresh the list", "Marked answered. Thank God.");
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this prayer?"
          body="It is removed from your list. The paragraph it came from stays in your note."
          confirmLabel="Delete"
          destructive
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const id = deleting.id;
            setDeleting(null);
            void actLeaving(id, () => getPrayerStore().deletePrayer(id), "Could not delete the prayer");
          }}
        />
      )}
      <div className="pointer-events-none fixed inset-0 z-[70]">
        <Toast toast={toast} onClose={closeToast} />
      </div>
    </div>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action?: { label: string; onClick(): void } }) {
  return (
    <div className="flex min-h-[180px] flex-col items-center justify-center gap-2.5 rounded-[18px] border border-border-soft bg-surface px-6 py-10 text-center">
      <h2 className="m-0 font-serif text-[19px] font-semibold">{title}</h2>
      <p className="m-0 max-w-sm text-sm text-text-muted">{body}</p>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-1 flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent"
        >
          <PlusIcon size={16} />
          {action.label}
        </button>
      )}
    </div>
  );
}
