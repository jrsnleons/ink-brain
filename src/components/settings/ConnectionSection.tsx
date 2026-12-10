"use client";

import { useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { runConnectionCheck, type CheckReport } from "@/lib/diagnostics/check";

export function ConnectionSection() {
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<CheckReport | null>(null);

  async function run() {
    setBusy(true);
    try {
      const r = await runConnectionCheck(
        {
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
          apiBase: process.env.NEXT_PUBLIC_API_BASE,
          origin: location.origin,
          online: navigator.onLine,
        },
        {
          fetch: (...a) => fetch(...a),
          now: () => performance.now(),
          getSession: async () => {
            const sb = getSupabase();
            if (!sb) return null;
            const { data, error } = await sb.auth.getSession();
            if (error) throw error;
            return { signedIn: !!data.session };
          },
        },
      );
      setReport(r);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="conn-title" className="flex flex-col gap-2 rounded-2xl border border-border-soft bg-surface px-[18px] py-4">
      <h2 id="conn-title" className="m-0 mb-1.5 font-serif text-lg font-semibold">
        Connection
      </h2>
      <p className="m-0 text-xs leading-[17px] text-text-muted">Having trouble syncing or reading handwriting? This checks each link and says what is wrong.</p>
      <button
        type="button"
        onClick={run}
        disabled={busy}
        data-testid="check-connection"
        className="h-11 self-start rounded-[10px] border border-[#2A2A2A] px-4 text-sm font-medium disabled:opacity-60"
      >
        {busy ? "Checking…" : "Check connection"}
      </button>
      {report && (
        <div data-testid="connection-report" className="flex flex-col gap-2 pt-1" aria-live="polite">
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {report.results.map((r) => (
              <li key={r.id} data-testid={`check-${r.id}`} data-ok={String(r.ok)} className="flex gap-2.5 text-sm">
                <span aria-label={r.ok === true ? "Passed" : r.ok === false ? "Failed" : "Skipped"} className={`w-4 shrink-0 font-bold ${r.ok === true ? "text-[#4ADE80]" : r.ok === false ? "text-[#FF9B93]" : "text-text-muted"}`}>
                  {r.ok === true ? "✓" : r.ok === false ? "✗" : "–"}
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">
                    {r.label}
                    {r.ms !== null && <span className="font-normal text-text-muted"> · {r.ms} ms</span>}
                  </span>
                  <span className="text-xs leading-[17px] text-text-muted">{r.message}</span>
                </span>
              </li>
            ))}
          </ul>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 border-t border-border-soft pt-2 text-xs" data-testid="connection-values">
            <dt className="text-text-muted">Supabase</dt>
            <dd className="m-0 break-all">{report.values.supabaseHost}</dd>
            <dt className="text-text-muted">API server</dt>
            <dd className="m-0 break-all">{report.values.apiHost}</dd>
            <dt className="text-text-muted">App address</dt>
            <dd className="m-0 break-all">{report.values.origin}</dd>
            <dt className="text-text-muted">Online</dt>
            <dd className="m-0">{report.values.online ? "yes" : "no (the tablet reports no network)"}</dd>
          </dl>
        </div>
      )}
    </section>
  );
}
