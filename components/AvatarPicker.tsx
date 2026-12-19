"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setAvatarAction } from "@/app/actions";
import { cardImage } from "@/lib/cardImage";
import { commanderQuery, type ScryCard } from "@/lib/scryfall";
import { ArtPicker, CardSearch, printsOf } from "./DeckForm";

/** The profile picture, and (for its owner or an admin) a way to pick any commander and art for it. */
export function AvatarPicker({ playerId, avatar, fallback, canEdit }: { playerId: string; avatar: string; fallback: string; canEdit: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<ScryCard | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const save = (image: string) =>
    start(async () => {
      const res = await setAvatarAction(playerId, image);
      if (!res.ok) return setError(res.error);
      setOpen(false);
      setCard(null);
      router.refresh();
    });
  const shown = avatar || fallback;
  return (
    <div className="avatar-wrap">
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="avatar" src={cardImage(shown, "art_crop")} alt="" />
      ) : (
        <div className="avatar empty" />
      )}
      {canEdit && !open && (
        <button type="button" className="link small" onClick={() => setOpen(true)}>
          {avatar ? "Change picture" : "Pick a picture"}
        </button>
      )}
      {open && (
        <div className="card avatar-panel stack">
          {!card ? (
            <CardSearch
              label="Any commander"
              buildQuery={commanderQuery}
              placeholder="Type a commander…"
              onPick={(c) =>
                // Only one art: nothing to choose, so save it straight away.
                printsOf(c.oracle_id)
                  .then((l) => (l.length > 1 ? setCard(c) : save(l[0]?.imageNormal ?? c.imageNormal ?? "")))
                  .catch(() => setCard(c))
              }
            />
          ) : (
            <ArtPicker oracleId={card.oracle_id} current="" onClose={() => setCard(null)} onPick={(c) => c.imageNormal && save(c.imageNormal)} />
          )}
          {error && <div className="small error">{error}</div>}
          <div className="row">
            {pending && <span className="small muted">Saving…</span>}
            {avatar && (
              <button type="button" className="link small" onClick={() => save("")}>
                Remove picture
              </button>
            )}
            <button type="button" className="link small" onClick={() => (setOpen(false), setCard(null))}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
