import table from "./factionCommanders.json";
import { factionFits, isFaction, type FactionId } from "./symbols";

/**
 * Commanders whose faction the table can't know: characters printed away from
 * home. Oracle id → faction. These win over the table.
 */
const OVERRIDES: Record<string, { name: string; faction: FactionId }> = {
  "7fc9e800-da66-4dda-a56d-79daec9e943e": { name: "Kianne, Corrupted Memory", faction: "quandrix" },
};
const byOracle = table as Record<string, { name: string; faction: string }>;

/**
 * The faction a deck's commanders belong to, if its symbol suits the deck's
 * colours ("" = none). The table is built by scripts/build-faction-table.ts.
 */
export function commanderFaction(oracleIds: string[], colors: string): FactionId | "" {
  for (const id of oracleIds) {
    const f = OVERRIDES[id]?.faction ?? byOracle[id]?.faction ?? "";
    if (isFaction(f) && factionFits(f, colors)) return f;
  }
  return "";
}
