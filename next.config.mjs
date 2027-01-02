/** @type {import('next').NextConfig} */
const nextConfig = {
  // NEXT_DIST_DIR lets a production build run beside the dev server without clashing.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // A phone keeps a page it just showed for this long, so going back to a tab is instant.
  // Your own saves clear it at once; someone else's can take up to this long to show.
  experimental: { staleTimes: { dynamic: 30 } },
  images: { remotePatterns: [{ protocol: "https", hostname: "cards.scryfall.io" }] },
};
export default nextConfig;
