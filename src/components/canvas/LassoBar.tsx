"use client";

import { useState, type ReactNode } from "react";
import type { PaperId } from "@/lib/paper";
import { resolveColor } from "@/lib/ink/render";
import { HIGHLIGHTER_COLORS, PEN_COLORS } from "@/lib/tools/settings";
import type { SelectionInfo, ViewApi } from "./viewEngine";

const btn =
  "flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 text-[13px] font-medium text-[#EDEDED] outline-none hover:bg-[#1C1C1C] focus-visible:ring-2 focus-visible:ring-[#A78BFA] disabled:opacity-35";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

/** Actions for the lasso selection: delete, colour, copy, paste, done. Dragging inside the selection moves it. */
export function LassoBar({ info, api, paper }: { info: SelectionInfo; api: ViewApi; paper: PaperId }) {
  const [colors, setColors] = useState(false);
  if (info.moving) return null;
  const { rect, size } = info;
  const barW = colors ? 392 : 300;
  const left = Math.min(Math.max(8, rect.x + rect.w / 2 - barW / 2), Math.max(8, size.w - barW - 8));
  const above = rect.y - 64;
  const top = above >= 8 ? above : Math.min(rect.y + rect.h + 12, size.h - 64);
  const swatches = [...PEN_COLORS, ...HIGHLIGHTER_COLORS.slice(0, 2)];
  return (
    <div
      role="toolbar"
      aria-label="Selection actions"
      data-testid="lasso-bar"
      className="absolute z-20 flex items-center gap-0.5 rounded-2xl border border-[#262626] bg-black p-1 shadow-[0_8px_30px_rgba(0,0,0,0.7)]"
      style={{ left, top }}
    >
      <button type="button" aria-label="Delete selection" title="Delete" className={btn} onClick={() => api.deleteSelection()}>
        <Icon>
          <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
        </Icon>
      </button>
      <button type="button" aria-label="Change colour" aria-expanded={colors} title="Change colour" className={`${btn} ${colors ? "bg-[#1C1C1C]" : ""}`} onClick={() => setColors(!colors)}>
        <span className="block size-5 rounded-full border-2 border-[#3A3A3A]" style={{ background: "conic-gradient(#E5484D, #FACC15, #22A06B, #3B82F6, #E5484D)" }} />
      </button>
      {colors &&
        swatches.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Colour ${c}`}
            className="flex size-9 shrink-0 items-center justify-center rounded-full"
            onClick={() => {
              api.recolorSelection(c);
              setColors(false);
            }}
          >
            <span className="block size-6 rounded-full" style={{ background: resolveColor(c, paper), boxShadow: "inset 0 0 0 1px #3A3A3A" }} />
          </button>
        ))}
      <button type="button" aria-label="Copy selection" title="Copy" className={btn} onClick={() => api.copySelection()}>
        <Icon>
          <rect x="9" y="9" width="11" height="11" rx="2" />
          <path d="M5 15V6a2 2 0 0 1 2-2h8" />
        </Icon>
      </button>
      <button type="button" aria-label="Paste" title="Paste" disabled={!api.hasClipboard()} className={btn} onClick={() => api.paste()}>
        <Icon>
          <path d="M9 4h6v3H9zM7 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-1" />
        </Icon>
      </button>
      <button type="button" aria-label="Done" title="Done" className={btn} onClick={() => api.clearSelection()}>
        <Icon>
          <path d="m5 12 5 5 9-10" />
        </Icon>
      </button>
    </div>
  );
}
