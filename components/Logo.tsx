/** The site's mark: a gold crown on black inside a five-color ring.
 *  This is the small version, so it has no brown background. The app icons in /public do. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <path d="M50 50 L20.61 9.55 A50 50 0 0 1 79.39 9.55 Z" fill="#f3e6bd"/>
      <path d="M50 50 L79.39 9.55 A50 50 0 0 1 97.55 65.45 Z" fill="#4a84c8"/>
      <path d="M50 50 L97.55 65.45 A50 50 0 0 1 50.00 100.00 Z" fill="#5b5366"/>
      <path d="M50 50 L50.00 100.00 A50 50 0 0 1 2.45 65.45 Z" fill="#d4543a"/>
      <path d="M50 50 L2.45 65.45 A50 50 0 0 1 20.61 9.55 Z" fill="#4b9460"/>
      <circle cx="50" cy="50" r="35.5" fill="#120f0e"/>
      <path d="M25.06 37.82 L38.40 47.68 L50.00 22.16 L61.60 47.68 L74.94 37.82 L69.72 69.72 L30.28 69.72 Z" fill="#eab942" stroke="#eab942" strokeWidth="2" strokeLinejoin="round"/>
    </svg>
  );
}
