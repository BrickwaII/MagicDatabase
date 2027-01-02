"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { addPlayerAction, saveDeck, saveGame } from "@/app/actions";
import { BRACKETS, GUEST_PLAYER_ID, MAX_SEATS, MIN_SEATS, type Deck, type GameResult, type Lookup, type Player } from "@/lib/schema";
import { DeckPicker } from "./DeckPicker";
import { idStripe } from "@/lib/idStripe";

interface SeatState {
  player_id: string;
  deck_id: string;
  is_winner: boolean;
  guest_deck?: string;
}

export interface GameFormInitial {
  date: string;
  result: GameResult;
  brackets: string[];
  win_conditions: string[];
  additional_rules: string[];
  notes: string;
  seats: SeatState[];
}

/** A question that replaces the save bar can be below the screen on a phone: bring it into view. */
const showQuestion = (el: HTMLDivElement | null) => el?.scrollIntoView({ block: "center" });

interface Props {
  players: Player[];
  decks: Deck[];
  /** deck_id → commander names, for the deck search. */
  commanders?: Record<string, string>;
  images?: Record<string, string>;
  winConditions: Lookup[];
  rules: Lookup[];
  meId: string;
  gameId?: string;
  rev?: number;
  initial?: GameFormInitial;
  /** Shown above the save button, e.g. "this will go back to the approval queue". */
  saveNote?: string;
  /** The last game you played or logged, for "Same table as last game". */
  lastTable?: { date: string; game: number; seats: { player_id: string; deck_id: string; guest_deck: string }[] };
  /** player_id → the deck they played most recently, picked when they're chosen. */
  lastDeck?: Record<string, string>;
  /** Players from the last few weeks, listed first. */
  recentPlayers?: string[];
}

const NEW_PLAYER = "__new__";
const COLOR_CHOICES = ["W", "U", "B", "R", "G", "C"] as const;
const emptySeat = (): SeatState => ({ player_id: "", deck_id: "", is_winner: false, guest_deck: "" });

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function toggle(list: string[], v: string) {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/** Brackets the chosen decks are registered at, used as the game's starting guess. */
function bracketsOf(seats: SeatState[], decks: Deck[]) {
  const set = new Set(seats.map((s) => decks.find((d) => d.deck_id === s.deck_id)?.bracket).filter(Boolean) as string[]);
  return [...set].sort();
}

const NEW_OWNER = "__new_owner";

export function GameForm({ players: initialPlayers, decks: initialDecks, commanders = {}, images = {}, winConditions, rules, meId, gameId, rev, initial, saveNote, lastTable, lastDeck = {}, recentPlayers = [] }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  /** The game already logged that this one looks like, while asking whether to save anyway. */
  const [double, setDouble] = useState<{ game_id: string; day_game_no: number; submitted_by: string; result: GameResult } | null>(null);
  const [error, setError] = useState("");
  const [players, setPlayers] = useState(initialPlayers);
  const [decks, setDecks] = useState(initialDecks);
  const [date, setDate] = useState(initial?.date ?? "");
  const [brackets, setBrackets] = useState<string[]>(initial?.brackets ?? []);
  // Brackets follow the decks until someone changes them by hand (or the game already had some).
  const [bracketsTouched, setBracketsTouched] = useState(!!initial?.brackets.length);
  const [wcs, setWcs] = useState<string[]>(initial?.win_conditions ?? []);
  const [ruleIds, setRuleIds] = useState<string[]>(initial?.additional_rules ?? []);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [seats, setSeats] = useState<SeatState[]>(
    initial?.seats ?? [{ player_id: meId, deck_id: "", is_winner: false }, emptySeat(), emptySeat(), emptySeat()],
  );
  // Inline "new player" / "new deck" boxes, one seat at a time.
  const [newPlayer, setNewPlayer] = useState<{ seat: number; name: string } | null>(null);
  // owner: who the deck belongs to (the pilot unless it's borrowed); NEW_OWNER = a player not in the tracker yet, named in ownerName.
  const [newDeck, setNewDeck] = useState<{ seat: number; name: string; colors: string[]; owner: string; ownerName: string } | null>(null);
  const [askResult, setAskResult] = useState(false);
  // Cancel always asks "Are you sure?" first, so a stray tap never throws a game away.
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  function discard() {
    if (!confirmDiscard) return setConfirmDiscard(true);
    if (gameId) router.push(`/games/${gameId}`);
    else if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) router.back();
    else router.push("/");
  }

  useEffect(() => {
    if (!date) setDate(localToday());
  }, [date]);

  const me = players.find((p) => p.player_id === meId);
  const admin = me?.role === "admin";
  const playerName = useCallback((id: string) => players.find((p) => p.player_id === id)?.display_name ?? id, [players]);
  const canAddDeckFor = (id: string) => {
    const p = players.find((x) => x.player_id === id);
    return !!p && (admin || id === meId || !p.email);
  };

  const suggested = useMemo(() => bracketsOf(seats, decks), [seats, decks]);
  useEffect(() => {
    if (!bracketsTouched) setBrackets(suggested);
  }, [suggested, bracketsTouched]);

  const setSeat = (i: number, patch: Partial<SeatState>) =>
    setSeats((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const recentSet = new Set(recentPlayers);
  const recentList = players.filter((p) => recentSet.has(p.player_id));
  const otherList = players.filter((p) => !recentSet.has(p.player_id));
  const copyLastTable = () => {
    if (!lastTable) return;
    setSeats(lastTable.seats.map((x) => ({ ...x, is_winner: false })));
    setNewPlayer(null);
    setNewDeck(null);
  };
  // Who went first: rotate the order so they're seat 1, the rest following round the table.
  const goesFirst = (i: number) => setSeats((s) => [...s.slice(i), ...s.slice(0, i)]);
  const seated = seats.filter((x) => x.player_id).length;
  const setWinner = (i: number) => setSeats((s) => s.map((x, j) => ({ ...x, is_winner: j === i ? !x.is_winner : false })));

  const move = (i: number, dir: -1 | 1) =>
    setSeats((s) => {
      const j = i + dir;
      if (j < 0 || j >= s.length) return s;
      const next = [...s];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const takenIds = new Set(seats.map((s) => s.player_id).filter((id) => id && id !== GUEST_PLAYER_ID));
  const hasWinner = seats.some((s) => s.is_winner);
  // One line next to Save: what's missing, or who won.
  const winnerSeat = seats.find((s) => s.is_winner);
  const saveStatus = (() => {
    if (seats.filter((s) => s.player_id).length < 2) return "Add the players";
    if (!winnerSeat) return "Pick a winner";
    const who = winnerSeat.player_id === GUEST_PLAYER_ID ? "Guest" : players.find((p) => p.player_id === winnerSeat.player_id)?.display_name ?? "";
    const deck = decks.find((d) => d.deck_id === winnerSeat.deck_id)?.name ?? winnerSeat.guest_deck ?? "";
    return `${who} won${deck ? ` with ${deck}` : ""}`;
  })();

  function addPlayer() {
    if (!newPlayer) return;
    const { seat, name } = newPlayer;
    setError("");
    start(async () => {
      const res = await addPlayerAction(name);
      if (!res.ok) return setError(res.error);
      setPlayers((ps) => [...ps, { player_id: res.id, display_name: name.trim(), email: "", role: "player", active: true, avatar: "", avatar_crop: "" }]);
      setSeat(seat, { player_id: res.id, deck_id: "" });
      setNewPlayer(null);
    });
  }

  function addDeck() {
    if (!newDeck) return;
    const { seat, name, colors } = newDeck;
    let owner = newDeck.owner;
    setError("");
    start(async () => {
      if (owner === NEW_OWNER) {
        // The deck's owner isn't in the tracker yet: add them first.
        const added = await addPlayerAction(newDeck.ownerName);
        if (!added.ok) return setError(added.error);
        owner = added.id;
        setPlayers((ps) => [...ps, { player_id: added.id, display_name: newDeck.ownerName.trim(), email: "", role: "player", active: true, avatar: "", avatar_crop: "" }]);
        setNewDeck((d) => (d ? { ...d, owner: added.id, ownerName: "" } : d));
      }
      const res = await saveDeck({
        input: { owner_player_id: owner, name, colors: colors.join(""), bracket: "", notes: "", commanders: [{ role: "commander", typed_name: name }] },
      });
      if (!res.ok) return setError(res.error);
      const order = "WUBRG";
      const c = colors.filter((x) => x !== "C").sort((a, b) => order.indexOf(a) - order.indexOf(b)).join("") || "C";
      setDecks((ds) => [
        ...ds,
        { deck_id: res.id, owner_player_id: owner, name: name.trim(), colors: c, bracket: "", notes: "", commander_status: "unresolved", active: true, list_url: "" },
      ]);
      setSeat(seat, { deck_id: res.id });
      setNewDeck(null);
    });
  }

  function save(result: GameResult, evenIfDouble = false) {
    setError("");
    setDouble(null);
    setAskResult(false);
    start(async () => {
      const res = await saveGame({
        id: gameId,
        rev,
        evenIfDouble,
        input: {
          date,
          result,
          brackets: brackets as never,
          win_conditions: result === "won" ? wcs : [],
          additional_rules: ruleIds,
          notes,
          seats: seats.map((s) => ({ ...s, guest_deck: s.guest_deck ?? "", is_winner: result === "won" && s.is_winner })),
        },
      });
      if (res.ok) {
        router.push(`/games/${res.id}`);
        router.refresh();
      } else if ("double" in res) {
        setDouble({ ...res.double, result });
      } else {
        setError(res.error);
      }
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    // The result follows from the winner: no winner means a draw or an unfinished game, so ask which.
    if (hasWinner) save("won");
    else setAskResult(true);
  }

  return (
    <form className="stack" onSubmit={submit}>
      <div className="card row">
        <label>
          <span className="lbl">Date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
      </div>

      {!gameId && lastTable && (
        <button type="button" className="same-table" onClick={copyLastTable}>
          <span>
            <b>Same table as last game</b>
            <small>
              {lastTable.seats.map((x) => (x.player_id === GUEST_PLAYER_ID ? "Guest" : playerName(x.player_id))).join(", ")} ·{" "}
              {new Date(`${lastTable.date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}, game {lastTable.game}
            </small>
          </span>
          <i>Copy</i>
        </button>
      )}

      <fieldset className="card">
        <legend>Seats, in turn order · tap a seat for the winner</legend>
        {seated >= 2 && (
          <div className="first-row" role="group" aria-label="Who went first?">
            <span className="small muted">Who went first?</span>
            {seats.map((x, i) =>
              x.player_id ? (
                <button type="button" key={i} className={i === 0 ? "chip on" : "chip"} aria-pressed={i === 0} onClick={() => goesFirst(i)}>
                  {x.player_id === GUEST_PLAYER_ID ? "Guest" : playerName(x.player_id)}
                </button>
              ) : null,
            )}
          </div>
        )}
        <div className="stack">
          {seats.map((s, i) => {
            const guest = s.player_id === GUEST_PLAYER_ID;
            return (
              <div key={i}>
                <div
                  className={`seat-edit${s.is_winner ? " won" : ""}${s.player_id ? " tappable" : ""}`}
                  style={{ "--id": idStripe(decks.find((d) => d.deck_id === s.deck_id)?.colors ?? "") } as React.CSSProperties}
                  onClick={(e) => {
                    // Tapping the seat itself (not a field or button in it) picks the winner.
                    if (!s.player_id || (e.target as HTMLElement).closest("select, input, button, a, label, .picker, textarea")) return;
                    setWinner(i);
                  }}
                >
                  <strong className="muted n">{i + 1}</strong>
                  <select
                    className="player"
                    aria-label={`Seat ${i + 1} player`}
                    value={newPlayer?.seat === i ? NEW_PLAYER : s.player_id}
                    onChange={(e) => {
                      if (e.target.value === NEW_PLAYER) {
                        setNewPlayer({ seat: i, name: "" });
                        return;
                      }
                      if (newPlayer?.seat === i) setNewPlayer(null);
                      setSeat(i, { player_id: e.target.value, deck_id: lastDeck[e.target.value] ?? "", guest_deck: "" });
                    }}
                    required
                  >
                    <option value="">Player…</option>
                    {recentList.length > 0 && (
                      <optgroup label="Lately">
                        {recentList.map((p) => (
                          <option key={p.player_id} value={p.player_id} disabled={takenIds.has(p.player_id) && p.player_id !== s.player_id}>
                            {p.display_name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label={recentList.length ? "Everyone else" : "Players"}>
                      {otherList.map((p) => (
                        <option key={p.player_id} value={p.player_id} disabled={takenIds.has(p.player_id) && p.player_id !== s.player_id}>
                          {p.display_name}
                        </option>
                      ))}
                    </optgroup>
                    <option value={GUEST_PLAYER_ID}>Guest (untracked)</option>
                    <option value={NEW_PLAYER}>+ New player…</option>
                  </select>
                  {guest ? (
                    <input
                      className="deck"
                      aria-label={`Seat ${i + 1} guest's deck`}
                      placeholder="Guest's deck (optional)"
                      value={s.guest_deck ?? ""}
                      maxLength={80}
                      onChange={(e) => setSeat(i, { guest_deck: e.target.value })}
                    />
                  ) : (
                  <DeckPicker
                    label={`Seat ${i + 1} deck`}
                    value={s.deck_id}
                    onChange={(id) => setSeat(i, { deck_id: id })}
                    decks={decks}
                    ownerId={s.player_id}
                    playerName={playerName}
                    commanders={commanders}
                    images={images}
                    disabled={guest || !s.player_id || newPlayer?.seat === i}
                    onNewDeck={
                      s.player_id && !guest && canAddDeckFor(s.player_id)
                        ? (typed) => setNewDeck({ seat: i, name: typed, colors: [], owner: s.player_id, ownerName: "" })
                        : undefined
                    }
                  />
                  )}
                  <button
                    type="button"
                    className={`win-btn${s.is_winner ? " on" : ""}`}
                    aria-pressed={s.is_winner}
                    onClick={() => setWinner(i)}
                    disabled={!s.player_id}
                    title={s.is_winner ? "Winner (tap again to clear)" : "Mark as the winner"}
                  >
                    ♛ {s.is_winner ? "Winner" : "Won?"}
                  </button>
                  <span className="moves">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                      ↑
                    </button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === seats.length - 1} aria-label="Move down">
                      ↓
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => setSeats((x) => x.filter((_, j) => j !== i))}
                      disabled={seats.length <= MIN_SEATS}
                      aria-label="Remove seat"
                    >
                      ✕
                    </button>
                  </span>
                </div>

                {newPlayer?.seat === i && (
                  <div className="inline-add">
                    <input
                      autoFocus
                      placeholder="New player's name"
                      value={newPlayer.name}
                      onChange={(e) => setNewPlayer({ seat: i, name: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addPlayer();
                        }
                      }}
                    />
                    <button type="button" className="primary" onClick={addPlayer} disabled={pending || !newPlayer.name.trim()}>
                      Add player
                    </button>
                    <button type="button" onClick={() => setNewPlayer(null)}>
                      Cancel
                    </button>
                    <span className="small muted">They can sign in once an admin adds their email.</span>
                  </div>
                )}

                {newDeck?.seat === i && (
                  <div className="inline-add">
                    <input
                      autoFocus
                      placeholder={newDeck.owner === NEW_OWNER ? "Deck name" : `${playerName(newDeck.owner)}'s deck name`}
                      value={newDeck.name}
                      onChange={(e) => setNewDeck({ ...newDeck, name: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addDeck();
                        }
                      }}
                    />
                    <span className="chips">
                      {COLOR_CHOICES.map((c) => (
                        <label key={c} className={`chip${newDeck.colors.includes(c) ? " on" : ""}`} title={c}>
                          <input type="checkbox" checked={newDeck.colors.includes(c)} onChange={() => setNewDeck({ ...newDeck, colors: toggle(newDeck.colors, c) })} />
                          <span className={`pip ${c}`} />
                        </label>
                      ))}
                    </span>
                    <label className="row small" style={{ gap: 4 }}>
                      <span className="muted">Whose deck?</span>
                      <select
                        value={newDeck.owner}
                        onChange={(e) => setNewDeck({ ...newDeck, owner: e.target.value })}
                        aria-label="Who owns this deck"
                      >
                        {players
                          .filter((p) => p.player_id !== GUEST_PLAYER_ID && (p.player_id === s.player_id || canAddDeckFor(p.player_id)))
                          .sort((a, b) => (a.player_id === s.player_id ? -1 : b.player_id === s.player_id ? 1 : a.display_name.localeCompare(b.display_name)))
                          .map((p) => (
                            <option key={p.player_id} value={p.player_id}>
                              {p.player_id === s.player_id ? `${p.display_name} (own deck)` : `${p.display_name} (borrowed)`}
                            </option>
                          ))}
                        <option value={NEW_OWNER}>Someone new (borrowed)…</option>
                      </select>
                    </label>
                    {newDeck.owner === NEW_OWNER && (
                      <input
                        placeholder="Owner's name"
                        value={newDeck.ownerName}
                        maxLength={40}
                        onChange={(e) => setNewDeck({ ...newDeck, ownerName: e.target.value })}
                        style={{ width: 140 }}
                      />
                    )}
                    <button
                      type="button"
                      className="primary"
                      onClick={addDeck}
                      disabled={pending || !newDeck.name.trim() || (newDeck.owner === NEW_OWNER && !newDeck.ownerName.trim())}
                    >
                      Add deck
                    </button>
                    <button type="button" onClick={() => setNewDeck(null)}>
                      Cancel
                    </button>
                    <span className="small muted">Link the commander later from the Decks page.</span>
                  </div>
                )}
              </div>
            );
          })}
          {seats.length < MAX_SEATS && (
            <button type="button" onClick={() => setSeats((s) => [...s, emptySeat()])}>
              + Add seat
            </button>
          )}
        </div>
      </fieldset>

      <fieldset className="card stack">
        <legend>Details</legend>
        <div>
          <span className="lbl small muted">Brackets</span>
          <div className="chips">
            {BRACKETS.map((b) => (
              <label key={b} className={`chip${brackets.includes(b) ? " on" : ""}`}>
                <input
                  type="checkbox"
                  checked={brackets.includes(b)}
                  onChange={() => {
                    setBracketsTouched(true);
                    setBrackets((x) => toggle(x, b));
                  }}
                />
                {b}
              </label>
            ))}
          </div>
          <div className="small muted" style={{ marginTop: 4 }}>
            {bracketsTouched
              ? suggested.length > 0 && suggested.join() !== brackets.join()
                ? <>The decks say {suggested.join(", ")}. <button type="button" className="link" onClick={() => setBracketsTouched(false)}>Use that</button></>
                : null
              : suggested.length
                ? "Filled in from the decks' brackets. Change it if that's wrong."
                : "Filled in from the decks once they have brackets set."}
          </div>
        </div>
        {hasWinner && (
          <div>
            <span className="lbl small muted">Win conditions</span>
            <div className="chips">
              {winConditions.map((w) => (
                <label key={w.id} className={`chip${wcs.includes(w.id) ? " on" : ""}`}>
                  <input type="checkbox" checked={wcs.includes(w.id)} onChange={() => setWcs((x) => toggle(x, w.id))} />
                  {w.name}
                </label>
              ))}
              {winConditions.length === 0 && <span className="small muted">None set up yet.</span>}
            </div>
            <div className="small muted" style={{ marginTop: 4 }}>Something else? Write it in the notes and it can be added to the list.</div>
          </div>
        )}
        <div>
          <span className="lbl small muted">Additional rules</span>
          <div className="chips">
            {rules.map((r) => (
              <label key={r.id} className={`chip${ruleIds.includes(r.id) ? " on" : ""}`}>
                <input type="checkbox" checked={ruleIds.includes(r.id)} onChange={() => setRuleIds((x) => toggle(x, r.id))} />
                {r.name}
              </label>
            ))}
            {rules.length === 0 && <span className="small muted">None set up yet.</span>}
          </div>
          <div className="small muted" style={{ marginTop: 4 }}>A rule that isn&apos;t listed? Write it in the notes and it can be added to the list.</div>
        </div>
        <label>
          <span className="lbl">Notes</span>
          <textarea
            id="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Anything worth remembering. For swap-commander decks, note which commanders were played."
          />
        </label>
      </fieldset>

      {error && <div className="error">{error}</div>}
      {saveNote && <p className="small muted">{saveNote}</p>}

      {double ? (
        <div className="card notice stack" ref={showQuestion} role="alertdialog" aria-label="Possibly logged already">
          <strong>Is this already logged?</strong>
          <div className="small">
            It looks the same as{" "}
            <a href={`/games/${double.game_id}`} target="_blank" rel="noreferrer">
              game {double.day_game_no}
            </a>{" "}
            that day, logged by {double.submitted_by === meId ? "you" : (players.find((p) => p.player_id === double.submitted_by)?.display_name ?? "someone else")}.
          </div>
          <div className="row">
            <button type="button" onClick={() => router.push(`/games/${double.game_id}`)} disabled={pending}>
              Yes, don&apos;t save
            </button>
            <button type="button" onClick={() => save(double.result, true)} disabled={pending}>
              {pending ? "Saving…" : "No, it's another game"}
            </button>
            <button type="button" className="link" onClick={() => setDouble(null)}>
              Go back and edit
            </button>
          </div>
        </div>
      ) : askResult ? (
        <div className="card notice stack" ref={showQuestion} role="alertdialog" aria-label="No winner picked">
          <strong>No winner picked. What happened?</strong>
          <div className="small muted">Draws and unfinished games are saved but don&apos;t count in stats.</div>
          <div className="row">
            <button type="button" onClick={() => save("unfinished")} disabled={pending}>
              Unfinished / still going
            </button>
            <button type="button" onClick={() => save("draw")} disabled={pending}>
              It was a draw
            </button>
            <button type="button" className="link" onClick={() => setAskResult(false)}>
              Go back and pick the winner
            </button>
          </div>
        </div>
      ) : (
        <div className="save-bar">
          <span className="small save-status">{confirmDiscard ? (gameId ? "Are you sure? Your changes won't be saved." : "Are you sure? This game won't be saved.") : saveStatus}</span>
          {confirmDiscard && (
            <button type="button" className="quiet" onClick={() => setConfirmDiscard(false)}>
              Keep editing
            </button>
          )}
          <button type="button" className="quiet" onClick={discard} disabled={pending}>
            {confirmDiscard ? "Yes, cancel" : "Cancel"}
          </button>
          <button className="primary" type="submit" disabled={pending}>
            {pending ? "Saving…" : gameId ? "Save changes" : "Save game"}
          </button>
        </div>
      )}
    </form>
  );
}
