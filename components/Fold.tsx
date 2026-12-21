/**
 * Content that is always shown on wide screens but folds behind a button on
 * phones (pure CSS: a hidden checkbox and its label, so nothing jumps on load).
 */
export function Fold({ id, label, always = false, children }: { id: string; label: React.ReactNode; always?: boolean; children: React.ReactNode }) {
  return (
    <div className={always ? "fold fold-always" : "fold"}>
      <input type="checkbox" id={`fold-${id}`} className="fold-check" />
      <label htmlFor={`fold-${id}`} className="fold-btn">
        {label}
      </label>
      <div className="fold-body">{children}</div>
    </div>
  );
}
