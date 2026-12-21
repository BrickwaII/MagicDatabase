"use client";

import { useEffect, useState } from "react";

/** A time in the reader's own time zone (the server runs on UTC). */
export function LocalTime({ iso }: { iso: string }) {
  const [text, setText] = useState("");
  useEffect(() => {
    const d = new Date(iso);
    setText(
      d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) +
        ", " +
        d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
    );
  }, [iso]);
  return <time dateTime={iso}>{text}</time>;
}
