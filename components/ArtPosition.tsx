"use client";

import { useRef, useState, useTransition } from "react";
import { setDeckArtPositionAction } from "@/app/actions";

/**
 * "Move art": slide the commander art up or down inside the deck banner, then save it for the deck
 * (game tiles use the same framing). Works on the nearest .deck-banner through its --art-y variable.
 */
export function ArtPosition({ deckId, value }: { deckId: string; value: number }) {
  const [open, setOpen] = useState(false);
  const [y, setY] = useState(value);
  const [saved, setSaved] = useState(value);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const apply = (v: number) => {
    setY(v);
    ref.current?.closest<HTMLElement>(".deck-banner")?.style.setProperty("--art-y", `${v}%`);
  };
  if (!open)
    return (
      <div ref={ref} className="art-pos">
        <button type="button" className="art-pos-btn" onClick={() => setOpen(true)}>
          Move art
        </button>
      </div>
    );
  return (
    <div ref={ref} className="art-pos open">
      <label className="small">
        <span>Up</span>
        <input type="range" min={0} max={100} value={y} onChange={(e) => apply(Number(e.target.value))} aria-label="Art position, top to bottom" />
        <span>Down</span>
      </label>
      {error && <span className="small error-text">{error}</span>}
      <button
        type="button"
        className="quiet"
        onClick={() => {
          apply(saved);
          setOpen(false);
        }}
      >
        Cancel
      </button>
      <button
        type="button"
        className="primary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await setDeckArtPositionAction(deckId, y);
            if (!res.ok) return setError(res.error);
            setSaved(y);
            setOpen(false);
          })
        }
      >
        {pending ? "Saving…" : "Save"}
      </button>
    </div>
  );
}
