"use client";

import { useState, type ReactNode } from "react";
import { Minimap } from "@/components/freeform/Minimap";
import { PAPERS, type PaperId } from "@/lib/paper";
import type { Stroke } from "@/lib/ink/types";
import type { HudInfo } from "./viewEngine";

function Icon({ children, size = 18 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const btn =
  "pointer-events-auto flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#EDEDED] outline-none hover:bg-[#1C1C1C] focus-visible:ring-2 focus-visible:ring-[#A78BFA] disabled:opacity-40";
const on = "bg-[#1C1C1C] text-[#A78BFA]";

export interface ViewHudProps {
  info: HudInfo;
  mode: "pages" | "freeform";
  paper: PaperId;
  locked: boolean;
  onLocked(v: boolean): void;
  /** Freeform only: rotation is optional there. */
  allowRotate: boolean;
  onAllowRotate?(v: boolean): void;
  /** Pages mode: add a page at the end. */
  onAddPage?(): void;
  /** Freeform: strokes drawn on the minimap. */
  strokes?: Stroke[];
}

/** The floating position controls: zoom, rotate, reset, lock; plus the minimap on a freeform canvas. */
export function ViewHud({ info, mode, paper, locked, onLocked, allowRotate, onAllowRotate, onAddPage, strokes }: ViewHudProps) {
  const { api, viewport } = info;
  const phone = info.size.w < 640;
  const [openPref, setOpen] = useState<boolean | null>(null);
  const [mapPref, setMapPref] = useState<boolean | null>(null);
  const open = openPref ?? !phone;
  const mapOpen = mapPref ?? !phone;
  const pct = Math.round(viewport.scale * 100);
  const freeform = mode === "freeform";
  const rot = Math.round(viewport.rotation);

  return (
    <>
      <div
        role="toolbar"
        aria-label="Position controls"
        data-testid="view-controls"
        className="pointer-events-none absolute bottom-[76px] left-3 flex flex-col-reverse gap-0.5 sm:bottom-3"
      >
        <div className="pointer-events-auto flex flex-col-reverse items-center gap-0.5 rounded-[14px] border border-[#262626] bg-[#0A0A0A]/90 p-1 backdrop-blur">
          {phone && (
            <button
              type="button"
              aria-label={open ? "Hide position controls" : `Position controls, zoom ${pct}%`}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className={`${btn} text-[12px] font-medium ${open ? on : ""}`}
            >
              {pct}%
            </button>
          )}
          {open && (
            <>
              <button type="button" aria-label="Zoom out" title="Zoom out (-)" onClick={() => api.zoomBy(0.8)} className={btn}>
                <Icon>
                  <path d="M5 12h14" />
                </Icon>
              </button>
              <button
                type="button"
                aria-label={`Zoom ${pct}%. Tap to set 100%`}
                title="Set zoom to 100%"
                data-testid="zoom-level"
                onClick={() => api.setViewport({ ...viewport, scale: 1 }, true)}
                className={`${btn} text-[12px] font-medium tabular-nums`}
              >
                {pct}%
              </button>
              <button type="button" aria-label="Zoom in" title="Zoom in (+)" onClick={() => api.zoomBy(1.25)} className={btn}>
                <Icon>
                  <path d="M12 5v14M5 12h14" />
                </Icon>
              </button>
              <span aria-hidden="true" className="my-0.5 h-px w-6 bg-[#262626]" />
              {freeform && (
                <button
                  type="button"
                  aria-label="Allow rotation"
                  aria-pressed={allowRotate}
                  title="Allow rotation"
                  onClick={() => onAllowRotate?.(!allowRotate)}
                  className={`${btn} ${allowRotate ? on : ""}`}
                >
                  <Icon>
                    <path d="M21 12a9 9 0 1 1-3-6.7" />
                    <path d="M21 4v5h-5" />
                  </Icon>
                </button>
              )}
              {allowRotate && (
                <>
                  <button type="button" aria-label="Rotate left 15 degrees" title="Rotate left 15° ([)" onClick={() => api.rotateBy(-15)} className={btn}>
                    <Icon>
                      <path d="M3 12a9 9 0 1 0 3-6.7" />
                      <path d="M3 4v5h5" />
                    </Icon>
                  </button>
                  <button type="button" aria-label="Rotate right 15 degrees" title="Rotate right 15° (])" onClick={() => api.rotateBy(15)} className={btn}>
                    <Icon>
                      <path d="M21 12a9 9 0 1 1-3-6.7" />
                      <path d="M21 4v5h-5" />
                    </Icon>
                  </button>
                  {rot !== 0 && (
                    <span className="text-[10px] tabular-nums text-[#9A9A9A]" data-testid="rotation-level">
                      {rot}°
                    </span>
                  )}
                </>
              )}
              <button
                type="button"
                aria-label={freeform ? "Reset position (fit all)" : "Reset position"}
                title="Reset position (0)"
                data-testid="reset-position"
                onClick={() => api.reset()}
                className={btn}
              >
                <Icon>
                  <circle cx="12" cy="12" r="3" />
                  <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                </Icon>
              </button>
              <button
                type="button"
                aria-label="Lock position"
                aria-pressed={locked}
                title="Lock position: finger gestures off while writing"
                data-testid="lock-position"
                onClick={() => onLocked(!locked)}
                className={`${btn} ${locked ? on : ""}`}
              >
                <Icon>
                  {locked ? (
                    <>
                      <rect x="5" y="11" width="14" height="9" rx="2" />
                      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                    </>
                  ) : (
                    <>
                      <rect x="5" y="11" width="14" height="9" rx="2" />
                      <path d="M8 11V8a4 4 0 0 1 7.5-2" />
                    </>
                  )}
                </Icon>
              </button>
              {freeform && phone && (
                <button
                  type="button"
                  aria-label="Map"
                  aria-pressed={mapOpen}
                  title="Show the map"
                  onClick={() => setMapPref(!mapOpen)}
                  className={`${btn} ${mapOpen ? on : ""}`}
                >
                  <Icon>
                    <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
                    <path d="M9 3v15M15 6v15" />
                  </Icon>
                </button>
              )}
              {!freeform && onAddPage && (
                <button type="button" aria-label="Add page" title="Add page" onClick={onAddPage} className={btn}>
                  <Icon>
                    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                    <path d="M12 11v6M9 14h6" />
                  </Icon>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {freeform && mapOpen && (
        <Minimap
          className={`absolute right-3 ${phone ? "bottom-[76px]" : "bottom-3"}`}
          strokes={strokes ?? []}
          bounds={info.bounds}
          corners={info.corners}
          center={[viewport.x, viewport.y]}
          accent={PAPERS[paper].accent}
          onNavigate={(x, y) => api.centerOn(x, y)}
        />
      )}
    </>
  );
}
