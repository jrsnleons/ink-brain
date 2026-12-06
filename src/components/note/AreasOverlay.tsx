"use client";

import { PAGE_HEIGHT, PAGE_WIDTH } from "@/lib/ink/types";
import { PAPERS, type PaperId } from "@/lib/paper";
import type { Block } from "@/lib/data";

/**
 * Faint outlines of the recognised text areas on top of one ink page. Positioned in percent of the
 * page, so it follows the canvas at any displayed size. Each area opens that block's sheet.
 */
export function AreasOverlay(props: {
  blocks: Block[];
  paper: PaperId;
  /** Page height in page units (default PAGE_HEIGHT; a long journal page is taller). */
  height?: number;
  selectedId: string | null;
  onOpen(id: string): void;
}) {
  const accent = PAPERS[props.paper].accent;
  const pageH = props.height ?? PAGE_HEIGHT;
  return (
    <div className="pointer-events-none absolute inset-0" data-testid="areas-overlay">
      {props.blocks.map((b, i) => {
        if (!b.bbox) return null;
        const sel = props.selectedId === b.id;
        return (
          <button
            key={b.id}
            type="button"
            data-testid="text-area"
            aria-label={`Text area ${i + 1}: ${b.text.slice(0, 40)}`}
            onClick={() => props.onOpen(b.id)}
            className="pointer-events-auto absolute min-h-11 min-w-11 rounded-lg border-[1.5px] border-dashed"
            style={{
              left: `${(b.bbox.x / PAGE_WIDTH) * 100}%`,
              top: `${(b.bbox.y / pageH) * 100}%`,
              width: `${(b.bbox.w / PAGE_WIDTH) * 100}%`,
              height: `${(b.bbox.h / pageH) * 100}%`,
              borderColor: accent,
              background: sel ? `${accent}26` : `${accent}0D`,
              opacity: sel ? 1 : 0.7,
            }}
          />
        );
      })}
    </div>
  );
}
