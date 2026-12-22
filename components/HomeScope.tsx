"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setHomeScopeAction } from "@/app/actions";

/** Home's recent games: just the ones you played in (the default), or everyone's. Remembered in a cookie. */
export function HomeScope({ value }: { value: "all" | "mine" }) {
  const router = useRouter();
  const [on, setOn] = useState(value);
  const [pending, start] = useTransition();
  const pick = (v: "all" | "mine") => {
    if (v === on) return;
    setOn(v);
    start(async () => {
      await setHomeScopeAction(v);
      router.refresh();
    });
  };
  return (
    <div className={`seg${pending ? " busy" : ""}`} role="radiogroup" aria-label="Whose games">
      {(["all", "mine"] as const).map((v) => (
        <button key={v} type="button" role="radio" aria-checked={on === v} className={on === v ? "on" : ""} onClick={() => pick(v)}>
          {v === "all" ? "Everyone" : "Just mine"}
        </button>
      ))}
    </div>
  );
}
