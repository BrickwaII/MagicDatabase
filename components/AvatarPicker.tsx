"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { setAvatarAction } from "@/app/actions";
import { Avatar, cropToString, DEFAULT_CROP, parseCrop, type Crop } from "./Avatar";
import { artChoices, commanderQuery, type ScryCard } from "@/lib/scryfall";
import { ArtPicker, CardSearch, printsOf } from "./DeckForm";

/** The profile picture, and (for its owner or an admin) a way to pick any commander and art for it. */
// Art crops are about 626×457.
const ART_ASPECT = 626 / 457;
const EDIT_SIZE = 220;

/** Drag the art to frame it in the circle; the slider zooms. */
function Framer({ src, crop, setCrop }: { src: string; crop: Crop; setCrop: (c: Crop) => void }) {
  const drag = useRef<{ px: number; py: number; start: Crop } | null>(null);
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    // How far the art can travel inside the circle, in pixels.
    const spareX = EDIT_SIZE * d.start.zoom * ART_ASPECT - EDIT_SIZE;
    const spareY = EDIT_SIZE * d.start.zoom - EDIT_SIZE;
    setCrop({
      ...d.start,
      x: spareX > 0 ? clamp(d.start.x - ((e.clientX - d.px) / spareX) * 100) : 50,
      y: spareY > 0 ? clamp(d.start.y - ((e.clientY - d.py) / spareY) * 100) : 50,
    });
  };
  return (
    <div className="framer">
      <div
        className="framer-stage"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { px: e.clientX, py: e.clientY, start: crop };
        }}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <Avatar src={src} crop={crop} size={EDIT_SIZE} />
      </div>
      <label className="row small" style={{ width: EDIT_SIZE }}>
        Zoom
        <input type="range" min={1} max={4} step={0.05} value={crop.zoom} onChange={(e) => setCrop({ ...crop, zoom: Number(e.target.value) })} style={{ flex: 1 }} />
      </label>
      <span className="small muted">Drag the picture to move it.</span>
    </div>
  );
}

export function AvatarPicker({ playerId, avatar, crop: savedCrop, fallback, canEdit }: { playerId: string; avatar: string; crop: string; fallback: string; canEdit: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<ScryCard | null>(null);
  // The art being framed before saving (a new pick, or the current picture to re-frame).
  const [framing, setFraming] = useState<{ src: string; crop: Crop } | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const save = (image: string, crop: Crop = DEFAULT_CROP) =>
    start(async () => {
      const res = await setAvatarAction(playerId, image, image ? cropToString(crop) : "");
      if (!res.ok) return setError(res.error);
      close();
      router.refresh();
    });
  const frame = (src: string) => setFraming({ src, crop: DEFAULT_CROP });
  const close = () => (setOpen(false), setCard(null), setFraming(null), setError(""));
  const shown = avatar || fallback;
  return (
    <div className="avatar-wrap">
      <Avatar src={shown} crop={avatar ? savedCrop : ""} />
      {canEdit && !open && (
        <span className="row small" style={{ gap: 8 }}>
          <button type="button" className="link small" onClick={() => setOpen(true)}>
            {avatar ? "Change" : "Pick a picture"}
          </button>
          {avatar && (
            <button type="button" className="link small" onClick={() => (setOpen(true), setFraming({ src: avatar, crop: parseCrop(savedCrop) }))}>
              Move
            </button>
          )}
        </span>
      )}
      {open && (
        <div className="card avatar-panel stack">
          {framing ? (
            <>
              <Framer src={framing.src} crop={framing.crop} setCrop={(crop) => setFraming({ ...framing, crop })} />
              <div className="row">
                <button type="button" className="primary" disabled={pending} onClick={() => save(framing.src, framing.crop)}>
                  Save picture
                </button>
                {card && (
                  <button type="button" className="link small" onClick={() => setFraming(null)}>
                    Back to the art choices
                  </button>
                )}
              </div>
            </>
          ) : !card ? (
            <CardSearch
              label="Any commander"
              buildQuery={commanderQuery}
              placeholder="Type a commander…"
              onPick={(c) =>
                // Only one art: nothing to choose, so save it straight away.
                printsOf(c.oracle_id)
                  .then((l) => {
                    const choices = artChoices(l);
                    return choices.length > 1 ? setCard(c) : frame(choices[0]?.imageNormal ?? c.imageNormal ?? "");
                  })
                  .catch(() => setCard(c))
              }
            />
          ) : (
            <ArtPicker oracleId={card.oracle_id} current="" onClose={() => setCard(null)} onPick={(a) => a.imageNormal && frame(a.imageNormal)} />
          )}
          {error && <div className="small error">{error}</div>}
          <div className="row">
            {pending && <span className="small muted">Saving…</span>}
            {avatar && (
              <button type="button" className="link small" onClick={() => save("")}>
                Remove picture
              </button>
            )}
            <button type="button" className="link small" onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
