"use client";

import { usePathname, useRouter } from "next/navigation";
import { useRef, useTransition } from "react";

/**
 * A GET filter form that applies itself: any change rewrites the page's query
 * string from the form's fields (empty ones left out), so no Show button.
 */
export function AutoForm({ children, className }: { children: React.ReactNode; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const form = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const apply = () => {
    if (!form.current) return;
    const q = new URLSearchParams();
    for (const [k, v] of new FormData(form.current)) if (typeof v === "string" && v !== "") q.append(k, v);
    const qs = q.toString();
    start(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  return (
    <form
      ref={form}
      className={className}
      method="get"
      onChange={apply}
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      aria-busy={pending}
      style={{ opacity: pending ? 0.7 : 1, transition: "opacity 0.15s" }}
    >
      {children}
    </form>
  );
}
