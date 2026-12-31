"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { colorRank } from "@/lib/colors";
import { cardImage } from "@/lib/cardImage";
import type { Deck } from "@/lib/schema";
import { Pips } from "./Pips";
import { deckSymbol } from "@/lib/symbols";

interface Props {
  value: string;
  onChange: (deckId: string) => void;
  decks: Deck[];
  /** The seat's player: their decks come first. */
  ownerId: string;
  playerName: (id: string) => string;
  /** deck_id → "Commander + Partner", so typing a card name finds the deck too. */
  commanders: Record<string, string>;
  /** deck_id → its commander's card image, shown as a thumbnail. */
  images?: Record<string, string>;
  disabled?: boolean;
  label: string;
  /** Shown as the last option when set: "+ New deck for Adam". */
  onNewDeck?: (typedName: string) => void;
}

interface Option {
  deck: Deck;
  own: boolean;
  haystack: string;
}

const byName = (a: Deck, b: Deck) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || colorRank(a.colors) - colorRank(b.colors);

/**
 * Type-to-search deck chooser. The seat player's own decks are listed first;
 * borrowed decks follow, sorted by owner and shown as "Owner — Deck".
 */
export function DeckPicker({ value, onChange, decks, ownerId, playerName, commanders, images = {}, disabled, label, onNewDeck }: Props) {
  const thumb = (id: string) =>
    images[id] ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img className="picker-thumb" src={cardImage(images[id], "art_crop")} alt="" loading="lazy" />
    ) : (
      <span className="picker-thumb empty" />
    );
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const options = useMemo<Option[]>(() => {
    const mk = (d: Deck): Option => ({
      deck: d,
      own: d.owner_player_id === ownerId,
      // Leading space so " word" finds the start of any word in the name, owner or commanders.
      haystack: ` ${d.name} ${d.short_name ?? ""} ${playerName(d.owner_player_id)} ${commanders[d.deck_id] ?? ""}`.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " "),
    });
    const own = decks.filter((d) => d.owner_player_id === ownerId).sort(byName).map(mk);
    const others = decks
      .filter((d) => d.owner_player_id !== ownerId)
      .sort((a, b) => playerName(a.owner_player_id).localeCompare(playerName(b.owner_player_id)) || byName(a, b))
      .map(mk);
    return [...own, ...others];
  }, [decks, ownerId, playerName, commanders]);

  const shown = useMemo(() => {
    // Every typed word must start a word somewhere: "to" finds Toph and Tony, not Bestower.
    const words = query.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter(Boolean);
    return words.length ? options.filter((o) => words.every((w) => o.haystack.includes(` ${w}`))) : options;
  }, [options, query]);

  const total = shown.length + (onNewDeck ? 1 : 0);
  useEffect(() => setActive(0), [query, open]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const selected = decks.find((d) => d.deck_id === value);
  const choose = (i: number) => {
    if (i < shown.length) onChange(shown[i].deck.deck_id);
    else onNewDeck?.(query.trim());
    setOpen(false);
    setQuery("");
  };

  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive((a) => Math.min(a + 1, total - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (total > 0) choose(active);
    } else if (e.key === "Escape") {
      setOpen(false);
      setQuery("");
    }
  };

  let lastGroup = "";
  return (
    <div className="picker deck" ref={box}>
      {!open && selected ? (
        <button
          type="button"
          className="picker-value"
          disabled={disabled}
          aria-label={`${label}: ${selected.name}. Change`}
          onClick={() => {
            setOpen(true);
            setTimeout(() => input.current?.focus(), 0);
          }}
        >
          {thumb(selected.deck_id)}
          <Pips colors={selected.colors} symbol={deckSymbol(selected)} /> <strong>{selected.name}</strong>
          {selected.owner_player_id !== ownerId && <span className="muted"> · {playerName(selected.owner_player_id)}&apos;s</span>}
        </button>
      ) : (
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-label={label}
          placeholder={disabled ? "—" : "Type a deck…"}
          value={query}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={key}
          autoComplete="off"
        />
      )}
      {open && !disabled && (
        <ul className="picker-list" role="listbox" ref={list}>
          {shown.map((o, i) => {
            const group = o.own ? `${playerName(ownerId)}'s decks` : "Borrowed";
            const header = group !== lastGroup ? <li className="picker-group">{group}</li> : null;
            lastGroup = group;
            return (
              <FragmentWithHeader key={o.deck.deck_id} header={header}>
                <li
                  data-i={i}
                  role="option"
                  aria-selected={i === active}
                  className={`picker-item${i === active ? " active" : ""}`}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(i);
                  }}
                >
                  {thumb(o.deck.deck_id)}
                  {!o.own && <span className="owner">{playerName(o.deck.owner_player_id)} —</span>}
                  <span className="name">{o.deck.name}</span>
                  <Pips colors={o.deck.colors} symbol={deckSymbol(o.deck)} />
                </li>
              </FragmentWithHeader>
            );
          })}
          {shown.length === 0 && <li className="picker-empty muted small">No deck matches &ldquo;{query}&rdquo;</li>}
          {onNewDeck && (
            <li
              data-i={shown.length}
              role="option"
              aria-selected={active === shown.length}
              className={`picker-item new${active === shown.length ? " active" : ""}`}
              onMouseEnter={() => setActive(shown.length)}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(shown.length);
              }}
            >
              + New deck (yours or borrowed)
              {query.trim() && <>: &ldquo;{query.trim()}&rdquo;</>}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function FragmentWithHeader({ header, children }: { header: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      {header}
      {children}
    </>
  );
}
