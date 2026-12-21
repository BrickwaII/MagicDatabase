"use client";

import { useEffect, useMemo, useState } from "react";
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
}

const TYPES = ["Creature", "Planeswalker", "Battle", "Artifact", "Enchantment", "Instant", "Sorcery", "Land", "Other"];
const PLURAL: Record<string, string> = { Sorcery: "Sorceries", Other: "Other" };
const DEFAULT: Prefs = { view: "list", group: "type", sort: "name", cost: true };
const PREFS_KEY = "deckBrowser";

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
            <img key={j} src={`https://svgs.scryfall.io/card-symbols/${m[1].replace("/", "")}.svg`} alt={`{${m[1]}}`} />
          ))}
        </span>
      ))}
    </span>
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
}: {
  main: Entry[];
  considering: Entry[];
  /** Shown first, as their own groups (they're not in the saved list). */
  commanders?: string[];
  companion?: string;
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
    fetch("/api/cards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ names: [...commanders, ...(companion ? [companion] : []), ...[...main, ...considering].map((e) => e[0])] }) })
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
  const preview = hover ? info?.[hover]?.image : undefined;

  return (
    <div className="deck-browser">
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
        <label className="small check">
          <input type="checkbox" checked={prefs.cost} onChange={(e) => set({ cost: e.target.checked })} /> Mana cost
        </label>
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
                  <section key={g.title} className="list-group">
                    <h4>{heading(g)}</h4>
                    <ul>
                      {g.rows.map((r) => (
                        <li key={r.name} onMouseEnter={() => setHover(r.name)}>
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
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {preview ? <img src={preview} alt="" /> : <div className="preview-empty small muted">Point at a card to see it</div>}
              </div>
            </div>
          )}
          {prefs.view === "grid" &&
            groups.map((g) => (
              <section key={g.title} className="grid-group">
                <h4>{heading(g)}</h4>
                <div className="card-grid">
                  {g.rows.map((r) => (
                    <figure key={r.name} title={r.name}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {r.card?.image ? <img src={r.card.image} alt={r.name} loading="lazy" /> : <div className="card-missing small">{r.name}</div>}
                      {r.qty > 1 && <span className="qty-badge">×{r.qty}</span>}
                      {prefs.cost && r.card && r.card.type !== "Land" && <span className="mv-badge">{r.card.mv}</span>}
                    </figure>
                  ))}
                </div>
              </section>
            ))}
          {prefs.view === "stacks" && (
            <div className="stacks">
              {groups.map((g) => (
                <section key={g.title} className="stack-col">
                  <h4>{heading(g)}</h4>
                  <div className="pile">
                    {g.rows.map((r) => (
                      <figure key={r.name} title={r.name} tabIndex={0}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {r.card?.image ? <img src={r.card.image} alt={r.name} loading="lazy" /> : <div className="card-missing small">{r.name}</div>}
                        {r.qty > 1 && <span className="qty-badge">×{r.qty}</span>}
                        {prefs.cost && r.card && r.card.type !== "Land" && <span className="mv-badge">{r.card.mv}</span>}
                      </figure>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
