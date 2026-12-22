import Link from "next/link";
import { AutoForm } from "@/components/AutoForm";
import { playerSeatStats, seatStats, seatTest, verdict, type SeatTable, type SeatTest, type StatsFilter } from "@/lib/stats";
import { statsHref, type SearchParams } from "@/lib/statsUrl";
import type { GameWithSeats } from "@/lib/schema";
import { BracketChips, PodChips, RuleChips } from "./FilterBits";

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const pct0 = (x: number) => `${Math.round(x * 100)}%`;
const pText = (p: number) => (p < 0.001 ? "p < 0.001" : `p = ${p < 0.01 ? p.toFixed(3) : p.toFixed(2)}`);

const VERDICT: Record<ReturnType<typeof verdict>, string> = {
  strong: "Very unlikely to be luck",
  likely: "Unlikely to be luck",
  luck: "Could easily be luck",
  few: "Not enough games to tell yet",
};

function Verdict({ p }: { p: number | null }) {
  const v = verdict(p);
  return (
    <span className={`verdict v-${v}`}>
      {VERDICT[v]}
      {p !== null && <span className="muted"> ({pText(p)})</span>}
    </span>
  );
}

/** Win % per seat as columns, with a dashed line at the fair share. */
function SeatBars({ table, test, perPlayer }: { table: SeatTable; test: SeatTest; perPlayer: boolean }) {
  const top = Math.max(test.fair, ...table.seats.map((s) => s.winRate)) * 1.18 || 1;
  return (
    <div className="seat-bars" style={{ ["--cols" as string]: table.podSize }}>
      <div className="sb-key small muted">
        <i /> {perPlayer ? "usual win rate" : "fair share"} {pct(test.fair)}
      </div>
      <div className="sb-plot">
        {table.seats.map((s) => (
          <div key={s.seat} className={`sb-col${s.seat === 1 ? " first" : ""}`}>
            <i style={{ height: `${(s.winRate / top) * 100}%` }}>
              <span className="sb-pct">{s.played ? pct0(s.winRate) : "—"}</span>
            </i>
          </div>
        ))}
        <div className="sb-fair" style={{ bottom: `${(test.fair / top) * 100}%` }} />
      </div>
      <div className="sb-labels">
        {table.seats.map((s) => (
          <div key={s.seat}>
            <b>Seat {s.seat}</b>
            <span>{perPlayer ? `${s.wins} of ${s.played}` : `${s.wins} wins`}</span>
            {perPlayer && <span>sat here {pct0(s.pctPlayed)}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Turn order: is going first an advantage? Everyone by default; or one player's games.
 * Its own params: `who` ("me" or a player id; none = everyone), `pod`, `bracket`, `norule`.
 */
export function TurnOrderView({
  sp,
  me,
  who,
  games,
  filter,
  name,
  pickable,
  rules,
}: {
  sp: SearchParams;
  me: string;
  who: string;
  games: GameWithSeats[];
  filter: Required<StatsFilter>;
  name: (id: string) => string;
  pickable: { player_id: string; display_name: string }[];
  rules: { id: string; name: string }[];
}) {
  const perPlayer = !!who;
  const tables = perPlayer ? playerSeatStats(games, who, filter) : seatStats(games, filter);
  const tests = tables.map((t) => seatTest(t, perPlayer));
  const moreOn = filter.brackets.length + filter.ignoredRules.length > 0;
  const filtersOn = moreOn || filter.podSizes.length > 0;
  const whoName = who === me ? "you" : name(who);
  const seg = (label: string, value: string | null, on: boolean) => (
    <Link href={statsHref(sp, { who: value })} className={on ? "on" : ""} scroll={false} aria-current={on || undefined}>
      {label}
    </Link>
  );

  return (
    <div className="stack">
      <AutoForm key={JSON.stringify(sp)} className="card stats-filters">
        <input type="hidden" name="view" value="seats" />
        <div className="fgroup">
          <span className="lbl small muted">Whose games</span>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="seg seg-links">
              {seg("Everyone", null, !who)}
              {seg("Just mine", "me", who === me)}
            </div>
            {who === me && <input type="hidden" name="who" value="me" />}
            <select name="who" defaultValue={who && who !== me ? who : ""} aria-label="Someone else's games">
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
        <PodChips on={filter.podSizes} />
        <details className="more-filters" open={moreOn}>
          <summary className="small">More filters{moreOn ? <span className="badge count">on</span> : null}</summary>
          <BracketChips on={filter.brackets} />
          <RuleChips on={filter.ignoredRules} rules={rules} />
        </details>
        {filtersOn && (
          <Link href={statsHref({ view: "seats", who: sp.who }, {})} className="small clear">
            Reset filters
          </Link>
        )}
      </AutoForm>

      {tables.length === 0 ? (
        <p className="muted">No games match these filters.</p>
      ) : (
        <>
          <div className="card turn-headline">
            <h2 style={{ marginTop: 0 }}>{perPlayer ? `Does going first help ${whoName}?` : "Does going first win more?"}</h2>
            <ul>
              {tests.map((t) => (
                <li key={t.podSize}>
                  <b>{t.podSize}-player pods:</b>{" "}
                  {perPlayer ? (
                    t.seat1.played === 0 ? (
                      <>never sat first.</>
                    ) : (
                      <>
                        won {t.seat1.wins} of {t.seat1.played} from seat 1 ({pct(t.seat1.rate)}), against {whoName === "you" ? "your" : "their"} usual{" "}
                        {pct(t.fair)}.{" "}
                      </>
                    )
                  ) : (
                    <>
                      seat 1 won {t.seat1.wins} of {t.seat1.played} ({pct(t.seat1.rate)}), against a fair {pct(t.fair)}.{" "}
                    </>
                  )}
                  {t.seat1.played > 0 && <Verdict p={t.seat1.p} />}
                </li>
              ))}
            </ul>
          </div>

          <div className="seat-grid">
            {tables.map((t, i) => (
              <div key={t.podSize} className="card to-card">
                <div>
                  <strong>{t.podSize}-player pods</strong>{" "}
                  <span className="muted small">
                    · {t.games} games
                  </span>
                </div>
                <SeatBars table={t} test={tests[i]} perPlayer={perPlayer} />
                <p className="small" style={{ margin: 0 }}>
                  <span className="muted">All seats even? </span>
                  <Verdict p={tests[i].allSeats.p} />
                </p>
              </div>
            ))}
          </div>

          <details className="more-chips how">
            <summary className="small muted">How this is worked out</summary>
            <div className="small muted stack" style={{ gap: 6 }}>
              {perPlayer ? (
                <>
                  <p>
                    &ldquo;Usual&rdquo; is {whoName === "you" ? "your" : "their"} win rate across every seat in that pod size. If the seat made no difference,
                    every seat would sit near that line.
                  </p>
                  <p>
                    Seat 1 is checked with an exact binomial test against that usual rate (needs 5+ games from seat 1). &ldquo;All seats even?&rdquo; is a
                    chi-square test of wins vs losses by seat; it needs enough games in every seat to be trusted.
                  </p>
                </>
              ) : (
                <>
                  <p>Fair share is 1 in N: in a 4-player pod each seat should win 25% of games if turn order made no difference.</p>
                  <p>
                    Seat 1 is checked with an exact binomial test against that fair share. &ldquo;All seats even?&rdquo; is a chi-square goodness-of-fit test of
                    wins across all seats; it needs at least 5 expected wins per seat (5N games) to be trusted.
                  </p>
                </>
              )}
              <p>
                The p-value is the chance of a gap at least this big if seats really didn&apos;t matter. Under 0.01: very unlikely to be luck; under 0.05:
                unlikely; otherwise it could easily be luck.
              </p>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
