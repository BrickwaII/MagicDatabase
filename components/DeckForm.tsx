"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteDeckAction, previewDeckLinkAction, saveDeck } from "@/app/actions";
import { BRACKETS, COLOR_ORDER, SHORT_NAME_MAX, type DeckCommander, type Player } from "@/lib/schema";
import {
  byOracleId,
  canPair,
  commanderQuery,
  companionQuery,
  identityOf,
  named,
  pairKinds,
  artChoices,
  partnerQuery,
  prints,
  type ArtChoice,
  search,
  type ScryCard,
} from "@/lib/scryfall";
import { cardImage } from "@/lib/cardImage";
import { colorLabel } from "@/lib/colors";
import { Pips } from "./Pips";
import { SymbolPicker } from "./SymbolPicker";
import { commanderFaction } from "@/lib/commanderFaction";

/** A commander slot is either a real Scryfall card or a typed, unresolved name. */
interface Slot {
  oracle_id: string;
  name: string;
  typed: string;
  /** Chosen printing and its image. */
  scryfall_id: string;
  image: string;
  card?: ScryCard;
}
const emptySlot: Slot = { oracle_id: "", name: "", typed: "", scryfall_id: "", image: "" };

function slotFrom(c?: DeckCommander): Slot {
  return c ? { oracle_id: c.scryfall_oracle_id, name: c.card_name, typed: c.typed_name, scryfall_id: c.scryfall_id, image: c.image } : emptySlot;
}

const fromCard = (c: ScryCard, typed: string): Slot => ({
  oracle_id: c.oracle_id,
  name: c.name,
  typed,
  scryfall_id: c.id,
  image: c.imageNormal ?? "",
  card: c,
});

// Printings per card, fetched once per page visit (the art picker and the
// "is there more than one art?" check share it).
const printCache = new Map<string, Promise<ScryCard[]>>();
export function printsOf(oracleId: string) {
  let p = printCache.get(oracleId);
  if (!p) {
    p = prints(oracleId);
    p.catch(() => printCache.delete(oracleId));
    printCache.set(oracleId, p);
  }
  return p;
}

/** Every printing's art for one card; picking one sets the deck's picture. */
export function ArtPicker({
  oracleId,
  current,
  onPick,
  onClose,
  frontOnly = false,
}: {
  oracleId: string;
  current: string;
  onPick: (c: ArtChoice) => void;
  onClose: () => void;
  /** One choice per printing (its front face), for picking a printing rather than a picture. */
  frontOnly?: boolean;
}) {
  const [list, setList] = useState<ArtChoice[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    printsOf(oracleId)
      .then((l) => setList(artChoices(l).filter((a) => !frontOnly || !a.face || a.face === a.card.faces?.[0]?.name)))
      .catch(() => setError("Scryfall didn't respond. Try again in a moment."));
  }, [oracleId, frontOnly]);
  return (
    <div className="art-picker">
      <div className="spread">
        <strong className="small">Pick the art{list ? ` · ${list.length} choice${list.length === 1 ? "" : "s"}` : ""}</strong>
        <button type="button" className="link small" onClick={onClose}>
          Close
        </button>
      </div>
      {error && <div className="small error">{error}</div>}
      {!list && !error && <div className="small muted">Loading printings…</div>}
      {list && (
        <div className="art-grid">
          {list.map((a) => (
            <button
              key={`${a.card.id}${a.face}`}
              type="button"
              className={`art-choice${a.imageNormal && cardImage(a.imageNormal, "normal").split("?")[0] === cardImage(current, "normal").split("?")[0] ? " on" : ""}`}
              onClick={() => onPick(a)}
              title={`${a.face ? `${a.face} · ` : ""}${a.card.set_name ?? ""} ${a.card.released_at?.slice(0, 4) ?? ""}`}
            >
              {a.image && <img src={a.image} alt="" loading="lazy" />}
              <span className="small">
                {a.face && !frontOnly && <strong>{a.face}</strong>} {a.card.set_name} <span className="muted">{a.card.released_at?.slice(0, 4)}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
const hasSlot = (s: Slot) => !!(s.oracle_id || s.typed.trim());

export function CardSearch({
  label,
  buildQuery,
  filter,
  onPick,
  placeholder,
  initialText = "",
}: {
  label: string;
  buildQuery: (text: string) => string | null;
  filter?: (c: ScryCard) => boolean;
  onPick: (c: ScryCard) => void;
  placeholder?: string;
  /** Starts the search with this text (the name typed earlier), so results show right away. */
  initialText?: string;
}) {
  const [text, setText] = useState(initialText);
  const [results, setResults] = useState<ScryCard[]>([]);
  const [status, setStatus] = useState("");
  const seq = useRef(0);
  // Callers pass inline functions; read them through refs so only typing triggers a search.
  const queryRef = useRef(buildQuery);
  const filterRef = useRef(filter);
  queryRef.current = buildQuery;
  filterRef.current = filter;

  useEffect(() => {
    const q = text.trim().length >= 2 ? queryRef.current(text) : null;
    if (!q) {
      setResults([]);
      setStatus("");
      return;
    }
    const n = ++seq.current;
    setStatus("Searching…");
    const t = setTimeout(async () => {
      try {
        const f = filterRef.current;
        const found = (await search(q, 30)).filter((c) => !f || f(c));
        if (n !== seq.current) return;
        setResults(found.slice(0, 12));
        setStatus(found.length ? "" : "No legal matches on Scryfall.");
      } catch {
        if (n === seq.current) setStatus("Scryfall didn't respond. You can type the name instead.");
      }
    }, 350);
    return () => clearTimeout(t);
  }, [text]);

  return (
    <div>
      <label>
        <span className="lbl">{label}</span>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder ?? "Search Scryfall…"} style={{ width: "100%" }} />
      </label>
      {status && <div className="small muted">{status}</div>}
      {results.length > 0 && (
        <ul className="results">
          {results.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(c);
                  setText("");
                  setResults([]);
                }}
              >
                {c.image && <img src={c.image} alt="" />}
                <span>
                  <strong>{c.name}</strong>
                  <br />
                  <span className="small muted">
                    <Pips colors={identityOf([c])} /> {c.type_line}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SlotEditor({
  title,
  slot,
  setSlot,
  buildQuery,
  filter,
  allowTyped = true,
}: {
  title: string;
  slot: Slot;
  setSlot: (s: Slot) => void;
  buildQuery: (text: string) => string | null;
  filter?: (c: ScryCard) => boolean;
  allowTyped?: boolean;
}) {
  // Unlinked slots open on a Scryfall search for the name typed earlier, so linking is one click.
  const [typing, setTyping] = useState(false);
  const [picking, setPicking] = useState(false);
  const [artCount, setArtCount] = useState(0);
  useEffect(() => {
    if (!slot.oracle_id) return;
    let live = true;
    printsOf(slot.oracle_id)
      .then((l) => live && setArtCount(artChoices(l).length))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [slot.oracle_id]);
  if (slot.oracle_id) {
    const img = slot.image || slot.card?.imageNormal;
    return (
      <div className="card linked-slot" style={{ padding: 10 }}>
        <div className="linked-card">
          {img ? <img src={cardImage(img, "normal")} alt={slot.name} className="card-img" /> : <div className="card-img placeholder">No image</div>}
          <div className="stack" style={{ flex: 1, minWidth: 0 }}>
            <span>
              <span className="small muted">{title}: </span>
              <strong>{slot.name}</strong> {slot.card && <Pips colors={identityOf([slot.card])} />}
              {slot.typed && slot.typed !== slot.name && <span className="small muted"> (entered as “{slot.typed}”)</span>}
            </span>
            <div className="row">
              {artCount > 1 && (
                <button type="button" onClick={() => setPicking((p) => !p)}>
                  {picking ? "Hide art choices" : `Change art (${artCount} choices)`}
                </button>
              )}
              <button type="button" className="link" onClick={() => setSlot(emptySlot)}>
                Different card
              </button>
            </div>
          </div>
        </div>
        {picking && (
          <ArtPicker
            oracleId={slot.oracle_id}
            current={slot.image}
            onClose={() => setPicking(false)}
            onPick={(a) => {
              setSlot({ ...slot, scryfall_id: a.card.id, image: a.imageNormal ?? slot.image });
              setPicking(false);
            }}
          />
        )}
      </div>
    );
  }
  return (
    <div className="stack">
      {!typing ? (
        <CardSearch
          label={slot.typed ? `${title}: searching for “${slot.typed}”` : title}
          initialText={slot.typed}
          buildQuery={buildQuery}
          filter={filter}
          onPick={(c) => setSlot(fromCard(c, slot.typed))}
        />
      ) : (
        <label>
          <span className="lbl">{title} (typed, linked later)</span>
          <input value={slot.typed} onChange={(e) => setSlot({ ...slot, typed: e.target.value })} placeholder="Name as you know it" style={{ width: "100%" }} />
        </label>
      )}
      {allowTyped && (
        <button type="button" className="link small" onClick={() => setTyping(!typing)} style={{ alignSelf: "start" }}>
          {typing ? "Search Scryfall instead" : slot.typed ? "Not on Scryfall? Keep the typed name and pick colors" : "Can't find it? Type a name and pick colors"}
        </button>
      )}
    </div>
  );
}

interface Props {
  players: Player[];
  meId: string;
  admin: boolean;
  deckId?: string;
  /** Where to go after saving (the queue, when linking from there). */
  backTo?: string;
  /** New deck: whose it is to start with. */
  defaultOwner?: string;
  initial?: {
    owner_player_id: string;
    name: string;
    colors: string;
    bracket: string;
    notes: string;
    active: boolean;
    list_url?: string;
    precon?: boolean;
    symbol?: string;
    short_name?: string;
    commanders: DeckCommander[];
  };
}

export function DeckForm({ players, meId, admin, deckId, backTo = "/decks", initial, defaultOwner }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [owner, setOwner] = useState(initial?.owner_player_id ?? defaultOwner ?? meId);
  const [name, setName] = useState(initial?.name ?? "");
  const [bracket, setBracket] = useState(initial?.bracket ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [listUrl, setListUrl] = useState(initial?.list_url ?? "");
  const [brandNew, setBrandNew] = useState(false);
  const [linkText, setLinkText] = useState("");
  const [linkNote, setLinkNote] = useState("");
  const [precon, setPrecon] = useState(!!initial?.precon);
  const [symbol, setSymbol] = useState(initial?.symbol ?? "");
  const [shortName, setShortName] = useState(initial?.short_name ?? "");
  const [active, setActive] = useState(initial?.active ?? true);
  const [manualColors, setManualColors] = useState(initial?.colors ?? "");
  const cmds = initial?.commanders ?? [];
  const [first, setFirst] = useState<Slot>(slotFrom(cmds.find((c) => c.role === "commander")));
  const [second, setSecond] = useState<Slot>(slotFrom(cmds.find((c) => c.role === "partner")));
  const [companion, setCompanion] = useState<Slot>(slotFrom(cmds.find((c) => c.role === "companion")));
  const [showSecond, setShowSecond] = useState(hasSlot(second));
  const [showCompanion, setShowCompanion] = useState(hasSlot(companion));

  // Existing decks only store the oracle id; fetch full cards for pairing rules and colors.
  useEffect(() => {
    for (const [slot, set] of [
      [first, setFirst],
      [second, setSecond],
      [companion, setCompanion],
    ] as const) {
      if (slot.oracle_id && !slot.card) {
        byOracleId(slot.oracle_id)
          .then((card) => card && set((s) => (s.oracle_id === card.oracle_id ? { ...s, card } : s)))
          .catch(() => {});
      }
    }
  }, []);

  const firstCard = first.card;
  const mainSlots = [first, ...(showSecond ? [second] : [])].filter(hasSlot);
  const resolved = mainSlots.length > 0 && mainSlots.every((s) => s.oracle_id);
  const resolvedCards = mainSlots.map((s) => s.card).filter((c): c is ScryCard => !!c);
  const derivedColors = resolved && resolvedCards.length === mainSlots.length ? identityOf(resolvedCards) : "";
  const colors = derivedColors || manualColors;

  const partnerQ = (text: string) => (firstCard ? partnerQuery(firstCard, text) : null);
  const partnerFilter = (c: ScryCard) => !!firstCard && canPair(firstCard, c);
  const firstCanPair = !first.oracle_id || !firstCard || partnerQuery(firstCard, "") !== null;

  /** Put the second commander first (listed and pictured first). A two-part name like "Cecily/Othelm" flips too. */
  function swapCommanders() {
    const word = (x: Slot) => (x.name || x.typed).split(/[ ,]/)[0].toLowerCase();
    const m = name.match(/^(.+?)(\s*(?:\/|\+|&| and )\s*)(.+)$/i);
    if (m && word(first) && m[1].toLowerCase().startsWith(word(first)) && m[3].toLowerCase().startsWith(word(second))) setName(`${m[3]}${m[2]}${m[1]}`);
    setFirst(second);
    setSecond(first);
  }

  function pickFirst(s: Slot) {
    setFirst(s);
    if (s.oracle_id !== first.oracle_id) setSecond(emptySlot);
    // "Partner with X", or a partner ability only one card shares (Kratos and
    // Atreus's "Partner—Father & son"): bring that card along as the second commander.
    if (!s.card || s.oracle_id === first.oracle_id) return;
    const firstCard = s.card;
    const kinds = pairKinds(firstCard);
    const pw = kinds.find((k) => k.kind === "partner-with");
    const onlyOne = kinds.length > 0 && kinds.every((k) => k.kind === "partner-with" || k.kind === "partner-variant");
    if (!onlyOne) return;
    const found =
      pw && pw.kind === "partner-with"
        ? named(pw.name, false).then((c) => (c ? [c] : []))
        : search(partnerQuery(firstCard, "") ?? "", 10);
    found
      .then((cards) => {
        const legal = cards.filter((c) => canPair(firstCard, c));
        if (legal.length === 1) {
          setSecond(fromCard(legal[0], ""));
          setShowSecond(true);
        }
      })
      .catch(() => {});
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!hasSlot(first)) return setError("Pick a commander, or type its name");
    if (!colors) return setError("Pick the deck's colors");
    const toCmd = (s: Slot, role: DeckCommander["role"]) => ({
      role,
      scryfall_oracle_id: s.oracle_id,
      card_name: s.name,
      typed_name: s.typed || s.name,
      scryfall_id: s.scryfall_id,
      image: s.image,
    });
    const commanders = [
      toCmd(first, "commander"),
      ...(showSecond && hasSlot(second) ? [toCmd(second, "partner")] : []),
      ...(showCompanion && hasSlot(companion) ? [toCmd(companion, "companion")] : []),
    ];
    start(async () => {
      const res = await saveDeck({
        id: deckId,
        active,
        input: { owner_player_id: owner, name, colors, bracket: bracket as never, notes, commanders, list_url: listUrl, precon, symbol, short_name: shortName, brand_new: brandNew },
      });
      if (res.ok) {
        router.push(backTo);
        router.refresh();
      } else setError(res.error);
    });
  }

  async function fromLink() {
    setLinkNote("");
    const res = await previewDeckLinkAction(linkText);
    if (!res.ok) return setLinkNote(res.error);
    setListUrl(res.url);
    if (res.source === "moxfield")
      return setLinkNote("Moxfield doesn't let other sites read its decks, so pick the commander below. The link is saved with the deck.");
    if ((BRACKETS as readonly string[]).includes(res.bracket)) setBracket(res.bracket);
    const short = (n: string) => n.split(",")[0].split(" // ")[0].trim();
    if (!name.trim() && res.commanders.length) setName(res.commanders.map((c) => short(c.name)).join("/"));
    const slots = await Promise.all(
      res.commanders.slice(0, 2).map(async (c) => {
        const card = c.oracle_id ? await byOracleId(c.oracle_id).catch(() => null) : null;
        return card ? { ...fromCard(card, ""), scryfall_id: c.scryfall_id || card.id, image: c.image || card.imageNormal || "" } : { ...emptySlot, typed: c.name };
      }),
    );
    if (slots[0]) setFirst(slots[0]);
    if (slots[1]) {
      setSecond(slots[1]);
      setShowSecond(true);
    }
    setLinkNote(
      res.commanders.length
        ? `Filled in from Archidekt: ${res.commanders.map((c) => c.name).join(" + ")}${res.bracket ? `, bracket ${res.bracket}` : ""}. Its list is saved when you add the deck.`
        : "Archidekt has no Commander category on that deck, so pick the commander below.",
    );
  }

  return (
    <form className="stack" onSubmit={submit}>
      {!deckId && (
        <div className="card stack" style={{ gap: 6 }}>
          <label>
            <span className="lbl">Start from a deck link (optional)</span>
            <div className="row">
              <input
                value={linkText}
                onChange={(e) => setLinkText(e.target.value)}
                placeholder="https://archidekt.com/decks/… or https://moxfield.com/decks/…"
                style={{ flex: 1, minWidth: 240 }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (linkText.trim()) start(fromLink);
                  }
                }}
              />
              <button type="button" disabled={!linkText.trim() || pending} onClick={() => start(fromLink)}>
                Fill in
              </button>
            </div>
          </label>
          {linkNote ? (
            <span className="small">{linkNote}</span>
          ) : (
            <span className="small muted">Archidekt fills in the commander, colors, bracket and list. Moxfield links are saved, but you pick the commander.</span>
          )}
        </div>
      )}
      <div className="card stack">
        <div className="row deck-top">
          {admin && (
            <label>
              <span className="lbl">Owner</span>
              <select value={owner} onChange={(e) => setOwner(e.target.value)}>
                {players.map((p) => (
                  <option key={p.player_id} value={p.player_id}>
                    {p.display_name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label style={{ flex: 1 }} className="nick">
            <span className="lbl">Deck nickname (optional)</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{ width: "100%" }}
              placeholder={mainSlots.map((s) => s.name || s.typed).filter(Boolean).join(" + ") || "Blank = the commander's name"}
            />
          </label>
          <label className="short-nick">
            <span className="lbl">Short nickname (optional)</span>
            <input value={shortName} onChange={(e) => setShortName(e.target.value)} maxLength={SHORT_NAME_MAX} style={{ width: "100%" }} placeholder="For small spots, like game cards" />
          </label>
          <label>
            <span className="lbl">Bracket</span>
            <select value={bracket} onChange={(e) => setBracket(e.target.value)}>
              <option value="">—</option>
              {BRACKETS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label style={{ marginTop: 10, display: "block" }}>
          <span className="lbl">Moxfield or Archidekt link (optional)</span>
          <input
            type="url"
            value={listUrl}
            onChange={(e) => setListUrl(e.target.value.trim())}
            placeholder="https://archidekt.com/decks/… or https://moxfield.com/decks/…"
            style={{ width: "100%" }}
          />
          {/archidekt\.com/i.test(listUrl) && <span className="small muted">Archidekt lists can be checked for changes from the deck page.</span>}
          {/moxfield\.com/i.test(listUrl) && <span className="small muted">Moxfield doesn&apos;t let apps read lists; paste the list on the deck page to compare it.</span>}
        </label>
        <label className="row small" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={precon} onChange={(e) => setPrecon(e.target.checked)} /> Unaltered precon: played exactly as it
          came in the box
        </label>
        {!deckId && (
          <label className="row small" style={{ marginTop: 8 }}>
            <input type="checkbox" checked={brandNew} onChange={(e) => setBrandNew(e.target.checked)} /> Brand new deck (just built), not an older deck being added to the
            tracker
          </label>
        )}
      </div>

      <fieldset className="card stack">
        <legend>Commander</legend>
        <SlotEditor title="Commander" slot={first} setSlot={pickFirst} buildQuery={commanderQuery} />
        {showSecond ? (
          <>
            {first.oracle_id && firstCard ? (
              firstCanPair ? (
                <SlotEditor title="Partner / Background" slot={second} setSlot={setSecond} buildQuery={partnerQ} filter={partnerFilter} />
              ) : (
                <p className="small muted">{first.name} can&apos;t have a second commander.</p>
              )
            ) : first.oracle_id ? (
              <p className="small muted">Loading card…</p>
            ) : (
              <SlotEditor title="Second commander" slot={second} setSlot={setSecond} buildQuery={commanderQuery} />
            )}
            <div className="row small" style={{ gap: 14 }}>
              {(second.oracle_id || second.typed) && !/Background/i.test(second.card?.type_line ?? "") && (
                <button type="button" className="link small" title="List and picture the second commander first" onClick={swapCommanders}>
                  ⇅ Make {second.name || second.typed} primary
                </button>
              )}
              <button type="button" className="link small" onClick={() => (setShowSecond(false), setSecond(emptySlot))}>
                Remove second commander
              </button>
            </div>
          </>
        ) : (
          firstCanPair && (
            <button type="button" className="link small" style={{ alignSelf: "start", display: "block" }} onClick={() => setShowSecond(true)}>
              + Partner, Background, Friends forever or Doctor&apos;s companion
            </button>
          )
        )}
        {showCompanion ? (
          <>
            <SlotEditor title="Companion" slot={companion} setSlot={setCompanion} buildQuery={companionQuery} />
            <button type="button" className="link small" style={{ alignSelf: "start" }} onClick={() => (setShowCompanion(false), setCompanion(emptySlot))}>
              Remove companion
            </button>
          </>
        ) : (
          <button type="button" className="link small" style={{ alignSelf: "start", display: "block" }} onClick={() => setShowCompanion(true)}>
            + Companion
          </button>
        )}
        <p className="small muted">
          Decks that swap commanders stay one deck — note which commanders were played in each game&apos;s notes.
        </p>
      </fieldset>

      <fieldset className="card">
        <legend>Colors</legend>
        {derivedColors ? (
          <span>
            <Pips colors={derivedColors} /> {colorLabel(derivedColors)}
          </span>
        ) : (
          <div className="stack">
          <div className="small muted">Pick them by hand until the commander is linked to its card.</div>
          <div className="chips">
            {[...COLOR_ORDER, "C"].map((c) => {
              const on = manualColors.includes(c);
              return (
                <label key={c} className={`chip${on ? " on" : ""}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      setManualColors((m) =>
                        c === "C" ? (on ? "" : "C") : on ? m.replace(c, "") : m.replace("C", "") + c,
                      )
                    }
                  />
                  <Pips colors={c} /> {c}
                </label>
              );
            })}
          </div>
          </div>
        )}
      </fieldset>

      {colors && <SymbolPicker colors={colors} picked={symbol} auto={commanderFaction(mainSlots.map((s) => s.oracle_id).filter(Boolean), colors)} onPick={setSymbol} />}

      <label className="card">
        <span className="lbl">Notes</span>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>

      {deckId && (
        <label className="row">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Active (uncheck to retire the deck; its games keep counting)
        </label>
      )}
      {!resolved && hasSlot(first) && (
        <p className="small notice">This deck will be saved as unresolved; an admin can link the real card later.</p>
      )}
      {error && <div className="error">{error}</div>}
      <div className="spread">
        <button className="primary" disabled={pending}>
          {pending ? "Saving…" : deckId ? "Save deck" : "Add deck"}
        </button>
        {deckId && (
          <button
            type="button"
            className="danger"
            disabled={pending}
            onClick={() => {
              if (!window.confirm(`Delete ${name || "this deck"}? This can't be undone. (Decks that have been played can only be retired.)`)) return;
              setError("");
              start(async () => {
                const res = await deleteDeckAction(deckId);
                if (!res.ok) return setError(res.error);
                router.push(backTo === `/decks/${deckId}` ? "/decks" : backTo);
                router.refresh();
              });
            }}
          >
            Delete deck
          </button>
        )}
      </div>
    </form>
  );
}
