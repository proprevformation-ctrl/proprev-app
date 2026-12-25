import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFCheckBox, PDFDocument, PDFTextField, StandardFonts, type PDFForm } from "pdf-lib";
import type { Contrat, Donnees } from "@/data/alternance";
import { latin } from "../signature";
import { nombre, periodesRemuneration, salaireEmbauche } from "./calculs";
import { nettoyerNir } from "./controles";

const T = "Zone de texte ", C = "Case #C3#A0 cocher ";
const chiffres = (t = "") => t.replace(/\D/g, "");
/** Emplacement des signatures sur la page 2 du formulaire (origine en bas à gauche). */
export const ZONES_CERFA = {
  employeur: { page: 1, x: 22, y: 118, l: 165, h: 66 },
  apprenti: { page: 1, x: 198, y: 118, l: 145, h: 66 },
  representant: { page: 1, x: 353, y: 118, l: 165, h: 66 },
  cfa: { page: 1, x: 22, y: 285, l: 200, h: 70 },
};

/** Remplit le formulaire officiel Cerfa 10103*14. Les champs vides restent vides. */
export async function cerfaApprentissage(x: Contrat, cfa: Donnees) {
  const doc = await PDFDocument.load(await readFile(path.join(process.cwd(), "modeles", "cerfa-10103-14.pdf")));
  const f: PDFForm = doc.getForm();
  const police = await doc.embedFont(StandardFonts.Helvetica);
  const t = (n: string, v?: string | number | null) => {
    if (v == null || v === "") return;
    const champ = f.getTextField(T + n), texte = latin(String(v));
    const { width } = champ.acroField.getWidgets()[0].getRectangle();
    champ.setMaxLength(undefined);
    // réduit la taille des textes longs au lieu de les couper
    champ.setText(texte);
    champ.setFontSize(Math.max(4.5, Math.min(8.5, ((width - 2.5) / police.widthOfTextAtSize(texte, 100)) * 100)));
    champ.updateAppearances(police);
  };
  const date = (noms: [string, string, string], iso?: string) => { if (iso) { const [a, m, j] = iso.split("-"); t(noms[0], j); t(noms[1], m); t(noms[2], a); } };
  const suite = (n: number): [string, string, string] => [`21_${n}`, `21_${n + 1}`, `21_${n + 2}`];
  const coche = (n: string, oui: boolean) => { if (oui) f.getCheckBox(C + n).check(); };
  const ouinon = (oui: string, non: string, v?: string) => { coche(oui, v === "oui"); coche(non, v === "non"); };
  const adresse = (d: Donnees, p: string, [num, voie, compl, cp, com]: string[]) => { t(num, d[`${p}numero`]); t(voie, d[`${p}voie`]); t(compl, d[`${p}complement`]); t(cp, d[`${p}cp`]); t(com, d[`${p}commune`]); };
  const euros = (v: string | number | null | undefined, ent: string, dec: string) => { const n = nombre(v); if (n != null) { const [a, b] = n.toFixed(2).split("."); t(ent, a); t(dec, b); } };
  const { employeur: e, apprenti: a, contrat: c, formation: g } = x;

  if (c.mode) doc.getPage(0).drawText(c.mode, { x: 416, y: 756, size: 10, font: police });
  coche("1", e.secteur === "prive"); coche("2", e.secteur === "public"); coche("2_2", e.assurance_chomage === "oui");
  t("8", e.denomination); t("8_2", chiffres(e.siret)); t("8_3", e.type_employeur); t("8_4", e.specifique); t("8_7", e.naf?.replace(/\W/g, "").toUpperCase());
  t("8_5", e.effectif); t("8_6", e.idcc?.padStart(4, "0")); t("8_11", e.telephone); t("8_12", e.courriel);
  adresse(e, "", ["8_14", "8_13", "8_8", "8_9", "8_10"]);

  t("8_15", a.nom); t("8_16", a.nom_usage); t("8_17", a.prenom); t("8_18", nettoyerNir(a.nir)); date(suite(7), a.naissance);
  coche("3", a.sexe === "M"); coche("4", a.sexe === "F");
  t("8_26", a.naissance_dep); t("8_27", a.naissance_commune); t("8_33", a.nationalite); t("8_34", a.regime);
  adresse(a, "", ["8_19", "8_20", "8_21", "8_22", "8_23"]); t("8_24", a.telephone); t("8_25", a.courriel);
  ouinon("5", "5_2", a.sportif); ouinon("5_3", "5_4", a.rqth); ouinon("5_9", "5_10", a.creation);
  if (a.rqth !== "oui") { ouinon("5_5", "5_6", a.equivalence); ouinon("5_7", "5_8", a.extension); }
  t("8_28", a.situation); t("8_29", a.dernier_diplome); t("8_30", a.derniere_classe); t("8_31", a.dernier_intitule); t("8_32", a.diplome_obtenu);
  if (a.mineur === "oui") { t("8_35", a.rl_nom); adresse(a, "rl_", ["8_37", "8_36", "8_38", "8_39", "8_40"]); t("8_41", a.rl_courriel); }

  const maitre = (n: 1 | 2, [nom, prenom, mail, emploi, dip, niv]: string[], jour: [string, string, string]) => {
    t(nom, e[`ma${n}_nom`]); t(prenom, e[`ma${n}_prenom`]); date(jour, e[`ma${n}_naissance`]); t(mail, e[`ma${n}_courriel`]); t(emploi, e[`ma${n}_emploi`]); t(dip, e[`ma${n}_diplome`]); t(niv, e[`ma${n}_niveau`]);
  };
  maitre(1, ["8_42", "8_43", "8_44", "8_45", "8_50", "8_52"], suite(4));
  if (e.ma2_nom) maitre(2, ["8_46", "8_47", "8_48", "8_49", "8_51", "8_53"], ["21", "21_2", "21_3"]);
  coche("6", e.attestation_maitre === "oui");

  t("8_70", c.type); t("8_69", c.derogation); t("8_54", c.precedent);
  date(suite(16), c.conclusion); date(suite(19), c.debut); date(suite(22), c.debut_pratique); date(suite(13), c.effet_avenant); date(suite(10), c.fin);
  t("8_67", e.heures); t("8_68", e.minutes || (e.heures ? "00" : "")); ouinon("5_13", "5_14", e.machines);
  // chaque ligne : première date « du », taux et base, puis la seconde période
  const lignes: Record<number, [number, string, string, number, string, string]> = {
    1: [81, "8_94", "8_95", 87, "8_96", "8_97"], 2: [37, "8_55", "8_56", 43, "8_57", "8_58"], 3: [49, "8_59", "8_60", 55, "8_61", "8_62"], 4: [61, "8_63", "8_64", 67, "8_65", "8_66"],
  };
  const periodes = periodesRemuneration(a.naissance, c);
  for (const n of [1, 2, 3, 4]) periodes.filter((p) => p.annee === n).forEach((p, i) => {
    const l = lignes[n], o = i * 3, d = l[o] as number;
    date(suite(d), p.du); date(suite(d + 3), p.au); t(l[o + 1] as string, String(p.taux).replace(".", ",")); t(l[o + 2] as string, c.base);
  });
  euros(salaireEmbauche(periodes, c, (nombre(e.heures) ?? 0) + (nombre(e.minutes) ?? 0) / 60), "8_71", "21_73");
  t("21_74", e.retraite); euros(e.nourriture, "21_75", "21_76"); euros(e.logement, "21_77", "21_78"); t("21_79", e.autre_avantage === "oui" ? "Oui" : "");

  ouinon("5_11", "5_12", chiffres(e.siret) && chiffres(e.siret) === chiffres(cfa.siret) ? "oui" : "non");
  t("8_98", cfa.denomination); t("8_72", cfa.uai?.toUpperCase()); t("8_73", chiffres(cfa.siret)); adresse(cfa, "", ["8_78", "8_79", "8_80", "8_81", "8_77"]);
  t("8_76", g.diplome); t("8_99", g.intitule); t("8_74", g.code_diplome); t("8_75", chiffres(g.rncp)); date(suite(25), g.debut); date(suite(28), g.fin); t("21_80", g.heures); t("21_93", g.distance);
  coche("7", !g.lieu_nom);
  if (g.lieu_nom) { t("8_100", g.lieu_nom); t("8_83", g.lieu_uai?.toUpperCase()); t("8_82", chiffres(g.lieu_siret)); adresse(g, "lieu_", ["8_85", "8_86", "8_87", "8_88", "8_84"]); }
  coche("8", e.attestation_pieces === "oui"); t("8_89", e.commune);
  // les champs vides n'ont pas d'apparence : on les retire, car les aplatir laisserait des erreurs dans le PDF
  for (const champ of f.getFields()) {
    if (champ instanceof PDFCheckBox ? champ.isChecked() : champ instanceof PDFTextField && champ.getText()) continue;
    for (const w of champ.acroField.getWidgets()) {
      const ref = doc.context.getObjectRef(w.dict);
      if (ref) doc.getPages().forEach((p) => p.node.removeAnnot(ref));
    }
    f.acroForm.removeField(champ.acroField);
  }
  f.flatten();
  doc.setTitle(`Contrat d'apprentissage ${a.nom ?? ""} ${a.prenom ?? ""}`.trim());
  return doc.save();
}
