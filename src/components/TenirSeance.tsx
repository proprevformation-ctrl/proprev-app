"use client";
import { useCallback, useEffect, useState } from "react";

type P = { cle: string; nom: string; role: string; emargement: { id: string; mode: string; signe_le: string; confirme: boolean } | null };
type Etat = { confirmer: boolean; etat: "a_venir" | "ouverte" | "passee" | "close"; qr: string | null; personnes: P[] };
const MODES: Record<string, string> = { qr: "QR code", lien: "lien personnel", tablette: "appareil du formateur", papier: "papier" };

/** Réduit une photo avant l'envoi : une page reste lisible et pèse quelques centaines de Ko. */
async function alleger(f: File): Promise<File> {
  if (!f.type.startsWith("image/")) return f;
  const img = await createImageBitmap(f);
  const k = Math.min(1, 1700 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.72));
  if (!b) throw new Error("photo");
  return new File([b], "page.jpg", { type: "image/jpeg" });
}

/** Écran de la classe : QR code qui change, signatures en direct, présents confirmés par le formateur, signature sur cet appareil, feuille papier, clôture. */
export default function TenirSeance({ seance, jeton }: { seance: string; jeton?: string }) {
  const [e, setE] = useState<Etat | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [pages, setPages] = useState<File[]>([]);
  const [presents, setPresents] = useState<string[]>([]);
  const [annuler, setAnnuler] = useState<P | null>(null);
  const [motif, setMotif] = useState("");
  const [sansEux, setSansEux] = useState(""); // signatures écartées par le formateur : une nouvelle arrivée décoche la case
  const [occupe, setOccupe] = useState(false);

  const appeler = useCallback((chemin: string, init?: RequestInit) =>
    fetch(`/api/seances/${seance}/${chemin}`, { ...init, headers: { ...init?.headers, ...(jeton ? { "x-jeton": jeton } : {}) } }), [seance, jeton]);
  const lire = useCallback(async () => {
    const r = await appeler("etat").catch(() => null);
    if (r?.ok) setE(await r.json());
    else setMsg({ ok: false, t: r ? "Accès refusé. Rouvrez votre lien." : "Pas de réseau : le QR code n'est plus à jour." });
  }, [appeler]);
  useEffect(() => {
    // premier affichage, puis rafraîchissement régulier du code et des présents
    const premier = setTimeout(lire, 0);
    const t = setInterval(lire, 8000);
    return () => { clearTimeout(premier); clearInterval(t); };
  }, [lire]);

  async function agir(corps: object, succes: string) {
    setOccupe(true);
    const r = await appeler("action", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setOccupe(false);
    if (!r?.ok) { setMsg({ ok: false, t: j?.erreur ?? "Pas de réseau. Réessayez." }); return null; }
    if (succes) setMsg({ ok: true, t: succes });
    await lire();
    return j;
  }
  async function ajouterPages(l: FileList | null) {
    try { const n = await Promise.all(Array.from(l ?? []).map(alleger)); setPages((p) => [...p, ...n]); }
    catch { setMsg({ ok: false, t: "Photo illisible. Reprenez-la en JPEG." }); }
  }
  async function envoyerPapier() {
    if (pages.reduce((t, p) => t + p.size, 0) > 4_000_000) return setMsg({ ok: false, t: "Les pages dépassent 4 Mo. Envoyez-les en deux fois." });
    const f = new FormData();
    pages.forEach((p) => f.append("pages", p)); presents.forEach((p) => f.append("presents", p));
    setOccupe(true);
    const r = await appeler("papier", { method: "POST", body: f }).catch(() => null);
    const j = await r?.json().catch(() => null);
    setOccupe(false);
    if (r?.ok) { setPages([]); setPresents([]); setMsg({ ok: true, t: `Feuille enregistrée, ${j.presents} signature(s) ajoutée(s). Le formateur doit encore confirmer les élèves présents.` }); await lire(); }
    else setMsg({ ok: false, t: j?.erreur ?? "Pas de réseau. Réessayez." });
  }

  if (!e) return msg ? <p className="message erreur">{msg.t}</p> : <p className="vide">Chargement…</p>;
  const eleves = e.personnes.filter((p) => p.role !== "formateur");
  const presentsConfirmes = eleves.filter((p) => p.emargement?.confirme).length;
  const aConfirmer = eleves.filter((p) => p.emargement && !p.emargement.confirme);
  const cleRestants = aConfirmer.map((p) => p.emargement!.id).join();
  const confirmer = (l: P[], present: boolean) => agir({ action: "confirmer", emargements: l.map((p) => p.emargement!.id), present }, present ? `${l.length > 1 ? `${l.length} présences confirmées` : `Présence de ${l[0].nom} confirmée`}.` : `${l[0].nom} n'est plus compté présent.`);
  const manquants = e.personnes.filter((p) => !p.emargement);
  const formateurSigne = e.personnes.some((p) => p.role === "formateur" && p.emargement);
  return (
    <>
      {msg && <p className={"message " + (msg.ok ? "ok" : "erreur")} role="status">{msg.t}</p>}
      {e.etat === "a_venir" && <p className="message alerte">Le QR code s&apos;affichera 30 minutes avant le début.</p>}
      {e.etat === "passee" && <p className="message alerte">La journée est passée : ajoutez une feuille papier si besoin, puis clôturez.</p>}
      {e.etat === "close" && <p className="message ok">Séance clôturée. Les signatures sont figées.</p>}
      <div className="grille2">
        {e.qr && (
          <section className="panneau" style={{ display: "grid", gap: 12, justifyItems: "center" }}>
            <h2>Scannez pour signer</h2>
            <div className="qr" role="img" aria-label="QR code de signature" dangerouslySetInnerHTML={{ __html: e.qr }} />
            <p className="discret">Le code change toutes les 30 secondes.</p>
            <button className="bouton" disabled={occupe} onClick={async () => { const j = await agir({ action: "tablette" }, ""); if (j?.url) window.location.assign(j.url); }}>Faire signer sur cet appareil</button>
            <button className="bouton" disabled={occupe} onClick={async () => {
              const j = await agir({ action: "mail" }, "");
              if (j) setMsg({ ok: !j.erreurs && !j.sansEmail.length, t: `${j.envoyes} demande(s) envoyée(s) par mail.${j.erreurs ? ` ${j.erreurs} envoi(s) en échec.` : ""}${j.sansEmail.length ? ` Sans adresse e-mail : ${j.sansEmail.join(", ")}.` : ""}` });
            }}>Relancer par mail ceux qui doivent signer ou confirmer</button>
          </section>
        )}
        <section className="panneau">
          <h2>Présents ({presentsConfirmes} sur {eleves.length})</h2>
          <p className="discret" style={{ margin: "4px 0 10px" }}>Un élève est compté présent quand il a signé et que le formateur a confirmé son nom.{!e.confirmer && e.etat !== "close" && " Le formateur confirme depuis son lien personnel."}</p>
          <table><tbody>{e.personnes.map((p) => (
            <tr key={p.cle}>
              <td>{p.nom}{p.role === "formateur" && <span className="discret"> (formateur)</span>}<br />{p.emargement
                ? <><span className="pastille ok">{p.emargement.mode === "papier" ? "papier" : new Date(p.emargement.signe_le).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}</span> <span className="discret">{MODES[p.emargement.mode]}</span></>
                : <span className="pastille">{e.etat === "close" ? "absent" : "pas signé"}</span>}</td>
              <td><div className="barre">{p.role !== "formateur" && p.emargement && (p.emargement.confirme
                ? <><span className="pastille ok">présent</span>{e.confirmer && e.etat !== "close" && <button className="bouton petit" disabled={occupe} aria-label={`Retirer la confirmation de ${p.nom}`} onClick={() => confirmer([p], false)}>Pas présent</button>}</>
                : e.confirmer && e.etat !== "close"
                  ? <button className="bouton petit principal" disabled={occupe} aria-label={`Confirmer la présence de ${p.nom}`} onClick={() => confirmer([p], true)}>Confirmer présent</button>
                  : <span className="pastille warn">{e.etat === "close" ? "présence non confirmée" : "à confirmer"}</span>)}
                {p.emargement && e.etat !== "close" && <button className="bouton petit danger" onClick={() => { setAnnuler(p); setMotif(""); }}>Annuler la signature</button>}</div></td>
            </tr>
          ))}</tbody></table>
          {annuler && (
            <form className="barre" style={{ marginTop: 10 }} onSubmit={async (x) => { x.preventDefault(); if (await agir({ action: "annuler", emargement: annuler.emargement!.id, motif }, `Signature de ${annuler.nom} annulée.`)) setAnnuler(null); }}>
              <input aria-label={`Motif d'annulation pour ${annuler.nom}`} placeholder={`Pourquoi annuler ${annuler.nom} ?`} value={motif} onChange={(x) => setMotif(x.target.value)} required style={{ flex: "1 1 200px", width: "auto" }} />
              <button className="bouton danger" disabled={occupe}>Confirmer</button>
              <button type="button" className="bouton" onClick={() => setAnnuler(null)}>Garder</button>
            </form>
          )}
          {(e.etat === "ouverte" || e.etat === "passee") && (
            <div style={{ marginTop: 14, display: "grid", gap: 6 }}>
              {e.confirmer && aConfirmer.length > 0 && <label className="coche"><input type="checkbox" checked={sansEux === cleRestants} onChange={(x) => setSansEux(x.target.checked ? cleRestants : "")} /> {aConfirmer.map((p) => p.nom).join(", ")} : signature reçue, mais pas présent dans la salle</label>}
              <button className="bouton principal" disabled={!formateurSigne || occupe || (aConfirmer.length > 0 && !(e.confirmer && sansEux === cleRestants))} onClick={async () => { await agir({ action: "cloturer", nonConfirmes: aConfirmer.map((p) => p.emargement!.id) }, "Séance clôturée."); }}>Clôturer la séance</button>
              <span className="discret">{!formateurSigne ? "Le formateur doit signer avant de clôturer." : aConfirmer.length ? `${aConfirmer.length} signature(s) à confirmer par le formateur avant la clôture.` : "Après la clôture, personne ne peut plus signer. Les autres seront notés absents."}</span>
            </div>
          )}
        </section>
        {(e.etat === "ouverte" || e.etat === "passee") && (
          <section className="panneau" style={{ display: "grid", gap: 10, alignContent: "start" }}>
            <h2>Feuille papier</h2>
            <div className="barre">
              <label className="bouton">Prendre une photo<input className="cache" type="file" accept="image/*" capture="environment" onChange={(x) => { ajouterPages(x.target.files); x.target.value = ""; }} /></label>
              <label className="bouton">Choisir un fichier<input className="cache" type="file" accept="image/jpeg,image/png,application/pdf" multiple onChange={(x) => { ajouterPages(x.target.files); x.target.value = ""; }} /></label>
            </div>
            {pages.length > 0 && <>
              <p>{pages.length} page(s) prête(s). <button className="bouton petit" onClick={() => setPages([])}>Recommencer</button></p>
              <p><b>Qui a signé sur la feuille ?</b></p>
              {manquants.map((p) => (
                <label key={p.cle} className="coche"><input type="checkbox" checked={presents.includes(p.cle)} onChange={(x) => setPresents((l) => x.target.checked ? [...l, p.cle] : l.filter((c) => c !== p.cle))} /> {p.nom}{p.role === "formateur" && " (formateur)"}</label>
              ))}
              <button className="bouton principal" disabled={occupe} onClick={envoyerPapier}>{occupe ? "Envoi…" : "Enregistrer la feuille"}</button>
            </>}
          </section>
        )}
      </div>
    </>
  );
}
