"use client";

/** Any page that fails to load (for example the Sheet timing out). */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card stack" style={{ maxWidth: 520 }}>
      <h1 style={{ margin: 0 }}>Something went wrong</h1>
      <p className="muted" style={{ margin: 0 }}>
        The page couldn&apos;t load. This is usually the Google Sheet being slow; trying again normally works.
      </p>
      {error.digest && <p className="small muted" style={{ margin: 0 }}>Error code {error.digest}</p>}
      <div>
        <button type="button" className="primary" onClick={reset}>
          Try again
        </button>
      </div>
    </div>
  );
}
