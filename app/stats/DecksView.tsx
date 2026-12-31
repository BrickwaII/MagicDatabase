import { deckSymbol } from "@/lib/symbols";
import Link from "next/link";
import { AutoForm } from "@/components/AutoForm";
import { Fold } from "@/components/Fold";
import { Pips } from "@/components/Pips";
import { SortTable, type SortColumn, type SortRow } from "@/components/SortTable";
import { colorRank } from "@/lib/colors";
import { bracketStats, colorStats, deckStats, wilson, type GroupStat, type StatsFilter } from "@/lib/stats";
import { BarRows } from "@/components/charts/BarRows";
import { DeckScatter } from "@/components/charts/DeckScatter";
import { statsHref, type SearchParams } from "@/lib/statsUrl";
import type { Deck, GameWithSeats } from "@/lib/schema";
import { BracketChips, GuestsChip, MinGames, PodChips, RuleChips } from "./FilterBits";

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
type P = { player_id: string; display_name: string };
const WUBRG = ["W", "U", "B", "R", "G"] as const;
const COLOR_NAME: Record<string, string> = { W: "White", U: "Blue", B: "Black", R: "Red", G: "Green", C: "Colorless" };
/** The bracket panel shows only once this share of plays is on decks with a bracket set. */
const BRACKET_SHARE = 0.3;

export const DECKS_MIN = 3;

/**
 * Decks: yours by default, or one player's, or everyone's. Its own params:
 * `scope` (none = mine, "all", or a player id), `pod`, `min`, and under More
 * filters `color`, `active`, `guests`, `bracket`, `norule`.
 */
export function DecksView({
  sp,
  me,
  scope,
  guests,
  min,
  games,
  filter,
  name,
  decks,
  pickable,
  rules,
}: {
  sp: SearchParams;
  me: string;
  scope: string;
  guests: boolean;
  min: number;
  games: GameWithSeats[];
  filter: Required<StatsFilter>;
  name: (id: string) => string;
  decks: Map<string, Deck>;
  pickable: P[];
  rules: { id: string; name: string }[];
}) {
  const colors = [sp.color ?? []].flat().filter((c): c is (typeof WUBRG)[number] => (WUBRG as readonly string[]).includes(c));
  const activeOnly = sp.active === "1";
  const all = scope === "all";
  const stats = deckStats(games, filter).filter((s) => {
    if (!all && s.player_id !== scope) return false;
    const d = decks.get(s.deck_id);
    if (activeOnly && d && !d.active) return false;
    if (colors.length && !colors.every((c) => (d?.colors ?? "").toUpperCase().includes(c))) return false;
    return true;
  });

  const columns: SortColumn[] = [
    { label: "Deck" },
    { label: "Colors", hidePhone: true },
    ...(all ? [{ label: "Pilot" }] : []),
    { label: "Games", num: true, descFirst: true, bar: "max" },
    { label: "Wins", num: true, descFirst: true, hidePhone: true },
    { label: "Win %", num: true, descFirst: true, bar: "ratio" },
    { label: "Last played", descFirst: true, hidePhone: true },
  ];
  const winCol = all ? 5 : 4;
  const gamesCol = all ? 3 : 2;
  const row = (s: (typeof stats)[number]): SortRow => {
    const d = decks.get(s.deck_id);
    const r = wilson(s.wins, s.games);
    const deckCell = (
      <span key="deck">
        <Link href={`/decks/${encodeURIComponent(s.deck_id)}`}>
          <strong>{d?.name ?? s.deck_id}</strong>
        </Link>
        {d && d.owner_player_id !== s.player_id && <span className="small muted"> ({name(d.owner_player_id)}&apos;s)</span>}
        {d && !d.active && <span className="small muted"> · retired</span>}
      </span>
    );
    const pips = d ? <Pips key="colors" colors={d.colors} symbol={deckSymbol(d)} /> : "";
    return {
      key: `${s.player_id}|${s.deck_id}`,
      cells: [deckCell, pips, ...(all ? [name(s.player_id)] : []), s.games, s.wins, pct(s.winRate), s.lastPlayed],
      sort: [d?.name ?? s.deck_id, d ? colorRank(d.colors) : 99, ...(all ? [name(s.player_id)] : []), s.games, s.wins, s.winRate, s.lastKey],
      range: { col: winCol, lo: r.lo, hi: r.hi },
    };
  };
  const ranked = stats.filter((s) => s.games >= min);
  const few = stats.filter((s) => s.games < min);

  // Summary: decks, games, wins, and the best deck with enough games.
  const totalGames = stats.reduce((a, s) => a + s.games, 0);
  const totalWins = stats.reduce((a, s) => a + s.wins, 0);
  // Best = highest low end of the likely range (5+ games), so 9 of 12 beats a lucky 4 of 4.
  const best = [...ranked].filter((s) => s.games >= 5).sort((a, b) => wilson(b.wins, b.games).lo - wilson(a.wins, a.games).lo || b.games - a.games)[0];
  const bestDeck = best && decks.get(best.deck_id);

  const moreOn = colors.length > 0 || activeOnly || guests || filter.brackets.length + filter.ignoredRules.length > 0;
  const filtersOn = moreOn || filter.podSizes.length > 0 || min !== DECKS_MIN;
  const seg = (label: string, value: string | null, on: boolean) => (
    <Link href={statsHref(sp, { scope: value })} className={on ? "on" : ""} scroll={false} aria-current={on || undefined}>
      {label}
    </Link>
  );
  const brackets = bracketStats(stats, (id) => decks.get(id)?.bracket);
  const bracketShare = totalGames ? brackets.filter((b) => b.key).reduce((a, b) => a + b.games, 0) / totalGames : 0;
  const groupRows = (gs: GroupStat[], label: (key: string) => React.ReactNode) =>
    gs.map((g) => ({
      key: g.key || "none",
      label: label(g.key),
      note: `${g.games} games`,
      value: g.games,
      display: g.games ? `${Math.round((g.wins / g.games) * 100)}%` : "—",
    }));
  const whose = all ? "Everyone's decks" : scope === me ? "Your decks" : `${name(scope)}'s decks`;

  return (
    <>
      <AutoForm key={JSON.stringify(sp)} className="stack decks-form">
        <input type="hidden" name="view" value="decks" />
        <div className="card stats-filters">
          <div className="fgroup">
            <span className="lbl small muted">Whose decks</span>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <div className="seg seg-links">
                {seg("Mine", null, scope === me)}
                {seg("Everyone", "all", all)}
              </div>
              {all && <input type="hidden" name="scope" value="all" />}
              <select name="scope" defaultValue={!all && scope !== me ? scope : ""} aria-label="Someone else's decks">
                <option value="">Someone else…</option>
                {pickable
                  .filter((p) => p.player_id !== me)
                  .map((p) => (
                    <option key={p.player_id} value={p.player_id}>
                      {p.display_name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
        </div>

        <Fold id="stats-decks" label={<>Filters{filtersOn ? <span className="badge count">on</span> : null}</>}>
          <div className="card stats-filters">
          <PodChips on={filter.podSizes} />
          <MinGames value={min} />
          <details className="more-filters" open={moreOn}>
            <summary className="small">More filters{moreOn ? <span className="badge count">on</span> : null}</summary>
            <div className="fgroup">
              <span className="lbl small muted">Colors (decks with all of these)</span>
              <div className="chips">
                {WUBRG.map((c) => (
                  <label key={c} className={`chip${colors.includes(c) ? " on" : ""}`}>
                    <input type="checkbox" name="color" value={c} defaultChecked={colors.includes(c)} /> <Pips colors={c} />
                  </label>
                ))}
              </div>
            </div>
            <div className="fgroup">
              <span className="lbl small muted">Retired decks</span>
              <div className="chips">
                <label className={`chip${activeOnly ? " on" : ""}`}>
                  <input type="checkbox" name="active" value="1" defaultChecked={activeOnly} /> Active decks only
                </label>
              </div>
            </div>
            {all && <GuestsChip on={guests} />}
            <BracketChips on={filter.brackets} />
            <RuleChips on={filter.ignoredRules} rules={rules} />
          </details>
          {filtersOn && (
            <Link href={statsHref({ view: "decks", scope: sp.scope }, {})} className="small clear">
              Reset filters
            </Link>
          )}
          </div>
        </Fold>
      </AutoForm>

      {stats.length > 0 && (
        <div className="stats-sum">
          <div>
            <b>{stats.length}</b>
            <span>{whose}</span>
          </div>
          <div>
            <b>{totalGames}</b>
            <span>{all ? "times played" : "games"}</span>
          </div>
          <div>
            <b>{totalGames ? `${Math.round((totalWins / totalGames) * 100)}%` : "—"}</b>
            <span>
              {totalWins} {totalWins === 1 ? "win" : "wins"}
            </span>
          </div>
          {best && bestDeck && (
            <div className="best">
              <b>
                <Pips colors={bestDeck.colors} symbol={deckSymbol(bestDeck)} /> {bestDeck.name}
              </b>
              <span>
                best: {best.wins} of {best.games} ({pct(best.winRate)})
                {all && ` · ${name(best.player_id)}`}
              </span>
            </div>
          )}
        </div>
      )}

      <SortTable key={`ranked-${scope}`} columns={columns} rows={ranked.map(row)} initial={{ col: gamesCol, desc: true }} empty="No decks with enough games match these filters." sortChips />
      {few.length > 0 && (
        <details className="under-min">
          <summary className="small">
            {few.length} {few.length === 1 ? "deck" : "decks"} with fewer than {min} games
          </summary>
          <SortTable key={`few-${scope}`} columns={columns} rows={few.map(row)} initial={{ col: gamesCol, desc: true }} />
        </details>
      )}

      {stats.length > 0 && (
        <div className="stats-panels">
          {ranked.length >= 3 && (
            <div className="card wide">
              <h3>Which decks win</h3>
              <DeckScatter
                average={totalGames ? totalWins / totalGames : 0}
                points={ranked.map((s) => {
                  const r = wilson(s.wins, s.games);
                  const d = decks.get(s.deck_id);
                  return {
                    key: `${s.player_id}|${s.deck_id}`,
                    label: `${d?.name ?? s.deck_id}${all ? ` (${name(s.player_id)})` : ""}`,
                    short: d?.short_name && `${d.short_name}${all ? ` (${name(s.player_id)})` : ""}`,
                    href: `/decks/${encodeURIComponent(s.deck_id)}`,
                    games: s.games,
                    winRate: s.winRate,
                    lo: r.lo,
                    hi: r.hi,
                  };
                })}
              />
            </div>
          )}
          <div className="card">
            <h3>Colors played</h3>
            <BarRows rows={groupRows(colorStats(stats, (id) => decks.get(id)?.colors), (k) => <><Pips colors={k} /> {COLOR_NAME[k]}</>)} />
            <p className="small muted" style={{ margin: "6px 0 0" }}>
              Bar = games; a deck counts once for each of its colors. The number is the win %.
            </p>
          </div>
          {bracketShare >= BRACKET_SHARE && (
            <div className="card">
              <h3>Deck brackets</h3>
              <BarRows rows={groupRows(brackets, (k) => (k ? `Bracket ${k}` : "Not set"))} />
            </div>
          )}
        </div>
      )}
    </>
  );
}
