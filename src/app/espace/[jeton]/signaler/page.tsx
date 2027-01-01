import Link from "next/link";
import { notFound } from "next/navigation";
import ChampsQualiopi from "@/components/ChampsQualiopi";
import FormEtat from "@/components/FormEtat";
import { REGISTRES } from "@/data/registres";
import { lireAcces } from "@/lib/acces";
import { sessionsDe } from "@/lib/espace";
import { section } from "@/lib/registres/lecture";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { signalerDifficulte } from "./actions";

export default async function Signaler({ params }: PageProps<"/espace/[jeton]/signaler">) {
  const { jeton } = await params, a = await lireAcces(jeton);
  if (a?.type !== "formateur") notFound();
  const { data: sessions } = await supabaseAdmin().from("sessions").select("id, intitule").in("id", await sessionsDe(a)).order("date_debut", { ascending: false });
  return (
    <>
      <div><div className="surtitre"><Link href={`/espace/${jeton}`}>Mon espace</Link></div><h1>Signaler une difficulté</h1><p>Panne, salle fermée, tension dans le groupe, apprenant en difficulté… L&apos;équipe est prévenue tout de suite. Pour une violence ou un harcèlement, passez par le <Link href="/parler/signalement">signalement confidentiel</Link>.</p></div>
      <FormEtat action={signalerDifficulte.bind(null, jeton)} bouton="Envoyer" principal garder className="panneau docForm">
        <label className="champDoc"><span>Session *</span><select name="session_id" required defaultValue={sessions?.length === 1 ? sessions[0].id : ""}><option value="">Choisir</option>{(sessions ?? []).map((s) => <option key={s.id} value={s.id}>{s.intitule}</option>)}</select></label>
        <ChampsQualiopi sections={section(REGISTRES.difficulte.champs.filter((c) => c.k !== "constate"))} role="proprev" r={{}} />
      </FormEtat>
    </>
  );
}
