"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { cardImage } from "@/lib/cardImage";

/**
 * "Card(s)": the commander card(s) full size over the page. Tap anywhere off the cards (or Esc) to close;
 * with partners, tap one card to see just that one bigger, and tap it again to go back to both.
 */
export function CardPeek({ images, name }: { images: string[]; name: string }) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const close = () => {
    setOpen(false);
    setZoom(null);
  };
  const shown = zoom === null ? images : [images[zoom]];
  return (
    <div className="card-peek">
      <button type="button" className="card-peek-btn" onClick={() => setOpen(true)}>
        Card{images.length > 1 ? "s" : ""}
      </button>
      {open &&
        createPortal(
        <div className="card-peek-overlay" role="dialog" aria-label={`${name}: commander card${images.length > 1 ? "s" : ""}`} onClick={close}>
          <div className={`card-peek-cards${shown.length > 1 ? " pair" : ""}${zoom !== null ? " zoomed" : ""}`}>
            {shown.map((src) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={src}
                src={cardImage(src, "normal")}
                alt={name}
                onClick={(e) => {
                  e.stopPropagation();
                  if (images.length > 1) setZoom(zoom === null ? images.indexOf(src) : null);
                }}
                style={{ cursor: images.length > 1 ? (zoom === null ? "zoom-in" : "zoom-out") : "default" }}
              />
            ))}
          </div>
          <span className="card-peek-hint small">{images.length > 1 ? (zoom === null ? "Tap a card to zoom in · tap outside to close" : "Tap the card to see both · tap outside to close") : "Tap outside to close"}</span>
        </div>,
          document.body,
        )}
    </div>
  );
}
