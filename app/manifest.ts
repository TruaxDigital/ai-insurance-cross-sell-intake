import type { MetadataRoute } from "next";

// Makes the portal installable as a desktop or tablet app (Chrome, Edge,
// Safari). Same login and same URL as the website, so nothing new to manage.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Producer Portal | Ai Insurance Organization",
    short_name: "Portal",
    description: "Your day, your book, new lines and service tickets in one place.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#011326",
    theme_color: "#011326",
    lang: "en-CA",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Right-click the taskbar or dock icon to jump straight in.
    shortcuts: [
      { name: "New intake", short_name: "Intake", url: "/intake", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "My book", short_name: "Book", url: "/book", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Service desk", short_name: "Service", url: "/service", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Ask Scout", short_name: "Scout", url: "/buddy", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
