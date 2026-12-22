import Link from "next/link";
import { AutoForm } from "@/components/AutoForm";
import { playerSeatStats, rollingRate, seat1Series, seatStats, seatTest, verdict, type SeatTable, type SeatTest, type StatsFilter } from "@/lib/stats";
import { statsHref, type SearchParams } from "@/lib/statsUrl";
import type { GameWithSeats } from "@/lib/schema";
import { TrendLine } from "@/components/charts/TrendLine";
import { BracketChips, PodChips, RuleChips } from "./FilterBits";

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const pct0 = (x: number) => `${Math.round(x * 100)}%`;
const pText = (p: number) => (p < 0.001 ? "p < 0.001" : `p = ${p < 0.01 ? p.toFixed(3) : p.toFixed(2)}`);

/** Seat 1's trend uses the last this-many games of a pod size at each point. */
const TREND_WINDOW = 50;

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

/** Win % per seat as columns; the figure sits inside the bottom of each column. */
function SeatBars({ table, test, perPlayer }: { table: SeatTable; test: SeatTest; perPlayer: boolean }) {
  const top = Math.max(test.fair, ...table.seats.map((s) => s.winRate)) * 1.1 || 1;
  return (
    <div className="seat-bars" style={{ ["--cols" as string]: table.podSize }}>
      <div className="sb-plot">
        {table.seats.map((s) => {
          const h = (s.winRate / top) * 100;
          return (
          <div key={s.seat} className={`sb-col${s.seat === 1 ? " first" : ""}${h < 24 ? " low" : ""}`}>
            <i style={{ height: `${h}%` }} />
            <span className="sb-pct">{s.played ? pct0(s.winRate) : "—"}</span>
          </div>
          );
        })}
        <div className="sb-fair" style={{ bottom: `${(test.fair / top) * 100}%` }} title={`${perPlayer ? "Usual win rate" : "Fair share"} ${pct(test.fair)}`} />
      </div>
      <div className="sb-labels">
        {table.seats.map((s) => (
          <div key={s.seat}>
            <b>Seat {s.seat}</b>
            <span>{perPlayer ? `${s.wins} of ${s.played}` : `${s.wins} wins`}</span>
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
          <div className="card turn-study">
            <div className="turn-charts">
              {tables.map((t, i) => (
                <div key={t.podSize}>
                  <div className="small">
                    <strong>{t.podSize}-player</strong> <span className="muted">· {t.games} games</span>
                  </div>
                  <SeatBars table={t} test={tests[i]} perPlayer={perPlayer} />
                  {!perPlayer && t.games >= TREND_WINDOW * 1.5 && (
                    <div className="seat1-trend">
                      <span className="small muted">Seat 1 over time</span>
                      <TrendLine
                        points={rollingRate(seat1Series(games, t.podSize, filter), TREND_WINDOW)}
                        reference={tests[i].fair}
                        referenceLabel="fair"
                        caption={`last ${TREND_WINDOW} games`}
                        highlight
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
            <h2>{perPlayer ? `Does going first help ${whoName}?` : "Does going first win more?"}</h2>
            <ul>
              {tests.map((t) => (
                <li key={t.podSize}>
                  <b>{t.podSize}-player:</b>{" "}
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
            <p className="small muted">
              {perPlayer
                ? `Seat 1 is checked against ${whoName === "you" ? "your" : "their"} win rate across all seats.`
                : "Seat 1 is checked against the even 1-in-N share each seat would get if turn order didn't matter."}{" "}
              p is the chance of a gap this big by luck alone: under 0.05 means it&apos;s probably real.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
