import { BRACKETS, POD_SIZES } from "@/lib/schema";

/** Chip groups shared by the Stats tabs' filter forms (each tab has its own form and params). */

export function PodChips({ on }: { on: number[] }) {
  return (
    <div className="fgroup">
      <span className="lbl small muted">Pod size (none = all)</span>
      <div className="chips">
        {POD_SIZES.map((n) => (
          <label key={n} className={`chip${on.includes(n) ? " on" : ""}`}>
            <input type="checkbox" name="pod" value={n} defaultChecked={on.includes(n)} /> {n}
          </label>
        ))}
      </div>
    </div>
  );
}

export function BracketChips({ on }: { on: string[] }) {
  return (
    <div className="fgroup">
      <span className="lbl small muted">Brackets (none = all; games without one always count)</span>
      <div className="chips">
        {BRACKETS.map((b) => (
          <label key={b} className={`chip${on.includes(b) ? " on" : ""}`}>
            <input type="checkbox" name="bracket" value={b} defaultChecked={on.includes(b)} /> {b}
          </label>
        ))}
      </div>
    </div>
  );
}

export function RuleChips({ on, rules }: { on: string[]; rules: { id: string; name: string }[] }) {
  return (
    <div className="fgroup">
      <span className="lbl small muted">Leave out games with these rules</span>
      <div className="chips">
        {rules.map((r) => (
          <label key={r.id} className={`chip${on.includes(r.id) ? " on" : ""}`}>
            <input type="checkbox" name="norule" value={r.id} defaultChecked={on.includes(r.id)} /> {r.name}
          </label>
        ))}
      </div>
    </div>
  );
}
