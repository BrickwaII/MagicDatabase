// A deck's colour identity as a vertical stripe (Box score's seat marker).
const MANA: Record<string, string> = { W: "var(--mana-w)", U: "var(--mana-u)", B: "var(--mana-b)", R: "var(--mana-r)", G: "var(--mana-g)", C: "var(--mana-c)" };

/** "WUB" → a CSS gradient with an equal band per colour; "" → a neutral line. */
export function idStripe(colors: string): string {
  const cs = [...(colors || "")].filter((c) => c in MANA);
  if (!cs.length) return "var(--border)";
  if (cs.length === 1) return MANA[cs[0]];
  const step = 100 / cs.length;
  return `linear-gradient(${cs.map((c, i) => `${MANA[c]} ${i * step}% ${(i + 1) * step}%`).join(", ")})`;
}
