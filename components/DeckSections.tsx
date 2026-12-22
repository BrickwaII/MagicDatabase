"use client";

import { useEffect, useRef, useState } from "react";

/** A folding section (like History / All games) that starts open on wide screens and folded on phones. */
export function OpenOnDesktop({ id, className, summary, children }: { id: string; className?: string; summary: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current && window.matchMedia("(min-width: 761px)").matches) ref.current.open = true;
  }, []);
  return (
    <details ref={ref} id={id} className={className} suppressHydrationWarning>
      <summary>{summary}</summary>
      {children}
    </details>
  );
}

/** Two or more views of one section ("List" / "History"), switched by a segmented control. */
export function SubTabs({
  tabs,
  optionsFor,
}: {
  tabs: { key: string; label: React.ReactNode; content: React.ReactNode }[];
  /** On this tab, a "View options" button to the right shows or hides its controls (.browser-bar). */
  optionsFor?: string;
}) {
  const [on, setOn] = useState(tabs[0]?.key);
  const [opts, setOpts] = useState(false);
  useEffect(() => {
    // #history (old links, the deck history) opens straight on that tab.
    if (window.location.hash === "#history" && tabs.some((t) => t.key === "history")) setOn("history");
  }, [tabs]);
  return (
    <div className={`subtabs-wrap${opts ? " opts-open" : ""}`}>
      <div className="subtabs-row">
      <div className="seg subtabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={on === t.key} className={on === t.key ? "on" : ""} onClick={() => setOn(t.key)}>
            {t.label}
          </button>
        ))}
      </div>
      {optionsFor === on && (
        <button type="button" className={`chip opts-btn${opts ? " on" : ""}`} aria-expanded={opts} onClick={() => setOpts(!opts)}>
          View options {opts ? "▴" : "▾"}
        </button>
      )}
      </div>
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" hidden={on !== t.key}>
          {t.content}
        </div>
      ))}
    </div>
  );
}
