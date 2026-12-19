import { cardImage } from "@/lib/cardImage";

export interface Crop {
  x: number;
  y: number;
  zoom: number;
}
export const DEFAULT_CROP: Crop = { x: 50, y: 50, zoom: 1 };

/** "x,y,zoom" → numbers; anything blank or malformed is the default (centred, filling the circle). */
export function parseCrop(s: string | undefined): Crop {
  const parts = (s ?? "").split(",");
  if (parts.length !== 3 || parts.some((p) => p.trim() === "")) return DEFAULT_CROP;
  const [x, y, zoom] = parts.map(Number);
  if (![x, y, zoom].every(Number.isFinite)) return DEFAULT_CROP;
  return { x: Math.max(0, Math.min(100, x)), y: Math.max(0, Math.min(100, y)), zoom: Math.max(1, Math.min(4, zoom)) };
}
export const cropToString = (c: Crop) => `${Math.round(c.x)},${Math.round(c.y)},${c.zoom.toFixed(2)}`;

/**
 * A profile picture: the card's art in a circle, framed as the player chose.
 * The art fills the circle's height at zoom 1 (it's wider than tall), and
 * x/y say which part shows, as background-position percentages.
 */
export function Avatar({ src, crop = "", size = 96, className = "" }: { src: string; crop?: string | Crop; size?: number; className?: string }) {
  if (!src) return <div className={`avatar empty ${className}`} style={{ width: size, height: size }} />;
  const c = typeof crop === "string" ? parseCrop(crop) : crop;
  return (
    <div
      className={`avatar ${className}`}
      role="img"
      aria-label="Profile picture"
      style={{
        width: size,
        height: size,
        backgroundImage: `url("${cardImage(src, "art_crop")}")`,
        backgroundSize: `auto ${c.zoom * 100}%`,
        backgroundPosition: `${c.x}% ${c.y}%`,
      }}
    />
  );
}
