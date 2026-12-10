"use client";

import { HwInput } from "@/components/handwriting/HandwritingField";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CloseIcon } from "@/components/note/noteIcons";
import { PageTitle } from "@/components/shell/Placeholder";
import { SearchIcon, TagsIcon } from "@/components/shell/icons";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useAuth } from "@/lib/auth";
import { staggerProps } from "@/lib/motion";
import { normalizeTagName, tagColor } from "@/lib/blocks";
import { getKnowledgeStore, type NoteType, type Tag, type TaggedBlock } from "@/lib/data";
import { imeEnterGuard } from "@/lib/ime";

type TagRow = Tag & { count: number };

const TYPE_LABEL: Record<NoteType, string> = {
  quick: "Quick note",
  journal: "Journal",
  freeform: "Freeform",
  video: "Watch & write",
  webclip: "Web clip",
  devotional: "Devotional",
};

const noteHref = (id: string) => `/note/?id=${encodeURIComponent(id)}&view=text`;

function groupByNote(blocks: TaggedBlock[]) {
  const groups: { noteId: string; title: string; type: NoteType; blocks: TaggedBlock[] }[] = [];
  for (const b of blocks) {
    let g = groups.find((x) => x.noteId === b.note_id);
    if (!g) {
      g = { noteId: b.note_id, title: b.note_title, type: b.note_type, blocks: [] };
      groups.push(g);
    }
    g.blocks.push(b);
  }
  return groups;
}

export default function TagsPage() {
  const { status } = useAuth();
  const [tags, setTags] = useState<TagRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ id: string; list: TaggedBlock[] } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    const list = await getKnowledgeStore().listTags();
    setTags(list);
    return list;
  }, []);

  useEffect(() => {
    if (status === "loading" || status === "signed-out") return;
    let cancelled = false;
    getKnowledgeStore()
      .listTags()
      .then((list) => {
        if (!cancelled) setTags(list);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) {
          setError("Could not load your tags");
          setTags([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [status]);

  const q = normalizeTagName(query);
  const shown = useMemo(() => (tags ?? []).filter((t) => !q || t.name.toLowerCase().includes(q)), [tags, q]);
  // On wide screens the first tag is shown until one is picked; on phones the list comes first.
  const effectiveId = picked && tags?.some((t) => t.id === picked) ? picked : (tags?.[0]?.id ?? null);
  const current = tags?.find((t) => t.id === effectiveId) ?? null;

  useEffect(() => {
    if (!effectiveId) return;
    let cancelled = false;
    getKnowledgeStore()
      .listBlocksByTag(effectiveId)
      .then((b) => {
        if (!cancelled) setLoaded({ id: effectiveId, list: b });
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setLoaded({ id: effectiveId, list: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveId]);

  const blocks = loaded && loaded.id === effectiveId ? loaded.list : null;
  const groups = useMemo(() => groupByNote(blocks ?? []), [blocks]);
  const color = current ? tagColor(current) : "#A78BFA";
  const detailVisibleOnPhone = picked !== null && Boolean(current);

  async function doRename(tag: TagRow, raw: string) {
    const name = normalizeTagName(raw);
    if (!name) {
      setRenameError("Type a name");
      return;
    }
    if (name === tag.name) {
      setRenaming(null);
      return;
    }
    try {
      await getKnowledgeStore().renameTag(tag.id, name);
      setRenaming(null);
      setRenameError(null);
      await load();
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : "Could not rename the tag");
    }
  }

  async function doDelete(tag: TagRow) {
    setConfirmDelete(false);
    try {
      await getKnowledgeStore().deleteTag(tag.id);
      setPicked(null);
      await load();
    } catch (err) {
      console.error(err);
      setError("Could not delete the tag");
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 @wide:gap-5">
      <div className="flex items-end gap-4">
        <div className="flex-1">
          <PageTitle>Tags</PageTitle>
        </div>
        <span className="hidden pb-1 text-[13px] text-text-muted @wide:block">Tag any paragraph by tapping it in the Text view</span>
      </div>

      {error && (
        <p role="alert" className="m-0 rounded-xl border border-[#3A1F1F] bg-[#140A0A] px-4 py-3 text-sm text-[#FF9B93]">
          {error}
        </p>
      )}

      {tags !== null && tags.length === 0 ? (
        <section
          aria-labelledby="no-tags"
          className="flex min-h-[200px] max-w-xl flex-col items-center justify-center gap-3 rounded-[18px] border border-dashed border-border-strong px-6 py-10 text-center"
        >
          <span className="text-text-muted">
            <TagsIcon size={28} />
          </span>
          <h2 id="no-tags" className="m-0 font-serif text-[19px] font-semibold">
            No tags yet
          </h2>
          <p className="m-0 max-w-sm text-sm text-text-muted">
            Convert a page to text, then tap the tag button on a paragraph. Tags you add show up here, with every paragraph that uses them.
          </p>
        </section>
      ) : (
        <div className="flex min-h-0 flex-1 gap-6">
          <div className={`flex w-full min-w-0 flex-col gap-3 @wide:w-[260px] @wide:shrink-0 ${detailVisibleOnPhone ? "@max-wide:hidden" : ""}`}>
            <label className="relative block">
              <span className="sr-only">Search tags</span>
              <span className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-text-muted">
                <SearchIcon size={16} strokeWidth={2} />
              </span>
              <HwInput
                label="Search tags"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search tags"
                className="h-11 w-full rounded-xl border border-border-soft bg-surface-2 pl-10 pr-3 text-sm text-text placeholder:text-text-muted"
              />
            </label>
            <ul aria-label="Tags" className="m-0 flex min-h-0 list-none flex-col gap-1 overflow-y-auto p-0 pb-6" data-testid="tag-list">
              {shown.map((t, i) => {
                const on = t.id === effectiveId;
                const c = tagColor(t);
                return (
                  <li key={t.id} {...staggerProps(i)}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setPicked(t.id);
                        setRenaming(null);
                        setRenameError(null);
                      }}
                      className="m-chip flex min-h-11 w-full items-center gap-2.5 rounded-[10px] border px-2.5 text-left"
                      style={{ background: on ? `${c}1F` : "transparent", borderColor: on ? `${c}66` : "transparent" }}
                    >
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: c }} />
                      <span className="flex-1 truncate text-sm font-medium">#{t.name}</span>
                      <span className="text-xs text-text-muted">{t.count}</span>
                    </button>
                  </li>
                );
              })}
              {tags !== null && shown.length === 0 && <li className="px-2.5 py-3 text-sm text-text-muted">No tags match “{query}”.</li>}
            </ul>
          </div>

          {current && (
            <section
              aria-label={`Paragraphs tagged ${current.name}`}
              className={`min-w-0 flex-1 flex-col gap-3 overflow-y-auto pb-6 ${detailVisibleOnPhone ? "flex" : "hidden @wide:flex"}`}
            >
              <button
                type="button"
                onClick={() => setPicked(null)}
                className="-ml-2 flex h-11 w-fit items-center gap-1 rounded-lg px-2 text-sm text-text-muted hover:text-white @wide:hidden"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m15 18-6-6 6-6" />
                </svg>
                All tags
              </button>

              {renaming === current.id ? (
                <form
                  className="flex flex-col gap-2"
                  onKeyDown={imeEnterGuard}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    void doRename(current, String(data.get("name") ?? ""));
                  }}
                >
                  <div className="flex items-center gap-2">
                    <HwInput
                      label="Tag name"
                      wrapperClassName="relative block min-w-0 flex-1"
                      name="name"
                      aria-label="Tag name"
                      defaultValue={current.name}
                      data-autofocus
                      autoFocus
                      className="h-11 w-full min-w-0 rounded-xl border border-border-strong bg-black px-3.5 font-serif text-xl text-text"
                    />
                    <button type="submit" className="h-11 rounded-[10px] bg-accent px-4 text-sm font-semibold text-on-accent">
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenaming(null);
                        setRenameError(null);
                      }}
                      aria-label="Cancel rename"
                      className="flex size-11 items-center justify-center rounded-[10px] border border-[#2A2A2A] text-[#BDBDBD]"
                    >
                      <CloseIcon size={16} />
                    </button>
                  </div>
                  {renameError && (
                    <p role="alert" className="m-0 text-[13px] text-[#FF9B93]">
                      {renameError}
                    </p>
                  )}
                </form>
              ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="flex min-w-0 basis-full flex-wrap items-baseline gap-x-3 sm:basis-0 sm:flex-1">
                    <h2 className="m-0 break-all font-serif text-[26px] font-semibold" style={{ color }}>
                      #{current.name}
                    </h2>
                    <span className="shrink-0 text-[13px] text-text-muted">
                      {blocks === null ? "" : `${blocks.length} ${blocks.length === 1 ? "paragraph" : "paragraphs"} in ${groups.length} ${groups.length === 1 ? "note" : "notes"}`}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRenaming(current.id);
                        setRenameError(null);
                      }}
                      className="h-11 rounded-[10px] border border-[#2A2A2A] px-4 text-sm hover:bg-[#141414]"
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="h-11 rounded-[10px] border border-[#2A2A2A] px-4 text-sm text-[#FF9B93] hover:bg-[#141414]"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}

              {blocks !== null && blocks.length === 0 && (
                <p className="m-0 rounded-[14px] border border-dashed border-border-strong px-5 py-6 text-sm text-text-muted">
                  No paragraphs use this tag right now.
                </p>
              )}

              {groups.map((g, gi) => (
                <div key={g.noteId} className={`flex flex-col gap-2 ${staggerProps(gi).className ?? ""}`} style={staggerProps(gi).style} data-testid="tag-note-group">
                  <div className="flex items-baseline gap-2 text-xs text-text-muted">
                    <Link href={noteHref(g.noteId)} className="flex min-h-11 items-center text-sm font-semibold text-text hover:underline">
                      {g.title || "Untitled"}
                    </Link>
                    {TYPE_LABEL[g.type]}
                  </div>
                  {g.blocks.map((b) => (
                    <Link
                      key={b.id}
                      href={noteHref(b.note_id)}
                      className="flex flex-col gap-1.5 rounded-[14px] border border-border-soft bg-surface px-[18px] py-3.5 hover:border-[#2A2A2A]"
                    >
                      <span className="whitespace-pre-wrap font-serif text-[18px] leading-[28px] text-[#ECE6D6]">{b.text || "Empty paragraph"}</span>
                    </Link>
                  ))}
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      {confirmDelete && current && (
        <ConfirmDialog
          title={`Delete #${current.name}?`}
          body={`It will be removed from ${current.count} ${current.count === 1 ? "paragraph" : "paragraphs"}. The paragraphs and notes stay.`}
          confirmLabel="Delete tag"
          destructive
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => void doDelete(current)}
        />
      )}
    </div>
  );
}
