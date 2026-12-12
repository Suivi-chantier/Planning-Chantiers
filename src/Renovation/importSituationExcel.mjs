// ─────────────────────────────────────────────────────────────────────────────
// importSituationExcel — reprise des situations du classeur de l'intervenante
// (projet « Tableau d'avancement des situations », tâche 5a ;
// docs/projets/tableau-avancement-situations.md, étape 5).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun hasard, aucun effet
// de bord. Les lignes d'une feuille arrivent en paramètre sous forme de tableau
// de valeurs (aucune dépendance à un lecteur Excel précis) ; les devis ProGBat,
// leurs rattachements et les chantiers aussi. Les identifiants des lignes
// créées sont fournis par une fonction passée en paramètre (genererId).
// Façade front : importSituationExcel.js.
//
// Ce que le module produit, pour une feuille « AVANCEMENT CHANTIER JJMMAA » :
//   - une situation VALIDÉE (version 1), auteur « reprise classeur
//     intervenante », chaînée à la précédente (31/10 → 15/11 → 30/11) ;
//   - ses lignes figées par bloc (en_cours : tout ce qui est au-dessus de la
//     ligne TOTAL ; litiges : ce qui est en dessous), chaque ligne de l'Excel
//     rapprochée d'une clé de l'application :
//       devis:<progbat_quote_id>  devis ProGBat retrouvé (voir RÈGLES),
//       chantier:<id>             chantier de l'appli sans devis, même nom,
//       manuelle:<id>             sinon : ligne « saisie manuelle » ;
//   - les valeurs A..R reprises TELLES QUELLES de l'Excel (source : « classeur
//     de l'intervenante, feuille …, case … », formule comprise) ; une case vide
//     est INCONNUE, jamais 0 ;
//   - les sous-totaux, le TOTAL et le total des litiges RECALCULÉS sur les
//     lignes reprises, avec le calcul des sous-totaux de l'appli (sousTotal de
//     situationAvancement.mjs, même service) ; chaque écart avec le chiffre de
//     l'Excel, et chaque formule de l'Excel qui oublie, ajoute ou mélange des
//     lignes, est SIGNALÉ (anomalies + source de la case), jamais corrigé en
//     silence ;
//   - les bases recalées « base intervenante » (Briollay au 30/11/26).
//
// RÈGLES DE RAPPROCHEMENT (ligne de l'Excel → devis ProGBat signé, chaque devis
// servant au plus une fois par situation) :
//   1. n° d'affaire « #NN » de la colonne A (repris des lignes au-dessus dans
//      le même bloc quand la case est vide) + montant HT égal à 1 centime près ;
//   2. plusieurs devis de l'affaire au même montant : le « LOT n » du nom ;
//   3. affaire + montant égal à l'euro près (l'Excel a arrondi) ;
//   4. affaire écrite sur la ligne + montant = somme de tous les devis signés
//      de l'affaire (devis + avenants regroupés sur une ligne) : ligne portée
//      par le devis principal, les autres codes cités ;
//   5. affaire écrite sur la ligne, un seul devis signé disponible : rapproché,
//      montant différent SIGNALÉ ;
//   6. sans affaire (ou affaire sans résultat) : un seul devis signé non encore
//      utilisé au montant exact ;
//   7. chantier de l'appli SANS devis portant exactement le même nom ;
//   8. sinon : ligne manuelle (badge « saisie manuelle »).
// ─────────────────────────────────────────────────────────────────────────────

import { sousTotal, ETAT_VALEUR, CLES_COLONNES, COLONNES_SOMMEES, cleLigneDevis, cleLigneChantier } from "./situationAvancement.mjs";
import { estDevisSigne, numeroLotDevis, texteDevis } from "./situationAvancementDonnees.mjs";

// ── Constantes ──────────────────────────────────────────────────────────────
/** Auteur de la validation des situations reprises (colonne texte valide_par). */
export const VALIDE_PAR_IMPORT = "reprise classeur intervenante";
export const BLOC = Object.freeze({ EN_COURS: "en_cours", LITIGES: "litiges" });
export const NATURE = Object.freeze({ DEVIS: "devis", CHANTIER: "chantier", MANUELLE: "manuelle", SOUS_TOTAL: "sous_total", TOTAL: "total" });
export const REGLE_RAPPROCHEMENT = Object.freeze({
  AFFAIRE_MONTANT: "affaire_montant",
  AFFAIRE_MONTANT_LOT: "affaire_montant_lot",
  AFFAIRE_MONTANT_ARRONDI: "affaire_montant_arrondi",
  AFFAIRE_SOMME: "affaire_somme",
  AFFAIRE_SEULE: "affaire_seule",
  MONTANT_UNIQUE: "montant_unique",
  CHANTIER_NOM: "chantier_nom",
  MANUELLE: "manuelle",
});
export const CODE_CASE = Object.freeze({
  VIDE: "vide_classeur",
  TEXTE: "texte_classeur",
  ERREUR: "erreur_classeur",
  PAS_DE_DETAIL: "heures_sur_ligne_principale",
});
export const MOTIF_VIDE = "vide dans le classeur";
export const CODE_ANOMALIE = Object.freeze({
  DATE: "date_feuille",
  FORMULE_LIGNE: "formule_ligne",
  FORMULE_SOUS_TOTAL: "formule_sous_total",
  FORMULE_TOTAL: "formule_total",
  ECART_SOUS_TOTAL: "ecart_sous_total",
  ECART_TOTAL: "ecart_total",
  SOUS_TOTAL_ABSENT: "sous_total_absent",
  VALEUR_NON_REPRISE: "valeur_non_reprise",
  VALEUR_ABERRANTE: "valeur_aberrante",
  MONTANT_DIFFERENT: "montant_different",
  HORS_TABLEAU: "cellules_hors_tableau",
  SOUS_TOTAL_ORPHELIN: "sous_total_orphelin",
  CHAINAGE: "chainage",
});

const COL = Object.freeze(Object.fromEntries(CLES_COLONNES.map((c, i) => [c, i])));
// Colonnes comparées sur les sous-totaux et le TOTAL (sommes + rapports G, J).
const COLONNES_COMPAREES = Object.freeze([...COLONNES_SOMMEES, "G", "J"]);
const COLONNES_POURCENT = new Set(["D", "E", "G", "H", "J", "N", "O", "P", "R"]);
// Formule attendue d'une ligne de détail (colonne → [a, opérateur, b]).
const FORMULES_LIGNE = Object.freeze({
  F: ["C", "*", "E"], G: ["F", "/", "C"], H: ["E", "-", "D"], I: ["C", "*", "H"],
  N: ["K", "/", "L"], P: ["E", "-", "O"], Q: ["C", "*", "P"],
});

// ── Petits outils ───────────────────────────────────────────────────────────
const str = (v) => (v == null ? "" : String(v).trim());
const estNombre = (v) => typeof v === "number" && Number.isFinite(v);
const sansAccents = (s) => str(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const nomNormalise = (s) => sansAccents(s).replace(/[^a-z0-9]+/g, " ").trim();
const eurFr = (n) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const nombreFr = (n, col) => (COLONNES_POURCENT.has(col) ? `${(n * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`
  : ["K", "L", "M"].includes(col) ? `${n.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} h` : eurFr(n));
const dateFr = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
const dateCourte = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${y.slice(2)}`; };
const egal = (a, b, tol) => Math.abs(a - b) <= tol;
const tolerance = (col) => (COLONNES_POURCENT.has(col) ? 0.00005 : 0.005);
const ERREUR_EXCEL = /^#(DIV\/0!|N\/A|VALUE!|REF!|NAME\?|NUM!|NULL!|ERROR!)/i;

/** Une case lue : valeur brute, ou { valeur, formule } (formule « =… » si la case en porte une). */
export function normaliserCase(x) {
  if (x && typeof x === "object" && !Array.isArray(x) && ("valeur" in x || "formule" in x)) {
    const f = str(x.formule);
    return { valeur: x.valeur ?? null, formule: f ? (f.startsWith("=") ? f : `=${f}`) : null };
  }
  return { valeur: x ?? null, formule: null };
}
const estVide = (c) => c == null || c.valeur == null || (typeof c.valeur === "string" && c.valeur.trim() === "");

/**
 * Convertit la valeur d'une cellule exceljs (nombre, texte, formule
 * { formula|sharedFormula, result }, erreur { error }, texte riche { richText })
 * en case { valeur, formule }. `formule` : texte de la formule déjà résolue
 * (exceljs : cell.formula), sans le « = ».
 */
export function caseDepuisExceljs(valeur, formule = null) {
  const v = valeur;
  let res = v;
  if (v && typeof v === "object") {
    if (v instanceof Date) res = v.toISOString().slice(0, 10);
    else if ("error" in v) res = String(v.error);
    else if ("richText" in v) res = (v.richText || []).map((t) => t.text).join("");
    else if ("formula" in v || "sharedFormula" in v) {
      const r = v.result;
      res = r && typeof r === "object" ? ("error" in r ? String(r.error) : null) : r ?? null;
    } else if ("text" in v) res = v.text;
    else res = null;
  }
  return { valeur: res, formule: formule ? `=${String(formule).replace(/^=/, "")}` : null };
}

// ── Lecture de la feuille ───────────────────────────────────────────────────
const nomCase = (col, ligne) => `${col}${ligne}`;

/** Date de situation d'après le nom de la feuille (« AVANCEMENT CHANTIER 301126 » → 2026-11-30). */
export function dateDepuisNomFeuille(nom) {
  const m = /(\d{2})(\d{2})(\d{2})\s*$/.exec(str(nom));
  return m ? `20${m[3]}-${m[2]}-${m[1]}` : null;
}
/** Date citée dans un intitulé (« AVANCEMENT REEL au 31/10/26 » → 2026-10-31). */
export function dateDepuisIntitule(texte) {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})/.exec(str(texte));
  if (!m) return null;
  const a = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

/**
 * Lit la structure d'une feuille : en-tête, lignes de détail regroupées en
 * blocs (suites de lignes sans ligne vide), sous-totaux, TOTAL, litiges.
 * @param {Array<Array>} lignes  lignes de la feuille, ligne 1 = en-tête ; chaque
 *                               ligne = tableau de cases A, B, C… (valeur brute ou { valeur, formule })
 * @param {string} feuille       nom de la feuille
 */
export function lireFeuilleSituation(lignes, { feuille, classeur = null } = {}) {
  const rows = (lignes || []).map((r) => (r || []).map(normaliserCase));
  const cell = (r, col) => rows[r - 1]?.[COL[col]] ?? null;
  const anomalies = [];
  const dateSituation = dateDepuisNomFeuille(feuille) || dateDepuisIntitule(cell(1, "E")?.valeur);
  const dateEntete = dateDepuisIntitule(cell(1, "E")?.valeur);
  const datePrecedente = dateDepuisIntitule(cell(1, "D")?.valeur);
  if (!dateSituation) throw new Error(`Feuille « ${feuille} » : date de situation introuvable (nom ou intitulé de la colonne E).`);
  if (dateEntete && dateEntete !== dateSituation) {
    anomalies.push({ code: CODE_ANOMALIE.DATE, case: "E1", message: `L'intitulé de la colonne E cite le ${dateFr(dateEntete)}, le nom de la feuille le ${dateFr(dateSituation)} : la date du nom de la feuille est retenue.` });
  }
  const ligneTotal = rows.findIndex((r) => str(r[COL.B]?.valeur).toUpperCase() === "TOTAL") + 1;
  if (!ligneTotal) throw new Error(`Feuille « ${feuille} » : ligne TOTAL introuvable (colonne B).`);
  const aDesChiffres = (r, de = "C", a = "R") => {
    for (let i = COL[de]; i <= COL[a]; i += 1) if (!estVide(rows[r - 1]?.[i])) return true;
    return false;
  };
  const casesDe = (r) => Object.fromEntries(CLES_COLONNES.map((c) => [c, cell(r, c)]));

  // Bloc en cours : lignes 2 .. TOTAL − 1.
  const blocs = [];
  let courant = null;
  for (let r = 2; r < ligneTotal; r += 1) {
    const b = str(cell(r, "B")?.valeur);
    if (b) {
      if (!courant) { courant = { lignes: [], sousTotal: null }; blocs.push(courant); }
      const a = str(cell(r, "A")?.valeur);
      const precedente = courant.lignes[courant.lignes.length - 1];
      const affaireEcrite = /^#\s*(\d+)/.exec(a)?.[1] ?? null;
      courant.lignes.push({
        ligne: r, cases: casesDe(r), libelle: b, devisTexte: a || null,
        affaire: affaireEcrite ?? precedente?.affaire ?? null, affaireEcrite: affaireEcrite != null,
      });
    } else if (aDesChiffres(r)) {
      if (courant && !courant.sousTotal && courant.lignes.length && courant.lignes[courant.lignes.length - 1].ligne === r - 1) {
        courant.sousTotal = { ligne: r, cases: casesDe(r) };
      } else {
        anomalies.push({ code: CODE_ANOMALIE.SOUS_TOTAL_ORPHELIN, case: `ligne ${r}`, message: `Ligne ${r} : des chiffres sans nom de chantier et sans bloc juste au-dessus ; non reprise.` });
      }
      courant = null;
    } else {
      courant = null;
    }
  }

  // Ligne TOTAL.
  const total = { ligne: ligneTotal, cases: casesDe(ligneTotal) };
  const aProv = (() => {
    for (let r = ligneTotal; r < ligneTotal + 3; r += 1) {
      if (/provisionner/i.test(str(cell(r, "P")?.valeur))) return { ligne: r, case: cell(r, "Q") };
    }
    return null;
  })();

  // Litiges : sous la ligne TOTAL. Une ligne de litige porte un n° (« #NN ») ou
  // un montant (C) ; une ligne avec un nom seul est une mention de la ligne de
  // litige au-dessus (« Tribunal », « Litiges / protocole en cours ») ; les
  // autres cases (calculs annexes de l'intervenante) ne sont pas reprises.
  const litiges = [];
  const horsTableau = [];
  for (let r = ligneTotal + 1; r <= rows.length; r += 1) {
    const a = str(cell(r, "A")?.valeur);
    const b = str(cell(r, "B")?.valeur);
    const c = cell(r, "C");
    const affaire = /^#\s*(\d+)/.exec(a)?.[1] ?? null;
    if (b && (affaire || estNombre(c?.valeur))) {
      litiges.push({ ligne: r, cases: casesDe(r), libelle: b, devisTexte: a || null, affaire, affaireEcrite: affaire != null, mentions: [] });
      continue;
    }
    if (b && litiges.length && !affaire) litiges[litiges.length - 1].mentions.push(b);
    const autres = CLES_COLONNES.filter((col) => !["A", "B"].includes(col) && !estVide(cell(r, col)) && !(r === aProv?.ligne && ["P", "Q"].includes(col)))
      .map((col) => nomCase(col, r));
    if (r !== ligneTotal && autres.length) horsTableau.push(...autres);
  }
  if (horsTableau.length) {
    anomalies.push({ code: CODE_ANOMALIE.HORS_TABLEAU, case: horsTableau.join(", "),
      message: `Cases sous le TOTAL hors lignes de litige (calculs annexes de l'intervenante), non reprises : ${horsTableau.join(", ")}.` });
  }
  return { feuille, classeur, dateSituation, datePrecedente, blocs, total, aProvisionner: aProv, litiges, anomalies, cell };
}

// ── Valeurs des cases ───────────────────────────────────────────────────────
/** Texte de la source d'une case reprise de l'Excel. */
export function sourceCaseClasseur(feuille, col, ligne, formule) {
  return `Classeur de l'intervenante, feuille « ${feuille} », case ${col}${ligne}${formule ? ` (formule ${formule})` : ""}.`;
}

/** Valeur figée d'une case de ligne, reprise telle quelle (vide = inconnue, jamais 0). */
export function valeurCase(c, col, { feuille, ligne }) {
  const source = sourceCaseClasseur(feuille, col, ligne, c?.formule);
  const texte = col === "A" || col === "B";
  if (estVide(c)) return { valeur: null, etat: ETAT_VALEUR.INCONNUE, code: CODE_CASE.VIDE, motif: MOTIF_VIDE, source, formule: c?.formule ?? null };
  const v = c.valeur;
  if (texte) return { valeur: str(v), etat: ETAT_VALEUR.CONNUE, code: null, motif: null, source, formule: c.formule };
  if (estNombre(v)) return { valeur: v, etat: ETAT_VALEUR.CONNUE, code: null, motif: null, source, formule: c.formule };
  const t = str(v);
  if (ERREUR_EXCEL.test(t)) return { valeur: null, etat: ETAT_VALEUR.INCONNUE, code: CODE_CASE.ERREUR, motif: `erreur du classeur ${t}`, source, formule: c.formule };
  if (nomNormalise(t) === "pas de detail") return { valeur: null, etat: ETAT_VALEUR.NON_APPLICABLE, code: CODE_CASE.PAS_DE_DETAIL, motif: "pas de détail", source, formule: c.formule };
  return { valeur: null, etat: ETAT_VALEUR.INCONNUE, code: CODE_CASE.TEXTE, motif: t, source, formule: c.formule };
}

// ── Analyse des formules de l'Excel ─────────────────────────────────────────
const refRe = /\$?([A-Z]{1,2})\$?(\d+)/;
/** Lignes référencées par une formule de somme : « =SUM(C3:C9) », « =+C10+C18 », « =+K26 ». null si non analysable. */
export function lignesReferencees(formule) {
  const f = str(formule).replace(/^=/, "").replace(/\s+/g, "").toUpperCase();
  if (!f) return null;
  const termes = f.replace(/^\+/, "").split("+");
  const res = [];
  for (const t of termes) {
    const s = /^SUM\((\$?[A-Z]{1,2}\$?\d+):(\$?[A-Z]{1,2}\$?\d+)\)$/.exec(t) || /^SOMME\((\$?[A-Z]{1,2}\$?\d+):(\$?[A-Z]{1,2}\$?\d+)\)$/.exec(t);
    if (s) {
      const [, c1, l1] = refRe.exec(s[1]); const [, c2, l2] = refRe.exec(s[2]);
      if (c1 !== c2) return null;
      for (let l = Number(l1); l <= Number(l2); l += 1) res.push({ col: c1, ligne: l });
      continue;
    }
    const r = /^\$?([A-Z]{1,2})\$?(\d+)$/.exec(t);
    if (!r) return null;
    res.push({ col: r[1], ligne: Number(r[2]) });
  }
  return res;
}

/** Formule d'une ligne de détail conforme au calcul de la colonne ? (null si pas de formule à contrôler). */
function controleFormuleLigne(col, ligne, formule) {
  const attendu = FORMULES_LIGNE[col];
  if (!attendu || !formule) return null;
  const f = str(formule).replace(/^=/, "").replace(/^\+/, "").replace(/[\s$]/g, "").toUpperCase();
  const [a, op, b] = attendu;
  if (f === `${a}${ligne}${op}${b}${ligne}`) return null;
  if (op === "*" && f === `${b}${ligne}${op}${a}${ligne}`) return null;
  return `${col}${ligne} = ${formule} au lieu de ${a}${ligne} ${op === "*" ? "×" : op === "/" ? "÷" : "−"} ${b}${ligne}`;
}

// ── Rapprochement ───────────────────────────────────────────────────────────
const idDevis = (d) => (d?.progbat_quote_id ?? d?.id) != null ? String(d.progbat_quote_id ?? d.id) : null;
const montantDevis = (d) => { const n = Number(d?.montant_ht); return d?.montant_ht == null || d.montant_ht === "" || !Number.isFinite(n) ? null : n; };
const affaireDevis = (d) => (d?.progbat_business_id == null ? null : String(d.progbat_business_id));
const codeDevis = (d) => str(d?.code) || `n°${idDevis(d)}`;
const ordreCode = (a, b) => codeDevis(a).localeCompare(codeDevis(b), "fr", { numeric: true });

/**
 * Contexte de rapprochement.
 * @param {Array} devis          lignes progbat_devis (progbat_quote_id, code, progbat_business_id, montant_ht,
 *                               statut, nature, present_dans_progbat, objet)
 * @param {Array} rattachements  sortie de rattacherDevis (situationAvancementDonnees.mjs) : { devis, chantierId }
 * @param {Array} chantiers      chantiers de l'appli : { id, nom, operation_id }
 * @param {Array} operations     opérations : { id, nom }
 */
export function contexteRapprochement({ devis = [], rattachements = [], chantiers = [], operations = [] } = {}) {
  const signes = (devis || []).filter(estDevisSigne);
  const chantierDuDevis = new Map();
  (rattachements || []).forEach((r) => { const id = idDevis(r?.devis); if (id && r.chantierId) chantierDuDevis.set(id, String(r.chantierId)); });
  const chParId = new Map((chantiers || []).filter((c) => c?.id != null).map((c) => [String(c.id), c]));
  const opParId = new Map((operations || []).filter((o) => o?.id != null).map((o) => [String(o.id), o]));
  const chantiersAvecDevis = new Set(chantierDuDevis.values());
  return { signes, chantierDuDevis, chParId, opParId, chantiersAvecDevis };
}

/** Rapproche une ligne lue de l'Excel. `utilises` : devis déjà pris dans la situation (modifié). */
export function rapprocherLigne(l, ctx, utilises = new Set()) {
  const C = estNombre(l.cases.C?.valeur) ? l.cases.C.valeur : null;
  const libres = ctx.signes.filter((d) => !utilises.has(idDevis(d)));
  const resultat = (d, regle, motif, extra = {}) => {
    utilises.add(idDevis(d));
    (extra.devisInclus || []).forEach((x) => utilises.add(idDevis(x)));
    return { nature: NATURE.DEVIS, cle: cleLigneDevis(idDevis(d)), devis: d, regle, motif, ...extra };
  };
  const nomD = (d) => codeDevis(d);
  if (l.affaire) {
    const cands = libres.filter((d) => affaireDevis(d) === String(l.affaire));
    const origine = l.affaireEcrite ? `affaire #${l.affaire}` : `affaire #${l.affaire} (ligne au-dessus)`;
    if (C != null) {
      const exacts = cands.filter((d) => montantDevis(d) != null && egal(montantDevis(d), C, 0.005));
      if (exacts.length === 1) return resultat(exacts[0], REGLE_RAPPROCHEMENT.AFFAIRE_MONTANT, `${origine}, montant ${eurFr(C)} = devis ${nomD(exacts[0])}.`);
      if (exacts.length > 1) {
        const lot = numeroLotDevis(l.libelle);
        const parLot = lot == null ? [] : exacts.filter((d) => numeroLotDevis(d.objet) === lot);
        if (parLot.length === 1) return resultat(parLot[0], REGLE_RAPPROCHEMENT.AFFAIRE_MONTANT_LOT, `${origine}, montant ${eurFr(C)} et « LOT ${lot} » = devis ${nomD(parLot[0])}.`);
      } else {
        const arrondis = cands.filter((d) => montantDevis(d) != null && Math.abs(montantDevis(d) - C) < 1);
        if (arrondis.length === 1) {
          return resultat(arrondis[0], REGLE_RAPPROCHEMENT.AFFAIRE_MONTANT_ARRONDI,
            `${origine}, montant ${eurFr(C)} = devis ${nomD(arrondis[0])} (${eurFr(montantDevis(arrondis[0]))}) à l'euro près.`);
        }
        if (l.affaireEcrite) {
          const tous = cands.filter((d) => montantDevis(d) != null);
          const somme = tous.reduce((s, d) => s + montantDevis(d), 0);
          if (tous.length > 1 && egal(somme, C, 0.005)) {
            const tries = [...tous].sort((a, b) => (a.nature === "avenant") - (b.nature === "avenant") || ordreCode(a, b));
            const [principal, ...autres] = tries;
            return resultat(principal, REGLE_RAPPROCHEMENT.AFFAIRE_SOMME,
              `${origine}, montant ${eurFr(C)} = somme des ${tous.length} devis signés de l'affaire (${tries.map(codeDevis).join(" + ")}) : ligne portée par ${codeDevis(principal)}.`,
              { devisInclus: autres });
          }
          if (cands.length === 1) {
            const d = cands[0];
            return resultat(d, REGLE_RAPPROCHEMENT.AFFAIRE_SEULE,
              `${origine} : seul devis signé de l'affaire, ${nomD(d)} (${eurFr(montantDevis(d))}) ; MONTANT DIFFÉRENT du classeur (${eurFr(C)}).`,
              { montantDifferent: { classeur: C, devis: montantDevis(d) } });
          }
        }
      }
    }
  }
  if (C != null) {
    const memes = libres.filter((d) => montantDevis(d) != null && egal(montantDevis(d), C, 0.005));
    if (memes.length === 1) {
      return resultat(memes[0], REGLE_RAPPROCHEMENT.MONTANT_UNIQUE,
        `${l.affaire ? `Affaire #${l.affaire} sans devis correspondant ; ` : "Pas de n° d'affaire ; "}seul devis signé au montant exact ${eurFr(C)} : ${nomD(memes[0])}${affaireDevis(memes[0]) ? `, affaire #${affaireDevis(memes[0])}` : ""}.`);
    }
  }
  const nom = nomNormalise(l.libelle);
  const parNom = [...ctx.chParId.values()].filter((c) => nomNormalise(c.nom) === nom && !ctx.chantiersAvecDevis.has(String(c.id)));
  if (nom && parNom.length === 1) {
    const ch = parNom[0];
    return { nature: NATURE.CHANTIER, cle: cleLigneChantier(ch.id), chantier: ch, regle: REGLE_RAPPROCHEMENT.CHANTIER_NOM,
      motif: `Aucun devis retrouvé ; chantier « ${str(ch.nom)} » de l'application (sans devis lié), même nom.` };
  }
  return { nature: NATURE.MANUELLE, cle: null, regle: REGLE_RAPPROCHEMENT.MANUELLE,
    motif: `Aucun devis ProGBat signé ni chantier retrouvé${l.affaire ? ` (affaire #${l.affaire}${C != null ? `, ${eurFr(C)}` : ""})` : C != null ? ` (${eurFr(C)})` : ""} : ligne saisie manuelle.` };
}

// ── Construction d'une situation ────────────────────────────────────────────
const groupeDe = (lignes, ctx, premiereLigne) => {
  const ops = new Set(lignes.map((l) => l.operationId).filter(Boolean));
  if (ops.size === 1 && lignes.every((l) => l.operationId)) {
    const op = [...ops][0];
    return { cle: `operation:${op}`, nom: str(ctx.opParId.get(op)?.nom) || op };
  }
  return { cle: `classeur:ligne ${premiereLigne}`, nom: lignes[0]?.libelle || `ligne ${premiereLigne}` };
};

function ligneDetail(l, bloc, lecture, ctx, utilises, genererId) {
  const r = rapprocherLigne(l, ctx, utilises);
  const chantierId = r.devis ? ctx.chantierDuDevis.get(idDevis(r.devis)) ?? null : r.chantier ? String(r.chantier.id) : null;
  const ch = chantierId ? ctx.chParId.get(chantierId) : null;
  const opId = ch?.operation_id != null ? String(ch.operation_id) : null;
  const ctxCase = { feuille: lecture.feuille, ligne: l.ligne };
  const cellules = Object.fromEntries(CLES_COLONNES.map((col) => [col, valeurCase(l.cases[col], col, ctxCase)]));
  const complementB = `${r.motif}${l.mentions?.length ? ` Mention du classeur : « ${l.mentions.join(" », « ")} ».` : ""}`;
  cellules.B = { ...cellules.B, source: `${cellules.B.source} Rapprochement : ${complementB}`, complement: complementB };
  let idManuelle = null;
  let cle = r.cle;
  if (r.nature === NATURE.MANUELLE) {
    idManuelle = genererId(`manuelle|${lecture.dateSituation}|${bloc}|${l.ligne}|${l.libelle}`);
    cle = `manuelle:${idManuelle}`;
  }
  return {
    bloc, nature: r.nature, cle, libelle: l.libelle, ligneExcel: l.ligne,
    chantierId, chantierNom: ch ? str(ch.nom) : null, operationId: opId,
    progbatQuoteId: r.devis ? Number(idDevis(r.devis)) : null, avenant: r.devis ? str(r.devis.nature) === "avenant" : false,
    affaire: r.devis ? affaireDevis(r.devis) : null,
    devisLibelle: cellules.A.etat === ETAT_VALEUR.CONNUE ? cellules.A.valeur : null,
    rapprochement: { regle: r.regle, motif: r.motif, devisInclus: (r.devisInclus || []).map(codeDevis), montantDifferent: r.montantDifferent || null },
    idManuelle, mentions: l.mentions || [], cellules,
  };
}

// Compare une ligne recalculée (sous-total, TOTAL) à la ligne de l'Excel.
function comparerLigneCalculee({ calcule, casesExcel, ligneExcel, lecture, lignesCouvertes, lignesSousTotaux, type }) {
  const anomalies = [];
  const cellules = {};
  CLES_COLONNES.forEach((col) => {
    const v = calcule.cellules[col];
    const ce = casesExcel?.[col] ?? null;
    const nom = ligneExcel ? nomCase(col, ligneExcel) : null;
    const notes = [];
    if (COLONNES_COMPAREES.includes(col)) {
      const recalc = v.valeur;
      if (!estVide(ce) && estNombre(ce.valeur)) {
        if (recalc == null || !egal(recalc, ce.valeur, tolerance(col))) {
          const msg = `${nom} : classeur ${nombreFr(ce.valeur, col)}${ce.formule ? ` (${ce.formule})` : ""}, recalculé sur les lignes reprises ${recalc == null ? v.motif : nombreFr(recalc, col)}.`;
          notes.push(`ÉCART avec le classeur : ${msg}`);
          anomalies.push({ code: type === "total" ? CODE_ANOMALIE.ECART_TOTAL : CODE_ANOMALIE.ECART_SOUS_TOTAL, case: nom, message: msg, classeur: ce.valeur, recalcule: recalc });
        } else {
          notes.push(`Identique au classeur (${nom}${ce.formule ? ` ${ce.formule}` : ""}).`);
        }
      } else if (["C", "F", "I"].includes(col) && ligneExcel && recalc != null) {
        const msg = `${nom} : sous-total absent du classeur${ce?.formule ? ` (${ce.formule})` : ""} ; recalculé ${nombreFr(recalc, col)}.`;
        notes.push(msg);
        anomalies.push({ code: CODE_ANOMALIE.SOUS_TOTAL_ABSENT, case: nom, message: msg });
      }
      // Formule : quelles lignes de détail additionne-t-elle vraiment ?
      if (ce?.formule && COLONNES_SOMMEES.includes(col)) {
        const refs = lignesReferencees(ce.formule);
        if (refs) {
          const couvertes = new Map();
          const autreColonne = refs.filter((x) => x.col !== col).map((x) => nomCase(x.col, x.ligne));
          refs.filter((x) => x.col === col).forEach((x) => {
            const st = lignesSousTotaux.get(x.ligne);
            const cible = st ? (estVide(lecture.cell(x.ligne, col)) ? [] : st) : [x.ligne];
            cible.forEach((lg) => couvertes.set(lg, (couvertes.get(lg) || 0) + 1));
          });
          const avecChiffre = (lg) => estNombre(lecture.cell(lg, col)?.valeur);
          const oubliees = lignesCouvertes.filter((lg) => avecChiffre(lg) && !couvertes.has(lg));
          const enTrop = [...couvertes.keys()].filter((lg) => avecChiffre(lg) && !lignesCouvertes.includes(lg));
          const doubles = [...couvertes.entries()].filter(([lg, n]) => n > 1 && avecChiffre(lg)).map(([lg]) => lg);
          const pb = [];
          if (oubliees.length) pb.push(`oublie ${oubliees.length > 1 ? "les lignes" : "la ligne"} ${oubliees.join(", ")}`);
          if (enTrop.length) pb.push(`additionne ${enTrop.length > 1 ? "les lignes" : "la ligne"} ${enTrop.join(", ")} hors du bloc`);
          if (doubles.length) pb.push(`compte deux fois ${doubles.join(", ")}`);
          if (autreColonne.length) pb.push(`additionne une autre colonne (${autreColonne.join(", ")})`);
          if (pb.length) {
            const msg = `${nom} = ${ce.formule} : ${pb.join(" ; ")}.`;
            notes.push(`Formule du classeur : ${msg}`);
            anomalies.push({ code: type === "total" ? CODE_ANOMALIE.FORMULE_TOTAL : CODE_ANOMALIE.FORMULE_SOUS_TOTAL, case: nom, message: msg });
          }
        }
      }
    } else if (!estVide(ce) && ligneExcel && !(type === "total" && col === "B")) {
      const msg = `${nom} = ${estNombre(ce.valeur) ? nombreFr(ce.valeur, col) : `« ${str(ce.valeur)} »`}${ce.formule ? ` (${ce.formule})` : ""} : pas de ${type === "total" ? "total" : "sous-total"} de cette colonne dans l'appli, non repris.`;
      anomalies.push({ code: CODE_ANOMALIE.VALEUR_NON_REPRISE, case: nom, message: msg });
    }
    if (!COLONNES_COMPAREES.includes(col)) { cellules[col] = v; return; }
    const base = "Recalculé.";
    cellules[col] = { ...v, source: [v.source, base, ...notes].filter(Boolean).join(" ") };
  });
  return { cellules, anomalies };
}

// Sous-total de l'appli (sousTotal, même service) sur des lignes reprises ; une
// somme partielle cite les n° de ligne du classeur non comptés (plutôt que leurs noms).
function sousTotalRepris(lignes) {
  const parCle = new Map(lignes.map((x) => [x.cle, x.ligneExcel]));
  const st = sousTotal(lignes.map((x) => ({ cle: x.cle, libelle: x.libelle, cellules: x.cellules })));
  Object.entries(st.cellules).forEach(([col, v]) => {
    if (!v.lignesManquantes) return;
    const { lignesManquantes, ...reste } = v;
    const n = lignes.length - lignesManquantes.length;
    st.cellules[col] = { ...reste, source: `Somme des ${n} ligne${n > 1 ? "s" : ""} connue${n > 1 ? "s" : ""} ; non comptées (case vide ou non chiffrée dans le classeur) : ligne${lignesManquantes.length > 1 ? "s" : ""} ${lignesManquantes.map((c) => parCle.get(c)).join(", ")}.` };
  });
  return st;
}

/**
 * Construit la situation validée à insérer pour UNE feuille.
 * @returns {{ dateSituation, datePrecedente, feuille, situation, lignes, totaux, anomalies, lecture }}
 */
export function construireSituationImport({ lignes, feuille, classeur = null, devis = [], rattachements = [], chantiers = [], operations = [], genererId } = {}) {
  if (typeof genererId !== "function") throw new Error("construireSituationImport : genererId(texte) obligatoire");
  const lecture = lireFeuilleSituation(lignes, { feuille, classeur });
  const ctx = contexteRapprochement({ devis, rattachements, chantiers, operations });
  const utilises = new Set();
  const anomalies = [...lecture.anomalies];
  const sortie = [];
  let ordre = 0;
  const lignesSousTotaux = new Map();
  lecture.blocs.forEach((b) => { if (b.sousTotal) lignesSousTotaux.set(b.sousTotal.ligne, b.lignes.map((l) => l.ligne)); });

  // Contrôle des formules des lignes de détail et valeurs aberrantes.
  const controlerLigne = (l) => {
    CLES_COLONNES.forEach((col) => {
      const pb = controleFormuleLigne(col, l.ligne, l.cases[col]?.formule);
      if (pb) anomalies.push({ code: CODE_ANOMALIE.FORMULE_LIGNE, case: nomCase(col, l.ligne), message: `${pb} (valeur du classeur reprise telle quelle).` });
    });
    ["D", "E"].forEach((col) => {
      const v = l.cases[col]?.valeur;
      if (estNombre(v) && (v < 0 || v > 1)) {
        anomalies.push({ code: CODE_ANOMALIE.VALEUR_ABERRANTE, case: nomCase(col, l.ligne), message: `${nomCase(col, l.ligne)} = ${v} : avancement hors de 0 à 100 % (${(v * 100).toLocaleString("fr-FR")} %), repris tel quel.` });
      }
    });
  };

  // Bloc en cours.
  const detailEnCours = [];
  lecture.blocs.forEach((b) => {
    const faites = b.lignes.map((l) => { controlerLigne(l); return ligneDetail(l, BLOC.EN_COURS, lecture, ctx, utilises, genererId); });
    const g = groupeDe(faites, ctx, b.lignes[0].ligne);
    faites.forEach((x) => { x.groupeCle = g.cle; x.groupeNom = g.nom; x.ordre = ordre; ordre += 1; sortie.push(x); detailEnCours.push(x); });
    if (b.sousTotal) {
      const st = sousTotalRepris(faites);
      const cmp = comparerLigneCalculee({ calcule: st, casesExcel: b.sousTotal.cases, ligneExcel: b.sousTotal.ligne, lecture,
        lignesCouvertes: b.lignes.map((l) => l.ligne), lignesSousTotaux, type: "sous_total" });
      anomalies.push(...cmp.anomalies);
      sortie.push({ bloc: BLOC.EN_COURS, nature: NATURE.SOUS_TOTAL, cle: `sous_total:${g.cle}`, libelle: `Sous-total ${g.nom}`, ligneExcel: b.sousTotal.ligne,
        groupeCle: g.cle, groupeNom: g.nom, ordre, cellules: cmp.cellules, rapprochement: null });
      ordre += 1;
    }
  });
  // TOTAL.
  const tot = sousTotalRepris(detailEnCours);
  const casesTotal = { ...lecture.total.cases, Q: lecture.aProvisionner?.case ?? null };
  const cmpTot = comparerLigneCalculee({ calcule: tot, casesExcel: casesTotal, ligneExcel: lecture.total.ligne, lecture,
    lignesCouvertes: detailEnCours.map((x) => x.ligneExcel), lignesSousTotaux, type: "total" });
  if (lecture.aProvisionner && lecture.aProvisionner.ligne !== lecture.total.ligne) {
    // la case Q comparée est celle de « TOTAL A PROVISIONNER »
  }
  anomalies.push(...cmpTot.anomalies.filter((a) => !(a.code === CODE_ANOMALIE.VALEUR_NON_REPRISE && /^P\d+$/.test(a.case))));
  sortie.push({ bloc: BLOC.EN_COURS, nature: NATURE.TOTAL, cle: "total", libelle: "TOTAL", ligneExcel: lecture.total.ligne, groupeCle: null, groupeNom: null,
    ordre, cellules: cmpTot.cellules, rapprochement: null });
  ordre += 1;

  // Litiges.
  const detailLitiges = [];
  lecture.litiges.forEach((l) => {
    controlerLigne(l);
    const x = ligneDetail(l, BLOC.LITIGES, lecture, ctx, utilises, genererId);
    const g = groupeDe([x], ctx, l.ligne);
    Object.assign(x, { groupeCle: g.cle, groupeNom: g.nom, ordre });
    ordre += 1;
    sortie.push(x); detailLitiges.push(x);
  });
  let totalLitiges = null;
  if (detailLitiges.length) {
    const t = sousTotalRepris(detailLitiges);
    const cellules = Object.fromEntries(CLES_COLONNES.map((col) => [col, !COLONNES_COMPAREES.includes(col) ? t.cellules[col] : { ...t.cellules[col],
      source: [t.cellules[col].source, "Total des litiges recalculé sur les lignes reprises (le classeur n'en a pas) ; hors total à provisionner."].filter(Boolean).join(" ") }]));
    totalLitiges = { bloc: BLOC.LITIGES, nature: NATURE.TOTAL, cle: "total", libelle: "TOTAL LITIGES", ligneExcel: null, groupeCle: null, groupeNom: null, ordre, cellules, rapprochement: null };
    sortie.push(totalLitiges);
  }

  // Montants différents.
  sortie.filter((x) => x.rapprochement?.montantDifferent).forEach((x) => {
    const m = x.rapprochement.montantDifferent;
    anomalies.push({ code: CODE_ANOMALIE.MONTANT_DIFFERENT, case: nomCase("C", x.ligneExcel),
      message: `${x.libelle} (ligne ${x.ligneExcel}) : classeur ${eurFr(m.classeur)}, devis ProGBat ${eurFr(m.devis)} (${x.rapprochement.motif})` });
  });

  const cQ = cmpTot.cellules.Q;
  const casesExcelTotal = (col) => (estNombre(casesTotal[col]?.valeur) ? casesTotal[col].valeur : null);
  const totaux = {
    marches: { classeur: casesExcelTotal("C"), simule: cmpTot.cellules.C.valeur, etat: cmpTot.cellules.C.etat, formule: casesTotal.C?.formule ?? null },
    aProvisionner: { classeur: casesExcelTotal("Q"), simule: cQ.valeur, etat: cQ.etat, formule: casesTotal.Q?.formule ?? null },
    litiges: totalLitiges ? { simule: totalLitiges.cellules.C.valeur, etat: totalLitiges.cellules.C.etat } : null,
  };
  const etatTotal = [ETAT_VALEUR.CONNUE, ETAT_VALEUR.PARTIELLE].includes(cQ.etat) ? cQ.etat : cQ.etat === ETAT_VALEUR.NON_APPLICABLE ? ETAT_VALEUR.NON_APPLICABLE : ETAT_VALEUR.INCONNUE;
  const commentaire = [
    `Reprise du classeur de l'intervenante${classeur ? ` (${classeur})` : ""}, feuille « ${feuille} » : valeurs des lignes reprises telles quelles ; sous-totaux et TOTAL recalculés sur ces lignes.`,
    `TOTAL du classeur : marchés ${totaux.marches.classeur == null ? "absent" : eurFr(totaux.marches.classeur)}, à provisionner ${totaux.aProvisionner.classeur == null ? "absent" : eurFr(totaux.aProvisionner.classeur)} ; recalculé : marchés ${totaux.marches.simule == null ? "inconnu" : eurFr(totaux.marches.simule)}, à provisionner ${cQ.valeur == null ? "inconnu" : eurFr(cQ.valeur)}${cQ.etat === ETAT_VALEUR.PARTIELLE ? " (partiel : lignes sans montant à provisionner dans le classeur)" : ""}.`,
    anomalies.length ? `${anomalies.length} point${anomalies.length > 1 ? "s" : ""} signalé${anomalies.length > 1 ? "s" : ""} (formules et écarts du classeur), voir la source de chaque case.` : "",
  ].filter(Boolean).join(" ");
  return {
    feuille, classeur, dateSituation: lecture.dateSituation, datePrecedente: lecture.datePrecedente,
    situation: {
      date_situation: lecture.dateSituation, version: 1, statut: "validee", valide_par: VALIDE_PAR_IMPORT, cree_par: VALIDE_PAR_IMPORT,
      total_a_provisionner: [ETAT_VALEUR.CONNUE, ETAT_VALEUR.PARTIELLE].includes(etatTotal) ? cQ.valeur : null,
      total_a_provisionner_etat: etatTotal, commentaire,
    },
    lignes: sortie, totaux, anomalies, lecture,
  };
}

// ── Bases recalées « base intervenante » ────────────────────────────────────
/**
 * Bases recalées tirées d'une situation reprise : lignes rapprochées d'un devis
 * des affaires données (Briollay : 61). avancement = E, % facturé = O,
 * % acompte = R de la feuille, date_base = date de la feuille.
 */
export function basesIntervenante(situationImport, { affaires = [61] } = {}) {
  const ok = new Set((affaires || []).map(String));
  const date = situationImport.dateSituation;
  const libelle = `base intervenante ${dateCourte(date)}`;
  const anomalies = [];
  const bases = situationImport.lignes
    .filter((x) => x.nature === NATURE.DEVIS && x.bloc === BLOC.EN_COURS && x.affaire && ok.has(String(x.affaire)))
    .map((x) => {
      const v = (col) => (x.cellules[col].etat === ETAT_VALEUR.CONNUE ? x.cellules[col].valeur : null);
      const base = { cle_ligne: x.cle, progbat_quote_id: x.progbatQuoteId, chantier_id: x.chantierId, chantier_nom: x.chantierNom, libelle_classeur: x.libelle,
        date_base: date, avancement: v("E"), pct_facture: v("O"), pct_acompte: v("R"), libelle,
        source: `Classeur de l'intervenante, feuille « ${situationImport.feuille} », ligne ${x.ligneExcel} (« ${x.libelle} ») : avancement E${x.ligneExcel}, % facturé O${x.ligneExcel}, % acompte R${x.ligneExcel}.` };
      if (base.avancement == null || base.avancement < 0 || base.avancement > 1) anomalies.push({ code: CODE_ANOMALIE.VALEUR_ABERRANTE, case: `E${x.ligneExcel}`, message: `Base ${x.libelle} : avancement absent ou hors de 0 à 100 %, base laissée « à reprendre ».` });
      if (base.avancement != null && (base.avancement < 0 || base.avancement > 1)) base.avancement = null;
      return base;
    });
  return { bases, anomalies };
}

// ── Chaînage et contrôle de continuité ──────────────────────────────────────
/**
 * Ordonne les situations par date et contrôle que la colonne D de chacune est
 * l'avancement E de la précédente, ligne à ligne (même clé).
 */
export function chainerSituations(situations) {
  const triees = [...situations].sort((a, b) => a.dateSituation.localeCompare(b.dateSituation));
  const anomalies = [];
  triees.forEach((s, i) => {
    const prec = triees[i - 1] || null;
    s.precedente = prec ? prec.dateSituation : null;
    if (prec && s.datePrecedente && s.datePrecedente !== prec.dateSituation) {
      anomalies.push({ code: CODE_ANOMALIE.CHAINAGE, case: `${s.feuille} D1`, message: `La colonne D de « ${s.feuille} » cite le ${dateFr(s.datePrecedente)}, la situation précédente reprise est celle du ${dateFr(prec.dateSituation)}.` });
    }
    if (!prec) return;
    const ePrec = new Map(prec.lignes.filter((x) => [NATURE.DEVIS, NATURE.CHANTIER].includes(x.nature)).map((x) => [x.cle, x]));
    s.lignes.filter((x) => [NATURE.DEVIS, NATURE.CHANTIER].includes(x.nature)).forEach((x) => {
      const p = ePrec.get(x.cle);
      const d = x.cellules.D; const e = p?.cellules.E;
      if (!p || d.etat !== ETAT_VALEUR.CONNUE || e?.etat !== ETAT_VALEUR.CONNUE) return;
      if (!egal(d.valeur, e.valeur, 0.00005)) {
        anomalies.push({ code: CODE_ANOMALIE.CHAINAGE, case: `${s.feuille} D${x.ligneExcel}`,
          message: `${x.libelle} : avancement précédent (D${x.ligneExcel}) ${nombreFr(d.valeur, "D")} dans « ${s.feuille} », mais ${nombreFr(e.valeur, "E")} en E${p.ligneExcel} de « ${prec.feuille} ».` });
      }
    });
  });
  return { situations: triees, anomalies };
}

// ── SQL ─────────────────────────────────────────────────────────────────────
// Charge utile compacte (JSON) : chaque situation porte ses lignes ; chaque
// ligne porte ses 18 cases A..R dans l'ordre, codées ainsi :
//   null            case vide reprise du classeur : inconnue, « vide dans le classeur » ;
//   nombre / texte  valeur connue reprise telle quelle (source par défaut) ;
//   [valeur, f]     idem, la case porte la formule f ;
//   []              case d'un sous-total sans objet (« pas de sous-total pour cette colonne ») ;
//   { r, t? }       nom du chantier (B) connu : texte t (par défaut le libellé de
//                   la ligne), source par défaut + « Rapprochement : r » ;
//   { e, v, t, k, m, s, f, d }  tout autre cas (état court, valeur, texte,
//                   code, motif, source — absente = motif —, formule, d = 1 :
//                   source par défaut).
// La source par défaut est recomposée par le SQL À L'IDENTIQUE de
// sourceCaseClasseur(). Les nombres sont écrits avec 15 chiffres significatifs
// (précision d'affichage d'Excel : 17461.392000000001 → 17461.392).
const ETAT_COURT = { connue: "c", inconnue: "i", non_applicable: "n", partielle: "p" };
// Case d'un sous-total sans objet (sousTotal de situationAvancement.mjs) : codée [].
const CODE_NA_SOUS_TOTAL = "depend_de";
const MOTIF_NA_SOUS_TOTAL = "pas de sous-total pour cette colonne";
const nombre15 = (v) => (estNombre(v) ? Number(v.toPrecision(15)) : v);

/** Code une case pour la charge utile (voir ci-dessus). */
export function encoderCase(c, col, feuille, ligneExcel, libelleLigne = null) {
  const formule = c.formule ?? null;
  const sourceDefaut = ligneExcel != null ? sourceCaseClasseur(feuille, col, ligneExcel, formule) : null;
  if (col === "B" && c.complement && c.etat === ETAT_VALEUR.CONNUE && c.source === `${sourceDefaut} Rapprochement : ${c.complement}`) {
    // Nom du chantier : source par défaut + « Rapprochement : … » ; texte = libellé de la ligne s'il est identique.
    return c.valeur === libelleLigne ? { r: c.complement } : { r: c.complement, t: String(c.valeur) };
  }
  const parDefaut = sourceDefaut != null && c.source === sourceDefaut;
  const texte = col === "A" || col === "B";
  if (parDefaut && !formule && c.etat === ETAT_VALEUR.INCONNUE && c.code === CODE_CASE.VIDE && c.motif === MOTIF_VIDE) return null;
  if (parDefaut && c.etat === ETAT_VALEUR.CONNUE && c.valeur != null && !c.code && !c.motif) {
    const v = texte ? String(c.valeur) : nombre15(c.valeur);
    return formule ? [v, formule] : v;
  }
  if (c.etat === ETAT_VALEUR.NON_APPLICABLE && c.code === CODE_NA_SOUS_TOTAL && c.motif === MOTIF_NA_SOUS_TOTAL && (c.source ?? c.motif) === c.motif) return [];
  const o = { e: ETAT_COURT[c.etat] };
  if (c.valeur != null) { if (texte) o.t = String(c.valeur); else o.v = nombre15(c.valeur); }
  if (c.code) o.k = c.code;
  if (c.motif && !(c.code === CODE_CASE.VIDE && c.motif === MOTIF_VIDE)) o.m = c.motif;
  if (parDefaut) { o.d = 1; if (formule) o.f = formule; } else if (c.source && c.source !== c.motif) o.s = c.source;
  return o;
}

/**
 * Charge utile de l'import : situations (avec leurs lignes et cases), lignes
 * manuelles, bases. Identifiants des situations et des lignes manuelles
 * fournis par genererId (déterministes : rejouer donne les mêmes).
 */
export function chargeImport({ situations, bases = [] }, { genererId }) {
  const idSit = new Map(situations.map((s) => [s.dateSituation, genererId(`situation|${s.dateSituation}|1`)]));
  // chantiers : id → nom ; groupes (par situation) : clé de groupe → nom ; copiés sur chaque ligne par le SQL.
  const charge = { chantiers: {}, situations: [], manuelles: [], bases: [] };
  situations.forEach((s) => {
    const sid = idSit.get(s.dateSituation);
    const lignes = [];
    const groupes = {};
    s.lignes.forEach((x) => {
      if (x.nature === NATURE.MANUELLE) {
        const v = (col) => (x.cellules[col].etat === ETAT_VALEUR.CONNUE ? nombre15(x.cellules[col].valeur) : null);
        charge.manuelles.push({ id: x.idManuelle, s: sid, gl: x.groupeNom, lit: x.bloc === BLOC.LITIGES, o: x.ordre,
          a: v("A"), b: x.libelle, c: CLES_COLONNES.slice(2).map(v),
          comm: `Reprise du classeur de l'intervenante, feuille « ${s.feuille} », ligne ${x.ligneExcel}.${x.mentions?.length ? ` Mention : « ${x.mentions.join(" », « ")} ».` : ""} ${x.rapprochement.motif}` });
      }
      const l = { k: x.cle, o: x.ordre, l: x.libelle };
      if (x.bloc !== BLOC.EN_COURS) l.b = x.bloc;
      if (x.nature !== NATURE.DEVIS) l.n = x.nature;
      if (x.groupeCle) { l.gk = x.groupeCle; groupes[x.groupeCle] = x.groupeNom ?? null; }
      if (x.chantierId) { l.ci = x.chantierId; charge.chantiers[x.chantierId] = x.chantierNom ?? null; }
      if (x.progbatQuoteId != null) l.q = x.progbatQuoteId;
      if (x.avenant) l.av = true;
      if (x.devisLibelle) l.a = x.devisLibelle;
      if (x.ligneExcel != null) l.x = x.ligneExcel;
      l.v = CLES_COLONNES.map((col) => encoderCase(x.cellules[col], col, s.feuille, x.ligneExcel ?? null, x.libelle));
      lignes.push(l);
    });
    charge.situations.push({ id: sid, date: s.dateSituation, prec: s.precedente ? idSit.get(s.precedente) : null,
      total: nombre15(s.situation.total_a_provisionner), etat: s.situation.total_a_provisionner_etat, comm: s.situation.commentaire,
      feuille: s.feuille, groupes, lignes });
  });
  bases.forEach((b) => charge.bases.push({ k: b.cle_ligne, d: b.date_base, av: b.avancement, pf: b.pct_facture, pa: b.pct_acompte, l: b.libelle, src: b.source }));
  return charge;
}

const sqlLitteral = (s) => `'${String(s).replace(/'/g, "''")}'`;

/** Requête de relecture (dans la transaction) : comptes et totaux par situation. */
export const SQL_RELECTURE = `select json_build_object(
  'situations', (select json_agg(json_build_object('date', s.date_situation, 'statut', s.statut, 'valide_par', s.valide_par,
     'precedente', (select p.date_situation from public.situations_avancement p where p.id = s.situation_precedente_id),
     'total_a_provisionner', s.total_a_provisionner, 'etat_total', s.total_a_provisionner_etat,
     'lignes', (select count(*) from public.situations_avancement_lignes l where l.situation_id = s.id),
     'lignes_devis', (select count(*) from public.situations_avancement_lignes l where l.situation_id = s.id and l.nature = 'devis'),
     'lignes_devis_sans_chantier', (select count(*) from public.situations_avancement_lignes l where l.situation_id = s.id and l.nature = 'devis' and l.chantier_id is null),
     'lignes_chantier', (select count(*) from public.situations_avancement_lignes l where l.situation_id = s.id and l.nature = 'chantier'),
     'lignes_manuelles', (select count(*) from public.situations_avancement_lignes l where l.situation_id = s.id and l.nature = 'manuelle'),
     'lignes_litiges', (select count(*) from public.situations_avancement_lignes l where l.situation_id = s.id and l.bloc = 'litiges' and l.nature not in ('total', 'sous_total')),
     'sous_totaux', (select count(*) from public.situations_avancement_lignes l where l.situation_id = s.id and l.nature = 'sous_total'),
     'valeurs', (select count(*) from public.situations_avancement_valeurs v join public.situations_avancement_lignes l on l.id = v.ligne_id where l.situation_id = s.id),
     'valeurs_sans_chiffre', (select count(*) from public.situations_avancement_valeurs v join public.situations_avancement_lignes l on l.id = v.ligne_id where l.situation_id = s.id and v.etat in ('inconnue', 'non_applicable')),
     'total_marches', (select v.valeur from public.situations_avancement_valeurs v join public.situations_avancement_lignes l on l.id = v.ligne_id where l.situation_id = s.id and l.bloc = 'en_cours' and l.nature = 'total' and v.colonne = 'C'),
     'total_q', (select v.valeur from public.situations_avancement_valeurs v join public.situations_avancement_lignes l on l.id = v.ligne_id where l.situation_id = s.id and l.bloc = 'en_cours' and l.nature = 'total' and v.colonne = 'Q'),
     'somme_c_lignes', (select sum(v.valeur) from public.situations_avancement_valeurs v join public.situations_avancement_lignes l on l.id = v.ligne_id where l.situation_id = s.id and l.bloc = 'en_cours' and l.nature in ('devis', 'chantier', 'manuelle') and v.colonne = 'C'),
     'somme_q_lignes', (select sum(v.valeur) from public.situations_avancement_valeurs v join public.situations_avancement_lignes l on l.id = v.ligne_id where l.situation_id = s.id and l.bloc = 'en_cours' and l.nature in ('devis', 'chantier', 'manuelle') and v.colonne = 'Q'),
     'total_litiges_c', (select v.valeur from public.situations_avancement_valeurs v join public.situations_avancement_lignes l on l.id = v.ligne_id where l.situation_id = s.id and l.bloc = 'litiges' and l.nature = 'total' and v.colonne = 'C'),
     'manuelles', (select json_agg(l.libelle order by l.ordre) from public.situations_avancement_lignes l where l.situation_id = s.id and l.nature = 'manuelle'),
     'exemple_E', (select json_agg(json_build_object('ligne', l.libelle, 'E', v.valeur, 'source', v.source) order by l.ordre) from public.situations_avancement_valeurs v
        join public.situations_avancement_lignes l on l.id = v.ligne_id where l.situation_id = s.id and l.cle_ligne = 'devis:193' and v.colonne in ('E', 'G'))
   ) order by s.date_situation) from public.situations_avancement s where s.valide_par = ${sqlLitteral(VALIDE_PAR_IMPORT)}),
  'bases', (select json_agg(json_build_object('cle', b.cle_ligne, 'date', b.date_base, 'avancement', b.avancement, 'pct_facture', b.pct_facture,
     'pct_acompte', b.pct_acompte, 'libelle', b.libelle) order by b.cle_ligne) from public.situations_avancement_bases b where b.auteur = ${sqlLitteral(VALIDE_PAR_IMPORT)}),
  'lignes_manuelles_table', (select count(*) from public.situations_avancement_lignes_manuelles m where m.auteur = ${sqlLitteral(VALIDE_PAR_IMPORT)})
)::text`;

/**
 * SQL de l'import. mode « simulation » (par défaut) : un bloc DO qui insère
 * tout, relit (SQL_RELECTURE) puis LÈVE UNE EXCEPTION portant la relecture :
 * la transaction est annulée, rien n'est écrit. mode « appliquer » : mêmes
 * insertions dans begin … commit (tâche 5b, après accord de François).
 */
export function sqlImport(charge, { mode = "simulation" } = {}) {
  if (!["simulation", "appliquer"].includes(mode)) throw new Error(`sqlImport : mode inconnu « ${mode} »`);
  const json = JSON.stringify(charge);
  if (json.includes("$charge$")) throw new Error("sqlImport : la charge contient le délimiteur $charge$");
  const auteur = sqlLitteral(VALIDE_PAR_IMPORT);
  const vide = sqlLitteral(CODE_CASE.VIDE);
  const corps = `
  insert into public.situations_avancement (id, date_situation, version, statut, situation_precedente_id, valide_le, valide_par,
    total_a_provisionner, total_a_provisionner_etat, commentaire, cree_par)
  select (s->>'id')::uuid, (s->>'date')::date, 1, 'validee', (s->>'prec')::uuid, now(), ${auteur},
    (s->>'total')::numeric, s->>'etat', s->>'comm', ${auteur}
  from jsonb_array_elements(d->'situations') with ordinality as t(s, n) order by n;

  insert into public.situations_avancement_lignes_manuelles (id, situation_id, groupe_libelle, litige, ordre, col_a_devis, col_b_nom_chantier,
    col_c_montant_ht, col_d_avancement_precedent, col_e_avancement, col_f_total_ht_avancement, col_g_pct_avancement_reel,
    col_h_pct_avancement_mensuel, col_i_total_ht_avancement_mensuel, col_j_pct_avancement_reel_mensuel, col_k_heures_reelles,
    col_l_heures_prevues, col_m_heures_prevues_avant_modif, col_n_ratio_heures, col_o_pct_facture, col_p_pct_a_provisionner,
    col_q_ca_ht_a_provisionner, col_r_pct_acompte, commentaire, auteur)
  select (m->>'id')::uuid, (m->>'s')::uuid, m->>'gl', (m->>'lit')::boolean, (m->>'o')::int, m->>'a', m->>'b',
    (m->'c'->>0)::numeric, (m->'c'->>1)::numeric, (m->'c'->>2)::numeric, (m->'c'->>3)::numeric, (m->'c'->>4)::numeric,
    (m->'c'->>5)::numeric, (m->'c'->>6)::numeric, (m->'c'->>7)::numeric, (m->'c'->>8)::numeric, (m->'c'->>9)::numeric,
    (m->'c'->>10)::numeric, (m->'c'->>11)::numeric, (m->'c'->>12)::numeric, (m->'c'->>13)::numeric, (m->'c'->>14)::numeric,
    (m->'c'->>15)::numeric, m->>'comm', ${auteur}
  from jsonb_array_elements(d->'manuelles') as t(m);

  insert into public.situations_avancement_lignes (situation_id, bloc, nature, cle_ligne, ordre, groupe_cle, groupe_nom,
    chantier_id, chantier_nom, progbat_quote_id, avenant, devis_libelle, libelle)
  select (s->>'id')::uuid, coalesce(l->>'b', 'en_cours'), coalesce(l->>'n', 'devis'), l->>'k', (l->>'o')::int, l->>'gk', s->'groupes'->>(l->>'gk'),
    l->>'ci', d->'chantiers'->>(l->>'ci'), (l->>'q')::bigint, coalesce((l->>'av')::boolean, false), l->>'a', l->>'l'
  from jsonb_array_elements(d->'situations') as t(s), jsonb_array_elements(s->'lignes') as u(l);

  -- Cases : voir le codage dans importSituationExcel.mjs (chargeImport / encoderCase).
  insert into public.situations_avancement_valeurs (ligne_id, colonne, valeur, valeur_texte, etat, code, motif, source)
  select li.id, chr(64 + c.n::int),
    case when c.ty = 'number' then (c.x #>> '{}')::numeric
         when c.ty = 'array' and jsonb_typeof(c.x -> 0) = 'number' then (c.x ->> 0)::numeric
         when c.ty = 'object' then (c.x ->> 'v')::numeric end,
    case when c.ty = 'string' then c.x #>> '{}'
         when c.ty = 'array' and jsonb_typeof(c.x -> 0) = 'string' then c.x ->> 0
         when c.ty = 'object' and c.x ? 'r' then coalesce(c.x ->> 't', l->>'l')
         when c.ty = 'object' then c.x ->> 't' end,
    case when c.ty = 'null' then 'inconnue' when c.ty = 'array' and jsonb_array_length(c.x) = 0 then 'non_applicable'
         when c.ty in ('number', 'string', 'array') or c.x ? 'r' then 'connue'
         else (case c.x ->> 'e' when 'c' then 'connue' when 'i' then 'inconnue' when 'n' then 'non_applicable' when 'p' then 'partielle' end) end,
    case when c.ty = 'null' then ${vide} when c.ty = 'array' and jsonb_array_length(c.x) = 0 then ${sqlLitteral(CODE_NA_SOUS_TOTAL)}
         when c.ty = 'object' then c.x ->> 'k' end,
    case when c.ty = 'null' then ${sqlLitteral(MOTIF_VIDE)}
         when c.ty = 'array' and jsonb_array_length(c.x) = 0 then ${sqlLitteral(MOTIF_NA_SOUS_TOTAL)}
         when c.ty = 'object' then coalesce(c.x ->> 'm', case when c.x ->> 'k' = ${vide} then ${sqlLitteral(MOTIF_VIDE)} end) end,
    case when c.ty = 'array' and jsonb_array_length(c.x) = 0 then ${sqlLitteral(MOTIF_NA_SOUS_TOTAL)}
         when c.ty in ('null', 'number', 'string', 'array') or c.x ->> 'd' = '1' or c.x ? 'r'
         then 'Classeur de l''intervenante, feuille « ' || (s->>'feuille') || ' », case ' || chr(64 + c.n::int) || (l->>'x')
              || coalesce(' (formule ' || (case when c.ty = 'array' then c.x ->> 1 when c.ty = 'object' then c.x ->> 'f' end) || ')', '') || '.'
              || coalesce(' Rapprochement : ' || (c.x ->> 'r'), '')
         else coalesce(c.x ->> 's', c.x ->> 'm') end
  from jsonb_array_elements(d->'situations') as t(s)
  cross join jsonb_array_elements(s->'lignes') as u(l)
  cross join lateral (select x, n, jsonb_typeof(x) as ty from jsonb_array_elements(l->'v') with ordinality as w(x, n)) as c
  join public.situations_avancement_lignes li
    on li.situation_id = (s->>'id')::uuid and li.bloc = coalesce(l->>'b', 'en_cours') and li.cle_ligne = l->>'k';

  insert into public.situations_avancement_bases (cle_ligne, date_base, avancement, pct_facture, pct_acompte, libelle, source, auteur)
  select b->>'k', (b->>'d')::date, (b->>'av')::numeric, (b->>'pf')::numeric, (b->>'pa')::numeric, b->>'l', b->>'src', ${auteur}
  from jsonb_array_elements(d->'bases') as t(b);
`;
  const entete = `-- Import des situations du classeur de l'intervenante (tableau d'avancement, tâche 5). Mode : ${mode}.\n`;
  if (mode === "simulation") {
    return `${entete}-- SIMULATION : tout est inséré puis ANNULÉ (exception levée en fin de bloc) ; rien n'est écrit.
do $simulation$
declare
  d jsonb := $charge$${json}$charge$::jsonb;
  relecture text;
begin${corps}
  ${SQL_RELECTURE.replace(/\)::text$/, ")::text into relecture")};
  -- Empreinte de la charge (md5 du jsonb) : prouve que la charge exécutée est celle générée.
  raise exception 'SIMULATION ANNULEE — rien n''est écrit. Empreinte : %. Relecture : %', md5(d::text), relecture;
end
$simulation$;
`;
  }
  return `${entete}begin;
do $import$
declare
  d jsonb := $charge$${json}$charge$::jsonb;
begin${corps}
end
$import$;
commit;
`;
}
