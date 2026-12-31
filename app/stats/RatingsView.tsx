import Link from "next/link";
import { AutoForm } from "@/components/AutoForm";
import { ratingsFor, runningElo, winChance, type DeckRating } from "@/lib/ratings";
import { FormChart } from "@/components/charts/FormChart";
import { compactName, GUEST_PLAYER_ID, type Deck, type GameWithSeats } from "@/lib/schema";
import { playerHref, statsHref, tabHref, type SearchParams } from "@/lib/statsUrl";
import { MinGames } from "./FilterBits";

export const RATINGS_MIN = 15;
/** Decks need this many games to be listed. */
const DECK_MIN = 5;

const signed = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x))}`;

interface RangeRow {
  key: string;
  label: React.ReactNode;
  sub?: React.ReactNode;
  value: number;
  lo: number;
  hi: number;
  display: string;
  highlight?: boolean;
}

/** Dot-and-range rows on one shared scale, with a line at the average. */
function RangeRows({ rows, centre, centreLabel }: { rows: RangeRow[]; centre: number; centreLabel: string }) {
  if (rows.length === 0) return null;
  const lo = Math.min(centre, ...rows.map((r) => r.lo));
  const hi = Math.max(centre, ...rows.map((r) => r.hi));
  const pad = (hi - lo) * 0.04 || 1;
  const pos = (v: number) => `${((v - lo + pad) / (hi - lo + 2 * pad)) * 100}%`;
  return (
    <div className="range-rows">
      {rows.map((r) => (
        <div key={r.key} className={`range-row${r.highlight ? " hl" : ""}`}>
          <div className="rr-label">
            {r.label}
            {r.sub && <span className="small muted"> {r.sub}</span>}
          </div>
          <div className="rr-track" title={`${r.display} (likely ${Math.round(r.lo)}–${Math.round(r.hi)})`}>
            <span className="rr-centre" style={{ left: pos(centre) }} />
            <span className="rr-range" style={{ left: pos(r.lo), width: `calc(${pos(r.hi)} - ${pos(r.lo)})` }} />
            <span className="rr-dot" style={{ left: pos(r.value) }} />
          </div>
          <div className="rr-num">{r.display}</div>
        </div>
      ))}
      <div className="range-row rr-axis small muted">
        <div />
        <div className="rr-track">
          <span style={{ left: pos(centre) }}>{centreLabel}</span>
        </div>
        <div />
      </div>
    </div>
  );
}

/**
 * Ratings: one number per player that allows for who they played and which seat they had,
 * and for decks, how each does against its pilot's usual. Params: `min`, `pilot`.
 */
export function RatingsView({
  sp,
  me,
  pilot,
  min,
  games,
  name,
  decks,
  pickable,
}: {
  sp: SearchParams;
  me: string;
  /** A player id, or "all". */
  pilot: string;
  min: number;
  games: GameWithSeats[];
  name: (id: string) => string;
  decks: Map<string, Deck>;
  pickable: { player_id: string; display_name: string }[];
}) {
  const r = ratingsFor(games);
  if (r.games === 0) return <p className="muted">No games to rate yet.</p>;
  const mine = r.players.find((p) => p.player_id === me);
  const shown = r.players.filter((p) => p.games >= min);
  const few = r.players.filter((p) => p.games < min);
  const elo = runningElo(games);
  const formIds = shown.map((p) => p.player_id).filter((id) => id !== GUEST_PLAYER_ID);
  const playerLabel = (id: string) =>
    id === GUEST_PLAYER_ID ? <span className="muted">Guests (pooled)</span> : <Link href={playerHref(id)}>{name(id)}</Link>;

  const all = pilot === "all";
  const deckName = (d: DeckRating) => {
    const deck = decks.get(d.key);
    if (deck) return compactName(deck);
    return d.key.startsWith("guest:") ? d.key.slice(6).replace(/\b\w/g, (c) => c.toUpperCase()) || "Unknown guest deck" : "No deck recorded";
  };
  const deckRows = r.decks
    .filter((d) => d.games >= DECK_MIN && (all ? true : d.pilot === pilot) && !d.key.startsWith("unknown:"))
    .sort((a, b) => (all ? name(a.pilot).localeCompare(name(b.pilot)) : 0) || b.vsPilot - a.vsPilot);
  const clear = deckRows.filter((d) => d.vsLo > 0 || d.vsHi < 0);
  const whose = all ? "everyone's" : pilot === me ? "your" : `${name(pilot)}'s`;
  const seg = (label: string, value: string | null, on: boolean) => (
    <Link href={statsHref(sp, { pilot: value })} className={on ? "on" : ""} scroll={false} aria-current={on || undefined}>
      {label}
    </Link>
  );

  return (
    <div className="stack">
      <div className="card ratings-intro">
        <p style={{ margin: 0 }}>
          A rating allows for <b>who you played against</b> and <b>which seat you sat in</b>, so beating a strong table counts for more. 1500 is
          the average player. The bar is the likely range: where two bars overlap, those players can&apos;t really be told apart yet.
        </p>
        {mine && (
          <p className="small" style={{ margin: "8px 0 0" }}>
            You: <b style={{ color: "var(--accent)" }}>{Math.round(mine.rating)}</b>{" "}
            <span className="muted">
              ({Math.round(mine.lo)}–{Math.round(mine.hi)}), about {Math.round(winChance(mine.rating, 3) * 100)}% to win a 4-player table of
              average players.
            </span>
          </p>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "end", flexWrap: "wrap", gap: 8 }}>
          <h2 style={{ margin: 0 }}>Players</h2>
          <AutoForm key={JSON.stringify(sp)} className="row ratings-min">
            <input type="hidden" name="view" value="ratings" />
            {sp.pilot && <input type="hidden" name="pilot" value={String(sp.pilot)} />}
            <MinGames value={min} />
          </AutoForm>
        </div>
        <RangeRows
          centre={1500}
          centreLabel="1500 = average"
          rows={shown.map((p) => ({
            key: p.player_id,
            label: playerLabel(p.player_id),
            sub: p.player_id === GUEST_PLAYER_ID ? `${p.games} seats` : `${p.games} games`,
            value: p.rating,
            lo: p.lo,
            hi: p.hi,
            display: String(Math.round(p.rating)),
            highlight: p.player_id === me,
          }))}
        />
        {few.length > 0 && (
          <p className="small muted" style={{ margin: "8px 0 0" }}>
            {few.length} {few.length === 1 ? "player has" : "players have"} fewer than {min} games and {few.length === 1 ? "isn't" : "aren't"} shown
            {min > 0 && (
              <>
                {" "}
                (<Link href={statsHref(sp, { min: "0" })}>show everyone</Link>)
              </>
            )}
            .
          </p>
        )}
      </div>

      {formIds.length > 0 && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Form over time</h2>
          <p className="small muted" style={{ marginTop: 0 }}>
            A running rating: everyone starts at 1500 and moves after each game, up for a win against the odds, down for a loss. Unlike the
            ratings above it forgets, so it shows who is hot or cold.
          </p>
          <FormChart elo={elo} ids={formIds} me={me} name={name} />
        </div>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>Decks against their pilot&apos;s usual</h2>
        <div className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          <div className="seg seg-links">
            {seg("Mine", null, pilot === me)}
            {seg("Everyone", "all", all)}
          </div>
          <AutoForm key={`p-${JSON.stringify(sp)}`}>
            <input type="hidden" name="view" value="ratings" />
            {sp.min && <input type="hidden" name="min" value={String(sp.min)} />}
            <select name="pilot" defaultValue={!all && pilot !== me ? pilot : ""} aria-label="Someone else's decks">
              <option value="">Someone else…</option>
              {pickable
                .filter((p) => p.player_id !== me)
                .map((p) => (
                  <option key={p.player_id} value={p.player_id}>
                    {p.display_name}
                  </option>
                ))}
            </select>
          </AutoForm>
        </div>
        <p className="small muted" style={{ marginTop: 0 }}>
          Almost every deck is played by its owner, so a deck can only be judged against the same pilot&apos;s other decks. 0 = that pilot&apos;s
          usual; + means the deck wins more than they usually do. Decks with {DECK_MIN}+ games.
        </p>
        {deckRows.length === 0 ? (
          <p className="muted">No decks with {DECK_MIN}+ games here.</p>
        ) : (
          <>
            <RangeRows
              centre={0}
              centreLabel="pilot's usual"
              rows={deckRows.map((d) => ({
                key: d.key,
                label: d.key.startsWith("guest:") ? deckName(d) : <Link href={`/decks/${encodeURIComponent(d.key)}`} title={decks.get(d.key)?.name}>{deckName(d)}</Link>,
                sub: `${all ? `${name(d.pilot)} · ` : ""}${d.wins} of ${d.games}`,
                value: d.vsPilot,
                lo: d.vsLo,
                hi: d.vsHi,
                display: signed(d.vsPilot),
              }))}
            />
            <p className="small muted" style={{ margin: "8px 0 0" }}>
              {clear.length === 0
                ? `None of ${whose} decks clearly beats or trails its pilot's usual yet: every range crosses 0.`
                : `${clear.length} of ${deckRows.length} clearly ${clear.length === 1 ? "differs" : "differ"} from the pilot's usual (range clear of 0).`}
            </p>
          </>
        )}
      </div>

      <p className="small muted">
        How it&apos;s worked out: every game at once, as &quot;who won out of this table&quot;, allowing for player, deck and seat. Ratings are
        pulled towards average until there are enough games to say otherwise. {r.games} games rated; guests count as one player.{" "}
        <Link href={tabHref("seats")}>Turn order</Link> covers the seat effect on its own.
      </p>
    </div>
  );
}
