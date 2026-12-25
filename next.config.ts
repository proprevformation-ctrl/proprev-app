import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdf-lib"],
  // le Cerfa vierge est lu au moment de remplir un contrat : il doit partir avec le site
  outputFileTracingIncludes: { "/alternance/**": ["./modeles/**"] },
  experimental: {
    // Vercel refuse les requêtes de plus de 4,5 Mo : les PDF à signer sont limités à 4 Mo
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
