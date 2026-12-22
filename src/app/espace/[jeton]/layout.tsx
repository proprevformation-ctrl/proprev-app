export const metadata = { title: "Mon espace · Proprev Formation", robots: { index: false }, referrer: "no-referrer" as const };

export default function EspaceLayout({ children }: LayoutProps<"/espace/[jeton]">) {
  return <main style={{ padding: "24px 16px 60px" }}><div className="page" style={{ maxWidth: 860 }}>{children}</div></main>;
}
