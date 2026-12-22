"use client";

import { useState, useTransition } from "react";
import { setDeckArtPositionAction } from "@/app/actions";
import { cardImage } from "@/lib/cardImage";

/**
 * Edit deck: frame the commander art for the wide crops (the phone banner and game tiles).
 * A preview banner with an Up/Down slider; saved on its own, apart from the deck form.
 */
export function ArtPosition({ deckId, value, images, name, stripe }: { deckId: string; value: number; images: string[]; name: string; stripe: string }) {
  const [y, setY] = useState(value);
  const [saved, setSaved] = useState(value);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <section className="card stack art-pos-card">
      <div>
        <h2 style={{ margin: 0 }}>Banner picture</h2>
        <p className="small muted" style={{ margin: "4px 0 0" }}>
          How the commander art is framed in the deck page banner on phones and on game tiles.
        </p>
      </div>
      <div className="art-pos-preview" style={{ "--id": stripe, "--art-y": `${y}%` } as React.CSSProperties}>
        <div className={`db-art${images.length > 1 ? " pair" : ""}`} aria-hidden>
          {images.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={cardImage(src, "art_crop")} alt="" />
          ))}
        </div>
        <div className="art-pos-name">{name}</div>
      </div>
      <label className="row small art-pos-slider">
        <span className="muted">Up</span>
        <input type="range" min={0} max={100} value={y} onChange={(e) => setY(Number(e.target.value))} aria-label="Art position, top to bottom" />
        <span className="muted">Down</span>
      </label>
      <div className="row">
        <button
          type="button"
          className="primary"
          disabled={pending || y === saved}
          onClick={() =>
            start(async () => {
              setError("");
              const res = await setDeckArtPositionAction(deckId, y);
              if (!res.ok) return setError(res.error);
              setSaved(y);
            })
          }
        >
          {pending ? "Saving…" : y === saved ? "Saved" : "Save picture position"}
        </button>
        {y !== saved && (
          <button type="button" className="quiet" onClick={() => setY(saved)}>
            Undo
          </button>
        )}
        {error && <span className="small error-text">{error}</span>}
      </div>
    </section>
  );
}
