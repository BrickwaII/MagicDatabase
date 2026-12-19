// Scryfall image URLs share one path per printing; only the size folder
// differs (small / normal / large / art_crop), so one stored URL gives them all.
export function cardImage(url: string | undefined, size: "small" | "normal" | "large" | "art_crop") {
  if (!url) return "";
  return url.replace(/cards\.scryfall\.io\/(small|normal|large|png|art_crop|border_crop)\//, `cards.scryfall.io/${size}/`).replace(/\.png(\?|$)/, ".jpg$1");
}
