import type { HeadToHead } from "@/lib/stats";

/** Fewer decided games than this and a cell shows a dot instead of a percentage. */
const MIN_DECIDED = 3;

/**
 * Head-to-head heatmap: each cell is how often the row player beat the column
 * player, counting only games one of the two won. Gold means the row player
 * comes out ahead; the deeper, the further from even.
 */
export function H2HGrid({ ids, grid, name, me }: { ids: string[]; grid: HeadToHead[][]; name: (id: string) => string; me?: string }) {
  if (ids.length < 2) return null;
  return (
    <div className="h2h-heat-wrap">
      <table className="h2h-heat">
        <thead>
          <tr>
            <th />
            {ids.map((id) => (
              <th key={id} scope="col" title={name(id)} className={id === me ? "me" : undefined}>
                {name(id).slice(0, 3)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((row, i) => (
            <tr key={ids[i]}>
              <th scope="row" className={ids[i] === me ? "me" : undefined}>
                {name(ids[i])}
              </th>
              {row.map((h, j) => {
                if (i === j) return <td key={ids[j]} className="self" />;
                const decided = h.aWins + h.bWins;
                const title = `${name(h.a)} vs ${name(h.b)}: ${h.together} games together; ${name(h.a)} won ${h.aWins}, ${name(h.b)} won ${h.bWins}`;
                if (decided < MIN_DECIDED)
                  return (
                    <td key={ids[j]} className="few" title={title}>
                      ·
                    </td>
                  );
                const share = h.aWins / decided;
                const ahead = Math.max(0, share - 0.5) * 2;
                return (
                  <td key={ids[j]} title={title} className={ahead >= 0.7 ? "ahead" : undefined} style={{ ["--heat" as string]: ahead.toFixed(2) }}>
                    {Math.round(share * 100)}
                    <small>{h.together}</small>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small muted">
        Read across: the % of games the row player won out of the games one of the two won. Small number = games played together. A dot means fewer than{" "}
        {MIN_DECIDED} decided games.
      </p>
    </div>
  );
}
