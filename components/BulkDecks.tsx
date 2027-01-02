"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { addDecksAction, previewDeckLinkAction, setCommanderArtAction } from "@/app/actions";
import { checkRow, deckColors, deckKey, deckName, parseRows, resolveNames, toPick, type Checked, type Lookups, type Pick } from "@/lib/bulkDecks";
import { cardImage } from "@/lib/cardImage";
import { artChoices, byOracleId, named, search } from "@/lib/scryfall";
import { ArtPicker, printsOf } from "./DeckForm";
import { Pips } from "./Pips";

interface Row {
  key: number;
  commander: string;
  link: string;
  nickname: string;
  /** What checking found; cleared when the row is edited. */
  checked?: Checked | { status: "checking" };
  /** The server turned this one down. */
  error?: string;
}

interface ArtItem {
  deck_id: string;
  slot: number;
  deck: string;
  pick: Pick;
  choices: number;
  /** The art picked here, not saved yet. */
  chosen?: { scryfall_id: string; image: string };
}

const START_ROWS = 4;
const MAX_ROWS = 60;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Scryfall turns away fast callers (for up to a minute), so lookups are spaced
 * half a second apart across the whole page, and one that's turned away waits and tries again.
 */
let line: Promise<unknown> = Promise.resolve();
function gently<T>(run: () => Promise<T>): Promise<T> {
  const turn = line.then(async () => {
    for (const wait of [3000, 10000, 30000]) {
      try {
        return await run();
      } catch {
        await sleep(wait);
      }
    }
    return run();
  });
  line = turn.catch(() => {}).then(() => sleep(500));
  return turn;
}

const look: Lookups = {
  search: (q, limit) => gently(() => search(q, limit)),
  named: (name) => gently(() => named(name)),
  byOracleId: (id) => gently(() => byOracleId(id)),
  readLink: (url) =>
    previewDeckLinkAction(url).then((r) => (!r.ok ? r : { ok: true, commanders: r.source === "archidekt" ? r.commanders : [] })),
};

const filled = (r: Row) => !!(r.commander.trim() || r.link.trim());

export function BulkDecks({
  owners,
  defaultOwner,
  existing,
}: {
  owners: { id: string; name: string }[];
  defaultOwner: string;
  existing: { owner: string; name: string; colors: string; commander: string }[];
}) {
  const nextKey = useRef(START_ROWS);
  const blank = (v: Partial<Row> = {}): Row => ({ key: nextKey.current++, commander: "", link: "", nickname: "", ...v });
  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: START_ROWS }, (_, key) => ({ key, commander: "", link: "", nickname: "" })));
  const [owner, setOwner] = useState(defaultOwner);
  const [busy, setBusy] = useState<"" | "checking" | "saving">("");
  const [error, setError] = useState("");
  const [savedKeys, setSavedKeys] = useState<string[]>([]);
  const [savedCount, setSavedCount] = useState(0);
  const [art, setArt] = useState<ArtItem[]>([]);
  const [lookingForArt, setLookingForArt] = useState(0);

  const patch = (key: number, p: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...p } : r)));

  /** Typing in a row clears its result, and typing in the last one adds another below. */
  function edit(key: number, p: Partial<Row>) {
    setRows((all) => {
      const next = all.map((r) => (r.key === key ? { ...r, ...p, checked: undefined, error: undefined } : r));
      if (next.length < MAX_ROWS && filled(next[next.length - 1])) next.push(blank());
      return next;
    });
  }

  /** Several lines pasted into any box fill that many rows, from this one down. */
  function paste(e: React.ClipboardEvent, key: number) {
    const text = e.clipboardData.getData("text");
    if (!/[\n\t]/.test(text.trim())) return;
    const lines = parseRows(text);
    if (!lines.length) return;
    e.preventDefault();
    setRows((all) => {
      const at = all.findIndex((r) => r.key === key);
      const before = all.slice(0, at);
      const after = all.slice(at).filter(filled);
      const next = [...before, ...lines.map((l) => blank(l)), ...after].slice(0, MAX_ROWS);
      if (next.length < MAX_ROWS) next.push(blank());
      return next;
    });
  }

  async function check() {
    setError("");
    setBusy("checking");
    for (const r of rows) {
      if (!filled(r) || (r.checked && r.checked.status !== "problem")) continue;
      patch(r.key, { checked: { status: "checking" }, error: undefined });
      const checked = await checkRow(r, look).catch((): Checked => ({ status: "problem", message: "Scryfall didn't answer. Check again in a moment." }));
      patch(r.key, { checked });
    }
    setBusy("");
  }

  async function choose(r: Row, c: Extract<Checked, { status: "choose" }>, i: number) {
    const picks = [...c.picks, toPick(c.candidates[i], c.typed)];
    if (!c.rest.length) return patch(r.key, { checked: { status: "ready", picks, url: c.url, fromLink: false } });
    patch(r.key, { checked: { status: "checking" } });
    const checked = await resolveNames(picks, c.rest, c.url, look).catch((): Checked => ({ status: "problem", message: "Scryfall didn't answer. Check again in a moment." }));
    patch(r.key, { checked });
  }

  /** A deck they already have with the same commander, under whatever nickname. */
  const sameCommander = (picks: Pick[]) => existing.find((d) => d.owner === owner && d.commander && d.commander === deckName(picks))?.name ?? "";

  // Names already used by this owner, then by the rows above: a second one needs a nickname.
  const taken = new Set([...existing.filter((d) => d.owner === owner).map((d) => deckKey(d.name, d.colors)), ...savedKeys.filter((k) => k.startsWith(`${owner}|`)).map((k) => k.slice(owner.length + 1))]);
  const clash = new Map<number, boolean>();
  for (const r of rows) {
    if (r.checked?.status !== "ready") continue;
    const colors = deckColors(r.checked.picks);
    const auto = deckKey(deckName(r.checked.picks), colors);
    const key = r.nickname.trim() ? deckKey(r.nickname, colors) : auto;
    clash.set(r.key, taken.has(key));
    taken.add(key);
  }
  const ready = rows.filter((r) => r.checked?.status === "ready" && !clash.get(r.key));
  const used = rows.filter(filled);
  const unchecked = used.filter((r) => !r.checked || r.checked.status === "problem");
  const attention = used.length - ready.length;

  async function save() {
    setError("");
    setBusy("saving");
    const batch = ready.map((r) => ({ row: r, picks: (r.checked as Extract<Checked, { status: "ready" }>).picks, c: r.checked as Extract<Checked, { status: "ready" }> }));
    const res = await addDecksAction(
      owner,
      batch.map(({ row, picks, c }) => ({
        name: row.nickname.trim(),
        colors: deckColors(picks),
        list_url: c.url,
        commanders: picks.map((p, i) => ({
          role: i === 0 ? ("commander" as const) : ("partner" as const),
          scryfall_oracle_id: p.card.oracle_id,
          card_name: p.card.name,
          typed_name: p.typed || p.card.name,
          scryfall_id: p.scryfall_id,
          image: p.image,
        })),
      })),
    ).catch(() => ({ ok: false as const, error: "Lost the connection while saving. Check the Decks page before trying again, in case it went through." }));
    setBusy("");
    if (!res.ok) return setError(res.error);
    const ids = new Map(batch.map(({ row }, i) => [row.key, res.results[i]]));
    const saved = batch.flatMap(({ row, picks, c }, i) => {
      const r = res.results[i];
      return r.ok ? [{ id: r.id, name: row.nickname.trim() || deckName(picks), colors: deckColors(picks), picks, fromLink: c.fromLink }] : [];
    });
    setSavedKeys((k) => [...k, ...saved.map((d) => `${owner}|${deckKey(d.name, d.colors)}`)]);
    setSavedCount((n) => n + saved.length);
    // Saved rows leave the table; any still to fix stay in it.
    setRows((all) => {
      const left = all.flatMap((r) => {
        const out = ids.get(r.key);
        if (!out) return filled(r) ? [r] : [];
        return out.ok ? [] : [{ ...r, error: out.error }];
      });
      return left.length ? left : [blank()];
    });
    window.scrollTo({ top: 0 });
    // Archidekt decks came with their owner's art. For the rest, see which commanders have more than one.
    const todo = saved.filter((d) => !d.fromLink).flatMap((d) => d.picks.map((pick, i) => ({ deck_id: d.id, slot: i + 1, deck: d.name, pick })));
    setLookingForArt((n) => n + todo.length);
    for (const t of todo) {
      const choices = await gently(() => printsOf(t.pick.card.oracle_id))
        .then((l) => artChoices(l).length)
        // Couldn't tell: offer it anyway, and the picker loads its choices when opened.
        .catch(() => -1);
      if (choices !== 1 && choices !== 0) setArt((a) => [...a, { ...t, choices }]);
      setLookingForArt((n) => n - 1);
    }
  }

  // Don't lose a long list to a stray tap on "back".
  const unsaved = used.length > 0;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  return (
    <div className="stack">
      {savedCount > 0 && (
        <div className="notice spread" role="status">
          <strong>
            {savedCount} deck{savedCount === 1 ? "" : "s"} added
          </strong>
          <Link href={`/decks?owner=${encodeURIComponent(owner)}`}>See decks</Link>
        </div>
      )}
      {(art.length > 0 || lookingForArt > 0) && <ArtNudge items={art} setItems={setArt} looking={lookingForArt > 0} />}

      {(savedCount === 0 || used.length > 0) && (
        <p className="small muted">
          One deck per row. An Archidekt link fills in the commander for you; with Moxfield, type it too. Partners go together: Pako + Haldan. You can also paste rows from a
          spreadsheet.
        </p>
      )}
      {owners.length > 1 && (
        <label className="row">
          <span className="lbl">Whose decks?</span>
          <select value={owner} onChange={(e) => setOwner(e.target.value)} disabled={!!busy}>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="bd-table card">
        <div className="bd-row bd-head small muted" aria-hidden="true">
          <span />
          <span>Commander</span>
          <span>Deck link (optional)</span>
          <span />
        </div>
        {rows.map((r, i) => (
          <div key={r.key} className="bd-item">
            <div className="bd-row">
              <span className="bd-num small muted">{i + 1}</span>
              <input
                aria-label={`Deck ${i + 1}: commander`}
                value={r.commander}
                disabled={!!busy}
                autoComplete="off"
                onChange={(e) => edit(r.key, { commander: e.target.value })}
                onPaste={(e) => paste(e, r.key)}
              />
              <input
                aria-label={`Deck ${i + 1}: link`}
                value={r.link}
                disabled={!!busy}
                inputMode="url"
                autoComplete="off"
                autoCapitalize="off"
                onChange={(e) => edit(r.key, { link: e.target.value })}
                onPaste={(e) => paste(e, r.key)}
              />
              <button
                type="button"
                className="link bd-x"
                aria-label={`Remove row ${i + 1}`}
                disabled={!!busy || (rows.length === 1 && !filled(r))}
                onClick={() => setRows((all) => (all.length === 1 ? [blank()] : all.filter((x) => x.key !== r.key)))}
              >
                ✕
              </button>
            </div>
            <RowResult
              row={r}
              already={r.checked?.status === "ready" ? sameCommander(r.checked.picks) : ""}
              clash={!!clash.get(r.key)} onChoose={choose} onNickname={(nickname) => patch(r.key, { nickname, error: undefined })}
            />
          </div>
        ))}
      </div>

      {error && <div className="error">{error}</div>}
      <div className="row">
        {unchecked.length > 0 || !ready.length ? (
          <button type="button" className="primary" disabled={!!busy || !unchecked.length} onClick={check}>
            {busy === "checking" ? `Checking… ${used.filter((r) => r.checked && r.checked.status !== "checking").length} of ${used.length}` : unchecked.length ? `Check ${unchecked.length} deck${unchecked.length === 1 ? "" : "s"}` : "Check decks"}
          </button>
        ) : null}
        {ready.length > 0 && busy !== "checking" && (
          <button type="button" className={unchecked.length ? "" : "primary"} disabled={!!busy} onClick={save}>
            {busy === "saving" ? "Adding…" : `Add ${ready.length} deck${ready.length === 1 ? "" : "s"}`}
          </button>
        )}
        {ready.length > 0 && attention > 0 && !busy && <span className="small muted">{attention} more still need a look. They stay here.</span>}
      </div>
    </div>
  );
}

function RowResult({
  row,
  clash,
  already,
  onChoose,
  onNickname,
}: {
  row: Row;
  clash: boolean;
  /** Another deck of theirs with this commander. */
  already: string;
  onChoose: (r: Row, c: Extract<Checked, { status: "choose" }>, i: number) => void;
  onNickname: (v: string) => void;
}) {
  const c = row.checked;
  if (!c) return null;
  if (c.status === "checking") return <div className="bd-result small muted">Looking it up…</div>;
  if (c.status === "problem") return <div className="bd-result small bd-bad">{c.message}</div>;
  if (c.status === "choose")
    return (
      <div className="bd-result">
        <div className="small bd-bad">{c.candidates.length === 1 ? `Not sure about “${c.typed}”. Tap the card if this is it:` : `Which “${c.typed}”?`}</div>
        <div className="bulk-cands">
          {c.candidates.map((card, i) => (
            <button key={card.id} type="button" className="bulk-cand" onClick={() => onChoose(row, c, i)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {card.image && <img src={card.image} alt="" loading="lazy" />}
              <span className="small">{card.name}</span>
            </button>
          ))}
        </div>
      </div>
    );
  return (
    <div className="bd-result">
      <div className="row bd-ok">
        {c.picks.map((p) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={p.card.id} src={cardImage(p.image, "normal")} alt="" className="bd-thumb" />
        ))}
        <span className="small">
          ✓ <strong>{deckName(c.picks)}</strong> <Pips colors={deckColors(c.picks)} />
        </span>
      </div>
      {already && !clash && <div className="small muted">Already has a deck with this commander: {already}. Remove this row if it&apos;s the same one.</div>}
      {c.note && <div className="small muted">{c.note}</div>}
      {(clash || row.nickname || row.error) && (
        <label className="bd-nick">
          <span className={`small ${clash || row.error ? "bd-bad" : "muted"}`}>
            {row.error ?? (clash ? "There's already a deck with this name and colors. Give this one a nickname, or remove the row." : "Nickname")}
          </span>
          <input value={row.nickname} maxLength={80} placeholder="Nickname" onChange={(e) => onNickname(e.target.value)} />
        </label>
      )}
    </div>
  );
}

/** After saving: the commanders with more than one art, to pick from now or skip. */
function ArtNudge({ items, setItems, looking }: { items: ArtItem[]; setItems: React.Dispatch<React.SetStateAction<ArtItem[]>>; looking: boolean }) {
  const [open, setOpen] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const id = (t: ArtItem) => `${t.deck_id}#${t.slot}`;
  const picked = items.filter((t) => t.chosen);
  const current = items.find((t) => id(t) === open);

  async function save() {
    setSaving(true);
    setMessage("");
    const res = await setCommanderArtAction(picked.map((t) => ({ deck_id: t.deck_id, slot: t.slot, ...t.chosen! }))).catch(() => ({
      ok: false as const,
      error: "Lost the connection while saving. Try again.",
    }));
    setSaving(false);
    if (!res.ok) return setMessage(res.error);
    setMessage(`Saved the art for ${picked.length} commander${picked.length === 1 ? "" : "s"}.`);
    setOpen("");
    setItems((all) => all.map((t) => (t.chosen ? { ...t, pick: { ...t.pick, ...t.chosen }, chosen: undefined } : t)));
  }

  return (
    <section className="card stack bd-art">
      <div>
        <h2 style={{ margin: 0 }}>Want to pick art for these commanders?</h2>
        <span className="small muted">
          {items.length > 0 ? "They have more than one. Tap a card to choose, or leave it as it is." : ""} {looking && "Looking for other art…"}
        </span>
      </div>
      <div className="bulk-cands">
        {items.map((t) => (
          <button
            key={id(t)}
            type="button"
            className={`bulk-cand${open === id(t) ? " on" : ""}`}
            aria-expanded={open === id(t)}
            disabled={saving}
            onClick={() => setOpen(open === id(t) ? "" : id(t))}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cardImage(t.chosen?.image || t.pick.image, "normal")} alt="" />
            <span className="small">{t.pick.card.name}</span>
            <span className="small muted">{t.chosen ? "✓ New art" : t.choices > 0 ? `${t.choices} arts` : "Look for art"}</span>
          </button>
        ))}
      </div>
      {current && (
        <ArtPicker
          key={open}
          oracleId={current.pick.card.oracle_id}
          current={current.chosen?.image || current.pick.image}
          onClose={() => setOpen("")}
          onPick={(a) => {
            setItems((all) => all.map((t) => (id(t) === open ? { ...t, chosen: { scryfall_id: a.card.id, image: a.imageNormal ?? t.pick.image } } : t)));
            setOpen("");
          }}
        />
      )}
      {message && <div className="small">{message}</div>}
      {picked.length > 0 && (
        <button type="button" className="primary" disabled={saving} onClick={save} style={{ alignSelf: "start" }}>
          {saving ? "Saving…" : `Save art for ${picked.length} commander${picked.length === 1 ? "" : "s"}`}
        </button>
      )}
    </section>
  );
}
