import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const police = Inter({ variable: "--font-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Cockpit Proprev",
  description: "Gestion des clients, financements, dossiers, sessions et documents de Proprev Formation",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={police.variable}>
      <body>{children}</body>
    </html>
  );
}
