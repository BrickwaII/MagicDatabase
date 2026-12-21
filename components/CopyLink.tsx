"use client";

import { useState } from "react";

/** A link in a read-only box with a Copy button (and Share on phones). */
export function CopyLink({ url, name, compact = false }: { url: string; name: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <div className="row" style={{ gap: 6 }}>
      {!compact && <input readOnly value={url} onFocus={(e) => e.target.select()} style={{ flex: 1, minWidth: 200, fontSize: "0.85rem" }} />}
      <button
        type="button"
        className={compact ? "small primary" : "primary"}
        title={url}
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Copied ✓" : "Copy link"}
      </button>
      {canShare && (
        <button type="button" className={compact ? "small" : undefined} onClick={() => navigator.share({ title: "Commander Tracker", text: name ? `${name}, here's your sign-in link for our Commander Tracker:` : "Join our Commander Tracker:", url }).catch(() => {})}>
          Share…
        </button>
      )}
    </div>
  );
}
