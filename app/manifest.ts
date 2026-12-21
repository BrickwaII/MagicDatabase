import type { MetadataRoute } from "next";

/** For "Add to Home Screen": the name and icon a phone shows. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Commander Tracker",
    short_name: "Commander",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f4ef",
    theme_color: "#6b3fa0",
    icons: [{ src: "/icon.png", sizes: "256x256", type: "image/png" }],
  };
}
