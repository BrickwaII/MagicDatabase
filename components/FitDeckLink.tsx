"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";

/**
 * A deck's name as a link, for one tight line: the full name if it fits, else
 * the deck's short nickname. (A deck without one just gets cut off with "…".)
 */
export function FitDeckLink({ href, name, short }: { href: string; name: string; short: string }) {
  const room = useRef<HTMLSpanElement>(null);
  const full = useRef<HTMLSpanElement>(null);
  const [tight, setTight] = useState(false);
  useLayoutEffect(() => {
    const el = room.current;
    if (!el) return;
    const fit = () => setTight(!!full.current && full.current.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.5);
    fit();
    // Runs again when the card's width changes, and when the site's font loads and widens the name.
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    if (full.current) ro.observe(full.current);
    return () => ro.disconnect();
  }, [name, short]);
  return (
    <span className="fit-name" ref={room}>
      <span className="fit-full deck" ref={full} aria-hidden="true">
        {name}
      </span>
      <Link href={href} className="deck deck-link" title={`${name}: deck page`}>
        {tight ? short : name}
      </Link>
    </span>
  );
}
