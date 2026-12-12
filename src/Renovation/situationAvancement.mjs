// ─────────────────────────────────────────────────────────────────────────────
// situationAvancement — tableau d'avancement des situations (projet « Tableau
// d'avancement des situations », tâche 1a ;
// docs/projets/tableau-avancement-situations.md).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données déjà chargées et la date de la situation arrivent en paramètre.
// Façade front : situationAvancement.js.
//
// Une ligne = un devis ProGBat (le devis principal d'un chantier et chacun de
// ses avenants ont chacun leur ligne), colonnes A à R de la feuille
// « AVANCEMENT CHANTIER JJMMAA » de l'intervenante. Lignes regroupées par
// opération, sous-total par opération, TOTAL général, total à provisionner,
// bloc litiges à part (non compté dans le total à provisionner).
//
// AUCUN RECALCUL PARALLÈLE. Les valeurs lues viennent des modules existants :
//   - avancement à la date (E), heures réelles (K), heures prévues (L) :
//     ligneReleve (releveJournalier.mjs : entreesALaDate +
//     computeChantierFinance) — EXACTEMENT la ligne du relevé journalier :
//     pointages ≤ date, avancement des tâches à la date d'après le journal
//     (etatTachesALaDate), E = production cumulée (prix de chaque ouvrage ×
//     son avancement exact, avancementOuvrageExact) ÷ vendu du phasage ;
//   - heures du devis d'origine (M) : heuresDevisOrigine
//     (reportRatiosBibliotheque.mjs) ;
//   - factures ProGBat (O, R) : composerFacturesProgbat (documents
//     d'annulation écartés) et natureFactureProgbat (acompte / avoir /
//     facture) de facturesProgbatAffichage.mjs.
// Seules formules propres à ce module : F, G, H, I, J, N, P, Q du fichier
// projet (produits, différences et quotients de colonnes), plus le mécanisme
// « base recalée + points gagnés » décrit dans le fichier projet (Briollay).
//
// UNE IMPOSSIBILITÉ N'EST JAMAIS UN 0. Chaque case est une « valeur » :
//   { valeur, etat, code, motif, source }
//   etat  : "connue" | "inconnue" | "non_applicable" | "partielle"
//           (partielle : somme des seules lignes connues, motif = lignes
//           manquantes) ;
//   code  : motif machine (devis_inconnu, avancement_inconnu,
//           base_a_reprendre, …) — null quand la valeur est connue ;
//   motif : texte court pour la case (« inconnu au 30/11 », « pas de devis
//           lié », « base intervenante à reprendre ») ;
//   source: texte de l'infobulle (d'où vient le chiffre, ce qui l'a produit).
//
// Les pourcentages sont des FRACTIONS (0,74 = 74 %), comme dans le classeur
// de l'intervenante ; les montants sont en euros HT, non arrondis.
// ─────────────────────────────────────────────────────────────────────────────

import { etatTachesALaDate, eur } from "../chantierFinance.mjs";
import { ligneReleve } from "./releveJournalier.mjs";
import { heuresDevisOrigine } from "./reportRatiosBibliotheque.mjs";
import { composerFacturesProgbat, natureFactureProgbat, montantOuNull } from "./facturesProgbatAffichage.mjs";

// ── États et codes ──────────────────────────────────────────────────────────
export const ETAT_VALEUR = Object.freeze({
  CONNUE: "connue",
  INCONNUE: "inconnue",
  NON_APPLICABLE: "non_applicable",
  PARTIELLE: "partielle",
});

export const CODE_MOTIF = Object.freeze({
  DEVIS_INCONNU: "devis_inconnu",
  CODE_DEVIS_ABSENT: "code_devis_absent",
  MONTANT_DEVIS_ABSENT: "montant_devis_absent",
  PAS_DE_SITUATION_PRECEDENTE: "pas_de_situation_precedente",
  ABSENTE_SITUATION_PRECEDENTE: "absente_situation_precedente",
  PAS_DE_PHASAGE: "pas_de_phasage",
  VENDU_NUL: "vendu_nul",
  AVANCEMENT_INCONNU: "avancement_inconnu",
  BASE_A_REPRENDRE: "base_a_reprendre",
  BASE_INCOMPLETE: "base_incomplete",
  HEURES_PREVUES_ABSENTES: "heures_prevues_absentes",
  HEURES_DEVIS_ABSENTES: "heures_devis_absentes",
  HEURES_SUR_LIGNE_PRINCIPALE: "heures_sur_ligne_principale",
  SOUS_TOTAUX_SEULEMENT: "sous_totaux_seulement",
  DEPEND_DE: "depend_de",
});

export const MOTIF_BASE_A_REPRENDRE = "base intervenante à reprendre";

// Colonnes A à R, dans l'ordre et avec les intitulés de l'intervenante.
// Les intitulés datés sont complétés par colonnesSituation().
export const CLES_COLONNES = Object.freeze(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R"]);
// Colonnes additionnées dans les sous-totaux et le TOTAL (comme le classeur),
// et colonnes recalculées sur les sommes (G = F ÷ C, J = I ÷ C).
export const COLONNES_SOMMEES = Object.freeze(["C", "F", "I", "K", "L", "M", "Q"]);

// ── Petits outils ───────────────────────────────────────────────────────────
const jour = (d) => (d ? String(d).slice(0, 10) : null);
const dateFr = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
const dateCourte = (iso) => { const [, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}`; };
const pctFr = (f) => `${(f * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
const pointsFr = (f) => `${(f * 100 >= 0 ? "+" : "")}${(f * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} points`;
const heuresFr = (h) => `${h.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} h`;
const num = (v) => montantOuNull(v);
const str = (v) => (v == null ? "" : String(v).trim());

const connue = (valeur, source) => ({ valeur, etat: ETAT_VALEUR.CONNUE, code: null, motif: null, source });
const inconnue = (code, motif, source = null) => ({ valeur: null, etat: ETAT_VALEUR.INCONNUE, code, motif, source: source || motif });
const nonApplicable = (code, motif, source = null) => ({ valeur: null, etat: ETAT_VALEUR.NON_APPLICABLE, code, motif, source: source || motif });
const estConnue = (v) => v?.etat === ETAT_VALEUR.CONNUE;

// Valeur dérivée de deux autres : connue si les deux le sont, sinon inconnue
// avec le motif de la première valeur manquante (la case dit pourquoi).
function deriver(a, b, calcul, source) {
  const manquante = [a, b].find((v) => !estConnue(v));
  if (manquante) {
    return {
      valeur: null,
      etat: manquante.etat === ETAT_VALEUR.NON_APPLICABLE ? ETAT_VALEUR.NON_APPLICABLE : ETAT_VALEUR.INCONNUE,
      code: manquante.code || CODE_MOTIF.DEPEND_DE,
      motif: manquante.motif,
      source: `Incalculable : ${manquante.motif}`,
    };
  }
  const r = calcul(a.valeur, b.valeur);
  if (r == null || !Number.isFinite(r)) return inconnue(CODE_MOTIF.DEPEND_DE, "division par zéro", `Incalculable : ${source}`);
  return connue(r, source);
}

/** Intitulés des colonnes A à R, avec les dates de la situation. */
export function colonnesSituation(dateSituation, datePrecedente = null) {
  const d = dateSituation ? dateFr(dateSituation) : "[date]";
  const p = datePrecedente ? dateFr(datePrecedente) : "[situation précédente]";
  return [
    { cle: "A", intitule: "DEVIS" },
    { cle: "B", intitule: "NOM DU CHANTIER" },
    { cle: "C", intitule: "MONTANT TOTAL HT (A)" },
    { cle: "D", intitule: `AVANCEMENT RÉEL au ${p}` },
    { cle: "E", intitule: `AVANCEMENT RÉEL au ${d}` },
    { cle: "F", intitule: "TOTAL HT SELON AVANCEMENT RÉEL" },
    { cle: "G", intitule: "% D'AVANC. RÉEL" },
    { cle: "H", intitule: "% AVANC. MENSUEL" },
    { cle: "I", intitule: "TOTAL HT SELON AVANCEMENT MENSUEL" },
    { cle: "J", intitule: "% D'AVANC. RÉEL MENSUEL" },
    { cle: "K", intitule: "Heures réelles" },
    { cle: "L", intitule: "Heures prévues" },
    { cle: "M", intitule: "Heures prévues avant modif." },
    { cle: "N", intitule: "Ratio des heures" },
    { cle: "O", intitule: "% facturé" },
    { cle: "P", intitule: "% à provisionner (B)" },
    { cle: "Q", intitule: "CA HT à provisionner (A) × (B)" },
    { cle: "R", intitule: `% acompte facturé au ${d}` },
  ];
}

/** Clé stable d'une ligne : le devis ProGBat, sinon le chantier sans devis. */
export const cleLigneDevis = (devisId) => `devis:${devisId}`;
export const cleLigneChantier = (chantierId) => `chantier:${chantierId}`;

// ── Avancement et heures d'un chantier à une date ───────────────────────────
// Le chemin du relevé journalier (releveJournalier.ligneReleve) : mêmes
// entrées arrêtées à la date, même calcul. Rend des fractions.
export function etatChantierALaDate({ inputs, journal = [], date }) {
  if (!inputs?.phasage) {
    return { avancement: inconnue(CODE_MOTIF.PAS_DE_PHASAGE, "pas de phasage"), heuresReelles: inconnue(CODE_MOTIF.PAS_DE_PHASAGE, "pas de phasage"),
      heuresPrevues: inconnue(CODE_MOTIF.PAS_DE_PHASAGE, "pas de phasage"), heuresDevis: inconnue(CODE_MOTIF.PAS_DE_PHASAGE, "pas de phasage"),
      vendu: inconnue(CODE_MOTIF.PAS_DE_PHASAGE, "pas de phasage") };
  }
  // La ligne du relevé journalier elle-même (mêmes entrées arrêtées à la
  // date, même calcul, mêmes arrondis au centime) : avancement null ⇔ inconnu.
  const r = ligneReleve({ inputs, journal: journal || [], dateISO: date });
  const inconnu = r.avancement == null;
  const b = { prixHTChantier: r.vendu_ht ?? 0, productionCumulee: r.production_cumulee ?? 0,
    heuresReellesTotalChantier: r.heures_reelles ?? 0, heuresVenduesChantier: r.heures_vendues ?? 0 };
  const ouvrages = inputs.phasage.ouvrages || [];
  const nbTaches = etatTachesALaDate(journal || [], date).size;
  let avancement;
  if (inconnu) {
    const debut = (journal || []).reduce((m, l) => { const d = jour(l?.date_realisation); return d && (!m || d < m) ? d : m; }, null);
    avancement = inconnue(CODE_MOTIF.AVANCEMENT_INCONNU, `inconnu au ${dateCourte(date)}`,
      `Avancement inconnu au ${dateFr(date)} : antérieur au journal d'avancement`
      + (debut ? ` (le journal de ce chantier commence le ${dateFr(debut)})` : "") + ".");
  } else if (!(b.prixHTChantier > 0)) {
    avancement = inconnue(CODE_MOTIF.VENDU_NUL, "aucun prix dans le phasage", "Avancement incalculable : aucun ouvrage du phasage n'a de prix HT.");
  } else {
    avancement = connue(b.productionCumulee / b.prixHTChantier,
      `Avancement au ${dateFr(date)} : production ${eur(b.productionCumulee)} ÷ vendu du phasage ${eur(b.prixHTChantier)} `
      + `(prix de chaque ouvrage × son avancement, ${ouvrages.length} ouvrage${ouvrages.length > 1 ? "s" : ""}) — `
      + `relevé du journal d'avancement, ${nbTaches} tâche${nbTaches > 1 ? "s" : ""}.`);
  }
  const heuresReelles = connue(b.heuresReellesTotalChantier,
    `Heures pointées sur le chantier jusqu'au ${dateFr(date)} inclus : ${heuresFr(b.heuresReellesTotalChantier)} (même total que le relevé journalier).`);
  const heuresPrevues = b.heuresVenduesChantier > 0
    ? connue(b.heuresVenduesChantier, `Heures prévues actuelles du phasage : ${heuresFr(b.heuresVenduesChantier)} (somme des heures prévues des ouvrages).`)
    : inconnue(CODE_MOTIF.HEURES_PREVUES_ABSENTES, "heures prévues absentes", "Aucune heure prévue dans le phasage.");
  const origines = ouvrages.map((o) => heuresDevisOrigine(o)).filter((h) => h != null);
  const heuresDevis = origines.length > 0
    ? connue(origines.reduce((s, h) => s + h, 0), `Heures du devis d'origine (avant ajouts en cours de chantier) : ${heuresFr(origines.reduce((s, h) => s + h, 0))}.`)
    : inconnue(CODE_MOTIF.HEURES_DEVIS_ABSENTES, "heures du devis absentes", "Aucun ouvrage ne porte les heures de son devis d'origine.");
  // Vendu du phasage (somme des prix des ouvrages, base de E) : lu par les
  // contrôles avant réunion (controlesSituation.mjs, écart avec le devis).
  const vendu = b.prixHTChantier > 0
    ? connue(b.prixHTChantier, `Prix vendu du phasage : ${eur(b.prixHTChantier)} (somme des prix des ouvrages).`)
    : inconnue(CODE_MOTIF.VENDU_NUL, "aucun prix dans le phasage", "Aucun ouvrage du phasage n'a de prix HT.");
  return { avancement, heuresReelles, heuresPrevues, heuresDevis, vendu };
}

// ── Factures ProGBat d'un devis jusqu'à une date ────────────────────────────
const dateFacture = (f) => jour(f?.date_facture) || jour(f?.progbat_document_date);
const ordreFacture = (a, b) =>
  String(dateFacture(a)).localeCompare(String(dateFacture(b)))
  || ((num(a?.progbat_situation_number) ?? -1) - (num(b?.progbat_situation_number) ?? -1))
  || ((num(a?.progbat_bill_id) ?? 0) - (num(b?.progbat_bill_id) ?? 0));

/**
 * Factures ProGBat actives (documents d'annulation écartés) d'un devis, émises
 * au plus tard à `au` (et après `apres` si donné), classées par nature.
 */
export function facturesDuDevis(factures, devisId, { au, apres = null } = {}) {
  const { factures_actives } = composerFacturesProgbat(
    (factures || []).filter((f) => f?.progbat_quote_id != null && String(f.progbat_quote_id) === String(devisId)), []);
  const dans = factures_actives.map((e) => e.facture).filter((f) => {
    const d = dateFacture(f);
    return d != null && d <= au && (apres == null || d > apres);
  }).sort(ordreFacture);
  return {
    acomptes: dans.filter((f) => natureFactureProgbat(f) === "acompte"),
    situations: dans.filter((f) => natureFactureProgbat(f) === "facture"),
    avoirs: dans.filter((f) => natureFactureProgbat(f) === "avoir"),
  };
}

// Montant HT d'un document (netTotal ProGBat : le HT du document lui-même).
const htDocument = (f) => num(f?.progbat_net_total) ?? 0;
// Montant d'avancement d'un document (cumul ProGBat), à défaut son HT.
const avancementDocument = (f) => num(f?.progbat_achievement) ?? htDocument(f);

/** O — % facturé : montant d'avancement de la dernière situation + avoirs, ÷ C. */
function pctFacture(factures, devis, montant, date) {
  const { situations, avoirs } = facturesDuDevis(factures, devis.id, { au: date });
  const derniere = situations.filter((f) => num(f.progbat_achievement) != null).at(-1) || null;
  const cumul = derniere ? num(derniere.progbat_achievement) : 0;
  const totalAvoirs = avoirs.reduce((s, f) => s + avancementDocument(f), 0);
  const facture = cumul + totalAvoirs;
  const parts = [derniere
    ? `dernière situation ${str(derniere.numero) || str(derniere.progbat_bill_code) || ""}${num(derniere.progbat_situation_number) != null ? ` (n° ${num(derniere.progbat_situation_number)})` : ""} du ${dateFr(dateFacture(derniere))} : ${eur(cumul)} d'avancement facturé`
    : `aucune situation ProGBat émise au ${dateFr(date)} sur ce devis`];
  if (avoirs.length) parts.push(`${avoirs.length} avoir${avoirs.length > 1 ? "s" : ""} : ${eur(totalAvoirs)}`);
  return { facture, nbDocs: (derniere ? 1 : 0) + avoirs.length,
    source: `% facturé au ${dateFr(date)} : ${parts.join(" ; ")} ÷ ${eur(montant)} = ${pctFr(facture / montant)}.` };
}

/** R — % acompte : Σ des factures d'acompte (HT) ÷ C. */
function pctAcompte(factures, devis, montant, date) {
  const { acomptes } = facturesDuDevis(factures, devis.id, { au: date });
  const total = acomptes.reduce((s, f) => s + htDocument(f), 0);
  return { total, source: acomptes.length
    ? `% acompte au ${dateFr(date)} : ${acomptes.length} facture${acomptes.length > 1 ? "s" : ""} d'acompte ProGBat, ${eur(total)} HT ÷ ${eur(montant)} = ${pctFr(total / montant)}.`
    : `% acompte au ${dateFr(date)} : aucune facture d'acompte ProGBat sur ce devis.` };
}

// ── Base recalée + points gagnés (mécanisme générique, règles Briollay) ────
//   avancement = base + (appli à la date − appli à la date de base), plafonné
//   à 100 % ; si l'appli ne connaît pas l'avancement à la date de base, les
//   points se comptent à partir de la première valeur connue du journal ; si
//   les points baissent, l'avancement ne baisse pas tout seul (alerte).
//   % facturé / % acompte = base + factures (ou acomptes) ProGBat émises
//   après la date de base sur le devis, ÷ C.
// Rend { cellule, pointsGagnes } : pointsGagnes (fraction) = points ajoutés à
// la base par l'appli (plafond compris) ; 0 quand les points baissent (la
// base est maintenue) ; null quand aucun point ne peut être compté (situation
// à la date de base ou avant, appli sans avancement connu après la base) —
// jamais un 0 inventé. Survol : « base intervenante 30/11 + x points gagnés
// dans l'appli » (règle de François), puis le détail.
function avancementAvecBase({ base, inputs, journal, date, avApp, libelleBase, survolBase, cle, alertes }) {
  const sans = (cellule) => ({ cellule, pointsGagnes: null });
  if (!(num(base.avancement) != null)) return sans(inconnue(CODE_MOTIF.BASE_INCOMPLETE, "avancement de base absent", `${libelleBase} : avancement non saisi.`));
  const b = num(base.avancement);
  const dateBase = jour(base.date_base);
  if (date <= dateBase) {
    return sans(connue(Math.min(1, b), `${libelleBase} : ${pctFr(b)} (situation au ${dateFr(date)}, antérieure ou égale à la date de base).`));
  }
  if (!estConnue(avApp)) {
    // L'appli ne sait rien à la date : la base reste, sans point gagné — et
    // l'infobulle dit pourquoi.
    return sans(connue(Math.min(1, b), `${survolBase}, aucun point gagné compté : ${pctFr(b)}. ${libelleBase} : ${pctFr(b)} ; aucun point gagné compté (appli : ${avApp.motif}). ${avApp.source}`));
  }
  let ref = etatChantierALaDate({ inputs, journal, date: dateBase }).avancement;
  let dateRef = dateBase;
  if (!estConnue(ref)) {
    const dates = [...new Set((journal || []).map((l) => jour(l?.date_realisation)).filter((d) => d && d > dateBase && d <= date))].sort();
    ref = null;
    for (const d of dates) {
      const e = etatChantierALaDate({ inputs, journal, date: d }).avancement;
      if (estConnue(e)) { ref = e; dateRef = d; break; }
    }
    if (!ref) {
      return sans(connue(Math.min(1, b), `${survolBase}, aucun point gagné compté : ${pctFr(b)}. ${libelleBase} : ${pctFr(b)} ; l'appli ne connaît pas encore d'avancement après le ${dateFr(dateBase)} : aucun point gagné compté.`));
    }
  }
  const gain = avApp.valeur - ref.valeur;
  const depuis = dateRef === dateBase ? `depuis le ${dateFr(dateBase)}` : `depuis le ${dateFr(dateRef)} (première valeur connue du journal)`;
  if (gain < 0) {
    alertes.push({ code: "base_points_en_baisse", cle, message: `${libelleBase} : les points d'avancement de l'appli ont baissé ${depuis} (${pointsFr(gain)}). L'avancement n'est pas baissé automatiquement : à décider.` });
    return { pointsGagnes: 0, pointsEnBaisse: gain,
      cellule: connue(Math.min(1, b), `${survolBase} + 0 point gagné dans l'appli = ${pctFr(Math.min(1, b))}. ${libelleBase} ${pctFr(b)} ; points de l'appli en baisse ${depuis} (${pointsFr(gain)}) : avancement maintenu, à vérifier.`) };
  }
  const brut = b + gain;
  if (brut > 1) {
    alertes.push({ code: "base_plafonnee", cle, message: `${libelleBase} + points gagnés dépasse 100 % (${pctFr(brut)}) : plafonné à 100 %.` });
  }
  const retenu = Math.min(1, brut);
  return { pointsGagnes: retenu - b,
    cellule: connue(retenu, `${survolBase} + ${pointsFr(retenu - b).replace("+", "")} gagnés dans l'appli = ${pctFr(retenu)}. `
      + `${libelleBase} ${pctFr(b)} + ${pointsFr(gain).replace("+", "")} gagnés dans l'appli ${depuis}`
      + `${brut > 1 ? " — plafonné à 100 %" : ""} = ${pctFr(retenu)}.`) };
}

function facturesAvecBase({ base, factures, devis, montant, date, libelleBase, survolBase, champ }) {
  const b = num(base[champ]);
  const nom = champ === "pct_facture" ? "% facturé" : "% acompte";
  if (b == null) return inconnue(CODE_MOTIF.BASE_INCOMPLETE, `${nom} de base absent`, `${libelleBase} : ${nom} non saisi.`);
  const dateBase = jour(base.date_base);
  if (date <= dateBase) return connue(b, `${libelleBase} : ${nom} ${pctFr(b)}.`);
  const { acomptes, situations, avoirs } = facturesDuDevis(factures, devis.id, { au: date, apres: dateBase });
  const docs = champ === "pct_facture" ? [...situations, ...avoirs] : acomptes;
  const ajout = docs.reduce((s, f) => s + htDocument(f), 0);
  return connue(b + ajout / montant, `${survolBase} + ${pointsFr(ajout / montant).replace("+", "")} facturés dans ProGBat après le ${dateCourte(dateBase)} = ${pctFr(b + ajout / montant)}. `
    + `${libelleBase} : ${nom} ${pctFr(b)}`
    + (docs.length ? ` + ${docs.length} document${docs.length > 1 ? "s" : ""} ProGBat émis après le ${dateFr(dateBase)} sur ce devis (${eur(ajout)} HT ÷ ${eur(montant)})` : ` ; aucun document ProGBat émis après le ${dateFr(dateBase)} sur ce devis`)
    + ` = ${pctFr(b + ajout / montant)}.`);
}

// ── Recalcul des colonnes calculées d'une ligne (tâche 3c) ─────────────────
// Dépendances des colonnes F, H, I, N, P, Q (les SEULES formules du module,
// fichier projet) : une case forcée ou saisie à la main entraîne le recalcul
// des colonnes qui en dépendent, avec ces mêmes formules — rien de nouveau.
export const DEPENDANCES_COLONNES = Object.freeze({
  F: ["C", "E"], H: ["E", "D"], I: ["C", "H"], N: ["K", "L"], P: ["E", "O"], Q: ["C", "P"],
});
const FORMULES_LIGNE = {
  F: [(x, y) => x * y, "C × E"], H: [(x, y) => x - y, "E − D"], I: [(x, y) => x * y, "C × H"],
  N: [(x, y) => (y > 0 ? x / y : null), "K ÷ L"], P: [(x, y) => x - y, "E − O"], Q: [(x, y) => x * y, "C × P"],
};
/**
 * Recalcule, dans l'ordre F, H, I, N, P, Q, les colonnes calculées qui
 * dépendent (directement ou non) d'une colonne de `changees`, sauf celles de
 * `fixes` (forcées ou saisies : leur valeur est gardée). Rend de nouvelles
 * cellules ; les autres cases sont reprises telles quelles.
 */
export function recalculerColonnesLigne(cellules, changees = [], fixes = []) {
  const c = { ...cellules };
  const touchees = new Set(changees);
  const gardees = new Set(fixes);
  ["F", "H", "I", "N", "P", "Q"].forEach((col) => {
    const [a, b] = DEPENDANCES_COLONNES[col];
    if (gardees.has(col)) { touchees.add(col); return; }
    if (!touchees.has(a) && !touchees.has(b)) return;
    const [f, texte] = FORMULES_LIGNE[col];
    c[col] = deriver(c[a], c[b], f, texte);
    if (col === "P" && estConnue(c.P) && c.P.valeur < 0) c.P = { ...c.P, source: `${c.P.source} Négatif : facturé d'avance.` };
    touchees.add(col);
  });
  return c;
}

// ── Sous-totaux ─────────────────────────────────────────────────────────────
function somme(lignes, col) {
  const prises = lignes.filter((l) => l.cellules[col].etat !== ETAT_VALEUR.NON_APPLICABLE);
  const ok = prises.filter((l) => estConnue(l.cellules[col]));
  const manquantes = prises.filter((l) => !estConnue(l.cellules[col]));
  if (prises.length === 0) return nonApplicable(CODE_MOTIF.DEPEND_DE, "rien à additionner");
  if (ok.length === 0) return inconnue(CODE_MOTIF.DEPEND_DE, "aucune ligne connue", `Aucune ligne connue dans la colonne ${col}.`);
  const v = ok.reduce((s, l) => s + l.cellules[col].valeur, 0);
  if (manquantes.length === 0) return connue(v, `Somme de ${ok.length} ligne${ok.length > 1 ? "s" : ""}.`);
  return { valeur: v, etat: ETAT_VALEUR.PARTIELLE, code: CODE_MOTIF.DEPEND_DE,
    motif: `somme partielle : ${manquantes.length} ligne${manquantes.length > 1 ? "s" : ""} inconnue${manquantes.length > 1 ? "s" : ""}`,
    source: `Somme des ${ok.length} lignes connues ; non comptées : ${manquantes.map((l) => `${l.libelle} (${l.cellules[col].motif})`).join(", ")}.`,
    lignesManquantes: manquantes.map((l) => l.cle) };
}

// G = F ÷ C et J = I ÷ C sur les sous-totaux. Si une somme est partielle, le
// rapport est fait sur les seules lignes où numérateur ET montant sont connus.
function rapport(lignes, num_, sNum, sC) {
  if (estConnue(sNum) && estConnue(sC)) {
    return sC.valeur > 0 ? connue(sNum.valeur / sC.valeur, `${num_} ÷ C = ${eur(sNum.valeur)} ÷ ${eur(sC.valeur)}.`)
      : inconnue(CODE_MOTIF.DEPEND_DE, "montant total nul", "Montant total nul : rapport incalculable.");
  }
  const ok = lignes.filter((l) => estConnue(l.cellules[num_]) && estConnue(l.cellules.C));
  const n = ok.reduce((s, l) => s + l.cellules[num_].valeur, 0);
  const c = ok.reduce((s, l) => s + l.cellules.C.valeur, 0);
  if (!(c > 0)) return inconnue(CODE_MOTIF.DEPEND_DE, "aucune ligne connue", `Aucune ligne où ${num_} et C sont connus.`);
  return { valeur: n / c, etat: ETAT_VALEUR.PARTIELLE, code: CODE_MOTIF.DEPEND_DE, motif: "rapport partiel",
    source: `${num_} ÷ C sur les ${ok.length} lignes où les deux sont connus (${eur(n)} ÷ ${eur(c)}) ; les autres lignes sont exclues.` };
}

/** Sous-total d'un ensemble de lignes (bloc, TOTAL général). */
export function sousTotal(lignes) {
  const cellules = {};
  CLES_COLONNES.forEach((col) => { cellules[col] = nonApplicable(CODE_MOTIF.DEPEND_DE, "pas de sous-total pour cette colonne"); });
  COLONNES_SOMMEES.forEach((col) => { cellules[col] = somme(lignes, col); });
  cellules.G = rapport(lignes, "F", cellules.F, cellules.C);
  cellules.J = rapport(lignes, "I", cellules.I, cellules.C);
  return { nbLignes: lignes.length, cellules };
}

// ── Lignes ──────────────────────────────────────────────────────────────────
const ordreTexte = (a, b) => String(a ?? "").localeCompare(String(b ?? ""), "fr", { numeric: true });
const ordreNum = (a, b) => (num(a) ?? Number.MAX_SAFE_INTEGER) - (num(b) ?? Number.MAX_SAFE_INTEGER);

function construireLignesChantier(ch, ctx) {
  const { date, devisParChantier, financeParChantier, journalParChantier, factures, situationPrecedente, bases, baseRequise, alertes } = ctx;
  const inputs = financeParChantier?.[ch.id] || null;
  const journal = journalParChantier?.[ch.id] || [];
  const etat = etatChantierALaDate({ inputs, journal, date });
  const sesDevis = [...(devisParChantier.get(String(ch.id)) || [])].sort((a, b) =>
    (a.avenant === true) - (b.avenant === true) || ordreTexte(a.code, b.code) || ordreTexte(a.id, b.id));
  const entrees = sesDevis.length ? sesDevis.map((d) => ({ devis: d })) : [{ devis: null }];
  const lignePorteuse = entrees.find((e) => e.devis && e.devis.avenant !== true) || entrees[0];
  const precedentes = new Map((situationPrecedente?.lignes || []).map((l) => [String(l.cle), l]));
  const datePrec = jour(situationPrecedente?.date);

  return entrees.map((e) => {
    const d = e.devis;
    const cle = d ? cleLigneDevis(d.id) : cleLigneChantier(ch.id);
    const avenant = d?.avenant === true;
    const c = {};
    // A — devis
    // Tâche 1b (décision de François du 12/12/2026) : « #n° d'affaire ProGBat »
    // comme l'intervenante quand le devis porte une affaire, code du devis au
    // survol ; sinon le code du devis.
    const survolDevis = d ? [d.motifNature, d.motifRattachement].map(str).filter(Boolean).join(" ") : "";
    c.A = !d ? inconnue(CODE_MOTIF.DEVIS_INCONNU, "devis inconnu", "Devis inconnu : pas de devis ProGBat lié à ce chantier.")
      : str(d.affaire) ? connue(`#${str(d.affaire)}`, `Affaire ProGBat #${str(d.affaire)} — devis ${str(d.code) || `n°${d.id}`}${avenant ? " (avenant)" : " (principal)"}.${survolDevis ? ` ${survolDevis}` : ""}`)
        : str(d.code) ? connue(str(d.code), `Devis ProGBat ${str(d.code)}${avenant ? " (avenant)" : ""} — pas d'affaire ProGBat.${survolDevis ? ` ${survolDevis}` : ""}`)
          : inconnue(CODE_MOTIF.CODE_DEVIS_ABSENT, "code du devis absent", `Devis ProGBat n°${d.id} : code absent.`);
    // B — nom
    const libelle = avenant ? `AVENANT – ${str(d.libelle) || str(d.code) || "(sans libellé)"}` : str(ch.nom) || String(ch.id);
    c.B = connue(libelle, avenant ? `Avenant du chantier ${str(ch.nom)} : libellé du devis ProGBat.` : "Nom du chantier dans l'application.");
    // Tâche 3c : chantier en litige (note sous la première ligne du chantier,
    // gardée dans le motif de B pour être figée et relue) ; chantier terminé
    // dans la période (encore dans cette situation, la source le dit).
    if (ch.litige === true && str(ch.noteLitige) && e === entrees[0]) c.B = { ...c.B, motif: str(ch.noteLitige), source: `${c.B.source} ${str(ch.noteLitige)}.` };
    if (jour(ch.termineLe)) c.B = { ...c.B, source: `${c.B.source} Chantier passé « terminé » le ${dateFr(ch.termineLe)} : encore dans la situation de cette période.` };
    // C — montant HT du devis
    const montant = d ? num(d.montant_ht) : null;
    c.C = !d ? inconnue(CODE_MOTIF.DEVIS_INCONNU, "pas de devis lié", "Montant inconnu : pas de devis ProGBat lié.")
      : montant != null && montant !== 0 ? connue(montant, `Montant HT du devis ProGBat ${str(d.code) || d.id} : ${eur(montant)}.`)
        : inconnue(CODE_MOTIF.MONTANT_DEVIS_ABSENT, "montant du devis absent", "Le devis ProGBat n'a pas de montant HT.");
    // D — situation précédente validée, reprise telle quelle
    const prec = precedentes.get(cle);
    c.D = !situationPrecedente ? inconnue(CODE_MOTIF.PAS_DE_SITUATION_PRECEDENTE, "pas de situation précédente validée")
      : prec && num(prec.avancement) != null ? connue(num(prec.avancement), `Repris de la situation validée du ${dateFr(datePrec)} : ${pctFr(num(prec.avancement))}.`)
        : inconnue(CODE_MOTIF.ABSENTE_SITUATION_PRECEDENTE, `absente de la situation du ${dateCourte(datePrec)}`,
          `Ligne absente (ou sans avancement) dans la situation validée du ${dateFr(datePrec)}.`);
    // Base recalée éventuelle
    const base = (d && bases.get(cle)) || bases.get(cleLigneChantier(ch.id)) || null;
    const exigeBase = baseRequise.has(cle) || baseRequise.has(String(ch.id)) || (d && baseRequise.has(String(d.id)));
    // Libellé de la base sans date en double (« base intervenante 30/11/26 »
    // enregistré en base → « base intervenante 30/11/2026 »).
    const nomBase = base ? str(base.libelle).replace(/\s*\d{1,2}\/\d{1,2}\/\d{2}(\d{2})?\s*$/, "") || "Base intervenante" : null;
    const libelleBase = base ? `${nomBase} ${dateFr(base.date_base)}` : null;
    const survolBase = base ? `${nomBase.charAt(0).toLowerCase()}${nomBase.slice(1)} ${dateCourte(base.date_base)}` : null;
    let pointsBase = null;
    // E — avancement à la date (un avenant prend l'avancement de son chantier)
    if (exigeBase && !base) {
      c.E = inconnue(CODE_MOTIF.BASE_A_REPRENDRE, MOTIF_BASE_A_REPRENDRE, "Ce chantier part des chiffres de l'intervenante : sa base n'est pas encore reprise.");
    } else if (base) {
      const r = avancementAvecBase({ base, inputs, journal, date, avApp: etat.avancement, libelleBase, survolBase, cle, alertes });
      c.E = r.cellule;
      pointsBase = { pointsGagnes: r.pointsGagnes, ...(r.pointsEnBaisse != null ? { pointsEnBaisse: r.pointsEnBaisse } : {}) };
    } else {
      c.E = avenant && estConnue(etat.avancement)
        ? { ...etat.avancement, source: `Avenant : avancement de son chantier ${str(ch.nom)}. ${etat.avancement.source}` }
        : etat.avancement;
    }
    c.F = deriver(c.C, c.E, (x, y) => x * y, "C × E");
    c.G = nonApplicable(CODE_MOTIF.SOUS_TOTAUX_SEULEMENT, "sous-totaux seulement");
    c.H = deriver(c.E, c.D, (x, y) => x - y, "E − D");
    c.I = deriver(c.C, c.H, (x, y) => x * y, "C × H");
    c.J = nonApplicable(CODE_MOTIF.SOUS_TOTAUX_SEULEMENT, "sous-totaux seulement");
    // K, L, M, N — portées par une seule ligne du chantier (pas de double compte)
    if (e === lignePorteuse) {
      c.K = etat.heuresReelles; c.L = etat.heuresPrevues; c.M = etat.heuresDevis;
      c.N = deriver(c.K, c.L, (x, y) => (y > 0 ? x / y : null), "K ÷ L");
    } else {
      const porteur = lignePorteuse.devis ? (str(lignePorteuse.devis.code) || lignePorteuse.devis.id) : "du chantier";
      const na = nonApplicable(CODE_MOTIF.HEURES_SUR_LIGNE_PRINCIPALE, "pas de détail",
        `Heures du chantier portées par la ligne du devis ${porteur}.`);
      c.K = na; c.L = na; c.M = na; c.N = na;
    }
    // O, R — factures ProGBat du devis
    if (!estConnue(c.C)) {
      c.O = { ...c.C, source: `% facturé incalculable : ${c.C.motif}.` };
      c.R = { ...c.C, source: `% acompte incalculable : ${c.C.motif}.` };
    } else if (exigeBase && !base) {
      c.O = inconnue(CODE_MOTIF.BASE_A_REPRENDRE, MOTIF_BASE_A_REPRENDRE);
      c.R = inconnue(CODE_MOTIF.BASE_A_REPRENDRE, MOTIF_BASE_A_REPRENDRE);
    } else if (base) {
      c.O = facturesAvecBase({ base, factures, devis: d, montant, date, libelleBase, survolBase, champ: "pct_facture" });
      c.R = facturesAvecBase({ base, factures, devis: d, montant, date, libelleBase, survolBase, champ: "pct_acompte" });
    } else {
      const o = pctFacture(factures, d, montant, date);
      c.O = connue(o.facture / montant, o.source);
      const r = pctAcompte(factures, d, montant, date);
      c.R = connue(r.total / montant, r.source);
    }
    c.P = deriver(c.E, c.O, (x, y) => x - y, "E − O");
    if (estConnue(c.P) && c.P.valeur < 0) c.P = { ...c.P, source: `${c.P.source} Négatif : facturé d'avance.` };
    c.Q = deriver(c.C, c.P, (x, y) => x * y, "C × P");

    return {
      cle, chantierId: ch.id, chantierNom: str(ch.nom) || String(ch.id), operationId: ch.operation_id ?? null,
      devisId: d ? d.id : null, avenant, litige: ch.litige === true,
      ...(ch.litige === true && str(ch.noteLitige) && e === entrees[0] ? { noteLitige: str(ch.noteLitige) } : {}),
      // Tâche 5c : points gagnés (fraction) pour le survol et la Remarque de l'export.
      libelle, base: base ? { date: jour(base.date_base), libelle: libelleBase, ...(pointsBase || { pointsGagnes: null }) } : null, baseRequise: !!exigeBase,
      cellules: c,
    };
  });
}

function grouper(chantiers, operations, ctx) {
  const opsParId = new Map((operations || []).map((o) => [String(o.id), o]));
  const groupes = new Map();
  [...chantiers].sort((a, b) => ordreNum(a.ordre, b.ordre) || ordreTexte(a.nom, b.nom)).forEach((ch) => {
    const op = ch.operation_id != null ? opsParId.get(String(ch.operation_id)) : null;
    const id = op ? `operation:${op.id}` : `chantier:${ch.id}`;
    if (!groupes.has(id)) {
      groupes.set(id, { id, operationId: op ? op.id : null, nom: op ? str(op.nom) || String(op.id) : str(ch.nom) || String(ch.id),
        ordre: op ? op.ordre : ch.ordre, lignes: [] });
    }
    groupes.get(id).lignes.push(...construireLignesChantier(ch, ctx));
  });
  return [...groupes.values()]
    .sort((a, b) => ordreNum(a.ordre, b.ordre) || ordreTexte(a.nom, b.nom))
    .map(({ ordre, ...g }) => ({ ...g, sousTotal: sousTotal(g.lignes) }));
}

/**
 * LE calcul d'une situation.
 *
 * @param {string} dateSituation        "AAAA-MM-JJ" (le 15 ou le dernier jour du mois), fin de journée
 * @param {Array}  operations           { id, nom, ordre }
 * @param {Array}  chantiers            chantiers à faire figurer : { id, nom, operation_id, ordre, litige?,
 *                                      noteLitige?, termineLe? }
 *                                      (litige: true → bloc litiges, hors total à provisionner ; noteLitige :
 *                                      « En litige depuis le … : motif », sous la ligne ; termineLe :
 *                                      chantier terminé dans la période, dit au survol de B — tâche 3c)
 * @param {Array}  devis                devis ProGBat liés : { id (progbat_quote_id), chantier_id, code,
 *                                      libelle, montant_ht, avenant (true = avenant),
 *                                      affaire? (n° d'affaire ProGBat → A = « #n »),
 *                                      motifNature?, motifRattachement? (textes du survol de A) }
 * @param {Object} financeParChantier   chantier_id → entrées du relevé (computeChantierFinance : phasage,
 *                                      pointages, …) — chargerDonneesFinance().inputsPour(phasage)
 * @param {Object} journalParChantier   chantier_id → lignes avancement_journal
 * @param {Array}  facturesProgbat      lignes chantier_factures_client source « progbat »
 *                                      (progbat_quote_id, progbat_type, progbat_achievement,
 *                                      progbat_net_total, progbat_situation_number, date_facture, …)
 * @param {Object} situationPrecedente  dernière situation VALIDÉE : { date, lignes: [{ cle, avancement }] } | null
 * @param {Array}  basesRecalees        [{ cle (clé de ligne) | devis_id | chantier_id, date_base,
 *                                      avancement, pct_facture, pct_acompte, libelle? }] (fractions)
 * @param {Array}  baseRequise          clés de ligne, ids de devis ou ids de chantier qui DOIVENT
 *                                      partir d'une base (sans base → « base intervenante à reprendre »)
 */
export function calculerSituationAvancement({
  dateSituation, operations = [], chantiers = [], devis = [],
  financeParChantier = {}, journalParChantier = {}, facturesProgbat = [],
  situationPrecedente = null, basesRecalees = [], baseRequise = [],
} = {}) {
  const date = jour(dateSituation);
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("calculerSituationAvancement : dateSituation AAAA-MM-JJ obligatoire");
  const devisParChantier = new Map();
  (devis || []).forEach((d) => {
    if (d?.id == null || d.chantier_id == null) return;
    const k = String(d.chantier_id);
    if (!devisParChantier.has(k)) devisParChantier.set(k, []);
    devisParChantier.get(k).push(d);
  });
  const bases = new Map();
  (basesRecalees || []).forEach((b) => {
    if (!b?.date_base) return;
    const cle = b.cle != null ? String(b.cle) : b.devis_id != null ? cleLigneDevis(b.devis_id) : b.chantier_id != null ? cleLigneChantier(b.chantier_id) : null;
    if (cle) bases.set(cle, b);
  });
  const alertes = [];
  const ctx = {
    date, devisParChantier, financeParChantier, journalParChantier, factures: facturesProgbat || [],
    situationPrecedente, bases, baseRequise: new Set((baseRequise || []).map(String)), alertes,
  };
  const enCours = (chantiers || []).filter((c) => c && c.litige !== true);
  const enLitige = (chantiers || []).filter((c) => c && c.litige === true);
  const groupes = grouper(enCours, operations, ctx);
  const groupesLitiges = grouper(enLitige, operations, ctx);
  const toutes = groupes.flatMap((g) => g.lignes);
  const total = sousTotal(toutes);

  // Factures ProGBat des chantiers du tableau qui ne tombent sur aucune ligne.
  const idsChantiers = new Set((chantiers || []).map((c) => String(c?.id)));
  const idsDevis = new Set((devis || []).map((d) => String(d?.id)));
  const { factures_actives } = composerFacturesProgbat((facturesProgbat || []).filter((f) => idsChantiers.has(String(f?.chantier_id))), []);
  factures_actives.forEach(({ facture: f }) => {
    const d = dateFacture(f);
    if (d == null || d > date) return;
    if (f.progbat_quote_id == null) {
      alertes.push({ code: "facture_sans_devis", chantierId: f.chantier_id, message: `Document ProGBat ${str(f.numero) || str(f.progbat_bill_code) || f.progbat_bill_id} du ${dateFr(d)} sans devis : non compté dans les % facturés.` });
    } else if (!idsDevis.has(String(f.progbat_quote_id))) {
      alertes.push({ code: "facture_devis_hors_tableau", chantierId: f.chantier_id, message: `Document ProGBat ${str(f.numero) || str(f.progbat_bill_code) || f.progbat_bill_id} du ${dateFr(d)} sur un devis absent du tableau (n°${f.progbat_quote_id}).` });
    }
  });

  return {
    date,
    datePrecedente: jour(situationPrecedente?.date),
    colonnes: colonnesSituation(date, jour(situationPrecedente?.date)),
    groupes,
    total,
    totalAProvisionner: total.cellules.Q,
    litiges: { groupes: groupesLitiges, total: sousTotal(groupesLitiges.flatMap((g) => g.lignes)) },
    alertes,
  };
}
