import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DK Healing AI Office",
    short_name: "DK Office",
    description: "Finance, claims and accounting office for DK Healing",
    start_url: "/overview",
    display: "standalone",
    background_color: "#faf8f3",
    theme_color: "#1f1d1a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
