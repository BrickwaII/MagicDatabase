import Link from "next/link";
import { AutoForm } from "@/components/AutoForm";
import { Fold } from "@/components/Fold";
import { SortTable, type SortColumn, type SortRow } from "@/components/SortTable";
import { playerStats, wilson, type StatsFilter } from "@/lib/stats";
import { playerHref, statsHref, tabHref, type SearchParams } from "@/lib/statsUrl";
import type { GameWithSeats } from "@/lib/schema";
import { BracketChips, GuestsChip, MinGames, PodChips, RuleChips } from "./FilterBits";

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
type P = { player_id: string; display_name: string };

export const PLAYERS_MIN = 5;

const COLUMNS: SortColumn[] = [
  { label: "Player" },
  { label: "Games", num: true, descFirst: true, bar: "max" },
  { label: "Wins", num: true, descFirst: true },
  { label: "Win %", num: true, descFirst: true, bar: "ratio" },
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
    return {
      key: s.player_id,
      cells: [<Link key="n" href={playerHref(s.player_id)}>{name(s.player_id)}</Link>, s.games, s.wins, pct(s.winRate)],
      sort: [name(s.player_id), s.games, s.wins, s.winRate],
      range: { col: 3, lo: r.lo, hi: r.hi },
    };
  };
  const ranked = stats.filter((s) => s.games >= min).map(row);
  const few = stats.filter((s) => s.games < min).map(row);
  const moreOn = filter.brackets.length + filter.ignoredRules.length > 0 || guests;
  const filtersOn = moreOn || filter.podSizes.length > 0 || picked.length > 0 || min !== PLAYERS_MIN;
  const chip = (p: P) => (
    <label key={p.player_id} className={`chip${picked.includes(p.player_id) ? " on" : ""}`}>
      <input type="checkbox" name="players" value={p.player_id} defaultChecked={picked.includes(p.player_id)} /> {p.display_name}
    </label>
  );

  return (
    <>
      <Fold id="stats" always label={<>Filters{filtersOn ? <span className="badge count">on</span> : null}</>}>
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

      <SortTable columns={COLUMNS} rows={ranked} initial={{ col: 1, desc: true }} empty="No one has enough games with these filters." />
      <p className="small muted" style={{ margin: 0 }}>
        The thin line on each Win % bar is the likely range: with only a few games a win rate could really be a lot higher or lower.
      </p>
      {few.length > 0 && (
        <details className="under-min">
          <summary className="small">
            {few.length} {few.length === 1 ? "player" : "players"} with fewer than {min} games
          </summary>
          <SortTable columns={COLUMNS} rows={few} initial={{ col: 1, desc: true }} />
        </details>
      )}
    </>
  );
}
