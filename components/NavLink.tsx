"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";

/**
 * Shows that a tap registered while its page loads. Use this rather than a
 * loading.tsx: with one, in testing about one page change in five never finished (Next.js
 * 15.5), and every tab showed a grey placeholder for at least 0.3 seconds.
 */
function LinkHint() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={`link-hint${pending ? " on" : ""}`} />;
}

/** A top-bar link that marks itself as the current page (its section, for nested pages). */
export function NavLink({ href, className = "", children, ...rest }: { href: string; className?: string; title?: string; children: React.ReactNode }) {
  const path = usePathname();
  const base = href.split(/[?#]/)[0];
  const here = base === "/" ? path === "/" : path === base || path.startsWith(`${base}/`);
  // "Log game" is /games/new: don't also light up Games there.
  const logging = path === "/games/new" || path.startsWith("/games/new");
  const on = base === "/games" ? here && !logging : here;
  return (
    <Link href={href} className={`${className}${on ? " here" : ""}`.trim() || undefined} aria-current={on ? "page" : undefined} {...rest}>
      {children}
      <LinkHint />
    </Link>
  );
}
