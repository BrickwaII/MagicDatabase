"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

/**
 * Leave a form for another page after saving it.
 *
 * About one save in six, the next page arrives but React never swaps it in
 * until something else on the form changes, so the form sat on "Saving…"
 * although the save had worked. Re-rendering the form every so often until it's
 * gone gives React that nudge.
 */
export function useLeave() {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!leaving) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [leaving]);
  const leave = useCallback(
    (href: string) => {
      setLeaving(true);
      router.push(href);
    },
    [router],
  );
  return { leave, leaving };
}
