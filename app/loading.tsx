/** Shown while a page reads from the Sheet: grey blocks in the page's shape. */
export default function Loading() {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading">
      <div className="sk sk-title" />
      <div className="sk sk-line" />
      <div className="grid">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="sk sk-card" />
        ))}
      </div>
    </div>
  );
}
