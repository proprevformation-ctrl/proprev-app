import Link from "next/link";
import { annee, nomBarre, promotions, semaines, type Dossier } from "@/lib/classement";
import { dateFr } from "@/lib/format";

const JOURS = ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."];
const MOIS = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];

/** Les promotions sur un mois (grille) ou sur une année (frise). Un clic ouvre le dossier de la promotion. */
export default function CalendrierDossiers({ dossiers, vue, mois, jour, lien }: { dossiers: Dossier[]; vue: "mois" | "annee"; mois: string; jour: string; lien: (groupe: string) => string }) {
  const l = promotions(dossiers), sansDate = l.filter((p) => !p.debut);
  const quand = (p: { debut: string | null; fin: string | null }) => (p.debut === p.fin ? `le ${dateFr(p.debut)}` : `du ${dateFr(p.debut)} au ${dateFr(p.fin)}`);
  const an = mois.slice(0, 4), frise = vue === "annee" ? annee(an, l) : [];
  return (
    <>
      <div className="legende">
        <span className="t-alternance">Apprentissage</span><span className="t-contrat_pro">Contrat pro</span><span className="t-pdc">PDC</span><span className="t-autre">Autres</span>
      </div>
      {vue === "mois" ? (
        <div className="tableau"><div className="calendrier">
          <div className="jours">{JOURS.map((j) => <b key={j}>{j}</b>)}</div>
          {semaines(mois, l).map((s) => (
            <div key={s.jours[0]} className="semaine">
              {s.jours.map((j, i) => <div key={j} className={"jour" + (j.startsWith(mois) ? "" : " dehors") + (j === jour ? " auj" : "")} style={{ gridColumn: i + 1 }}><span>{Number(j.slice(8))}</span></div>)}
              {s.barres.map((b) => (
                <Link key={b.p.cle} href={lien(b.p.cle)} title={`${nomBarre(b.p)}, ${quand(b.p)}`} className={`bande t-${b.p.type}${b.debute ? "" : " suite"}${b.finit ? "" : " continue"}`} style={{ gridColumn: `${b.de + 1} / ${b.a + 2}`, gridRow: b.ligne + 2 }}>{nomBarre(b.p)}</Link>
              ))}
            </div>
          ))}
        </div></div>
      ) : frise.length ? (
        <div className="tableau"><div className="frise">
          <div className="rang"><span /><div className="mois">{MOIS.map((x) => <b key={x}>{x}</b>)}</div></div>
          {frise.map(({ p, x, l: large }) => (
            <Link key={p.cle} href={lien(p.cle)} className="rang">
              <span>{nomBarre(p)}<small>{quand(p)}</small></span>
              <div className="piste"><i className={`t-${p.type}`} style={{ left: `${x * 100}%`, width: `${large * 100}%` }} /></div>
            </Link>
          ))}
        </div></div>
      ) : <p className="vide">Aucune formation datée en {an} avec ces filtres.</p>}
      {!!sansDate.length && <p className="message alerte">Sans date, donc absents du calendrier : {sansDate.map((p, i) => <span key={p.cle}>{i ? ", " : ""}<Link href={lien(p.cle)}>{nomBarre(p)}</Link></span>)}.</p>}
    </>
  );
}
