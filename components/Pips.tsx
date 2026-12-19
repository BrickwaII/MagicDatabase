import { colorSequence } from "@/lib/colors";

export function Pips({ colors }: { colors: string }) {
  const list = colorSequence(colors).split("");
  return (
    <span className="pips" aria-label={`Colors: ${colors || "C"}`}>
      {list.map((c, i) => (
        <span key={i} className={`pip ${c}`} />
      ))}
    </span>
  );
}
