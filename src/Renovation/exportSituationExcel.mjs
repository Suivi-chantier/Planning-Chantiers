// ─────────────────────────────────────────────────────────────────────────────
// exportSituationExcel — export Excel d'une situation d'avancement au format
// du classeur de l'intervenante (projet « Tableau d'avancement des
// situations », tâche 4a ; docs/projets/tableau-avancement-situations.md).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Il
// prend la SORTIE du calcul (situationAvancement.calculerSituationAvancement)
// et la liste des chantiers finis, et rend un classeur exceljs / son contenu.
// Façade front : exportSituationExcel.js (à importer dynamiquement : exceljs
// est lourd).
//
// AUCUN CALCUL MÉTIER ICI. Les valeurs lues (C, D, E, K, L, M, O, R) sont
// écrites telles que le calcul les donne ; les colonnes calculées F, G, H, I,
// J, N, P, Q et les sous-totaux / TOTAL deviennent de VRAIES FORMULES Excel
// (F = C × E, H = E − D, I = C × H, N = K ÷ L, P = E − O, Q = C × P,
// G = F ÷ C et J = I ÷ C sur les sous-totaux), pour que l'intervenante puisse
// travailler dessus. Chaque formule porte en résultat mémorisé la valeur du
// calcul : un lecteur qui ne recalcule pas affiche le même chiffre que l'appli,
// et Excel / LibreOffice recalculent à l'ouverture (fullCalcOnLoad).
//
// VALEURS INCONNUES : jamais 0. La case reçoit le motif en TEXTE (« inconnu au
// 30/11 », « devis inconnu »…), en italique orange, avec la source en
// commentaire. Les formules d'une ligne PROPAGENT ce texte au lieu de produire
// #VALEUR! :   F = SI(ESTNUM(C);SI(ESTNUM(E);C*E;E);C)
// (le motif de la première valeur manquante, dans le même ordre que le calcul
// de l'appli). Les sous-totaux sont des SOMME : Excel ignore le texte, la
// somme est donc celle des lignes connues ; quand le calcul la dit partielle,
// la case est en orange, commentée, et la colonne Remarque le dit. G et J
// partiels divisent par le montant des seules lignes où F (ou I) est connu
// (SOMMEPROD(--ESTNUM(F…);C…)), comme le calcul de l'appli.
//
// COLONNE REMARQUE (S), après R, une remarque par marqueur présent sur la
// ligne (forme des marqueurs : voir remarqueLigne ci-dessous) :
//   « valeur forcée (E) : <motif> », « saisie manuelle »,
//   « base intervenante 30/11 + 3 points ».
// ─────────────────────────────────────────────────────────────────────────────

import ExcelJS from "exceljs";

// ── Constantes de présentation (relevées sur la feuille 301126) ─────────────
export const NOM_FEUILLE_FINIS = "CHANTIERS FINIS";
export const TEXTE_PROVISOIRE = "PROVISOIRE";
export const INTITULE_REMARQUE = "Remarque";
export const INTITULE_TOTAL = "TOTAL";
export const INTITULE_TOTAL_A_PROVISIONNER = "TOTAL A PROVISIONNER";
export const INTITULE_LITIGES = "Litiges / protocole en cours";
export const INTITULE_TOTAL_LITIGES = "TOTAL LITIGES (non compté dans le total à provisionner)";

export const FORMAT_EUROS = "#,##0.00\\ [$€-1]";
export const FORMAT_EUROS_ENTIERS = "#,##0\\ [$€-1]";
export const FORMAT_EUROS_COMPTA = "_-* #,##0\\ [$€-40C]_-;\\-* #,##0\\ [$€-40C]_-;_-* \"-\"??\\ [$€-40C]_-;_-@";
export const FORMAT_POURCENT = "0%";
export const FORMAT_POURCENT_2 = "0.00%";
export const FORMAT_HEURES = "#,##0.00";
export const FORMAT_DATE = "dd/mm/yyyy";

const POLICE = "Aptos Narrow";
const BLEU_ENTETE = "FF4D93D9";
const ORANGE_INCONNU = "FFC65911";
const ROUGE_PROVISOIRE = "FFC00000";
// Couleurs des blocs, dans l'ordre où l'intervenante les emploie.
export const COULEURS_BLOCS = Object.freeze([
  "FFDAE9F8", "FFFCFC9E", "FFFBD4B4", "FFCCC0D9", "FFDDEBF7", "FFC2D69B",
  "FFA5A5A5", "FFE36C09", "FFBA99C3", "FFE5B8B7", "FFB3ADBF", "FFA2C4C9",
  "FFFABF8F", "FFD8D8D8", "FFF1C9C7", "FF92D050", "FF95B3D7", "FFD6E3BC",
]);

const COLONNES = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R"];
const COL_REMARQUE = "S";
// Largeurs de la feuille 301126 (S : remarques, plus large).
export const LARGEURS_COLONNES = Object.freeze({
  A: 16.5, B: 57.88, C: 23.75, D: 14.13, E: 15.25, F: 15.75, G: 8.75, H: 8.75, I: 15.75,
  J: 9.38, K: 8.75, L: 8.75, M: 8.75, N: 8.75, O: 14.5, P: 20.38, Q: 14, R: 16.75, S: 48,
});
// Formats des lignes (montants en euros lisibles, pourcentages, heures).
export const FORMATS_LIGNE = Object.freeze({
  A: "General", B: "General", C: FORMAT_EUROS, D: FORMAT_POURCENT, E: FORMAT_POURCENT, F: FORMAT_EUROS,
  G: FORMAT_POURCENT, H: FORMAT_POURCENT, I: FORMAT_EUROS, J: FORMAT_POURCENT, K: FORMAT_HEURES,
  L: FORMAT_HEURES, M: FORMAT_HEURES, N: FORMAT_POURCENT_2, O: FORMAT_POURCENT, P: FORMAT_POURCENT,
  Q: FORMAT_EUROS, R: FORMAT_POURCENT,
});
// Colonnes calculées par formule sur chaque ligne : [opérande 1, opérateur, opérande 2]
// (même ordre que le calcul de l'appli, qui donne le motif de la PREMIÈRE
// valeur manquante).
export const FORMULES_LIGNE = Object.freeze({
  F: ["C", "*", "E"], H: ["E", "-", "D"], I: ["C", "*", "H"], N: ["K", "/", "L"], P: ["E", "-", "O"], Q: ["C", "*", "P"],
});
// Colonnes additionnées dans les sous-totaux et le TOTAL (celles du calcul).
export const COLONNES_SOMMEES = Object.freeze(["C", "F", "I", "K", "L", "M", "Q"]);
// Rapports des sous-totaux : G = F ÷ C, J = I ÷ C.
export const RAPPORTS_SOUS_TOTAL = Object.freeze({ G: "F", J: "I" });

// ── Dates et noms ───────────────────────────────────────────────────────────
const jour = (d) => (d ? String(d).slice(0, 10) : null);
const verifierDate = (d) => {
  const j = jour(d);
  if (!j || !/^\d{4}-\d{2}-\d{2}$/.test(j)) throw new Error("exportSituationExcel : date AAAA-MM-JJ obligatoire");
  return j;
};
/** "2026-11-30" → "301126" */
export function jjmmaa(dateISO) {
  const [y, m, d] = verifierDate(dateISO).split("-");
  return `${d}${m}${y.slice(2)}`;
}
/** "2026-11-30" → "30/11/26" (format des intitulés de l'intervenante) */
export function dateCourteAnnee(dateISO) {
  const [y, m, d] = verifierDate(dateISO).split("-");
  return `${d}/${m}/${y.slice(2)}`;
}
const jjmm = (dateISO) => { const [, m, d] = verifierDate(dateISO).split("-"); return `${d}/${m}`; };
const dateFrLongue = (dateISO) => { const [y, m, d] = verifierDate(dateISO).split("-"); return `${d}/${m}/${y}`; };

export const nomFeuilleAvancement = (dateISO) => `AVANCEMENT CHANTIER ${jjmmaa(dateISO)}`;
export const nomFichierExportSituation = (dateISO) => `PROFERO_AVANCEMENT_${jjmmaa(dateISO)}.xlsx`;

/**
 * Intitulés EXACTS des colonnes A à R de la feuille de l'intervenante
 * (retours à la ligne compris), datés. R est daté de la situation (dans la
 * feuille 301126, R1 portait encore « au 31/10/26 », recopié du mois d'avant).
 */
export function intitulesExport(dateSituation, datePrecedente = null) {
  const d = dateCourteAnnee(dateSituation);
  const p = datePrecedente ? dateCourteAnnee(datePrecedente) : null;
  return [
    { cle: "A", intitule: "DEVIS" },
    { cle: "B", intitule: "NOM DU CHANTIER" },
    { cle: "C", intitule: "MONTANT TOTAL HT DU CHANTIER \n(A)" },
    { cle: "D", intitule: p ? `AVANCEMENT \nREEL au ${p}\n` : "AVANCEMENT \nREEL (pas de situation précédente)\n" },
    { cle: "E", intitule: `AVANCEMENT \nREEL au ${d}\n` },
    { cle: "F", intitule: "TOTAL HT SELON AVANCEMENT REEL" },
    { cle: "G", intitule: "% D'AVANC. REEL" },
    { cle: "H", intitule: "% AVANC. MENSUEL" },
    { cle: "I", intitule: "TOTAL HT SELON AVANCEMENT MENSUEL" },
    { cle: "J", intitule: "% D'AVANC. REEL MENSUEL" },
    { cle: "K", intitule: "Heures réelles" },
    { cle: "L", intitule: "Heures prévues" },
    { cle: "M", intitule: "Heures prévues avant modif." },
    { cle: "N", intitule: "Ratio des heures" },
    { cle: "O", intitule: "% facturé" },
    { cle: "P", intitule: "% à provisionner\n(B)" },
    { cle: "Q", intitule: "CA HT à provisionner\n(A) X (B)" },
    { cle: "R", intitule: `% Acompte facturé au ${d}` },
  ];
}

export const INTITULES_FINIS = Object.freeze(["DEVIS", "NOM DU CHANTIER", "MONTANT TOTAL HT DU CHANTIER \n(A)", "DATE DE FIN"]);

// ── Formules (texte) ────────────────────────────────────────────────────────
/**
 * Formule d'une colonne calculée d'une ligne : propage le texte (motif) de la
 * première opérande non numérique au lieu de #VALEUR!.
 */
export function formuleLigne(cle, ligneExcel) {
  const [a, op, b] = FORMULES_LIGNE[cle];
  const A = `${a}${ligneExcel}`; const B = `${b}${ligneExcel}`;
  const calcul = op === "/" ? `IF(${B}=0,"division par zéro",${A}/${B})` : `${A}${op}${B}`;
  return `IF(ISNUMBER(${A}),IF(ISNUMBER(${B}),${calcul},${B}),${A})`;
}
const plage = (col, debut, fin) => `${col}${debut}:${col}${fin}`;

// ── Valeurs des cases ───────────────────────────────────────────────────────
const CONNUE = "connue";
const NON_APPLICABLE = "non_applicable";
const PARTIELLE = "partielle";
const SOUS_TOTAUX_SEULEMENT = "sous_totaux_seulement";
const estNombre = (v) => typeof v === "number" && Number.isFinite(v);
const estConnue = (c) => c?.etat === CONNUE && c.valeur != null;
/** Texte écrit dans une case sans valeur : le motif, jamais un 0. */
export const texteCase = (c) => (c?.motif ? String(c.motif) : "inconnu");

/** Ce qui s'écrit dans une case de valeur lue (non calculée). */
function valeurEcrite(c) {
  if (estConnue(c)) return c.valeur;
  if (c?.etat === NON_APPLICABLE && c.code === SOUS_TOTAUX_SEULEMENT) return null;
  return texteCase(c);
}
/** Résultat mémorisé d'une formule : la valeur du calcul, sinon son motif. */
const resultat = (c) => (estConnue(c) || (c?.etat === PARTIELLE && c.valeur != null) ? c.valeur : texteCase(c));

/** Code d'une case saisie sur une ligne manuelle (situationAvancementSaisies.mjs). */
export const CODE_SAISIE_MANUELLE = "saisie_manuelle";

// ── Colonne Remarque ────────────────────────────────────────────────────────
const pointsTexte = (f) => {
  const p = Math.round(f * 1000) / 10;
  return `${p >= 0 ? "+" : "−"} ${Math.abs(p).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} point${Math.abs(p) > 1 ? "s" : ""}`;
};

/**
 * Remarques d'une ligne, d'après les marqueurs qu'elle porte (tous facultatifs) :
 *
 *   ligne.forcees        : [{ colonne: "E", motif: "relevé sur place", valeurCalculee? }]
 *                          ou { E: { motif, valeurCalculee? }, … }
 *                          → « valeur forcée (E) : relevé sur place »
 *   ligne.saisieManuelle : true (ligne hors application, tous champs saisis)
 *                          → « saisie manuelle »
 *   ligne.base           : { date: "2026-11-30", libelle?, pointsGagnes?: 0.03 }
 *                          (posé par le calcul quand une base recalée s'applique ;
 *                          pointsGagnes en fraction, fourni par la tâche 3 quand
 *                          elle l'enregistre)
 *                          → « base intervenante 30/11 + 3 points »
 *                            (sans pointsGagnes : « base intervenante 30/11 »)
 *   ligne.remarque       : texte libre, ajouté tel quel.
 */
export function remarqueLigne(ligne) {
  const parts = [];
  if (ligne?.saisieManuelle === true) parts.push("saisie manuelle");
  forceesDe(ligne).forEach(({ colonne, motif }) => parts.push(`valeur forcée (${colonne}) : ${motif || "motif non renseigné"}`));
  if (ligne?.base?.date) {
    const lib = String(ligne.base.libelleCourt || "base intervenante");
    const pts = estNombre(ligne.base.pointsGagnes) ? ` ${pointsTexte(ligne.base.pointsGagnes)}` : "";
    parts.push(`${lib} ${jjmm(ligne.base.date)}${pts}`);
  }
  if (ligne?.remarque) parts.push(String(ligne.remarque));
  return parts.join(" ; ");
}

/** Marqueurs « valeur forcée » normalisés : [{ colonne, motif }]. */
export function forceesDe(ligne) {
  const f = ligne?.forcees;
  if (!f) return [];
  const liste = Array.isArray(f) ? f : Object.entries(f).map(([colonne, v]) => ({ colonne, ...(v || {}) }));
  return liste.filter((x) => x && COLONNES.includes(String(x.colonne))).map((x) => ({ colonne: String(x.colonne), motif: x.motif ? String(x.motif) : "" }));
}

// ── Mise en forme ───────────────────────────────────────────────────────────
const remplir = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const police = (o = {}) => ({ name: POLICE, size: 11, color: { argb: "FF000000" }, ...o });

function marquerInconnue(cell, c) {
  cell.font = police({ ...(cell.font || {}), italic: true, color: { argb: ORANGE_INCONNU } });
  if (c?.source && c.source !== c.motif) cell.note = String(c.source);
}

// ── Feuille AVANCEMENT ──────────────────────────────────────────────────────
function ecrireEntete(ws, intitules) {
  const r = ws.getRow(1);
  intitules.forEach(({ cle, intitule }) => {
    const cell = ws.getCell(`${cle}1`);
    cell.value = intitule;
    cell.font = police({ bold: true, size: ["G", "H", "J"].includes(cle) ? 9 : 11 });
    cell.fill = remplir(BLEU_ENTETE);
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  const s = ws.getCell(`${COL_REMARQUE}1`);
  s.value = INTITULE_REMARQUE;
  s.font = police({ bold: true });
  s.fill = remplir(BLEU_ENTETE);
  s.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  r.height = 58;
}

function ecrireLigne(ws, n, ligne, couleur) {
  const c = ligne.cellules || {};
  const forcees = new Set(forceesDe(ligne).map((f) => f.colonne));
  COLONNES.forEach((col) => {
    const cell = ws.getCell(`${col}${n}`);
    const v = c[col];
    cell.numFmt = FORMATS_LIGNE[col];
    cell.font = police();
    if (col !== "A" && col !== "B") cell.alignment = { horizontal: "center" };
    // Valeur forcée ou saisie à la main (ligne manuelle, tâche 3c) : la valeur, pas la formule.
    if (FORMULES_LIGNE[col] && !forcees.has(col) && v?.code !== CODE_SAISIE_MANUELLE && !(v?.etat === NON_APPLICABLE && v.code !== SOUS_TOTAUX_SEULEMENT)) {
      cell.value = { formula: formuleLigne(col, n), result: resultat(v) };
    } else {
      cell.value = valeurEcrite(v);
    }
    if (v && !estConnue(v) && cell.value != null) {
      if (v.etat === NON_APPLICABLE) {
        cell.font = police({ size: 8 });
      } else {
        marquerInconnue(cell, v);
      }
    }
    if (forcees.has(col)) {
      cell.font = police({ ...(cell.font || {}), bold: true, color: { argb: "FF7030A0" } });
      const f = forceesDe(ligne).find((x) => x.colonne === col);
      cell.note = `Valeur forcée : ${f.motif || "motif non renseigné"}${v?.source ? `\n${v.source}` : ""}`;
    }
    if (["A", "B", "C"].includes(col)) cell.fill = remplir(couleur);
  });
  if (c.B) ws.getCell(`B${n}`).alignment = { wrapText: String(c.B.valeur || "").length > 60 };
  const rem = remarqueLigne(ligne);
  if (rem) {
    const cell = ws.getCell(`${COL_REMARQUE}${n}`);
    cell.value = rem;
    cell.font = police({ size: 10 });
  }
}

/** Formule de rapport (G ou J) d'un sous-total ou du TOTAL. */
// Connu : F ÷ C, comme l'intervenante. Partiel ou inconnu : F ÷ montant des
// seules lignes où F est connu (F n'est un nombre que si C l'est), et un texte
// quand ce montant est nul.
export const TEXTE_RAPPORT_INCALCULABLE = "incalculable : aucune ligne connue";
function formuleRapport(cleNum, celluleNum, celluleC, plages, etat) {
  if (etat === CONNUE) return `${celluleNum}/${celluleC}`;
  const denominateur = plages.map(([d, f]) => `SUMPRODUCT(--ISNUMBER(${plage(cleNum, d, f)}),${plage("C", d, f)})`).join("+");
  return `IF((${denominateur})=0,"${TEXTE_RAPPORT_INCALCULABLE}",${celluleNum}/(${denominateur}))`;
}
// Somme d'une colonne : SOMME, ou un texte quand aucune case n'est un nombre
// (jamais un 0 qui ferait croire à une valeur).
export const TEXTE_SOMME_VIDE = "aucune ligne connue";
const formuleSomme = (refs, etat) => (etat === CONNUE || etat === PARTIELLE
  ? `SUM(${refs})` : `IF(COUNT(${refs})=0,"${TEXTE_SOMME_VIDE}",SUM(${refs}))`);

function ecrireLigneTotal(ws, n, total, { plages, sommes, couleur = null, gras = true, libelle = null, remarque = null }) {
  const c = total?.cellules || {};
  COLONNES.forEach((col) => {
    const cell = ws.getCell(`${col}${n}`);
    cell.font = police({ bold: gras });
    if (couleur) cell.fill = remplir(couleur);
    if (col !== "A" && col !== "B") cell.alignment = { horizontal: "center" };
    const v = c[col];
    if (COLONNES_SOMMEES.includes(col)) {
      cell.numFmt = ["C", "F", "I", "Q"].includes(col) ? FORMAT_EUROS : FORMAT_HEURES;
      if (!v || v.etat === NON_APPLICABLE) return;
      cell.value = { formula: formuleSomme(sommes(col), v.etat), result: v.valeur == null ? TEXTE_SOMME_VIDE : v.valeur };
      if (v.etat !== CONNUE) marquerInconnue(cell, v);
    } else if (RAPPORTS_SOUS_TOTAL[col]) {
      cell.numFmt = FORMAT_POURCENT;
      if (!v || v.etat === NON_APPLICABLE) return;
      const num = RAPPORTS_SOUS_TOTAL[col];
      cell.value = { formula: formuleRapport(num, `${num}${n}`, `C${n}`, plages, v.etat), result: v.valeur == null ? TEXTE_RAPPORT_INCALCULABLE : v.valeur };
      if (v.etat !== CONNUE) marquerInconnue(cell, v);
    }
  });
  if (libelle) ws.getCell(`B${n}`).value = libelle;
  const partielles = COLONNES.filter((col) => c[col]?.etat === PARTIELLE);
  const rem = [remarque, partielles.length ? `partiel (${partielles.join(", ")}) : lignes inconnues non comptées` : null].filter(Boolean).join(" ; ");
  if (rem) { const cell = ws.getCell(`${COL_REMARQUE}${n}`); cell.value = rem; cell.font = police({ size: 10 }); }
}

/**
 * Écrit des groupes : bloc par opération (+ sous-total, sauf pour les
 * litiges, comme l'intervenante) + ligne vide. Rend { rangees, prochaine }.
 */
function ecrireGroupes(ws, groupes, debut, indexCouleur, { avecSousTotal = true } = {}) {
  let n = debut;
  const rangees = [];
  groupes.forEach((g, i) => {
    const couleur = COULEURS_BLOCS[(indexCouleur + i) % COULEURS_BLOCS.length];
    const d = n;
    (g.lignes || []).forEach((l) => {
      ecrireLigne(ws, n, l, couleur);
      n++;
      if (l.noteLitige) {
        const cell = ws.getCell(`B${n}`);
        cell.value = String(l.noteLitige);
        cell.font = police({ size: 9 });
        n++;
      }
    });
    const f = n - 1;
    if (avecSousTotal) {
      ecrireLigneTotal(ws, n, g.sousTotal, { plages: [[d, f]], couleur, sommes: (col) => plage(col, d, f) });
      ["A", "B"].forEach((col) => { ws.getCell(`${col}${n}`).fill = remplir(couleur); });
      rangees.push({ debut: d, fin: f, sousTotal: n });
      n += 2; // sous-total puis ligne vide
    } else {
      rangees.push({ debut: d, fin: f, sousTotal: null });
      n += 1; // ligne vide
    }
  });
  return { rangees, prochaine: n };
}

function ecrireBandeauProvisoire(ws, date, derniere) {
  ws.mergeCells(`A2:${derniere}2`);
  const cell = ws.getCell("A2");
  cell.value = `${TEXTE_PROVISOIRE} — situation au ${dateFrLongue(date)} non validée : chiffres susceptibles de changer`;
  cell.font = police({ bold: true, size: 14, color: { argb: "FFFFFFFF" } });
  cell.fill = remplir(ROUGE_PROVISOIRE);
  cell.alignment = { horizontal: "left", vertical: "middle" };
  ws.getRow(2).height = 22;
  ws.headerFooter.oddHeader = `&C&"-,Bold"&16&KC00000${TEXTE_PROVISOIRE}`;
  ws.properties.tabColor = { argb: ROUGE_PROVISOIRE };
}

function feuilleAvancement(wb, situation, provisoire) {
  const date = verifierDate(situation.date);
  const ws = wb.addWorksheet(nomFeuilleAvancement(date), {
    views: [{ state: "frozen", xSplit: 3, ySplit: 2, topLeftCell: "D3" }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  Object.entries(LARGEURS_COLONNES).forEach(([col, w]) => { ws.getColumn(col).width = w; });
  ecrireEntete(ws, intitulesExport(date, situation.datePrecedente));
  if (provisoire) ecrireBandeauProvisoire(ws, date, COL_REMARQUE);

  // Chantiers en cours
  const { rangees, prochaine } = ecrireGroupes(ws, situation.groupes || [], 3, 0);
  const nTotal = prochaine;
  const sousTotaux = rangees.map((r) => r.sousTotal);
  const sommeSousTotaux = (col) => sousTotaux.map((s) => `${col}${s}`).join(",");
  if (sousTotaux.length) {
    ecrireLigneTotal(ws, nTotal, situation.total, {
      plages: rangees.map((r) => [r.debut, r.fin]),
      sommes: sommeSousTotaux,
    });
  } else {
    ws.getCell(`C${nTotal}`).value = "aucun chantier dans la situation";
  }
  const b = ws.getCell(`B${nTotal}`);
  b.value = INTITULE_TOTAL;
  b.font = police({ bold: true });
  b.alignment = { horizontal: "center" };
  ["B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q"].forEach((col) => {
    ws.getCell(`${col}${nTotal}`).border = { top: { style: "medium" }, bottom: { style: "medium" } };
  });
  const p = ws.getCell(`P${nTotal}`);
  p.value = INTITULE_TOTAL_A_PROVISIONNER;
  p.font = police({ bold: true });
  p.alignment = { horizontal: "right" };
  const q = ws.getCell(`Q${nTotal}`);
  if (q.value && typeof q.value === "object" && "formula" in q.value) q.numFmt = FORMAT_EUROS_COMPTA;
  ["C", "F", "I"].forEach((col) => { const cell = ws.getCell(`${col}${nTotal}`); if (cell.value && typeof cell.value === "object") cell.numFmt = FORMAT_EUROS_ENTIERS; });

  // Litiges : bloc à part, sous le TOTAL, hors total à provisionner.
  const litiges = situation.litiges?.groupes || [];
  let nLitiges = null; let nTotalLitiges = null;
  if (litiges.length) {
    nLitiges = nTotal + 3;
    const t = ws.getCell(`B${nLitiges}`);
    t.value = INTITULE_LITIGES;
    t.font = police({ bold: true });
    const r = ecrireGroupes(ws, litiges, nLitiges + 1, rangees.length, { avecSousTotal: false });
    nTotalLitiges = r.prochaine;
    ecrireLigneTotal(ws, nTotalLitiges, situation.litiges.total, {
      plages: r.rangees.map((x) => [x.debut, x.fin]),
      sommes: (col) => r.rangees.map((x) => plage(col, x.debut, x.fin)).join(","),
      libelle: INTITULE_TOTAL_LITIGES,
    });
  }
  return { ws, nTotal, sousTotaux: rangees, nLitiges, nTotalLitiges };
}

// ── Feuille CHANTIERS FINIS ─────────────────────────────────────────────────
/**
 * chantiersFinis : [{ groupe?, devis, nom, montant, dateFin, remarque? }]
 *   groupe  : clé de regroupement (chantier / opération) ; les entrées
 *             consécutives de même groupe forment un bloc de même couleur,
 *             un bloc est séparé du suivant par une ligne vide ;
 *   devis   : code du devis (texte) ou null → « devis inconnu » ;
 *   nom     : nom du chantier (ou de l'avenant) ;
 *   montant : montant HT en euros, ou null → « montant inconnu » ;
 *   dateFin : "AAAA-MM-JJ" (passage en terminé), ou null → « date de fin inconnue ».
 * L'ordre d'entrée est conservé.
 *
 * Liste vide : la feuille le DIT en toutes lettres en A3, jamais une feuille
 * vide sans explication. Une liste vide n'est pas forcément « aucun chantier
 * fini » : quand la liste n'est pas encore construite, l'appelant le dit par
 * motifChantiersFinis (texte écrit tel quel) ; liste null / absente sans motif
 * → TEXTE_FINIS_NON_FOURNIS ; liste [] sans motif → TEXTE_FINIS_AUCUN.
 */
export const TEXTE_FINIS_AUCUN = "Aucun chantier terminé à la date de la situation.";
export const TEXTE_FINIS_NON_FOURNIS = "Liste des chantiers finis non fournie : elle n'est pas dans ce fichier (ce n'est pas « aucun chantier fini »).";
function feuilleChantiersFinis(wb, chantiersFinis, provisoire, date, motifChantiersFinis = null) {
  const ws = wb.addWorksheet(NOM_FEUILLE_FINIS, { views: [{ state: "frozen", ySplit: 2, topLeftCell: "A3" }] });
  const largeurs = { A: 15.75, B: 27.75, C: 15.75, D: 12, E: 40 };
  Object.entries(largeurs).forEach(([col, w]) => { ws.getColumn(col).width = w; });
  INTITULES_FINIS.forEach((t, i) => {
    const cell = ws.getCell(`${"ABCD"[i]}1`);
    cell.value = t;
    cell.font = police({ bold: true });
    cell.fill = remplir(BLEU_ENTETE);
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  const e = ws.getCell("E1");
  e.value = INTITULE_REMARQUE; e.font = police({ bold: true }); e.fill = remplir(BLEU_ENTETE); e.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 30;
  if (provisoire) ecrireBandeauProvisoire(ws, date, "E");

  if (!Array.isArray(chantiersFinis) || chantiersFinis.length === 0) {
    const texte = motifChantiersFinis ? String(motifChantiersFinis) : (Array.isArray(chantiersFinis) ? TEXTE_FINIS_AUCUN : TEXTE_FINIS_NON_FOURNIS);
    ws.mergeCells("A3:E3");
    const m = ws.getCell("A3");
    m.value = texte;
    m.font = police({ italic: true, bold: true, color: { argb: ORANGE_INCONNU } });
    m.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
    ws.getRow(3).height = 32;
    return ws;
  }
  let n = 3; let bloc = -1; let groupePrecedent;
  chantiersFinis.forEach((cf, i) => {
    const groupe = cf?.groupe ?? `__${i}`;
    if (i > 0 && groupe !== groupePrecedent) n++;
    if (i === 0 || groupe !== groupePrecedent) bloc++;
    groupePrecedent = groupe;
    const couleur = COULEURS_BLOCS[bloc % COULEURS_BLOCS.length];
    const a = ws.getCell(`A${n}`); const b = ws.getCell(`B${n}`); const c = ws.getCell(`C${n}`); const d = ws.getCell(`D${n}`);
    a.value = cf?.devis ? String(cf.devis) : "devis inconnu";
    b.value = cf?.nom ? String(cf.nom) : "nom inconnu";
    const montant = typeof cf?.montant === "number" ? cf.montant : (cf?.montant != null && cf.montant !== "" && Number.isFinite(Number(cf.montant)) ? Number(cf.montant) : null);
    c.value = montant != null ? montant : "montant inconnu";
    c.numFmt = FORMAT_EUROS;
    c.alignment = { horizontal: "center" };
    const df = jour(cf?.dateFin);
    if (df && /^\d{4}-\d{2}-\d{2}$/.test(df)) {
      const [y, m, j] = df.split("-").map(Number);
      d.value = new Date(Date.UTC(y, m - 1, j));
      d.numFmt = FORMAT_DATE;
    } else {
      d.value = "date de fin inconnue";
    }
    [a, b, c, d].forEach((cell) => { cell.font = police(); });
    [a, b, c].forEach((cell) => { cell.fill = remplir(couleur); });
    [a, c, d].forEach((cell) => { if (typeof cell.value === "string" && /inconnu/.test(cell.value)) cell.font = police({ italic: true, color: { argb: ORANGE_INCONNU } }); });
    if (cf?.remarque) { const r = ws.getCell(`E${n}`); r.value = String(cf.remarque); r.font = police({ size: 10 }); }
    n++;
  });
  return ws;
}

// ── Point d'entrée ──────────────────────────────────────────────────────────
/**
 * Construit le classeur (objet exceljs).
 *
 * @param {Object}  situation       SORTIE de calculerSituationAvancement (date,
 *                                  datePrecedente, groupes, total,
 *                                  totalAProvisionner, litiges) ; les lignes
 *                                  peuvent porter les marqueurs de remarqueLigne
 *                                  et, dans le bloc litiges, noteLitige
 *                                  (« Tribunal »…), écrite sous la ligne.
 * @param {Array}   chantiersFinis  voir feuilleChantiersFinis.
 * @param {boolean} provisoire      true pour un brouillon → bandeau
 *                                  « PROVISOIRE » sur chaque feuille.
 * @param {string}  motifChantiersFinis  texte écrit sur la feuille CHANTIERS
 *                                  FINIS quand la liste est vide (ex. liste pas
 *                                  encore construite par l'application).
 */
export function construireClasseurSituation({ situation, chantiersFinis = [], provisoire = false, motifChantiersFinis = null } = {}) {
  if (!situation || typeof situation !== "object") throw new Error("exportSituationExcel : situation (sortie du calcul) obligatoire");
  const date = verifierDate(situation.date);
  const wb = new ExcelJS.Workbook();
  // Pas d'horloge : le classeur est daté de la situation, pas du moment de l'export.
  const [y, m, d] = date.split("-").map(Number);
  wb.created = new Date(Date.UTC(y, m - 1, d, 12));
  wb.modified = wb.created;
  wb.creator = "Profero";
  wb.lastModifiedBy = "Profero";
  wb.calcProperties = { fullCalcOnLoad: true };
  feuilleChantiersFinis(wb, chantiersFinis, provisoire === true, date, motifChantiersFinis);
  const av = feuilleAvancement(wb, situation, provisoire === true);
  wb.views = [{ activeTab: 1, firstSheet: 0, x: 0, y: 0, width: 20000, height: 12000, visibility: "visible" }];
  return { classeur: wb, feuille: av.ws, positions: { total: av.nTotal, sousTotaux: av.sousTotaux, litiges: av.nLitiges, totalLitiges: av.nTotalLitiges } };
}

/**
 * Le fichier : { buffer (Uint8Array), nomFichier "PROFERO_AVANCEMENT_JJMMAA.xlsx" }.
 * Mêmes paramètres que construireClasseurSituation.
 */
export async function exporterSituationExcel(params = {}) {
  const { classeur } = construireClasseurSituation(params);
  const brut = await classeur.xlsx.writeBuffer();
  const buffer = brut instanceof Uint8Array ? brut : new Uint8Array(brut);
  return { buffer, nomFichier: nomFichierExportSituation(params.situation.date) };
}
