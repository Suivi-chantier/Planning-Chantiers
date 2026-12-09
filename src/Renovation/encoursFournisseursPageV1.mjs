// ─────────────────────────────────────────────────────────────────────────────
// encoursFournisseursPageV1 — calcul de la page « Encours fournisseurs »
// (PageEncoursFournisseurs.jsx, vue « Par échéance de paiement »), DÉPLACÉ À
// L'IDENTIQUE de la page pour être partagé avec le bloc du jour
// « Administratif fournisseurs » (projet docs/projets/organisation-par-jour.md,
// tâche 9). Même chiffre = même service : la page et le bloc appellent ces
// fonctions, aucun calcul réécrit.
//
// ATTENTION — ce n'est PAS encoursFournisseursV1.mjs (mail du vendredi et
// notification F2). Les deux calculs existaient déjà séparément et diffèrent
// (échéance « 30 j fin de mois », date d'échéance saisie sur la facture, BL
// rapprochés, limite à 6 mois). Ils ne sont PAS harmonisés ici : décision à
// prendre par Loris (voir le compte rendu de la tâche 9).
//
// Règles (celles de la page, inchangées) :
//  - factures (facture fournisseur mensuelle) non archivées — « à payer » ;
//  - commandes NON rattachées à une facture (facture_id vide), hors anciennes
//    saisies (source « migration ») et hors commandes déjà liées à un BL d'une
//    facture (facture_bl.commande_id) ;
//  - « payé » = commande réglée comptant (statut_facturation = « facture ») ;
//  - regroupement par mois d'échéance de paiement selon le mode du fournisseur ;
//  - « à payer » d'un fournisseur pour un mois = le facturé s'il existe, sinon
//    le saisi ;
//  - (décision de François du 05/12/2026) « à payer » antérieur au suivi
//    bancaire : voir suiviBancaireEncours / repartirEncoursSuivi en fin de
//    fichier. Seul le regroupement « compté / non compté » s'ajoute ; aucun
//    montant par document ou par mois n'est recalculé ;
//  - (tâche 11 du projet banque-et-factures) facture de chantier payée par la
//    banque (débits liés, page Banque) : la part HT réglée sort du « à payer »
//    (« Payé par la banque »), le reste dû y reste ; statut et texte calculés
//    par facturesPayees.mjs, le même module que Rapprochement factures et la
//    page Banque. Banque non lue (paramètre absent) : rien n'est retiré.
//
// Module PUR : aucun accès Supabase, aucune horloge (la date du jour arrive en
// paramètre), aucun effet de bord. Façade front : encoursFournisseursPageV1.js.
// Vérifié par scripts/verif-bloc-administratif-fournisseurs.mjs.
// ─────────────────────────────────────────────────────────────────────────────

import { compteCommeAchat } from "./documentAchatScanne.mjs";
import { indexBanque, reglementBancaireEncours } from "./facturesPayees.mjs";
import { lireDebutSuivi, dateSuiviLisible } from "./classementMouvements.mjs";

const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « 2026-11 » → « novembre 2026 » ; sans date → « Sans date ». */
export const moisLabel = (ym) => {
  if (!ym || ym.length < 7) return "Sans date";
  const [y, m] = ym.split("-");
  return `${MOIS_FR[parseInt(m, 10) - 1] || m} ${y}`;
};

/** Montant au format de la page : « 12 450,00 » (suivi de « € » à l'affichage). */
export const eur = (n) => (Number(n) || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const normNom = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

/** Sous-titre de la page (vue « Par échéance de paiement »). */
export const EXPLICATION_ENCOURS = "Montants regroupés par mois d'échéance de paiement (selon le mode de chaque fournisseur)";

/** Explication des paiements bancaires dans l'encours (tâche 11 banque-et-factures). */
export const EXPLICATION_BANQUE_ENCOURS = "Factures de chantier payées par la banque (débits liés sur la page Banque) : la part payée sort du « à payer » ; "
  + "une facture payée en partie y reste pour son reste dû (part HT) ; une facture sans TTC enregistré y reste en entier.";

/**
 * Mention quand les paiements bancaires ne sont pas pris en compte (banque
 * non lisible pour ce lecteur, ou pas de compte connecté) ; null sinon.
 * Une impossibilité reste visible : sans elle, une facture payée par la banque
 * paraîtrait « à payer » sans explication.
 */
export function noteBanqueEncours(banque) {
  if (banque && banque.lisible) return null;
  return "Paiements bancaires non pris en compte (banque réservée aux administrateurs, ou non connectée) : les factures déjà payées par la banque restent comptées « à payer ».";
}

// Date d'échéance de paiement selon le mode du fournisseur.
//  comptant / inconnu -> le jour même (mois du document)
//  30j                 -> date + 30 jours
//  echeance (30j FDM)  -> date + 31 jours, PUIS fin de ce mois-là
//     (ex. facture du 01/07 -> +31 j = 01/08 -> fin de mois = 31/08, payable en août)
// Renvoie "AAAA-MM-JJ" (heure locale, pas de décalage de fuseau).
export function echeanceISO(docISO, mode) {
  if (!docISO) return docISO || "";
  const d = new Date(docISO + "T00:00:00");
  if (isNaN(d.getTime())) return docISO;
  if (mode === "30j") { d.setDate(d.getDate() + 30); }
  else if (mode === "echeance") {
    d.setDate(d.getDate() + 31);
    const fdm = new Date(d.getFullYear(), d.getMonth() + 1, 0); // dernier jour du mois atteint
    return fdm.toLocaleDateString("sv-SE");
  } else { return docISO; }
  return d.toLocaleDateString("sv-SE");
}

/**
 * Éléments de l'encours (un par commande ou facture retenue), tels que la page
 * les construisait à la lecture.
 * @param {{ fournisseurs?: Array, commandes?: Array, factures?: Array, facturesBl?: Array,
 *           banque?: { lisible: boolean, liens: Array, mouvements: Array, comptes: Array } }} p
 *   lectures de encoursFournisseursDonnees.js (déjà ramenées à des tableaux) ;
 *   `banque` : liens bancaires (tâche 11), absent ou non lisible = ignoré.
 * @returns {Array<{ kind: "cmd"|"fact", mois: string, fournisseur: string, montant: number, paye: boolean,
 *                   regleBanque?: number, doc: object }>}
 */
export function itemsEncoursFournisseurs({ fournisseurs = [], commandes = [], factures = [], facturesBl = [], banque = null } = {}) {
  const idxBanque = banque && banque.lisible ? indexBanque(banque) : null;
  // BL rapprochés par facture
  const blByFacture = {};
  (facturesBl || []).forEach(b => { (blByFacture[b.facture_id] = blByFacture[b.facture_id] || []).push(b); });
  const linkedIds = new Set((facturesBl || []).filter(b => b.commande_id).map(b => b.commande_id));
  // mode de paiement par fournisseur (par id et par nom normalisé)
  const modeById = {}, modeByNom = {};
  (fournisseurs || []).forEach(f => { modeById[f.id] = f.mode_paiement || ""; if (f.nom) modeByNom[normNom(f.nom)] = f.mode_paiement || ""; });
  const modeOf = (id, nom) => modeById[id] || modeByNom[normNom(nom)] || "";

  const arr = [];
  (commandes || []).forEach(c => {
    if (c.source === "migration" || linkedIds.has(c.id)) return; // anciennes saisies (avant la refonte) : non comptées
    if (!compteCommeAchat(c)) return; // accusé de réception : pas une dette, le BL ou la facture la portera
    const montant = c.montant_ht != null ? Number(c.montant_ht)
      : (c.lignes || []).reduce((s, l) => s + (Number(l.prix_total) || 0), 0);
    if (!montant) return;
    const docISO = c.date_doc || (c.created_at || "").slice(0, 10);
    const paye = c.statut_facturation === "facture";
    // payé (comptant) -> le mois du document ; sinon -> mois d'échéance selon le mode
    const dueISO = paye ? docISO : echeanceISO(docISO, modeOf(c.fournisseur_id, c.fournisseur_nom));
    arr.push({
      kind: "cmd", mois: (dueISO || "").slice(0, 7), fournisseur: c.fournisseur_nom || "Sans fournisseur", montant, paye,
      doc: { kind: "cmd", type: c.doc_type, numero: c.doc_numero, date: docISO, montant, paye },
    });
  });
  (factures || []).forEach(f => {
    const montant = Number(f.montant_ht) || 0;
    if (!montant) return;
    const docISO = f.date_facture || (f.created_at || "").slice(0, 10);
    const dueISO = f.date_echeance || echeanceISO(docISO, modeOf(f.fournisseur_id, f.fournisseur_nom));
    // Paiement par la banque (factures de chantier seulement : les frais
    // généraux ne sont jamais lus ici).
    const rb = reglementBancaireEncours(f, idxBanque);
    arr.push({
      kind: "fact", mois: (dueISO || "").slice(0, 7), fournisseur: f.fournisseur_nom || "Sans fournisseur", montant, paye: false,
      regleBanque: rb.regleHt,
      doc: { kind: "fact", numero: f.numero, date: docISO, montant, bls: blByFacture[f.id] || [],
        paiementBanque: rb.mention ? { statut: rb.statut, texte: rb.mention, regleHt: rb.regleHt, resteHt: rb.resteHt } : null },
    });
  });
  return arr;
}

/**
 * « À payer » d'un fournisseur pour un mois : la facture si on en a une
 * (moins la part déjà payée par la banque, tâche 11), sinon le saisi.
 */
export const aPayerOf = (pf) => (pf.facture > 0 ? Math.max(0, pf.facture - (pf.payeBanque || 0)) : pf.saisi);

/** Part payée par la banque retenue pour un fournisseur d'un mois (0 sans facture). */
export const payeBanqueOf = (pf) => (pf.facture > 0 ? Math.min(pf.facture, pf.payeBanque || 0) : 0);

/**
 * Agrégation mois -> fournisseur : saisi (nos commandes), facturé (factures
 * reçues), payé (comptant déjà réglé), payé par la banque (factures liées à
 * des débits, tâche 11). Mois triés du plus récent au plus ancien.
 * total = à payer + payé comptant + payé par la banque.
 * @returns {{ moisMap: Map<string, { mois, parFourn: Map, aPayer, paye, payeBanque, total }>, moisList: Array }}
 */
export function regrouperEncoursParMois(items) {
  const moisMap = new Map();
  for (const it of (items || [])) {
    const m = it.mois || "____";
    if (!moisMap.has(m)) moisMap.set(m, { mois: m, parFourn: new Map() });
    const g = moisMap.get(m);
    if (!g.parFourn.has(it.fournisseur)) g.parFourn.set(it.fournisseur, { nom: it.fournisseur, saisi: 0, facture: 0, paye: 0, payeBanque: 0, docs: [] });
    const pf = g.parFourn.get(it.fournisseur);
    if (it.kind === "fact") { pf.facture += it.montant; pf.payeBanque += Number(it.regleBanque) || 0; }
    else if (it.paye) pf.paye += it.montant;
    else pf.saisi += it.montant;
    if (it.doc) pf.docs.push(it.doc);
  }
  for (const g of moisMap.values()) {
    const list = [...g.parFourn.values()];
    g.aPayer = list.reduce((s, pf) => s + aPayerOf(pf), 0);
    g.paye = list.reduce((s, pf) => s + pf.paye, 0);
    // Part réellement retirée du « à payer » (plafonnée au facturé du fournisseur).
    g.payeBanque = list.reduce((s, pf) => s + payeBanqueOf(pf), 0);
    g.total = g.aPayer + g.paye + g.payeBanque;
  }
  const moisList = [...moisMap.values()].sort((a, b) => b.mois.localeCompare(a.mois));
  return { moisMap, moisList };
}

/** Fournisseurs d'un mois, du plus gros « à payer » au plus petit (ordre de la page). */
export const fournisseursTriesDuMois = (g) => [...(g?.parFourn?.values() || [])].sort((a, b) => aPayerOf(b) - aPayerOf(a));

/** Mois calendaire en cours « AAAA-MM » de la date donnée (heure locale), comme les cartes de la page. */
export const cleMoisCourant = (date) => date.toLocaleDateString("sv-SE").slice(0, 7);

/**
 * Cartes « ce mois » de la page : uniquement l'échéance / le paiement du mois
 * calendaire en cours.
 */
export function chiffresMoisCourant(moisMap, moisCourantKey) {
  return {
    cle: moisCourantKey,
    libelle: moisLabel(moisCourantKey),
    aPayer: moisMap.get(moisCourantKey)?.aPayer || 0,
    paye: moisMap.get(moisCourantKey)?.paye || 0,
    payeBanque: moisMap.get(moisCourantKey)?.payeBanque || 0,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Échéances antérieures au suivi bancaire (décision de François du 05/12/2026 :
// « renomme-la et cache les restes à payer qui ne seront jamais vérifiés et
// passés »).
//
// Le suivi bancaire commence à la date de planning_config
// banque_debut_suivi_justificatifs (lue par encoursFournisseursLecture.mjs,
// comme la page Banque ; jamais codée ici). Un « à payer » d'un fournisseur
// pour un mois d'échéance est « antérieur au suivi bancaire, non vérifiable »
// quand ce mois est entièrement avant la date de début ET qu'aucun paiement
// bancaire n'est lié à ses factures. Il n'est PAS compté dans l'encours
// affiché, mais reste visible (montant dans une case grise, consultable en un
// clic) : rien n'est caché en silence.
//  - sans date d'échéance : jamais antérieur (inconnu ≠ antérieur) ;
//  - échéance dans le mois de début ou après : comptée, même en retard ;
//  - date de début absente ou illisible : rien n'est séparé, et c'est dit.
// Même règle, même texte pour la page, le PDF, le bloc du jour et le mail du
// vendredi : ils appellent tous ces fonctions.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Date de début du suivi bancaire, prête pour l'encours.
 * @param debutSuivi `{ valeur, erreur }` de lireDonneesEncoursFournisseurs
 *   (valeur brute de planning_config), ou la valeur brute elle-même.
 * @returns {{ date: string|null, mois: string|null, dateLisible: string|null, erreur: string|null }}
 */
export function suiviBancaireEncours(debutSuivi) {
  const lu = debutSuivi && typeof debutSuivi === "object" && ("valeur" in debutSuivi || "erreur" in debutSuivi)
    ? debutSuivi : { valeur: debutSuivi, erreur: null };
  if (lu.erreur) return { date: null, mois: null, dateLisible: null, erreur: `date de début du suivi bancaire illisible (${lu.erreur})` };
  const d = lireDebutSuivi(lu.valeur ?? null);
  if (d.erreur || !d.date) return { date: null, mois: null, dateLisible: null, erreur: d.erreur || "date de début du suivi bancaire absente" };
  return { date: d.date, mois: d.date.slice(0, 7), dateLisible: dateSuiviLisible(d.date), erreur: null };
}

/**
 * Le « à payer » de ce fournisseur pour ce mois d'échéance est-il antérieur au
 * suivi bancaire (non compté) ? Mois entièrement avant le mois de début, et
 * aucun paiement bancaire lié (ni part payée, ni mention bancaire sur une de
 * ses factures). Sans date ou suivi illisible : non.
 */
export function estAnterieurAuSuivi(mois, pf, suivi) {
  if (!suivi || !suivi.mois || !/^\d{4}-\d{2}$/.test(String(mois || ""))) return false;
  if (mois >= suivi.mois) return false;
  if ((Number(pf?.payeBanque) || 0) > 0) return false;
  if ((pf?.docs || []).some((d) => d && d.kind === "fact" && d.paiementBanque)) return false;
  return true;
}

/** « Avant le 01/12/2026 — paiement non vérifié » (libellé de la case, de la pastille et de la colonne). */
export const libelleAnterieurSuivi = (suivi) => `Avant le ${suivi?.dateLisible || "début du suivi bancaire"} — paiement non vérifié`;

/** Mention d'un montant antérieur affiché (gris) dans une liste. */
export const MENTION_ANTERIEUR_SUIVI = "antérieur au suivi bancaire — non vérifié";

/**
 * Explication de l'encours total quand des montants sont séparés :
 * « hors 18 084,26 € d'échéances antérieures au suivi bancaire du 01/12/2026, non vérifiables ».
 * null s'il n'y a rien de séparé.
 */
export function explicationHorsAnterieurs(montant, suivi) {
  if (!(Number(montant) > 0) || !suivi?.dateLisible) return null;
  return `hors ${eur(montant)} € d'échéances antérieures au suivi bancaire du ${suivi.dateLisible}, non vérifiables`;
}

/** Mention quand la date de début est illisible (rien n'est séparé) ; null sinon. */
export function noteSuiviIllisible(suivi) {
  if (!suivi || !suivi.erreur) return null;
  return `Échéances antérieures au suivi bancaire non séparées (${suivi.erreur}) : elles restent comptées dans l'encours.`;
}

/**
 * Répartition « compté / antérieur au suivi » des lignes de mois de
 * regrouperEncoursParMois (montants inchangés : aPayerOf).
 * @returns {{ suivi, aPayer: number, anterieur: number, nbMoisAnterieurs: number,
 *   parMois: Map<string, { aPayerCompte: number, aPayerAnterieur: number, entierementAnterieur: boolean }>,
 *   libelle: string|null, explication: string|null, note: string|null }}
 *   aPayer : encours affiché (hors antérieurs) ; anterieur : montant non compté ;
 *   entierementAnterieur : tous les fournisseurs du mois sont antérieurs (mois
 *   masqué par défaut dans les vues par mois, le PDF et le mail).
 */
export function repartirEncoursSuivi(moisList, suivi) {
  const parMois = new Map();
  let aPayer = 0;
  let anterieur = 0;
  let nbMoisAnterieurs = 0;
  for (const g of moisList || []) {
    let c = 0;
    let a = 0;
    let n = 0;
    let nAnt = 0;
    for (const pf of g?.parFourn?.values?.() || []) {
      n += 1;
      if (estAnterieurAuSuivi(g.mois, pf, suivi)) { a += aPayerOf(pf); nAnt += 1; } else c += aPayerOf(pf);
    }
    const entierementAnterieur = n > 0 && nAnt === n;
    if (entierementAnterieur) nbMoisAnterieurs += 1;
    parMois.set(g.mois, { aPayerCompte: c, aPayerAnterieur: a, entierementAnterieur });
    aPayer += c;
    anterieur += a;
  }
  return {
    suivi, aPayer, anterieur, nbMoisAnterieurs, parMois,
    libelle: suivi && suivi.dateLisible ? libelleAnterieurSuivi(suivi) : null,
    explication: explicationHorsAnterieurs(anterieur, suivi),
    note: noteSuiviIllisible(suivi),
  };
}

/**
 * Lignes de mois affichées (vue « Par échéance de paiement », PDF, mail) :
 * sans les mois entièrement antérieurs au suivi, sauf si on demande à les voir.
 */
export function moisAffichesEncours(moisList, repartition, { afficherAnterieurs = false } = {}) {
  if (afficherAnterieurs || !repartition) return [...(moisList || [])];
  return (moisList || []).filter((g) => !repartition.parMois.get(g.mois)?.entierementAnterieur);
}
