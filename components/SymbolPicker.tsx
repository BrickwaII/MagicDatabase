"use client";

import { deckSymbol, FACTIONS, isFaction, symbolChoices, symbolName, type SymbolId } from "@/lib/symbols";
import { Pips } from "./Pips";

/**
 * Which symbol stands for the deck. `picked` is "" while it's automatic: the
 * commander's faction if it has one, else the pie. Picking the automatic
 * symbol again goes back to automatic.
 */
export function SymbolPicker({ colors, picked, auto, onPick }: { colors: string; picked: string; auto: string; onPick: (id: string) => void }) {
  const shown = deckSymbol({ colors, symbol: picked, auto_symbol: auto });
  const automatic = deckSymbol({ colors, auto_symbol: auto });
  const { colorSymbols, factions } = symbolChoices(colors);
  const choice = (id: SymbolId) => (
    <button key={id} type="button" className={`symbol-choice${id === shown ? " on" : ""}`} aria-label={symbolName(id)} aria-pressed={id === shown} onClick={() => onPick(id === automatic ? "" : id)}>
      <Pips colors={colors} symbol={id} />
      <span>{symbolName(id)}</span>
    </button>
  );
  return (
    <fieldset className="card stack">
      <legend>Symbol</legend>
      <p className="small muted">
        {shown !== automatic
          ? `Picked by hand, so it stays if the commander changes. Pick ${symbolName(automatic)} to go back to automatic.`
          : isFaction(automatic)
            ? `Automatic: the commander is ${FACTIONS[automatic].name} (${FACTIONS[automatic].group}).`
            : "Automatic: the pie, since the commander has no faction in these colors."}
      </p>
      <div className="symbol-grid">{colorSymbols.map(choice)}</div>
      {factions.length > 0 && (
        <>
          <div className="lbl">Factions</div>
          <div className="symbol-grid">{factions.map(choice)}</div>
        </>
      )}
    </fieldset>
  );
}
