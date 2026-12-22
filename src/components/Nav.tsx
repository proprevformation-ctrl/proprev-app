"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Lien = { href: string; label: string } | { groupe: string };

export default function Nav({ liens }: { liens: Lien[] }) {
  const chemin = usePathname();
  return (
    <nav className="nav" aria-label="Sections">
      {liens.map((l) =>
        "groupe" in l ? (
          <div key={l.groupe} className="groupe">{l.groupe}</div>
        ) : (
          <Link key={l.href} href={l.href} aria-current={(l.href === "/" ? chemin === "/" : (chemin === l.href || chemin.startsWith(l.href + "/"))) ? "page" : undefined}>
            {l.label}
          </Link>
        ),
      )}
    </nav>
  );
}
