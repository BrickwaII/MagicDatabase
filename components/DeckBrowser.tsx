"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CardInfo } from "@/lib/cardInfo";

type Entry = [name: string, qty: number];
type View = "list" | "grid" | "stacks";
type Group = "type" | "mv" | "none";
type Sort = "name" | "mv";
interface Prefs {
  view: View;
  group: Group;
  sort: Sort;
  cost: boolean;
  /** Card picture size, a step in SIZES. */
  size: number;
  spacing: "compact" | "spread";
}

/** Card widths (px) for grid and stacks, smallest to largest. */
const SIZES = [90, 115, 140, 170, 210];
/** A pile longer than this is split into side-by-side piles. */
const MAX_PILE = 16;

/** Split rows into n piles of near-equal length, keeping their order. */
function split<T>(rows: T[], n: number): T[][] {
  const k = Math.max(1, Math.min(n, rows.length));
  const out: T[][] = [];
  let at = 0;
  for (let i = 0; i < k; i++) {
    const len = Math.floor(rows.length / k) + (i < rows.length % k ? 1 : 0);
    out.push(rows.slice(at, (at += len)));
  }
  return out;
}

const TYPES = ["Creature", "Planeswalker", "Battle", "Artifact", "Enchantment", "Instant", "Sorcery", "Land", "Other"];
const PLURAL: Record<string, string> = { Sorcery: "Sorceries", Other: "Other" };
const DEFAULT: Prefs = { view: "list", group: "type", sort: "mv", cost: true, size: 2, spacing: "compact" };
const PREFS_KEY = "deckBrowser";

/** Scryfall's file for a symbol: {R/W/P} → RWP, {2/W} → 2W, {½} → HALF. */
function symbolUrl(sym: string) {
  const name = sym === "½" ? "HALF" : sym === "∞" ? "INFINITY" : sym.replaceAll("/", "").toUpperCase();
  return `https://svgs.scryfall.io/card-symbols/${encodeURIComponent(name)}.svg`;
}

/** "{2}{W}{U/B}" as Scryfall's mana symbols. */
function Cost({ cost }: { cost: string }) {
  if (!cost) return null;
  return (
    <span className="mana-cost">
      {cost.split(" // ").map((part, i) => (
        <span key={i}>
          {i > 0 && <span className="muted"> // </span>}
          {[...part.matchAll(/\{([^}]+)\}/g)].map((m, j) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={j} src={symbolUrl(m[1])} alt={`{${m[1]}}`} />
          ))}
        </span>
      ))}
    </span>
  );
}

/** A card's picture: sideways cards (battles, rooms, split cards) turned to read; double-faced cards can show their back. */
function CardPic({ name, card, back = false, turn = true }: { name: string; card?: CardInfo; back?: boolean; turn?: boolean }) {
  const src = back && card?.back ? card.back : card?.image;
  if (!src) return <div className="card-missing small">{name}</div>;
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src={src} alt={name} loading="lazy" />;
  return turn && card?.sideways && !back ? <div className="sideways">{img}</div> : img;
}

/**
 * A card full size over the page: both faces side by side for double-faced cards, sideways cards
 * (battles, rooms, split cards) turned to read. Tap anywhere (or Esc) to close.
 */
function CardZoom({ name, card, onClose }: { name: string; card?: CardInfo; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (!card?.image) return null;
  return createPortal(
    <div className="card-peek-overlay" role="dialog" aria-label={name} onClick={onClose}>
      <div className={`card-peek-cards card-zoom${card.back ? " pair" : ""}${card.sideways ? " turned" : ""}`}>
        <CardPic name={name} card={card} />
        {card.back && <CardPic name={name} card={card} back />}
      </div>
      <span className="card-peek-hint small">Tap anywhere to close</span>
    </div>,
    document.body,
  );
}

/** Turn a double-faced card over. */
function FlipButton({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="flip-btn"
      title={on ? "Show the front" : "Show the back"}
      aria-label={on ? "Show the front" : "Show the back"}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      ⟲
    </button>
  );
}

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      <span className="seg-label small muted">{label}</span>
      {options.map(([v, text]) => (
        <button key={v} type="button" className={v === value ? "on" : ""} aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/**
 * A decklist to browse, like Moxfield/Archidekt: the deck or the
 * considering list, grouped by card type (or mana value), as a list, a grid
 * of cards or stacks, sorted by name or mana value. Card details come from
 * Scryfall the first time the list is opened.
 */
export function DeckBrowser({
  main: listed,
  considering,
  commanders = [],
  companion = "",
  prints,
}: {
  main: Entry[];
  considering: Entry[];
  /** Shown first, as their own groups (they're not in the saved list). */
  commanders?: string[];
  companion?: string;
  /** The deck's chosen printing (art) of each card: name → Scryfall id or "set/number". */
  prints?: Record<string, string>;
}) {
  const open = true;
  const front = (n: string) => n.split(" // ")[0].toLowerCase();
  const special = new Set([...commanders, companion].filter(Boolean).map(front));
  const main = useMemo<Entry[]>(() => listed.filter(([n]) => !special.has(front(n))), [listed, commanders, companion]); // eslint-disable-line react-hooks/exhaustive-deps
  const [board, setBoard] = useState<"main" | "considering">("main");
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT);
  const [info, setInfo] = useState<Record<string, CardInfo> | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [flipped, setFlipped] = useState<Set<string>>(new Set());
  const [zoom, setZoom] = useState<string | null>(null);
  const flip = (n: string) =>
    setFlipped((old) => {
      const next = new Set(old);
      if (!next.delete(n)) next.add(n);
      return next;
    });
  // How many card columns fit, for splitting long piles evenly.
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null");
      if (saved) setPrefs({ ...DEFAULT, ...saved });
    } catch {}
  }, []);
  const set = (p: Partial<Prefs>) =>
    setPrefs((old) => {
      const next = { ...old, ...p };
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      return next;
    });

  useEffect(() => {
    if (!open || info) return;
    fetch("/api/cards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ names: [...commanders, ...(companion ? [companion] : []), ...[...main, ...considering].map((e) => e[0])], prints: prints ?? {} }) })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { cards: Record<string, CardInfo> }) => setInfo(j.cards))
      .catch(() => {
        setFailed(true);
        setInfo({});
      });
  }, [open, info, main, considering]);

  const entries = board === "main" ? main : considering;
  const groups = useMemo(() => {
    const of = (n: string) => info?.[n];
    const rows = entries.map(([name, qty]) => ({ name, qty, card: of(name) }));
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
    rows.sort(prefs.sort === "mv" ? (a, b) => (a.card?.mv ?? 99) - (b.card?.mv ?? 99) || byName(a, b) : byName);
    const key = (r: (typeof rows)[number]) =>
      prefs.group === "none" ? "Cards" : prefs.group === "mv" ? (r.card?.type === "Land" ? "Lands" : `${Math.min(r.card?.mv ?? 0, 7)}${(r.card?.mv ?? 0) >= 7 ? "+" : ""}`) : (r.card?.type ?? "Other");
    const map = new Map<string, typeof rows>();
    for (const r of rows) map.set(key(r), [...(map.get(key(r)) ?? []), r]);
    const order = prefs.group === "type" ? TYPES : prefs.group === "mv" ? ["0", "1", "2", "3", "4", "5", "6", "7+", "Lands"] : ["Cards"];
    const out = order.filter((g) => map.has(g)).map((g) => ({ title: g, rows: map.get(g)!, count: map.get(g)!.reduce((n, r) => n + r.qty, 0) }));
    if (board !== "main") return out;
    // The commander(s), then any companion, head the deck.
    const top = [
      ...(commanders.length ? [{ title: commanders.length > 1 ? "Commanders" : "Commander", rows: commanders.map((name) => ({ name, qty: 1, card: of(name) })), count: 0 }] : []),
      ...(companion ? [{ title: "Companion", rows: [{ name: companion, qty: 1, card: of(companion) }], count: 0 }] : []),
    ];
    return [...top, ...out];
  }, [entries, info, prefs.sort, prefs.group, board, commanders, companion]);

  const heading = (g: { title: string; count: number }) =>
    !g.count
      ? g.title
      : prefs.group === "type" ? `${PLURAL[g.title] ?? g.title + "s"} (${g.count})` : prefs.group === "mv" && g.title !== "Lands" ? `Mana value ${g.title} (${g.count})` : `${g.title} (${g.count})`;
  // The preview shows the card pointed at, or the commander until then.
  const previewName = hover ?? commanders[0] ?? null;
  const previewCard = previewName ? info?.[previewName] : undefined;

  return (
    <div
      ref={box}
      className={`deck-browser space-${prefs.spacing}`}
      style={{ ["--cw" as string]: `${SIZES[prefs.size]}px` } as React.CSSProperties}
    >
      <div className="browser-bar">
        <Seg
          label="Show"
          value={board}
          onChange={setBoard}
          options={[
            ["main", "Deck"],
            ...(considering.length ? ([["considering", "Considering"]] as [typeof board, string][]) : []),
          ]}
        />
        <Seg label="View" value={prefs.view} onChange={(view) => set({ view })} options={[["list", "List"], ["grid", "Grid"], ["stacks", "Stacks"]]} />
        <Seg label="Group" value={prefs.group} onChange={(group) => set({ group })} options={[["type", "Type"], ["mv", "Mana value"], ["none", "None"]]} />
        <Seg label="Sort" value={prefs.sort} onChange={(sort) => set({ sort })} options={[["name", "Name"], ["mv", "Mana value"]]} />
        {prefs.view === "list" ? (
          <label className="small check">
            <input type="checkbox" checked={prefs.cost} onChange={(e) => set({ cost: e.target.checked })} /> Mana cost
          </label>
        ) : (
          <>
            <Seg
              label="Spacing"
              value={prefs.spacing}
              onChange={(spacing) => set({ spacing })}
              options={[["compact", "Compact"], ["spread", "Spread out"]]}
            />
            <div className="seg" role="group" aria-label="Card size">
              <span className="seg-label small muted">Size</span>
              <button type="button" aria-label="Smaller cards" disabled={prefs.size <= 0} onClick={() => set({ size: prefs.size - 1 })}>
                −
              </button>
              <button type="button" aria-label="Bigger cards" disabled={prefs.size >= SIZES.length - 1} onClick={() => set({ size: prefs.size + 1 })}>
                +
              </button>
            </div>
          </>
        )}
      </div>
      {!info ? (
        <p className="small muted">Loading cards…</p>
      ) : (
        <>
          {failed && <p className="small muted">Couldn&apos;t reach Scryfall, so cards aren&apos;t grouped or pictured right now.</p>}
          {prefs.view === "list" && (
            <div className="browser-list">
              <div className="list-groups small">
                {groups.map((g) => (
                  <section key={g.title} className={`list-group${g.rows.length > 20 ? " long" : ""}`}>
                    <h4>{heading(g)}</h4>
                    <ul>
                      {g.rows.map((r) => (
                        <li key={r.name} onMouseEnter={() => setHover(r.name)} onClick={() => setZoom(r.name)}>
                          <span className="muted qty">{r.qty}</span>
                          <span className="nm">{r.name}</span>
                          {prefs.cost && r.card && <Cost cost={r.card.cost} />}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
              <div className="list-preview" aria-hidden>
                {previewCard?.image ? (
                  <>
                    <CardPic name={previewName!} card={previewCard} />
                    {previewCard.back && <CardPic name={previewName!} card={previewCard} back />}
                  </>
                ) : (
                  <div className="preview-empty small muted">Point at a card to see it</div>
                )}
              </div>
            </div>
          )}
          {prefs.view === "grid" &&
            groups.map((g) => (
              <section key={g.title} className="grid-group">
                <h4>{heading(g)}</h4>
                <div className="card-grid">
                  {g.rows.map((r) => (
                    <figure key={r.name} title={r.name} onClick={() => setZoom(r.name)}>
                      <CardPic name={r.name} card={r.card} back={flipped.has(r.name)} turn={false} />
                      {r.qty > 1 && <span className="qty-badge">×{r.qty}</span>}
                      {r.card?.back && <FlipButton on={flipped.has(r.name)} onClick={() => flip(r.name)} />}
                    </figure>
                  ))}
                </div>
              </section>
            ))}
          {prefs.view === "stacks" && (
            <div className="stacks">
              {groups.map((g) => {
                // Long piles wrap into several; with no grouping, the cards fill the columns that fit evenly.
                const fit = Math.max(1, Math.floor((width + 14) / (SIZES[prefs.size] + 14)) - (groups.length > 1 ? 1 : 0));
                const piles = prefs.group === "none" && g.title === "Cards" ? split(g.rows, fit) : split(g.rows, Math.ceil(g.rows.length / MAX_PILE));
                return (
                  <section key={g.title} className="stack-col">
                    <h4>{heading(g)}</h4>
                    <div className="piles">
                      {piles.map((pile, i) => (
                        <div key={i} className="pile">
                          {pile.map((r) => (
                            <figure key={r.name} title={r.name} tabIndex={0} onClick={() => setZoom(r.name)} onKeyDown={(e) => e.key === "Enter" && setZoom(r.name)}>
                              <CardPic name={r.name} card={r.card} back={flipped.has(r.name)} turn={false} />
                              {r.qty > 1 && <span className="qty-badge">×{r.qty}</span>}
                              {r.card?.back && <FlipButton on={flipped.has(r.name)} onClick={() => flip(r.name)} />}
                            </figure>
                          ))}
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
      {zoom && <CardZoom name={zoom} card={info?.[zoom]} onClose={() => setZoom(null)} />}
    </div>
  );
}
