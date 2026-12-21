"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setYearAction } from "@/app/actions";

/** 2027 / 2026 / All time: which games count toward records, stats and game lists, on every page. */
export function YearSwitch({ years, value }: { years: string[]; value: string }) {
  const router = useRouter();
  const [on, setOn] = useState(value);
  const [pending, start] = useTransition();
  return (
    <select
      className={`year-switch${pending ? " busy" : ""}`}
      value={on}
      aria-label="Which games count: one year or all time"
      title="Which games count toward records and stats"
      onChange={(e) => {
        const y = e.target.value;
        setOn(y);
        start(async () => {
          await setYearAction(y);
          router.refresh();
        });
      }}
    >
      {years.map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
      <option value="all">All time</option>
    </select>
  );
}
