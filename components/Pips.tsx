import { colorLabel, colorSequence } from "@/lib/colors";

export function Pips({ colors }: { colors: string }) {
  const list = colorSequence(colors).split("");
  const label = colorLabel(colors);
  return (
    <span className="pips" role="img" aria-label={label} title={label}>
      {list.map((c, i) => (
        <span key={i} className={`pip ${c}`} />
      ))}
    </span>
  );
}
