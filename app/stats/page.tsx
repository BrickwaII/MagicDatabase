import { getYear, inYear } from "@/lib/year";
import { Fold } from "@/components/Fold";
import Link from "next/link";
import { AutoForm } from "@/components/AutoForm";
import { Pips } from "@/components/Pips";
import { SortTable, type SortRow } from "@/components/SortTable";
import { requirePlayer } from "@/lib/auth";
import { colorRank } from "@/lib/colors";
import { listGames, listPlayers, listRules } from "@/lib/data";
import { loadNames } from "@/lib/names";
import { recentPlayers } from "@/lib/deckView";
import { compareWith, playerHref, statsHref, tabHref, whoParam, type SearchParams } from "@/lib/statsUrl";
import { GUEST_PLAYER_ID } from "@/lib/schema";
import { deckStats, playerStats, summary, type StatsFilter } from "@/lib/stats";
import { BracketChips, PodChips, RuleChips } from "./FilterBits";
import { CompareView } from "./CompareView";
import { TurnOrderView } from "./TurnOrderView";

const list = (v: string | string[] | undefined) => (v === undefined ? [] : [v].flat());
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const VIEWS = ["players", "decks", "seats", "compare"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABEL: Record<View, string> = { players: "Players", decks: "Decks", seats: "Turn order", compare: "Compare" };

/**
 * Each tab owns its filters: tab links carry nothing but the tab, and each tab
 * reads only its own params, so nothing leaks from one tab into another.
 */
export default async function Stats({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const me = await requirePlayer();
  const sp = await searchParams;
  const view: View = VIEWS.includes(sp.view as View) ? (sp.view as View) : "players";
  const [allGames, players, rules, names, year] = await Promise.all([listGames(), listPlayers(), listRules(), loadNames(), getYear()]);
  const games = inYear(allGames, year);
  const isPlayer = (id: string) => id !== GUEST_PLAYER_ID && players.some((p) => p.player_id === id);
  const name = (id: string) => (id === GUEST_PLAYER_ID ? "Guest" : (names.players.get(id)?.display_name ?? id));

  // Filters every tab has (each in its own URL).
  const base = {
    podSizes: list(sp.pod).map(Number).filter(Boolean),
    brackets: list(sp.bracket),
    ignoredRules: list(sp.norule),
  };

  // Players and Decks: "Show only these players" and guests.
  const picked = view === "players" || view === "decks" ? list(sp.players).filter(isPlayer) : [];
  const guests = (view === "players" || view === "decks") && sp.guests === "1";
  const filter: Required<StatsFilter> = {
    ...base,
    ignoredPlayers: picked.length
      ? [...players.map((p) => p.player_id).filter((id) => !picked.includes(id)), ...(guests ? [] : [GUEST_PLAYER_ID])]
      : guests
        ? []
        : [GUEST_PLAYER_ID],
  };
  const sum = summary(games, filter);

  const recent = recentPlayers(allGames);
  const chipPlayers = players.filter((p) => p.player_id !== GUEST_PLAYER_ID);
  const compareIds = view === "compare" ? compareWith(sp.with, me.player_id, isPlayer) : [];
  const keep = view === "compare" ? compareIds : picked;
  const mainPlayers = chipPlayers.filter((p) => recent.has(p.player_id) || keep.includes(p.player_id) || p.player_id === me.player_id);
  const quietPlayers = chipPlayers.filter((p) => !mainPlayers.includes(p));
  const href = (changes: Record<string, string | string[] | null>) => statsHref(sp, changes);

  const tabs = (
    <div className="tabs">
      {VIEWS.map((v) => (
        <Link key={v} href={tabHref(v)} className={view === v ? "on" : ""}>
          {VIEW_LABEL[v]}
        </Link>
      ))}
    </div>
  );
  const counted = (
    <p className="small muted">
      {sum.counted} approved games counted
      {sum.draws + sum.unfinished + sum.pending > 0 && (
        <>
          . Draws ({sum.draws}), unfinished ({sum.unfinished}) and pending games ({sum.pending}) are never counted
        </>
      )}
      .
    </p>
  );

  if (view === "compare") {
    return (
      <div className="stack">
        <h1>Stats</h1>
        {tabs}
        <CompareView
          sp={sp}
          me={me.player_id}
          others={compareIds}
          games={games}
          filter={filter}
          name={name}
          mainPlayers={mainPlayers}
          quietPlayers={quietPlayers}
          rules={rules}
        />
        {counted}
      </div>
    );
  }

  if (view === "seats") {
    const who = whoParam(sp.who, me.player_id, isPlayer);
    const pickable = [...mainPlayers, ...quietPlayers];
    return (
      <div className="stack">
        <h1>Stats</h1>
        {tabs}
        <TurnOrderView sp={sp} me={me.player_id} who={who} games={games} filter={filter} name={name} pickable={pickable} rules={rules} />
        {counted}
      </div>
    );
  }

  // Players and Decks.
  const moreOn = filter.brackets.length + filter.ignoredRules.length > 0;
  const filtersOn = filter.podSizes.length + filter.brackets.length + filter.ignoredRules.length + picked.length > 0 || guests;

  const playerRows: SortRow[] = playerStats(games, filter).map((s) => ({
    key: s.player_id,
    cells: [<Link key="n" href={playerHref(s.player_id)}>{name(s.player_id)}</Link>, s.games, s.wins, pct(s.winRate)],
    sort: [name(s.player_id), s.games, s.wins, s.winRate],
  }));

  const deckRows: SortRow[] = deckStats(games, filter).map((s) => {
    const d = names.decks.get(s.deck_id);
    return {
      key: `${s.player_id}|${s.deck_id}`,
      cells: [
        <span key="deck">
          <strong>{d?.name ?? s.deck_id}</strong>
          {d && d.owner_player_id !== s.player_id && <span className="small muted"> ({name(d.owner_player_id)}&apos;s)</span>}
        </span>,
        d ? <Pips key="colors" colors={d.colors} /> : "",
        name(s.player_id),
        s.games,
        s.wins,
        pct(s.winRate),
        s.lastPlayed,
      ],
      sort: [d?.name ?? s.deck_id, d ? colorRank(d.colors) : 99, name(s.player_id), s.games, s.wins, s.winRate, s.lastKey],
    };
  });

  return (
    <div className="stack">
      <h1>Stats</h1>
      {tabs}

      <Fold id="stats" always label={<>Filters{filtersOn ? <span className="badge count">on</span> : null}</>}>
        <AutoForm key={JSON.stringify(sp)} className="card stats-filters">
          <input type="hidden" name="view" value={view} />
          <div className="fgroup">
            <span className="lbl small muted">
              Show only these players
              {" · "}
              <Link href={href({ players: me.player_id })}>Just me</Link>
              {picked.length > 0 && (
                <>
                  {" · "}
                  <Link href={href({ players: null })}>Everyone</Link>
                </>
              )}
            </span>
            <div className="chips">
              {mainPlayers.map((p) => (
                <label key={p.player_id} className={`chip${picked.includes(p.player_id) ? " on" : ""}`}>
                  <input type="checkbox" name="players" value={p.player_id} defaultChecked={picked.includes(p.player_id)} /> {p.display_name}
                </label>
              ))}
              <label className={`chip${guests ? " on" : ""}`}>
                <input type="checkbox" name="guests" value="1" defaultChecked={guests} /> Guests
              </label>
            </div>
            {quietPlayers.length > 0 && (
              <details className="more-chips">
                <summary className="small muted">{quietPlayers.length} who haven&apos;t played lately</summary>
                <div className="chips">
                  {quietPlayers.map((p) => (
                    <label key={p.player_id} className={`chip${picked.includes(p.player_id) ? " on" : ""}`}>
                      <input type="checkbox" name="players" value={p.player_id} defaultChecked={picked.includes(p.player_id)} /> {p.display_name}
                    </label>
                  ))}
                </div>
              </details>
            )}
          </div>
          <PodChips on={filter.podSizes} />
          <details className="more-filters" open={moreOn}>
            <summary className="small">More filters{moreOn ? <span className="badge count">on</span> : null}</summary>
            <BracketChips on={filter.brackets} />
            <RuleChips on={filter.ignoredRules} rules={rules} />
          </details>
          {filtersOn && (
            <Link href={tabHref(view)} className="small clear">
              Reset filters
            </Link>
          )}
        </AutoForm>
      </Fold>

      {counted}

      {view === "players" && (
        <SortTable
          columns={[{ label: "Player" }, { label: "Games", num: true, descFirst: true, bar: "max" }, { label: "Wins", num: true, descFirst: true }, { label: "Win %", num: true, descFirst: true, bar: "ratio" }]}
          rows={playerRows}
          initial={{ col: 1, desc: true }}
          empty="No games match these filters."
        />
      )}

      {view === "decks" && (
        <SortTable
          columns={[
            { label: "Deck" },
            { label: "Colors", hidePhone: true },
            { label: "Pilot" },
            { label: "Games", num: true, descFirst: true, bar: "max" },
            { label: "Wins", num: true, descFirst: true, hidePhone: true },
            { label: "Win %", num: true, descFirst: true, bar: "ratio" },
            { label: "Last played", descFirst: true, hidePhone: true },
          ]}
          rows={deckRows}
          initial={{ col: 3, desc: true }}
          empty="No games match these filters."
        />
      )}
    </div>
  );
}
