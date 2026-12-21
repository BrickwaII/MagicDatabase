"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * On phones the menu folds behind a ☰ button (CSS shows the button and hides
 * the links under 700px); on wider screens the links sit in the bar as usual.
 */
export function MobileMenu({ badge, children }: { badge: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  return (
    <>
      <button
        type="button"
        className="menu-toggle"
        aria-expanded={open}
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "✕" : "☰"}
        {!open && badge > 0 && <span className="badge count">{badge}</span>}
      </button>
      <div className={open ? "menu open" : "menu"} onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}>
        {children}
      </div>
    </>
  );
}
