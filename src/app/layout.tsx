import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const police = Inter({ variable: "--font-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Cockpit Proprev",
  description: "Gestion des clients, financements, dossiers, sessions et documents de Proprev Formation",
  robots: { index: false, follow: false },
  applicationName: "Cockpit Proprev",
  icons: { icon: "/icones/icone-192.png", apple: "/icones/apple-180.png" },
  appleWebApp: { capable: true, title: "Cockpit", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#161f1c" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={police.variable}>
      <body>{children}</body>
    </html>
  );
}
