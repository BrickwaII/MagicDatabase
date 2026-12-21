"use client";

import { useState } from "react";
import { setThemeAction } from "@/app/actions";

export type Theme = "system" | "light" | "dark";

/** System / Light / Dark. Saved in a cookie so the server draws the right theme first time. */
export function ThemePicker({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const pick = (t: Theme) => {
    setTheme(t);
    const html = document.documentElement;
    if (t === "system") html.removeAttribute("data-theme");
    else html.setAttribute("data-theme", t);
    void setThemeAction(t);
  };
  return (
    <div className="seg" role="radiogroup" aria-label="Theme">
      {(["system", "light", "dark"] as const).map((t) => (
        <button key={t} type="button" role="radio" aria-checked={theme === t} className={theme === t ? "on" : ""} onClick={() => pick(t)}>
          {t === "system" ? "System" : t === "light" ? "Light" : "Dark"}
        </button>
      ))}
    </div>
  );
}
