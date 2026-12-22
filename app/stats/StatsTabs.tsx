"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { tabHref } from "@/lib/statsUrl";

const KEY = (view: string) => `stats:${view}`;

/**
 * The Stats tab bar. Each tab keeps its own filters: they live only in that tab's
 * URL, and the last ones used are remembered for this browser session, so going
 * Compare → Players → Compare brings your comparison back, while Players never
 * sees Compare's people. Links still work without JavaScript (plain tab URLs).
 */
export function StatsTabs({ views, labels, current }: { views: readonly string[]; labels: Record<string, string>; current: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const query = params.toString();

  // Remember this tab's filters whenever they change.
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY(current), query ? `/stats?${query}` : tabHref(current));
    } catch {
      // Private mode or storage off: tabs just open plain.
    }
  }, [current, query]);

  return (
    <div className="tabs">
      {views.map((v) => (
        <Link
          key={v}
          href={tabHref(v)}
          className={current === v ? "on" : ""}
          onClick={(e) => {
            if (v === current || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
            let saved: string | null = null;
            try {
              saved = sessionStorage.getItem(KEY(v));
            } catch {}
            if (saved && saved !== tabHref(v)) {
              e.preventDefault();
              router.push(saved);
            }
          }}
        >
          {labels[v]}
        </Link>
      ))}
    </div>
  );
}
