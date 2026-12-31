import type { CSSProperties } from "react";
import { colorSequence } from "@/lib/colors";
import { drawSymbol, FACTIONS, isFaction, symbolLabel, type SymbolId } from "@/lib/symbols";

const paint = (color: string) => (color === "off" ? "var(--sym-off)" : `var(--sym-${color.toLowerCase()})`);

/** A deck's colours as one symbol: the pie unless it has another (pass `symbol={deckSymbol(deck)}` for a deck). */
export function Pips({ colors, symbol = "pie" }: { colors: string; symbol?: SymbolId }) {
  const label = symbolLabel(symbol, colors);
  if (isFaction(symbol)) {
    const { char, colors: order } = FACTIONS[symbol];
    const n = order.length;
    const stops = [...order].map((c, i) => `${paint(c)} ${(i * 100) / n}% ${((i + 1) * 100) / n}%`).join(", ");
    return (
      <span className="sym faction" role="img" aria-label={label} title={label}>
        <span aria-hidden="true" style={{ backgroundImage: `linear-gradient(90deg, ${stops})` } as CSSProperties}>
          {char}
        </span>
      </span>
    );
  }
  if (symbol === "row")
    return (
      <span className="pips" role="img" aria-label={label} title={label}>
        {colorSequence(colors)
          .split("")
          .map((c, i) => (
            <span key={i} className="pip" style={{ background: paint(c) }} />
          ))}
      </span>
    );
  const { pieces, stroke } = drawSymbol(symbol, colors);
  return (
    <svg className="sym" viewBox="0 0 100 100" role="img" aria-label={label} strokeWidth={stroke} strokeLinejoin="round">
      <title>{label}</title>
      {pieces.map((p, i) => (
        <path key={i} d={p.d} style={{ fill: paint(p.color), stroke: paint(p.color) }} />
      ))}
    </svg>
  );
}
