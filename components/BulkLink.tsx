"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { bulkLinkAction } from "@/app/actions";
import { normalizeColors } from "@/lib/schema";
import { commanderQuery, identityOf, named, search, type ScryCard } from "@/lib/scryfall";
import { Pips } from "./Pips";
import type { SymbolId } from "@/lib/symbols";

export interface UnlinkedDeck {
  deck_id: string;
  name: string;
  colors: string;
  symbol: SymbolId;
  owner: string;
  /** Commander slots still to link, with what was typed. */
  slots: { slot: number; typed: string }[];
}

interface SlotState {
  status: "waiting" | "loading" | "done" | "error";
  candidates: ScryCard[];
  pick: number; // index into candidates, -1 = none
  query: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Best guesses first: cards whose colour identity matches the deck's colours. */
async function lookUp(typed: string, colors: string): Promise<ScryCard[]> {
  let found = await search(commanderQuery(typed), 8);
  if (found.length === 0) {
    const c = await named(typed, true).catch(() => null);
    found = c ? [c] : [];
  }
  const want = normalizeColors(colors);
  const score = (c: ScryCard) => (normalizeColors(identityOf([c])) === want ? 0 : 1);
  return [...found].sort((a, b) => score(a) - score(b));
}

/**
 * The queue's unlinked decks, each already looked up on Scryfall by its typed
 * commander name. Tick the ones that look right (or pick another result) and
 * link them all at once.
 */
export function BulkLink({ decks }: { decks: UnlinkedDeck[] }) {
  const router = useRouter();
  const key = (d: string, s: number) => `${d}#${s}`;
  const [state, setState] = useState<Record<string, SlotState>>(() =>
    Object.fromEntries(decks.flatMap((d) => d.slots.map((s) => [key(d.deck_id, s.slot), { status: "waiting", candidates: [], pick: -1, query: s.typed } as SlotState]))),
  );
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const patch = (k: string, p: Partial<SlotState>) => setState((s) => ({ ...s, [k]: { ...s[k], ...p } }));

  const runOne = async (d: UnlinkedDeck, slot: number, query: string) => {
    const k = key(d.deck_id, slot);
    patch(k, { status: "loading", query });
    try {
      const candidates = await lookUp(query, d.colors);
      patch(k, { status: "done", candidates, pick: candidates.length ? 0 : -1 });
      return candidates;
    } catch {
      patch(k, { status: "error" });
      return [];
    }
  };

  // Look everything up once, gently (Scryfall asks for ≤ 10 requests a second).
  useEffect(() => {
    let live = true;
    (async () => {
      for (const d of decks) {
        let allMatch = true;
        for (const s of d.slots) {
          if (!live) return;
          const found = await runOne(d, s.slot, s.typed);
          const fits = found.filter((c) => normalizeColors(identityOf([c])) === normalizeColors(d.colors));
          // Sure only when exactly one result fits the colours (two white Akromas need a human).
          if (d.slots.length === 1 ? fits.length !== 1 : !found[0]) allMatch = false;
          await sleep(150);
        }
        // Tick decks whose best guess fits their colours; leave the doubtful ones for a look.
        if (live && allMatch) setTicked((t) => ({ ...t, [d.deck_id]: t[d.deck_id] ?? true }));
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ready = decks.filter((d) => ticked[d.deck_id] && d.slots.every((s) => state[key(d.deck_id, s.slot)]?.pick >= 0));
  const linkAll = () =>
    start(async () => {
      const res = await bulkLinkAction(
        ready.map((d) => ({
          deck_id: d.deck_id,
          links: d.slots.map((s) => {
            const st = state[key(d.deck_id, s.slot)];
            const c = st.candidates[st.pick];
            return { slot: s.slot, scryfall_oracle_id: c.oracle_id, card_name: c.name, scryfall_id: c.id, image: c.imageNormal ?? "", identity: c.color_identity.join("") };
          }),
        })),
      );
      setMessage(
        `Linked ${res.linked} deck${res.linked === 1 ? "" : "s"}.` +
          (res.failed.length ? ` Couldn't link: ${res.failed.map((f) => `${decks.find((d) => d.deck_id === f.deck_id)?.name} (${f.error})`).join("; ")}` : ""),
      );
      setTicked({});
      router.refresh();
    });

  return (
    <div className="stack">
      <div className="row">
        {(pending || ready.length > 0) && (
          <button className="primary" type="button" disabled={pending} onClick={linkAll}>
            {pending ? "Linking…" : `Link ${ready.length} ticked deck${ready.length === 1 ? "" : "s"}`}
          </button>
        )}
        <span className="small muted">Ticked automatically when exactly one result fits the deck&apos;s colours. Click another picture to choose it instead.</span>
      </div>
      {message && <div className="notice">{message}</div>}
      <div className="bulk-list">
        {decks.map((d) => (
          <div key={d.deck_id} className={`card bulk-row${ticked[d.deck_id] ? " on" : ""}`}>
            <label className="bulk-head">
              <input type="checkbox" checked={!!ticked[d.deck_id]} onChange={(e) => setTicked((t) => ({ ...t, [d.deck_id]: e.target.checked }))} />
              <span>
                <Pips colors={d.colors} symbol={d.symbol} /> <strong>{d.name}</strong> <span className="small muted">· {d.owner}</span>
              </span>
              <Link href={`/decks/${d.deck_id}/edit?back=queue`} className="small" style={{ marginLeft: "auto" }}>
                Open editor
              </Link>
            </label>
            {d.slots.map((s) => {
              const st = state[key(d.deck_id, s.slot)];
              return (
                <div key={s.slot} className="bulk-slot">
                  <form
                    className="row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
                      if (q) runOne(d, s.slot, q);
                    }}
                  >
                    <input name="q" defaultValue={st.query} aria-label="Search Scryfall" style={{ flex: 1, minWidth: 120 }} />
                    <button type="submit" className="small">
                      Search
                    </button>
                  </form>
                  {st.status === "waiting" && <div className="small muted">Waiting to look up…</div>}
                  {st.status === "loading" && <div className="small muted">Looking up…</div>}
                  {st.status === "error" && <div className="small error">Scryfall didn&apos;t answer. Press Search to try again.</div>}
                  {st.status === "done" && st.candidates.length === 0 && <div className="small muted">No commander found. Try another name.</div>}
                  {st.candidates.length > 0 && (
                    <div className="bulk-cands">
                      {st.candidates.map((c, i) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`bulk-cand${i === st.pick ? " on" : ""}`}
                          title={c.name}
                          onClick={() => {
                            patch(key(d.deck_id, s.slot), { pick: i });
                            setTicked((t) => ({ ...t, [d.deck_id]: true }));
                          }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {c.image && <img src={c.image} alt="" loading="lazy" />}
                          <span className="small">{c.name}</span>
                          <Pips colors={identityOf([c])} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
