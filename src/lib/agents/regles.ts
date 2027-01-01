import { controlerDossier } from "@/lib/controles";
import { opco, OPCOS, TROUVER_OPCO } from "@/data/opco";
import { ajouterJours } from "@/lib/dates";
import { manquesDepot } from "@/lib/depot";
import { dateFr } from "@/lib/format";

/**
 * Règles des agents : des fonctions sans base de données ni IA, donc gratuites et vérifiables.
 * Chaque constat porte une clé stable : une proposition refusée ne revient qu'à l'étape suivante
 * (nouveau palier de délai ou nouvelle quinzaine).
 */
export type Mail = { destinataire: string; sujet: string; corps: string };
export type Tache = { titre: string; echeance: string | null; responsable: string | null };
export type Note = { texte: string };
export type Constat = {
  cle: string; titre: string; pourquoi: string; priorite: 1 | 2 | 3;
  dossier_id?: string | null; entreprise_id?: string | null;
  /** Consigne pour Claude ; absente = le modèle suffit. Ne jamais y mettre de nom de personne. */
  consigne?: string;
} & ({ type: "mail"; contenu: Mail } | { type: "tache"; contenu: Tache });

export type Dossier = {
  id: string; reference: string | null; numero_financeur: string | null; type: string; statut: string; financeur: string | null;
  date_depot: string | null; date_debut: string | null; date_fin: string | null; montant_demande: number | null; montant_accorde: number | null;
  entreprise_id: string | null; organisme_id: string | null; responsable: string | null; updated_at: string;
  entreprises: Entreprise | null;
  formations: { intitule: string; duree_heures: number | null } | null;
  factures: { date_facture: string; montant_ht: number; statut: string }[];
  signatures: { statut: string }[];
  dossier_apprenants: { apprenants: Apprenant | null }[];
};
type Contact = { email: string | null; desinscrit: boolean };
export type Entreprise = {
  id: string; nom: string; siret: string | null; effectif: number | null; adresse: string | null; opco: string | null; compte_opco: string | null; idcc: string | null;
  contacts: Contact[];
};
export type AccesOpco = { opco: string; statut: string; modifie_le: string };
export type Apprenant = { id: string; nom: string; prenom: string | null; email: string | null; etat_dossier: string; pieces_manquantes: string | null };
export type Signature = { id: string; titre: string; signataire_nom: string; signataire_email: string; created_at: string; expire_le: string; dossier_id: string | null; lien: string };
export type Affaire = {
  id: string; titre: string; etape: string; prochaine_action: string | null; prochaine_date: string | null; updated_at: string;
  responsable: string | null; entreprise_id: string | null;
  entreprises: { nom: string; activite: string | null; contacts: { email: string | null; consentement_prospection: boolean; desinscrit: boolean }[] } | null;
};
export type Facture = { id: string; numero: string; date_facture: string; payeur: string | null; dossier_id: string | null; dossiers: { responsable: string | null } | null };

const SIGNATURE = "Bien cordialement,\nL'équipe Proprev Formation";

/** Jours de a vers b (dates AAAA-MM-JJ ou horodatages). */
export function ecart(a: string, b: string) {
  return Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5);
}
const quinzaine = (jours: number) => Math.floor(jours / 15);
const quinzaineDuJour = (jour: string) => quinzaine(Date.parse(jour) / 864e5);
const joignable = (e: Entreprise | null) => e?.contacts.find((c) => c.email && !c.desinscrit)?.email ?? null;
/** Contrats en alternance : dépôt au plus tard 5 jours ouvrables après le début, pas avant. */
export const ALTERNANCE = ["alternance", "contrat_pro"];
const SANS_DEPOT = ["cpf", "autofinancement", "autre"];
const nomDossier = (d: Dossier) => [d.reference || d.numero_financeur || "dossier sans référence", d.entreprises?.nom].filter(Boolean).join(", ");
const dossierTache = (d: Dossier, titre: string, echeance: string): Pick<Extract<Constat, { type: "tache" }>, "type" | "contenu" | "dossier_id" | "entreprise_id"> =>
  ({ type: "tache", contenu: { titre, echeance, responsable: d.responsable }, dossier_id: d.id, entreprise_id: d.entreprise_id });

export function financement(dossiers: Dossier[], jour: string): Constat[] {
  const r: Constat[] = [];
  for (const d of dossiers) {
    const avantDebut = d.date_debut ? ecart(jour, d.date_debut) : null;
    const aDeposer = d.statut === "a_preparer" && !SANS_DEPOT.includes(d.type);
    if (aDeposer && avantDebut !== null && avantDebut <= 21) {
      const alternance = ALTERNANCE.includes(d.type);
      const commence = avantDebut < 0;
      const palier = commence ? "commencee" : avantDebut < 15 ? "j15" : "j21";
      const bloquants = commence ? [] : controlerDossier(d, { nbApprenants: d.dossier_apprenants.length, effectif: d.entreprises?.effectif ?? null, factures: d.factures })
        .filter((v) => v.niveau === "bloquant").map((v) => v.titre.toLowerCase());
      r.push({
        cle: `financement:depot:${d.id}:${palier}`, priorite: avantDebut < 15 ? 1 : 2,
        titre: commence && !alternance ? `Formation commencée sans dépôt : ${nomDossier(d)}` : `À déposer : ${nomDossier(d)}`,
        pourquoi: (commence ? `Le début était le ${dateFr(d.date_debut)} et le dossier est encore « à préparer ».` : `Début le ${dateFr(d.date_debut)}, dans ${avantDebut} jour${avantDebut > 1 ? "s" : ""}.`)
          + (alternance ? " Un contrat en alternance se dépose au plus tard 5 jours ouvrables après le début." : "")
          + (bloquants.length ? ` À corriger avant : ${bloquants.join(", ")}.` : ""),
        ...dossierTache(d, commence && !alternance ? `Vérifier le dépôt auprès de ${d.financeur ?? "l'organisme financeur"} : ${nomDossier(d)}` : `Déposer le dossier ${nomDossier(d)}`, jour),
      });
    }
    if (aDeposer) {
      const { client, interne } = manquesDepot(d);
      const email = joignable(d.entreprises);
      const commun = { priorite: (avantDebut !== null && avantDebut <= 30 ? 1 : 2) as 1 | 2, titre: `Informations manquantes : ${nomDossier(d)}` };
      if (client.length && email) r.push({
        ...commun, cle: `financement:client:${d.id}:${quinzaineDuJour(jour)}`, type: "mail", dossier_id: d.id, entreprise_id: d.entreprise_id,
        pourquoi: `Il manque, côté client : ${client.join(", ")}.`,
        contenu: {
          destinataire: email, sujet: "Informations pour votre demande de financement",
          corps: `Bonjour,\n\nNous préparons votre demande de financement${d.formations ? ` pour la formation « ${d.formations.intitule} »` : ""}${d.date_debut ? `, prévue à partir du ${dateFr(d.date_debut)}` : ""}. Pour la déposer, il nous manque :\n${client.map((c) => `- ${c}`).join("\n")}\n\nPouvez-vous nous répondre dès que possible ? ${ALTERNANCE.includes(d.type) ? "Le contrat doit être transmis dans les 5 jours ouvrables qui suivent son début." : "La demande doit être déposée avant le début de la formation."}\n\n${SIGNATURE}`,
        },
      });
      const aFaire = [...interne, ...(email ? [] : client)];
      if (aFaire.length) r.push({
        ...commun, cle: `financement:interne:${d.id}:${quinzaineDuJour(jour)}`, pourquoi: `À compléter dans le Cockpit : ${aFaire.join(", ")}.${client.length && !email ? " Aucun e-mail de contact enregistré." : ""}`,
        ...dossierTache(d, `Compléter le dossier ${nomDossier(d)} : ${aFaire.join(", ")}`, ajouterJours(jour, 2)),
      });
    }
    if ((d.statut === "depose" || d.statut === "en_analyse") && d.date_depot) {
      const attente = ecart(d.date_depot, jour);
      const proche = avantDebut !== null && avantDebut >= 0 && avantDebut <= 7;
      if (attente >= 21 || proche) r.push({
        cle: `financement:reponse:${d.id}:${proche ? "proche" : quinzaine(attente)}`, priorite: proche ? 1 : 2,
        titre: `Pas de réponse du financeur : ${nomDossier(d)}`,
        pourquoi: `Déposé le ${dateFr(d.date_depot)}, sans accord enregistré après ${attente} jour${attente > 1 ? "s" : ""}.${proche ? ` La formation commence le ${dateFr(d.date_debut)}.` : ""}`,
        ...dossierTache(d, `Relancer ${d.financeur ?? "le financeur"} pour l'accord : ${nomDossier(d)}${d.numero_financeur ? ` (n° ${d.numero_financeur})` : ""}`, jour),
      });
    }
  }
  return r;
}

/** Comptes OPCO des clients, puis accès de Proprev, pour les dossiers encore à déposer. */
export function comptesOpco(dossiers: Dossier[], acces: AccesOpco[], jour: string): Constat[] {
  const r: Constat[] = [];
  const vues = new Set<string>();
  const utiles = new Map<string, Dossier[]>();
  for (const d of dossiers) {
    if (!["pdc", ...ALTERNANCE].includes(d.type) || !["a_preparer", "depose", "en_analyse", "accorde"].includes(d.statut)) continue;
    const o = opco(d.entreprises?.opco) ?? opco(d.financeur);
    if (o) utiles.set(o.nom, [...(utiles.get(o.nom) ?? []), d]);
    const e = d.entreprises;
    if (!e || d.statut !== "a_preparer" || vues.has(e.id) || e.compte_opco === "Ouvert") continue;
    vues.add(e.id);
    const priorite = (d.date_debut && ecart(jour, d.date_debut) <= 30 ? 1 : 2) as 1 | 2;
    const cle = `opco:client:${e.id}:${o ? "compte" : "trouver"}:${quinzaineDuJour(jour)}`;
    const email = joignable(e);
    if (!o) {
      r.push({
        cle, priorite, titre: `OPCO à trouver : ${e.nom}`, pourquoi: `Un dossier est à préparer (${nomDossier(d)}) et l'OPCO n'est pas connu.`,
        ...dossierTache(d, `Chercher l'OPCO de ${e.nom} sur ${TROUVER_OPCO}${e.siret ? ` avec le SIRET ${e.siret}` : " (SIRET à demander)"}`, ajouterJours(jour, 1)),
      });
    } else if (!email) {
      r.push({
        cle, priorite, titre: `Compte ${o.nom} à ouvrir : ${e.nom}`, pourquoi: "Compte non confirmé et aucun e-mail de contact enregistré.",
        ...dossierTache(d, `Appeler ${e.nom} pour ouvrir ou vérifier son compte ${o.nom}`, ajouterJours(jour, 1)),
      });
    } else {
      r.push({
        cle, priorite, type: "mail", dossier_id: d.id, entreprise_id: e.id,
        titre: `Compte ${o.nom} à ouvrir : ${e.nom}`, pourquoi: `Un dossier est à préparer (${nomDossier(d)}) et le compte est noté « ${e.compte_opco ?? "inconnu"} ».`,
        contenu: {
          destinataire: email, sujet: `Votre compte ${o.nom} pour financer la formation`,
          corps: `Bonjour,\n\nPour financer votre formation, votre entreprise doit avoir un compte en ligne chez ${o.nom}, votre opérateur de compétences.\n\n- Si vous avez déjà un compte, répondez simplement « compte ouvert ».\n- Sinon, créez-le ici : ${o.espace ?? o.site}\n\nPréparez votre SIRET${e.siret ? ` (${e.siret})` : ""}, le numéro de votre convention collective${e.idcc ? ` (IDCC ${e.idcc})` : " (IDCC, indiqué sur les bulletins de paie)"} et le nom de la personne qui suivra les formations.\n\nNe nous envoyez jamais votre mot de passe. Si vous bloquez, répondez à ce mail et nous le ferons avec vous au téléphone.\n\n${SIGNATURE}`,
        },
      });
    }
  }
  for (const { nom } of OPCOS) {
    const etat = acces.find((a) => a.opco === nom);
    const enCours = etat?.statut === "en_cours";
    const attente = etat ? ecart(etat.modifie_le, jour) : 0;
    const besoins = utiles.get(nom) ?? [];
    if (etat?.statut === "ouvert" || (enCours ? attente < 10 : !besoins.length)) continue;
    r.push({
      cle: `opco:proprev:${nom}:${enCours ? `relance:${quinzaine(attente)}` : quinzaineDuJour(jour)}`, priorite: besoins.length ? 1 : 2, type: "tache",
      titre: enCours ? `Accès ${nom} toujours en attente` : `Accès de Proprev à ouvrir : ${nom}`,
      pourquoi: enCours ? `Demande en cours depuis ${attente} jours.` : `${besoins.length} dossier${besoins.length > 1 ? "s" : ""} en dépend${besoins.length > 1 ? "ent" : ""}.`,
      contenu: { titre: enCours ? `Relancer ${nom} pour l'accès de Proprev` : `Ouvrir ou vérifier l'accès de Proprev chez ${nom}`, echeance: ajouterJours(jour, 1), responsable: null },
    });
  }
  return r;
}

export type Inscrit = { date_debut: string | null; session: string; /** « Mails aux candidats » rappelle déjà les pièces tout seul */ automatique: boolean; apprenant: Apprenant };
/** Une remarque pour l'équipe, pas une pièce à demander. */
const REMARQUE = /à (trouver|vérifier|éclaircir|préciser|confirmer|contrôler|revoir)|reçu|répond|\d\/\d|[«»?]/i;
/**
 * Ce qu'on peut demander à la personne. La case « Ce qui manque » sert aussi de pense-bête à l'équipe : parenthèses,
 * phrases après la première et remarques ne partent jamais dans un mail. `note` dit si quelque chose a été laissé de côté.
 */
export function piecesADemander(texte: string | null): { pieces: string[]; note: boolean } {
  const brut = (texte ?? "").trim(), pieces = new Set<string>();
  let note = /\(/.test(brut);
  for (const ligne of brut.replace(/\([^()]*\)?/g, " ").split("\n")) {
    const [debut, ...suite] = ligne.split(/\.(?:\s+|$)/);
    if (suite.some((x) => x.trim())) note = true;
    for (const x of debut.split(/[;,]/)) {
      const [nom, ...detail] = x.split(/\s*:\s/), p = nom.replace(/\s+/g, " ").trim();
      if (detail.length) note = true;
      if (!p) continue;
      if (REMARQUE.test(p)) note = true;
      // règle de la direction : un seul document portant le numéro suffit
      else pieces.add(/vitale|s[ée]curit[ée] sociale/i.test(p) ? "un document à votre nom avec votre numéro de sécurité sociale (carte Vitale, attestation de droits ou autre, un seul suffit)" : p);
    }
  }
  return { pieces: [...pieces], note };
}
export function mailPieces(a: Pick<Apprenant, "prenom" | "email" | "pieces_manquantes">): Mail {
  const l = piecesADemander(a.pieces_manquantes).pieces;
  return {
    destinataire: a.email ?? "", sujet: "Pièces à envoyer pour votre dossier de formation",
    corps: `Bonjour${a.prenom ? " " + a.prenom : ""},\n\nPour finaliser votre dossier de formation, il nous manque encore :\n${l.map((p) => `- ${p}`).join("\n")}\n\nPouvez-vous, s'il vous plaît, nous l'envoyer en réponse à ce mail ? Une photo lisible suffit. Si vous l'avez déjà envoyé, dites-le-nous simplement.\n\nSi vous rencontrez une difficulté, répondez-nous et nous vous aiderons. Merci d'avance.\n\n${SIGNATURE}`,
  };
}

export function administratif(dossiers: Dossier[], signatures: Signature[], jour: string, inscrits: Inscrit[] = []): Constat[] {
  const r: Constat[] = [];
  const vus = new Set<string>();
  const semaine = Math.floor(Date.parse(jour) / (7 * 864e5)), rappeles = new Set(inscrits.filter((i) => i.automatique).map((i) => i.apprenant.id));
  for (const d of dossiers) {
    if (!["a_preparer", "depose", "en_analyse", "accorde"].includes(d.statut)) continue;
    for (const { apprenants: a } of d.dossier_apprenants) {
      if (!a || vus.has(a.id) || rappeles.has(a.id) || !["Rien reçu", "À compléter"].includes(a.etat_dossier)) continue;
      vus.add(a.id);
      const nom = [a.prenom, a.nom].filter(Boolean).join(" ");
      const commun = {
        cle: `administratif:pieces:${a.id}:${semaine}`, priorite: (d.date_debut && ecart(jour, d.date_debut) < 15 ? 1 : 2) as 1 | 2,
        titre: `Pièces manquantes : ${nom}`,
        pourquoi: `Dossier apprenant « ${a.etat_dossier} » pour ${nomDossier(d)}.`,
      };
      if (!a.email) {
        r.push({ ...commun, pourquoi: commun.pourquoi + " Aucun e-mail enregistré.", ...dossierTache(d, `Appeler ${nom} pour ses pièces et noter son e-mail`, ajouterJours(jour, 1)) });
        continue;
      }
      if (!piecesADemander(a.pieces_manquantes).pieces.length) {
        r.push({ ...commun, pourquoi: commun.pourquoi + " Aucune pièce à demander n'est notée sur sa fiche.", ...dossierTache(d, `Noter ce qui manque à ${nom}, ou passer son dossier à « Complet »`, ajouterJours(jour, 1)) });
        continue;
      }
      r.push({
        ...commun, type: "mail", dossier_id: d.id, entreprise_id: d.entreprise_id,
        contenu: mailPieces(a),
      });
    }
  }
  // candidats d'une session sans dossier de financement : seulement si l'équipe a noté ce qui manque
  for (const { apprenant: a, date_debut, session } of inscrits) {
    if (vus.has(a.id) || rappeles.has(a.id) || !a.email || !piecesADemander(a.pieces_manquantes).pieces.length || !["Rien reçu", "À compléter"].includes(a.etat_dossier)) continue;
    vus.add(a.id);
    r.push({
      cle: `administratif:pieces:${a.id}:${semaine}`, priorite: date_debut && ecart(jour, date_debut) < 15 ? 1 : 2, type: "mail",
      titre: `Pièces manquantes : ${[a.prenom, a.nom].filter(Boolean).join(" ")}`, pourquoi: `${session}${date_debut ? `, début le ${dateFr(date_debut)}` : ""}.`,
      contenu: mailPieces(a),
    });
  }
  for (const s of signatures) {
    const attente = ecart(s.created_at, jour);
    if (attente < 3 || s.expire_le.slice(0, 10) <= jour) continue;
    r.push({
      cle: `administratif:signature:${s.id}:${Math.floor(attente / 7)}`, priorite: 2, type: "mail", dossier_id: s.dossier_id,
      titre: `Signature en attente : ${s.titre}`, pourquoi: `Demande envoyée à ${s.signataire_nom} le ${dateFr(s.created_at)}, pas encore signée.`,
      contenu: {
        destinataire: s.signataire_email, sujet: `Rappel : document à signer, ${s.titre}`,
        corps: `Bonjour ${s.signataire_nom},\n\nLe document « ${s.titre} » attend votre signature. Cela prend une minute, depuis un téléphone ou un ordinateur :\n${s.lien}\n\nLe lien est valable jusqu'au ${dateFr(s.expire_le.slice(0, 10))}.\n\n${SIGNATURE}`,
      },
    });
  }
  return r;
}

export function commercial(affaires: Affaire[], jour: string): Constat[] {
  const r: Constat[] = [];
  for (const a of affaires) {
    const enRetard = a.prochaine_date ? ecart(a.prochaine_date, jour) : null;
    const sommeil = ecart(a.updated_at, jour);
    if (enRetard !== null ? enRetard <= 0 : sommeil < 7) continue;
    const entreprise = a.entreprises?.nom ?? "client à préciser";
    const commun = {
      cle: `commercial:suite:${a.id}:${a.etape}:${quinzaine(enRetard ?? sommeil)}`, priorite: (a.etape === "devis" ? 1 : 2) as 1 | 2,
      titre: `${a.etape === "devis" ? "Devis à relancer" : "Affaire sans suite"} : ${entreprise}`,
      pourquoi: `« ${a.titre} » : ${enRetard !== null ? `l'action prévue le ${dateFr(a.prochaine_date)} est dépassée` : `aucune prochaine action, sans mouvement depuis ${sommeil} jours`}.`,
      entreprise_id: a.entreprise_id,
    };
    // un prospect jamais contacté ne reçoit un mail que s'il a accepté la prospection
    const contact = a.entreprises?.contacts.find((c) => c.email && !c.desinscrit && (a.etape !== "prospect" || c.consentement_prospection));
    if (!contact?.email || a.etape === "financement") {
      r.push({
        ...commun, type: "tache",
        contenu: { titre: `${a.etape === "financement" ? "Faire le point sur le financement" : "Appeler"} : ${entreprise}${a.prochaine_action ? ` (prévu : ${a.prochaine_action})` : ""}`, echeance: ajouterJours(jour, 1), responsable: a.responsable },
      });
      continue;
    }
    const devis = a.etape === "devis";
    r.push({
      ...commun, type: "mail",
      contenu: {
        destinataire: contact.email, sujet: devis ? `Votre devis de formation : ${a.titre}` : `Votre projet de formation : ${a.titre}`,
        corps: `Bonjour,\n\n${devis ? `Je reviens vers vous au sujet de notre devis « ${a.titre} ». Avez-vous pu en prendre connaissance ?` : `Je reviens vers vous au sujet de votre projet « ${a.titre} ». Est-il toujours d'actualité ?`}\n\nNous pouvons étudier avec vous les financements possibles et préparer le dossier. Quel jour vous conviendrait pour un court échange ?\n\nSi vous ne souhaitez plus recevoir nos messages, répondez simplement « stop ».\n\n${SIGNATURE}`,
      },
      consigne: `Écris une relance commerciale courte pour l'entreprise « ${entreprise} »${a.entreprises?.activite ? ` (activité : ${a.entreprises.activite})` : ""}. Affaire : « ${a.titre} ». Étape : ${devis ? "devis déjà envoyé, sans réponse" : a.etape === "prospect" ? "premier contact" : "premier échange déjà eu, sans suite"}. Propose un court échange. Termine le message, avant la signature, par la phrase : « Si vous ne souhaitez plus recevoir nos messages, répondez simplement « stop ». »`,
    });
  }
  return r;
}

export function facturation(dossiers: Dossier[], impayees: Facture[], jour: string): Constat[] {
  const r: Constat[] = [];
  for (const d of dossiers) {
    if (!["realise", "accorde"].includes(d.statut) || !d.date_fin || d.date_fin >= jour) continue;
    if (d.factures.some((f) => f.statut !== "annulee")) continue;
    const retard = ecart(d.date_fin, jour);
    r.push({
      cle: `facturation:emettre:${d.id}:${quinzaine(retard)}`, priorite: retard > 15 ? 1 : 2,
      titre: `À facturer : ${nomDossier(d)}`, pourquoi: `Formation finie le ${dateFr(d.date_fin)}, aucune facture enregistrée.`,
      ...dossierTache(d, `Réunir les émargements et facturer ${nomDossier(d)}`, jour),
    });
  }
  for (const f of impayees) {
    const age = ecart(f.date_facture, jour);
    if (age <= 30) continue;
    r.push({
      cle: `facturation:impayee:${f.id}:${quinzaine(age)}`, priorite: age > 60 ? 1 : 2, type: "tache", dossier_id: f.dossier_id,
      titre: `Facture impayée : ${f.numero}`, pourquoi: `Émise le ${dateFr(f.date_facture)}, soit ${age} jours, et pas marquée payée.`,
      contenu: { titre: `Relancer ${f.payeur ?? "le payeur"} pour la facture ${f.numero}`, echeance: jour, responsable: f.dossiers?.responsable ?? null },
    });
  }
  return r;
}

export function qualite(dossiers: Dossier[], jour: string): Constat[] {
  const r: Constat[] = [];
  for (const d of dossiers) {
    if (!["accorde", "realise", "facture", "paye"].includes(d.statut) || !d.date_fin || d.date_fin >= jour) continue;
    const age = ecart(d.date_fin, jour);
    if (age > 120) continue;
    const manques = [
      !d.dossier_apprenants.length && "aucun apprenant enregistré",
      !d.signatures.some((s) => s.statut === "signe") && "aucun document signé rattaché",
    ].filter(Boolean);
    if (manques.length) r.push({
      cle: `qualite:preuves:${d.id}`, priorite: 2, titre: `Preuves à réunir : ${nomDossier(d)}`,
      pourquoi: `Formation finie le ${dateFr(d.date_fin)} : ${manques.join(" et ")} dans le Cockpit.`,
      ...dossierTache(d, `Vérifier convention, émargements, évaluations et attestations : ${nomDossier(d)}`, ajouterJours(jour, 7)),
    });
    if (age >= 60) r.push({
      cle: `qualite:froid:${d.id}`, priorite: 3, titre: `Évaluation à froid : ${nomDossier(d)}`,
      pourquoi: `La formation est finie depuis ${age} jours : c'est le bon moment pour mesurer ce qui a servi.`,
      ...dossierTache(d, `Envoyer l'évaluation à froid : ${nomDossier(d)}`, ajouterJours(jour, 7)),
    });
  }
  return r;
}
