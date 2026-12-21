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
import { BRACKETS, GUEST_PLAYER_ID, POD_SIZES, type GameWithSeats } from "@/lib/schema";
import {
  countedGames,
  deckStats,
  playerSeatStats,
  playerStats,
  seatStats,
  summary,
  type SeatTable,
  type StatsFilter,
} from "@/lib/stats";

type SP = Record<string, string | string[] | undefined>;
const list = (v: string | string[] | undefined) => (v === undefined ? [] : [v].flat());
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const VIEWS = ["players", "decks", "seats", "compare"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABEL: Record<View, string> = { players: "Players", decks: "Decks", seats: "Turn order", compare: "Compare" };

/**
 * Seat tables. For everyone, every seat is always filled, so "games played from
 * this seat" and "share of wins" add nothing: only wins and win % are shown.
 */
function SeatTables({ tables, perPlayer }: { tables: SeatTable[]; perPlayer?: boolean }) {
  if (tables.length === 0) return <p className="muted">No games match these filters.</p>;
  return (
    <div className={`seat-grid${perPlayer ? " per-player" : ""}`}>
      {tables.map((t) => (
        <div key={t.podSize} className="card" style={{ padding: 0 }}>
          <div style={{ padding: "10px 12px" }}>
            <strong>{t.podSize}-player pods</strong> <span className="muted small">· {t.games} games</span>
          </div>
          <table className="compact">
            <thead>
              <tr>
                <th>Seat</th>
                {perPlayer && <th className="num" title="Games played from this seat">Played</th>}
                <th className="num">Wins</th>
                <th className="num" title="Wins from this seat ÷ games played from it">Win %</th>
                {perPlayer && <th className="num" title="Share of these games played from this seat">% of games</th>}
                {perPlayer && <th className="num" title="Share of these wins that came from this seat">% of wins</th>}
              </tr>
            </thead>
            <tbody>
              {t.seats.map((s) => (
                <tr key={s.seat}>
                  <td>{s.seat}</td>
                  {perPlayer && <td className="num">{s.played}</td>}
                  <td className="num">{s.wins}</td>
                  <td className="num">{pct(s.winRate)}</td>
                  {perPlayer && <td className="num">{pct(s.pctPlayed)}</td>}
                  {perPlayer && <td className="num">{pct(s.pctWon)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

/** Side-by-side numbers for two or more players, under the same filters. */
function Compare({
  ids,
  games,
  filter,
  name,
  deckName,
}: {
  ids: string[];
  games: GameWithSeats[];
  filter: StatsFilter;
  name: (id: string) => string;
  deckName: (id: string) => { name: string; colors: string } | undefined;
}) {
  const everyone = { ...filter, ignoredPlayers: [] };
  const counted = countedGames(games, everyone);
  const stat = new Map(playerStats(games, everyone).map((s) => [s.player_id, s]));
  const decks = deckStats(games, everyone);
  const together = counted.filter((g) => ids.every((id) => g.seats.some((s) => s.player_id === id)));
  const pods = POD_SIZES.filter((n) => counted.some((g) => g.seats.length === n));

  type Row = { label: string; hint?: string; cells: React.ReactNode[] };
  const rows: Row[] = [];
  const add = (label: string, fn: (id: string) => React.ReactNode, hint?: string) => rows.push({ label, hint, cells: ids.map(fn) });

  add("Games", (id) => stat.get(id)?.games ?? 0);
  add("Wins", (id) => stat.get(id)?.wins ?? 0);
  add("Win %", (id) => (stat.get(id) ? pct(stat.get(id)!.winRate) : "—"));
  add(
    `Head to head`,
    (id) => {
      const w = together.filter((g) => g.seats.some((s) => s.player_id === id && s.is_winner)).length;
      return together.length ? `${w} of ${together.length} (${pct(w / together.length)})` : "—";
    },
    ids.length === 2 ? "Games they both played: who won them" : "Games they all played: who won them",
  );
  for (const n of pods) {
    add(`Win % in ${n}-player pods`, (id) => {
      const mine = counted.filter((g) => g.seats.length === n && g.seats.some((s) => s.player_id === id));
      const w = mine.filter((g) => g.seats.some((s) => s.player_id === id && s.is_winner)).length;
      return mine.length ? `${pct(w / mine.length)} (${mine.length})` : "—";
    });
  }
  for (const n of pods) {
    add(
      `Best seat, ${n}-player`,
      (id) => {
        const t = playerSeatStats(games, id, everyone).find((x) => x.podSize === n);
        const best = t?.seats.filter((s) => s.played >= 3).sort((a, b) => b.winRate - a.winRate)[0];
        return best ? `Seat ${best.seat}: ${pct(best.winRate)} (${best.played})` : "—";
      },
      "Highest win % among seats played at least 3 times",
    );
  }
  add("Decks played", (id) => new Set(decks.filter((d) => d.player_id === id).map((d) => d.deck_id)).size);
  add("Most played deck", (id) => {
    const top = decks.filter((d) => d.player_id === id).sort((a, b) => b.games - a.games)[0];
    const d = top && deckName(top.deck_id);
    return d ? (
      <>
        <Pips colors={d.colors} /> {d.name} <span className="muted">({top.games})</span>
      </>
    ) : (
      "—"
    );
  });
  add(
    "Best deck",
    (id) => {
      const top = decks.filter((d) => d.player_id === id && d.games >= 3).sort((a, b) => b.winRate - a.winRate || b.games - a.games)[0];
      const d = top && deckName(top.deck_id);
      return d ? (
        <>
          <Pips colors={d.colors} /> {d.name} <span className="muted">{pct(top.winRate)} of {top.games}</span>
        </>
      ) : (
        "—"
      );
    },
    "Highest win % among decks played at least 3 times",
  );

  return (
    <div className="card" style={{ padding: 0, overflowX: "auto" }}>
      <table className="compare">
        <thead>
          <tr>
            <th />
            {ids.map((id) => (
              <th key={id}>{name(id)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row" title={r.hint}>
                {r.label}
                {r.hint && <div className="small muted" style={{ textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>{r.hint}</div>}
              </th>
              {r.cells.map((c, i) => (
                <td key={i}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function Stats({ searchParams }: { searchParams: Promise<SP> }) {
  const me = await requirePlayer();
  const sp = await searchParams;
  const view: View = VIEWS.includes(sp.view as View) ? (sp.view as View) : "players";
  const [allGames, players, rules, names, year] = await Promise.all([listGames(), listPlayers(), listRules(), loadNames(), getYear()]);
  const games = inYear(allGames, year);

  // "Show only these players": everyone else is hidden from the tables (their games still count).
  const isCompare = view === "compare";
  const picked = list(sp.players).filter((id) => id !== GUEST_PLAYER_ID && players.some((p) => p.player_id === id));
  // Compare starts with just you; tick others to add them. Guests can't be compared.
  const only = isCompare && picked.length === 0 ? [me.player_id] : picked;
  const guests = !isCompare && sp.guests === "1";
  const filter: Required<StatsFilter> = {
    podSizes: list(sp.pod).map(Number).filter(Boolean),
    brackets: list(sp.bracket),
    ignoredRules: list(sp.norule),
    ignoredPlayers: only.length
      ? [...players.map((p) => p.player_id).filter((id) => !only.includes(id)), ...(guests ? [] : [GUEST_PLAYER_ID])]
      : guests
        ? []
        : [GUEST_PLAYER_ID],
  };
  const seatPlayer = typeof sp.player === "string" ? sp.player : "";
  const sum = summary(games, filter);
  const name = (id: string) => (id === GUEST_PLAYER_ID ? "Guest" : (names.players.get(id)?.display_name ?? id));
  const pStats = playerStats(games, filter);

  const href = (changes: Record<string, string | string[] | null>) => {
    const p = new URLSearchParams();
    for (const [k, val] of Object.entries(sp)) if (!(k in changes)) list(val).forEach((x) => p.append(k, x));
    for (const [k, v] of Object.entries(changes)) if (v !== null) [v].flat().forEach((x) => p.append(k, x));
    const qs = p.toString();
    return qs ? `/stats?${qs}` : "/stats";
  };
  const compareIds = only;
  const recent = recentPlayers(allGames);
  const chipPlayers = players.filter((p) => p.player_id !== GUEST_PLAYER_ID);
  const mainPlayers = chipPlayers.filter((p) => recent.has(p.player_id) || only.includes(p.player_id) || p.player_id === me.player_id);
  const quietPlayers = chipPlayers.filter((p) => !mainPlayers.includes(p));
  const moreOn = filter.brackets.length + filter.ignoredRules.length > 0 || (view === "seats" && !!seatPlayer);
  const filtersOn = filter.podSizes.length + filter.brackets.length + filter.ignoredRules.length + picked.length > 0 || guests;

  const playerRows: SortRow[] = pStats.map((s) => ({
    key: s.player_id,
    cells: [<Link key="n" href={href({ view: "seats", player: s.player_id })}>{name(s.player_id)}</Link>, s.games, s.wins, pct(s.winRate)],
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
      <div className="tabs">
        {VIEWS.map((v) => (
          <Link key={v} href={href({ view: v })} className={view === v ? "on" : ""}>
            {VIEW_LABEL[v]}
          </Link>
        ))}
      </div>

      <Fold id="stats" always label={<>Filters{filtersOn ? <span className="badge count">on</span> : null}</>}>
      <AutoForm className="card stats-filters">
        <input type="hidden" name="view" value={view} />
        {seatPlayer && view !== "seats" && <input type="hidden" name="player" value={seatPlayer} />}
        <div className="fgroup">
          <span className="lbl small muted">
            {view === "compare" ? "Compare these players" : "Show only these players"}
            {" · "}
            <Link href={href({ players: me.player_id })}>Just me</Link>
            {only.length > 0 && !isCompare && (
              <>
                {" · "}
                <Link href={href({ players: null })}>Everyone</Link>
              </>
            )}
          </span>
          <div className="chips">
            {mainPlayers.map((p) => (
              <label key={p.player_id} className={`chip${only.includes(p.player_id) ? " on" : ""}`}>
                <input type="checkbox" name="players" value={p.player_id} defaultChecked={only.includes(p.player_id)} /> {p.display_name}
              </label>
            ))}
            {!isCompare && (
              <label className={`chip${guests ? " on" : ""}`}>
                <input type="checkbox" name="guests" value="1" defaultChecked={guests} /> Guests
              </label>
            )}
          </div>
          {quietPlayers.length > 0 && (
            <details className="more-chips">
              <summary className="small muted">{quietPlayers.length} who haven&apos;t played lately</summary>
              <div className="chips">
                {quietPlayers.map((p) => (
                  <label key={p.player_id} className={`chip${only.includes(p.player_id) ? " on" : ""}`}>
                    <input type="checkbox" name="players" value={p.player_id} defaultChecked={only.includes(p.player_id)} /> {p.display_name}
                  </label>
                ))}
              </div>
            </details>
          )}
        </div>
        <div className="fgroup">
          <span className="lbl small muted">Pod size (none = all)</span>
          <div className="chips">
            {POD_SIZES.map((n) => (
              <label key={n} className={`chip${filter.podSizes.includes(n) ? " on" : ""}`}>
                <input type="checkbox" name="pod" value={n} defaultChecked={filter.podSizes.includes(n)} /> {n}
              </label>
            ))}
          </div>
        </div>
        <details className="more-filters" open={moreOn}>
          <summary className="small">More filters{moreOn ? <span className="badge count">on</span> : null}</summary>
        <div className="fgroup">
          <span className="lbl small muted">Brackets (none = all; games without one always count)</span>
          <div className="chips">
            {BRACKETS.map((b) => (
              <label key={b} className={`chip${filter.brackets.includes(b) ? " on" : ""}`}>
                <input type="checkbox" name="bracket" value={b} defaultChecked={filter.brackets.includes(b)} /> {b}
              </label>
            ))}
          </div>
        </div>
        <div className="fgroup">
          <span className="lbl small muted">Leave out games with these rules</span>
          <div className="chips">
            {rules.map((r) => (
              <label key={r.id} className={`chip${filter.ignoredRules.includes(r.id) ? " on" : ""}`}>
                <input type="checkbox" name="norule" value={r.id} defaultChecked={filter.ignoredRules.includes(r.id)} /> {r.name}
              </label>
            ))}
          </div>
        </div>
        {view === "seats" && (
          <div className="fgroup">
            <span className="lbl small muted">Seats for</span>
            <select name="player" defaultValue={seatPlayer}>
              <option value="">Everyone</option>
              {players.map((p) => (
                <option key={p.player_id} value={p.player_id}>
                  {p.display_name}
                </option>
              ))}
            </select>
          </div>
        )}
        </details>
        {filtersOn && (
          <Link href={`/stats?view=${view}`} className="small clear">
            Reset filters
          </Link>
        )}
      </AutoForm>
      </Fold>

      <p className="small muted">
        {sum.counted} approved games counted. Draws ({sum.draws}), unfinished ({sum.unfinished}) and pending games ({sum.pending}) are never
        counted.
      </p>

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

      {view === "seats" &&
        (seatPlayer ? (
          <>
            <h2>{name(seatPlayer)}: where they sat vs where they won</h2>
            <SeatTables tables={playerSeatStats(games, seatPlayer, filter)} perPlayer />
          </>
        ) : (
          <SeatTables tables={seatStats(games, filter)} />
        ))}

      {view === "compare" &&
        (compareIds.length < 2 ? (
          <p className="muted">Tick another player above to compare them with {compareIds[0] ? name(compareIds[0]) : "you"}.</p>
        ) : (
          <>
            <Compare
              ids={compareIds}
              games={games}
              filter={filter}
              name={name}
              deckName={(id) => names.decks.get(id)}
            />
          </>
        ))}
    </div>
  );
}
