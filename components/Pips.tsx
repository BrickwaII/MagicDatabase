import type { CSSProperties } from "react";
import { colorSequence } from "@/lib/colors";
import { drawnFaction, drawSymbol, FACTIONS, isFaction, symbolLabel, type SymbolId } from "@/lib/symbols";

const paint = (color: string, faded = false) => {
  const c = color === "off" ? "var(--sym-off)" : `var(--sym-${color.toLowerCase()})`;
  return faded ? `color-mix(in srgb, ${c} var(--sym-keep), var(--sym-fade))` : c;
};

/** A deck's colours as one symbol: the pie unless it has another (pass `symbol={deckSymbol(deck)}` for a deck). */
export function Pips({ colors, symbol = "pie" }: { colors: string; symbol?: SymbolId }) {
  const label = symbolLabel(symbol, colors);
  const drawn = drawnFaction(symbol);
  if (isFaction(symbol) && !drawn) {
    const f = FACTIONS[symbol];
    const { char, colors: order } = f;
    const scale = "scale" in f ? { "--sym-scale": f.scale } : {};
    const n = order.length;
    const stops = [...order].map((c, i) => `${paint(c)} ${(i * 100) / n}% ${((i + 1) * 100) / n}%`).join(", ");
    return (
      <span className="sym faction" role="img" aria-label={label} title={label}>
        <span aria-hidden="true" style={{ backgroundImage: `linear-gradient(90deg, ${stops})`, ...scale } as CSSProperties}>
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
  const { pieces, stroke } = drawn ? { pieces: drawn, stroke: 0 } : drawSymbol(symbol as Parameters<typeof drawSymbol>[0], colors);
  return (
    <svg className={drawn ? "sym drawn" : "sym"} viewBox="0 0 100 100" role="img" aria-label={label} strokeWidth={stroke} strokeLinejoin="round">
      <title>{label}</title>
      {pieces.map((p, i) => (
        <path key={i} d={p.d} fillRule="evenodd" style={{ fill: paint(p.color, p.faded), stroke: paint(p.color, p.faded) }} />
      ))}
    </svg>
  );
}
