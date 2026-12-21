"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** A small menu on a <details>: closes on navigation, on Escape and on a click outside. */
export function Dropdown({ label, className = "", align = "left", children }: { label: React.ReactNode; className?: string; align?: "left" | "right"; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [path]);
  useEffect(() => {
    const close = (e: Event) => {
      const d = ref.current;
      if (!d?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !d.contains(e.target as Node)) d.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details ref={ref} className={`dropdown ${className}`}>
      <summary>{label}</summary>
      <div className={`dropdown-panel ${align}`} onClick={(e) => (e.target as HTMLElement).closest("a") && ref.current && (ref.current.open = false)}>
        {children}
      </div>
    </details>
  );
}
