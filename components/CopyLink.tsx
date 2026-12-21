"use client";

import { useState } from "react";

/** A link in a read-only box with a Copy button (and Share on phones). */
export function CopyLink({ url, name }: { url: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <div className="row" style={{ gap: 6 }}>
      <input readOnly value={url} onFocus={(e) => e.target.select()} style={{ flex: 1, minWidth: 200, fontSize: "0.85rem" }} />
      <button
        type="button"
        className="primary"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Copied ✓" : "Copy link"}
      </button>
      {canShare && (
        <button type="button" onClick={() => navigator.share({ title: "Commander Tracker", text: `${name}, here's your sign-in link for our Commander Tracker:`, url }).catch(() => {})}>
          Share…
        </button>
      )}
    </div>
  );
}
