import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Cockpit Proprev",
    short_name: "Cockpit",
    description: "Clients, dossiers, sessions et tâches de Proprev Formation",
    lang: "fr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icones/icone-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icones/icone-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icones/masque-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Tâches", url: "/taches" },
      { name: "Dossiers", url: "/dossiers" },
      { name: "Sessions et émargement", url: "/sessions" },
    ],
  };
}
