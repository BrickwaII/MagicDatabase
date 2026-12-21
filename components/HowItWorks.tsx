/** A page's longer explanation, folded under one line. */
export function HowItWorks({ children }: { children: React.ReactNode }) {
  return (
    <details className="how">
      <summary>How this works</summary>
      <div className="small muted">{children}</div>
    </details>
  );
}
