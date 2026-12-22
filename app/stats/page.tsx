import { getYear, inYear } from "@/lib/year";
import { requirePlayer } from "@/lib/auth";
import { listGames, listPlayers, listRules } from "@/lib/data";
import { loadNames } from "@/lib/names";
import { recentPlayers } from "@/lib/deckView";
import { compareWith, deckScope, minGames, whoParam, type SearchParams } from "@/lib/statsUrl";
import { GUEST_PLAYER_ID } from "@/lib/schema";
import { summary, type StatsFilter } from "@/lib/stats";
import { DECKS_MIN, DecksView } from "./DecksView";
import { StatsTabs } from "./StatsTabs";
import { PLAYERS_MIN, PlayersView } from "./PlayersView";
import { CompareView } from "./CompareView";
import { TurnOrderView } from "./TurnOrderView";
import { RATINGS_MIN, RatingsView } from "./RatingsView";

const list = (v: string | string[] | undefined) => (v === undefined ? [] : [v].flat());
const VIEWS = ["players", "decks", "seats", "compare", "ratings"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABEL: Record<View, string> = { players: "Players", decks: "Decks", seats: "Turn order", compare: "Compare", ratings: "Ratings" };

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
  const picked = view === "players" ? list(sp.players).filter(isPlayer) : [];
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

  const tabs = <StatsTabs views={VIEWS} labels={VIEW_LABEL} current={view} />;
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

  if (view === "ratings") {
    return (
      <div className="stack">
        <h1>Stats</h1>
        {tabs}
        <RatingsView
          sp={sp}
          me={me.player_id}
          pilot={deckScope(sp.pilot, me.player_id, isPlayer)}
          min={minGames(sp.min, RATINGS_MIN)}
          games={games}
          name={name}
          decks={names.decks}
          pickable={[...mainPlayers, ...quietPlayers]}
        />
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

  if (view === "decks") {
    const scope = deckScope(sp.scope, me.player_id, isPlayer);
    return (
      <div className="stack">
        <h1>Stats</h1>
        {tabs}
        <DecksView
          sp={sp}
          me={me.player_id}
          scope={scope}
          guests={guests}
          min={minGames(sp.min, DECKS_MIN)}
          games={games}
          filter={filter}
          name={name}
          decks={names.decks}
          pickable={[...mainPlayers, ...quietPlayers]}
          rules={rules}
        />
        {counted}
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>Stats</h1>
      {tabs}
      <PlayersView
        sp={sp}
        me={me.player_id}
        picked={picked}
        guests={guests}
        min={minGames(sp.min, PLAYERS_MIN)}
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
