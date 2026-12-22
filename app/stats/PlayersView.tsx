import Link from "next/link";
import { AutoForm } from "@/components/AutoForm";
import { Fold } from "@/components/Fold";
import { SortTable, type SortColumn, type SortRow } from "@/components/SortTable";
import { countedGames, gamesByMonth, headToHeadGrid, playerSeries, playerStats, rollingRate, wilson, type StatsFilter } from "@/lib/stats";
import { BigNumbers } from "@/components/charts/BigNumbers";
import { BarRows } from "@/components/charts/BarRows";
import { MonthBars } from "@/components/charts/MonthBars";
import { TrendLine } from "@/components/charts/TrendLine";
import { H2HGrid } from "@/components/charts/H2HGrid";
import { POD_SIZES } from "@/lib/schema";
import { playerHref, statsHref, tabHref, type SearchParams } from "@/lib/statsUrl";
import type { GameWithSeats } from "@/lib/schema";
import { BracketChips, GuestsChip, MinGames, PodChips, RuleChips } from "./FilterBits";

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
type P = { player_id: string; display_name: string };

export const PLAYERS_MIN = 5;
/** Win % trends use the last this-many games at each point. */
const TREND_WINDOW = 20;
/** How many players the head-to-head grid shows (most games first). */
const GRID_SIZE = 8;

const COLUMNS: SortColumn[] = [
  { label: "Player" },
  { label: "Games", num: true, descFirst: true, bar: "max" },
  { label: "Wins", num: true, descFirst: true, hidePhone: true },
  { label: "Win %", num: true, descFirst: true, bar: "ratio" },
  { label: "vs fair", num: true, descFirst: true },
  { label: "Trend", num: true, descFirst: true, hidePhone: true },
];

/**
 * Players: the leaderboard. Its own params: `players` (show only), `pod`, `min`,
 * and under More filters `guests`, `bracket`, `norule`.
 */
export function PlayersView({
  sp,
  me,
  picked,
  guests,
  min,
  games,
  filter,
  name,
  mainPlayers,
  quietPlayers,
  rules,
}: {
  sp: SearchParams;
  me: string;
  picked: string[];
  guests: boolean;
  min: number;
  games: GameWithSeats[];
  filter: Required<StatsFilter>;
  name: (id: string) => string;
  mainPlayers: P[];
  quietPlayers: P[];
  rules: { id: string; name: string }[];
}) {
  const stats = playerStats(games, filter);
  const row = (s: (typeof stats)[number]): SortRow => {
    const r = wilson(s.wins, s.games);
    const trend = rollingRate(playerSeries(games, s.player_id, filter), TREND_WINDOW);
    return {
      key: s.player_id,
      cells: [
        <Link key="n" href={playerHref(s.player_id)}>{name(s.player_id)}</Link>,
        s.games,
        s.wins,
        pct(s.winRate),
        <span key="f" className={`fair${s.wins >= s.expected ? " up" : ""}`} title={`${s.wins} wins against a fair ${s.expected.toFixed(1)}`}>
          ×{(s.expected ? s.wins / s.expected : 0).toFixed(2)}
        </span>,
        <TrendLine key="t" points={trend} reference={s.winRate} mini highlight={s.player_id === me} />,
      ],
      // Trend sorts by the win % over the latest games.
      sort: [name(s.player_id), s.games, s.wins, s.winRate, s.expected ? s.wins / s.expected : 0, trend.length > 1 ? trend[trend.length - 1].rate : null],
      range: { col: 3, lo: r.lo, hi: r.hi },
    };
  };
  const ranked = stats.filter((s) => s.games >= min).map(row);
  const few = stats.filter((s) => s.games < min).map(row);
  // Summary and charts.
  const counted = countedGames(games, filter);
  const mine = stats.find((s) => s.player_id === me);
  // Best = highest low end of the likely range (5+ games), so a steady record beats a lucky few games.
  const top = stats
    .filter((s) => s.games >= Math.max(min, 5))
    .sort((a, b) => wilson(b.wins, b.games).lo - wilson(a.wins, a.games).lo || b.games - a.games)[0];
  const myTrend = rollingRate(playerSeries(games, me, filter), TREND_WINDOW);
  // Grid: you first, then the most games.
  const gridIds = [...stats]
    .filter((s) => s.games >= min)
    .sort((a, b) => Number(b.player_id === me) - Number(a.player_id === me) || b.games - a.games)
    .slice(0, GRID_SIZE)
    .map((s) => s.player_id);
  const pods = POD_SIZES.map((n) => {
    const gs = counted.filter((g) => g.seats.length === n);
    return { n, games: gs.length, mine: gs.filter((g) => g.seats.some((x) => x.player_id === me)).length };
  }).filter((p) => p.games > 0);
  const moreOn = filter.brackets.length + filter.ignoredRules.length > 0 || guests;
  const filtersOn = moreOn || filter.podSizes.length > 0 || picked.length > 0 || min !== PLAYERS_MIN;
  const chip = (p: P) => (
    <label key={p.player_id} className={`chip${picked.includes(p.player_id) ? " on" : ""}`}>
      <input type="checkbox" name="players" value={p.player_id} defaultChecked={picked.includes(p.player_id)} /> {p.display_name}
    </label>
  );

  return (
    <>
      <Fold id="stats" label={<>Filters{filtersOn ? <span className="badge count">on</span> : null}</>}>
        <AutoForm key={JSON.stringify(sp)} className="card stats-filters">
          <div className="fgroup">
            <span className="lbl small muted">
              Show only these players{" · "}
              <Link href={statsHref(sp, { players: me })}>Just me</Link>
              {picked.length > 0 && (
                <>
                  {" · "}
                  <Link href={statsHref(sp, { players: null })}>Everyone</Link>
                </>
              )}
            </span>
            <div className="chips">{mainPlayers.map(chip)}</div>
            {quietPlayers.length > 0 && (
              <details className="more-chips" open={quietPlayers.some((p) => picked.includes(p.player_id))}>
                <summary className="small muted">{quietPlayers.length} who haven&apos;t played lately</summary>
                <div className="chips">{quietPlayers.map(chip)}</div>
              </details>
            )}
          </div>
          <PodChips on={filter.podSizes} />
          <MinGames value={min} />
          <details className="more-filters" open={moreOn}>
            <summary className="small">More filters{moreOn ? <span className="badge count">on</span> : null}</summary>
            <GuestsChip on={guests} />
            <BracketChips on={filter.brackets} />
            <RuleChips on={filter.ignoredRules} rules={rules} />
          </details>
          {filtersOn && (
            <Link href={tabHref("players")} className="small clear">
              Reset filters
            </Link>
          )}
        </AutoForm>
      </Fold>

      {counted.length > 0 && (
        <BigNumbers
          items={[
            { value: counted.length, label: "games" },
            { value: stats.length, label: "players" },
            ...(mine
              ? [
                  {
                    value: pct(mine.winRate),
                    label: top?.player_id === me ? "your win rate: the best" : "your win rate",
                    sub: `${mine.wins} wins in ${mine.games} games`,
                    highlight: true,
                  },
                ]
              : []),
            ...(top && top.player_id !== me ? [{ value: pct(top.winRate), label: `best: ${name(top.player_id)}`, sub: `${top.wins} of ${top.games}` }] : []),
          ]}
        />
      )}
      <SortTable columns={COLUMNS} rows={ranked} initial={{ col: 1, desc: true }} empty="No one has enough games with these filters." />
      <p className="small muted" style={{ margin: 0 }}>
        The thin line on each Win % bar is the likely range: with only a few games a win rate could really be a lot higher or lower.
        {" "}
        vs fair = wins ÷ the wins you&apos;d expect with even chances (1 in 3 at a 3-player table, 1 in 4 at a 4-player table…), so mixed pod sizes
        compare fairly: ×1.00 is exactly a fair share.
        <span className="hide-phone"> Trend is the win % over each run of {TREND_WINDOW} games; the dashed line is that player&apos;s overall win %.</span>
      </p>
      {few.length > 0 && (
        <details className="under-min">
          <summary className="small">
            {few.length} {few.length === 1 ? "player" : "players"} with fewer than {min} games
          </summary>
          <SortTable columns={COLUMNS} rows={few} initial={{ col: 1, desc: true }} />
        </details>
      )}

      {counted.length > 0 && (
        <div className="stats-panels">
          {myTrend.length > 1 && mine && (
            <div className="card">
              <h3>Your win rate over time</h3>
              <TrendLine points={myTrend} reference={mine.winRate} referenceLabel="your overall" caption={`last ${TREND_WINDOW} games at each point`} highlight />
            </div>
          )}
          <div className="card">
            <h3>Games per month</h3>
            <MonthBars months={gamesByMonth(games, me, filter)} />
          </div>
          {pods.length > 1 && (
            <div className="card">
              <h3>Pod sizes</h3>
              <BarRows
                rows={pods.map((p) => ({
                  key: String(p.n),
                  label: `${p.n}-player`,
                  note: `you played ${p.mine}`,
                  value: p.games,
                  display: p.games,
                }))}
              />
            </div>
          )}
        </div>
      )}

      {gridIds.length > 2 && (
        <div className="card">
          <h3>Head-to-head</h3>
          <H2HGrid ids={gridIds} grid={headToHeadGrid(games, gridIds, filter)} name={name} me={me} />
        </div>
      )}
    </>
  );
}
