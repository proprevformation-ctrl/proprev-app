import { redirect } from "next/navigation";
import { moi } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";
import { ROLES } from "@/lib/format";
import { modifierProfil } from "./actions";
import FormCompte from "./FormCompte";

export default async function Equipe() {
  const m = await moi();
  if (m.role !== "direction") redirect("/");
  const sb = await supabaseServeur();
  const { data } = await sb.from("profils").select("*").order("nom");
  return (
    <>
      <div className="entete">
        <div><div className="surtitre">Réglages</div><h1>Équipe et accès</h1></div>
        <p>Chaque personne a son propre compte. Le rôle décide de ce qu&apos;elle voit : seules la direction et la gestion voient les factures.</p>
      </div>
      <FormCompte />
      <div className="tableau"><table>
        <thead><tr><th>Nom</th><th>E-mail</th><th>Rôle et accès</th></tr></thead>
        <tbody>{(data ?? []).map((p) => (
          <tr key={p.id}>
            <td><b>{p.nom}</b>{!p.actif && <> <span className="pastille crit">désactivé</span></>}</td>
            <td>{p.email}</td>
            <td>
              <form action={modifierProfil.bind(null, p.id)} className="barre">
                <select name="role" defaultValue={p.role} style={{ width: "auto" }}>{Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <label className="discret" style={{ display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" name="actif" defaultChecked={p.actif} style={{ width: "auto" }} disabled={p.id === m.id} /> actif</label>
                {p.id === m.id && <input type="hidden" name="actif" value="on" />}
                <label className="discret" style={{ display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" name="lien" style={{ width: "auto" }} /> renvoyer un lien de mot de passe</label>
                <button className="bouton petit">Enregistrer</button>
              </form>
            </td>
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
