"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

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
    </Link>
  );
}
