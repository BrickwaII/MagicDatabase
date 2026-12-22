"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { setCardArtAction } from "@/app/actions";
import type { CardInfo } from "@/lib/cardInfo";
import { ArtPicker } from "./DeckForm";

/**
 * Edit deck: pick the printing (art) each card in the list shows. Archidekt lists and
 * Moxfield exports with set codes fill these in; this is for changing one by hand.
 */
export function CardArtEditor({ deckId, names, prints: saved }: { deckId: string; names: string[]; prints: Record<string, string> }) {
  const [prints, setPrints] = useState(saved);
  const [info, setInfo] = useState<Record<string, CardInfo> | null>(null);
  const [failed, setFailed] = useState(false);
  const [opened, setOpened] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  // Card size in the grid (px wide), with − / + buttons.
  const [size, setSize] = useState(160);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const load = (want: string[], p: Record<string, string>) =>
    fetch("/api/cards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ names: want, prints: p }) })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { cards: Record<string, CardInfo> }) => j.cards);

  useEffect(() => {
    if (!opened || info) return;
    load(names, saved)
      .then(setInfo)
      .catch(() => {
        setFailed(true);
        setInfo({});
      });
  }, [opened, info, names, saved]);

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f ? names.filter((n) => n.toLowerCase().includes(f)) : names;
  }, [names, filter]);
  const picked = names.filter((n) => prints[n]).length;
  const card = picking ? info?.[picking] : undefined;

  const save = (name: string, print: string, image?: { image?: string; back?: string }) => {
    setError("");
    start(async () => {
      const res = await setCardArtAction(deckId, name, print);
      if (!res.ok) return setError(res.error);
      const next = { ...prints };
      if (print) next[name] = print;
      else delete next[name];
      setPrints(next);
      if (image) setInfo((old) => ({ ...old, [name]: { ...old![name], ...image } }));
      else load([name], {}).then((c) => c[name] && setInfo((old) => ({ ...old, [name]: c[name] })));
      setPicking(null);
    });
  };

  if (names.length === 0) return null;
  return (
    <section className="card stack" id="card-art">
      <div>
        <h2 style={{ margin: 0 }}>Card art</h2>
        <p className="small muted" style={{ margin: "4px 0 0" }}>
          Pick which printing each card shows in the decklist. Updating from Archidekt, or pasting a Moxfield export that has set codes, fills these in.
        </p>
      </div>
      <details onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && setOpened(true)}>
        <summary>
          Change a card&apos;s art <span className="small muted">· {picked} of {names.length} cards have a chosen printing</span>
        </summary>
        <div className="stack" style={{ marginTop: 10 }}>
          {failed && <p className="small muted">Couldn&apos;t reach Scryfall right now. Try again in a moment.</p>}
          {error && <p className="small error">{error}</p>}
          {picking && (
            <div className="cardart-picking">
              <div className="spread">
                <strong>{picking}</strong>
                {prints[picking] && (
                  <button type="button" className="link small" disabled={pending} onClick={() => save(picking, "")}>
                    Use the default art
                  </button>
                )}
              </div>
              {card?.oracle_id ? (
                <ArtPicker
                  oracleId={card.oracle_id}
                  current={card.image ?? ""}
                  frontOnly
                  onClose={() => setPicking(null)}
                  onPick={(a) => save(picking, a.card.id, { image: a.imageNormal, back: a.card.faces?.[1]?.imageNormal })}
                />
              ) : (
                <p className="small muted">Scryfall doesn&apos;t know this card, so there&apos;s no art to pick.</p>
              )}
            </div>
          )}
          <div className="row" style={{ alignItems: "center", gap: 8 }}>
            <input type="search" placeholder="Find a card…" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 320, flex: 1 }} />
            <div className="seg" role="group" aria-label="Card size">
              <button type="button" aria-label="Smaller cards" disabled={size <= 100} onClick={() => setSize((s) => s - 30)}>
                −
              </button>
              <button type="button" aria-label="Bigger cards" disabled={size >= 280} onClick={() => setSize((s) => s + 30)}>
                +
              </button>
            </div>
          </div>
          {!info && !failed && <p className="small muted">Loading cards…</p>}
          {info && (
            <div className="cardart-grid" style={{ ["--card-w" as string]: `${size}px` }}>
              {shown.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`cardart-choice${picking === n ? " on" : ""}${prints[n] ? " chosen" : ""}`}
                  onClick={() => {
                    setPicking(n);
                    document.getElementById("card-art")?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  title={n}
                >
                  {info[n]?.image ? <img src={info[n].image} alt={n} loading="lazy" /> : <span className="card-missing small">{n}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      </details>
    </section>
  );
}
