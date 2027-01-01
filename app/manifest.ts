import type { MetadataRoute } from "next";

/** For "Add to Home Screen": the name and icon a phone shows. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Commander Tracker",
    short_name: "Commander",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f3ea",
    theme_color: "#6b3fa0",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/app-icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
