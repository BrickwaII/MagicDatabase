import Link from "next/link";
import { AutoForm } from "@/components/AutoForm";
import { headToHead, headToHeadGrid, playerStats, type HeadToHead, type StatsFilter } from "@/lib/stats";
import { playerHref, statsHref, toggleCompare, type SearchParams } from "@/lib/statsUrl";
import type { GameWithSeats } from "@/lib/schema";
import { H2HGrid } from "@/components/charts/H2HGrid";
import { BracketChips, PodChips, RuleChips } from "./FilterBits";

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** "Henry vs Curtis": the star of Compare. */
function H2HCard({ h, name, mine }: { h: HeadToHead; name: (id: string) => string; mine: boolean }) {
  const decided = h.aWins + h.bWins;
  const share = decided ? h.aWins / decided : 0.5;
  const a = name(h.a);
  const b = name(h.b);
  return (
    <div className={`card h2h${mine ? "" : " small-h2h"}`}>
      <div className="h2h-title">
        <span className="h2h-a">{a}</span> <span className="muted">vs</span> {b}
      </div>
      {h.together === 0 ? (
        <p className="muted">No games against each other{mine ? " yet" : ""} with these filters.</p>
      ) : (
        <>
          <div className="h2h-sub">
            {h.together} {h.together === 1 ? "game" : "games"} against each other
          </div>
          <div className="h2h-row">
            <div className="h2h-n h2h-a">
              <b>{h.aWins}</b>
              <span>{a} won</span>
            </div>
            <div className="h2h-bar" role="img" aria-label={`${a} won ${h.aWins}, ${b} won ${h.bWins}, someone else ${h.otherWins}`}>
              {h.aWins > 0 && <i className="a" style={{ flexGrow: h.aWins }} />}
              {h.otherWins > 0 && <i className="o" style={{ flexGrow: h.otherWins }} />}
              {h.bWins > 0 && <i className="b" style={{ flexGrow: h.bWins }} />}
            </div>
            <div className="h2h-n">
              <b>{h.bWins}</b>
              <span>{b} won</span>
            </div>
          </div>
          <p className="small muted h2h-foot">
            {h.otherWins > 0 && <>{h.otherWins} won by someone else · </>}
            {decided > 0
              ? share === 0.5
                ? "Dead even in the games one of you won"
                : `${share > 0.5 ? a : b} won ${pct(Math.max(share, 1 - share))} of the games one of you won`
              : "Neither of you has won one yet"}
            {h.together < 10 && " · small sample"}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * Compare: you first, always. Head-to-head leads; below it only games, wins and win %.
 * Its own params: `with` (people added, in click order), `pod`, `bracket`, `norule`.
 */
export function CompareView({
  sp,
  me,
  others,
  games,
  filter,
  name,
  mainPlayers,
  quietPlayers,
  rules,
}: {
  sp: SearchParams;
  me: string;
  others: string[];
  games: GameWithSeats[];
  filter: Required<StatsFilter>;
  name: (id: string) => string;
  mainPlayers: { player_id: string; display_name: string }[];
  quietPlayers: { player_id: string; display_name: string }[];
  rules: { id: string; name: string }[];
}) {
  const everyone = { ...filter, ignoredPlayers: [] };
  const stat = new Map(playerStats(games, everyone).map((s) => [s.player_id, s]));
  const ids = [me, ...others];
  const withHref = (id: string) => statsHref(sp, { with: toggleCompare(others, id) });
  const moreOn = filter.podSizes.length + filter.brackets.length + filter.ignoredRules.length > 0;
  const chip = (p: { player_id: string; display_name: string }) => {
    const on = others.includes(p.player_id);
    return (
      <Link key={p.player_id} href={withHref(p.player_id)} className={`chip${on ? " on" : ""}`} scroll={false} aria-pressed={on}>
        {p.display_name} {on ? "✕" : "+"}
      </Link>
    );
  };
  const pairs: HeadToHead[] = [];
  for (let i = 0; i < others.length; i++) for (let j = i + 1; j < others.length; j++) pairs.push(headToHead(games, others[i], others[j], everyone));

  return (
    <div className="stack">
      <div className="card stack compare-pick">
        <h2 style={{ margin: 0 }}>Who do you want to compare yourself to?</h2>
        <div className="chips">{mainPlayers.filter((p) => p.player_id !== me).map(chip)}</div>
        {quietPlayers.length > 0 && (
          <details className="more-chips" open={quietPlayers.some((p) => others.includes(p.player_id))}>
            <summary className="small muted">{quietPlayers.length} who haven&apos;t played lately</summary>
            <div className="chips">{quietPlayers.filter((p) => p.player_id !== me).map(chip)}</div>
          </details>
        )}
        <AutoForm key={JSON.stringify(sp)} className="stats-filters compare-more">
          <input type="hidden" name="view" value="compare" />
          {others.map((id) => (
            <input key={id} type="hidden" name="with" value={id} />
          ))}
          <details className="more-filters" open={moreOn}>
            <summary className="small">More filters{moreOn ? <span className="badge count">on</span> : null}</summary>
            <PodChips on={filter.podSizes} />
            <BracketChips on={filter.brackets} />
            <RuleChips on={filter.ignoredRules} rules={rules} />
            {moreOn && (
              <Link href={statsHref({ view: "compare", with: others }, {})} className="small clear">
                Reset filters
              </Link>
            )}
          </details>
        </AutoForm>
      </div>

      {others.map((id) => (
        <H2HCard key={id} h={headToHead(games, me, id, everyone)} name={name} mine />
      ))}

      {pairs.length > 0 && (
        <details className="more-chips">
          <summary className="small muted">
            {pairs.length === 1 ? "Between the others" : `Everyone against everyone (${ids.length} people)`}
          </summary>
          {pairs.length === 1 ? (
            <div className="h2h-grid">
              <H2HCard h={pairs[0]} name={name} mine={false} />
            </div>
          ) : (
            <div className="card">
              <H2HGrid ids={ids} grid={headToHeadGrid(games, ids, everyone)} name={name} me={me} />
            </div>
          )}
        </details>
      )}

      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="compare">
          <thead>
            <tr>
              <th />
              {ids.map((id) => (
                <th key={id}>
                  <Link href={playerHref(id)}>{name(id)}</Link>
                  {id === me ? (
                    <span className="muted"> (you)</span>
                  ) : (
                    <Link href={withHref(id)} className="muted remove" scroll={false} aria-label={`Remove ${name(id)}`} title="Remove">
                      {" "}
                      ✕
                    </Link>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Games</th>
              {ids.map((id) => (
                <td key={id}>{stat.get(id)?.games ?? 0}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">Wins</th>
              {ids.map((id) => (
                <td key={id}>{stat.get(id)?.wins ?? 0}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">Win %</th>
              {ids.map((id) => (
                <td key={id}>{stat.get(id) ? `${(stat.get(id)!.winRate * 100).toFixed(1)}%` : "—"}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
