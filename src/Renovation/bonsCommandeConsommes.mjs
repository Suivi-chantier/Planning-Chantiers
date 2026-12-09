// bonsCommandeConsommes — un bon de commande (ou accusé de réception) est
// « consommé » par ses bons de livraison (cahier du 28/11/2026, §6 cas 5,
// points 1 à 3).
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// documents, leurs lignes et les BL déjà rattachés arrivent en paramètre.
//
// Règles :
//  1. Au scan / à la saisie d'un BL : chercher un bon de commande OUVERT du
//     même fournisseur, par le même n° de commande (normalisé comme au
//     rapprochement : 4900-000915728 = 000915728 / 4900 = 4900000915728), ou à
//     défaut par les mêmes articles. On PROPOSE « Ce BL livre la commande X » ;
//     rien n'est rattaché sans confirmation.
//  2. Reste à livrer d'un bon de commande :
//       - le bon a des lignes, et chaque BL rattaché aussi : par article,
//         quantité commandée − quantités livrées, valorisée au prix du bon ;
//       - sinon (accusé de réception sans lignes, BL sans lignes) : montant de
//         l'en-tête − montants des BL rattachés ;
//       - montant inconnu → reste INCONNU (jamais présenté comme 0).
//     Soldé quand le reste est nul (± tolérance) : le bon est alors marqué
//     remplacé par le BL qui le solde (colonne existante remplace_par_id).
//  3. Au rapprochement d'une facture : un BL manquant dont le n° de commande
//     (Rexel « Notre Réf ») est celui d'un bon ouvert, et dont le montant est
//     égal au reste à livrer (± tolérance) → proposition « reliquat de la
//     commande X ». Proposition seulement.
//
// Le coût chantier n'est PAS calculé ici (tâche 9).

import { centimes, cleCommande, TYPES_ENGAGEMENT, estEngagement } from "./rapprochementFactures.mjs";

// Même liste et même critère que le rapprochement (une seule définition).
export const TYPES_BON_COMMANDE = TYPES_ENGAGEMENT;

export const estBonCommande = estEngagement;

/** Ouvert = bon de commande / accusé, ni facturé, ni remplacé, ni soldé. */
export const estBonOuvert = (doc) => estBonCommande(doc)
  && (doc.statut_facturation ?? "en_attente_facture") === "en_attente_facture"
  && !doc.remplace_par_id;

/** N° de commande d'un bon : son n° de commande fournisseur, sinon son n° de document. */
export const numeroBon = (bon) => String(bon?.numero_commande_fournisseur || bon?.doc_numero || "").trim();

const propre = (v) => String(v ?? "").trim();
const normNom = (s) => propre(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const cleArticle = (l) => {
  const ref = normNom(l?.reference);
  if (ref) return `ref:${ref}`;
  const lib = normNom(l?.libelle);
  return lib ? `lib:${lib}` : "";
};
const qte = (l) => {
  const q = Number(l?.quantite);
  return Number.isFinite(q) ? q : null;
};
// Prix d'une unité en centimes (fractions gardées : arrondi à la fin).
const prixUnitaireCts = (l) => {
  const q = qte(l), pt = centimes(l?.prix_total), pu = l?.prix_unitaire;
  if (pt != null && q) return pt / q;
  if (pu != null && pu !== "" && Number.isFinite(Number(pu))) return Number(pu) * 100;
  return null;
};

/** Même fournisseur : par identifiant quand les deux en ont un, sinon par nom. */
export function memeFournisseurDoc(a, b) {
  if (a?.fournisseur_id && b?.fournisseur_id) return a.fournisseur_id === b.fournisseur_id;
  const x = normNom(a?.fournisseur_nom), y = normNom(b?.fournisseur_nom);
  return !!x && x === y;
}

/** Même n° de commande, avec les règles de n° du fournisseur (agence Rexel…). */
export function memeCommande(a, b, regles = {}) {
  const x = cleCommande(a, regles), y = cleCommande(b, regles);
  return !!x && x === y;
}

/**
 * Reste à livrer d'un bon de commande.
 * @param {{ bon: object, lignesBon?: object[], bls?: Array<{ montant_ht, lignes?: object[] }>, toleranceHt?: number }} p
 *   bls : BL déjà rattachés au bon (confirmés), avec leurs lignes.
 * @returns {{
 *   methode: "lignes"|"montant"|"inconnu",
 *   commandeCentimes: number|null, livreCentimes: number, resteCentimes: number|null,
 *   solde: boolean, articles: Array<{ cle, reference, libelle, commande, livre, reste, resteCentimes }>
 * }}
 */
export function resteALivrer({ bon, lignesBon = [], bls = [], toleranceHt = 0.05 } = {}) {
  const tolerance = centimes(toleranceHt) ?? 5;
  const livreCentimes = bls.reduce((n, b) => n + (centimes(b?.montant_ht) ?? 0), 0);
  const lignesOk = lignesBon.length > 0 && lignesBon.every(l => cleArticle(l) && qte(l) != null && prixUnitaireCts(l) != null);
  const blsAvecLignes = bls.every(b => Array.isArray(b?.lignes) && b.lignes.length > 0);

  if (lignesOk && blsAvecLignes) {
    const parCle = new Map();
    for (const l of lignesBon) {
      const cle = cleArticle(l);
      const a = parCle.get(cle) || { cle, reference: propre(l.reference) || null, libelle: propre(l.libelle) || null, commande: 0, livre: 0, prix: prixUnitaireCts(l) };
      a.commande += qte(l);
      parCle.set(cle, a);
    }
    // Une ligne de BL est comptée sur l'article de même référence, sinon de même libellé.
    const libVersCle = new Map([...parCle.values()].map(a => [`lib:${normNom(a.libelle)}`, a.cle]));
    for (const b of bls) for (const l of b.lignes) {
      const cle = cleArticle(l);
      const cible = parCle.get(cle) || parCle.get(libVersCle.get(`lib:${normNom(l.libelle)}`));
      if (cible && qte(l) != null) cible.livre += qte(l);
    }
    const articles = [...parCle.values()].map(a => {
      const reste = Math.max(0, a.commande - a.livre);
      return { cle: a.cle, reference: a.reference, libelle: a.libelle, commande: a.commande, livre: a.livre, reste, resteCentimes: Math.round(reste * a.prix) };
    });
    const commandeCentimes = centimes(bon?.montant_ht) ?? Math.round([...parCle.values()].reduce((n, a) => n + a.commande * a.prix, 0));
    // Rien encore livré : le reste est le montant du bon (en-tête), même si la
    // somme de ses lignes en diffère (port, remise, arrondis lus sur le bon).
    const resteCentimes = bls.length ? articles.reduce((n, a) => n + a.resteCentimes, 0) : commandeCentimes;
    return {
      methode: "lignes",
      commandeCentimes,
      livreCentimes, resteCentimes,
      solde: articles.every(a => a.reste <= 0) || resteCentimes <= tolerance,
      articles,
    };
  }

  const commandeCentimes = centimes(bon?.montant_ht)
    ?? (lignesBon.length && lignesBon.every(l => centimes(l.prix_total) != null)
      ? lignesBon.reduce((n, l) => n + centimes(l.prix_total), 0) : null);
  if (commandeCentimes == null) {
    return { methode: "inconnu", commandeCentimes: null, livreCentimes, resteCentimes: null, solde: false, articles: [] };
  }
  const resteCentimes = Math.max(0, commandeCentimes - livreCentimes);
  return { methode: "montant", commandeCentimes, livreCentimes, resteCentimes, solde: resteCentimes <= tolerance, articles: [] };
}

/**
 * Reste à livrer APRÈS un BL de plus (proposé, pas encore rattaché).
 * @returns même forme que resteALivrer.
 */
export function resteApresBl({ bon, lignesBon = [], bls = [], bl, toleranceHt = 0.05 } = {}) {
  return resteALivrer({ bon, lignesBon, bls: [...bls, bl], toleranceHt });
}

/**
 * Bons de commande ouverts que ce BL pourrait livrer.
 * @param {{
 *   bl: { fournisseur_id?, fournisseur_nom?, numero_commande_fournisseur?, doc_numero?, montant_ht?, lignes?: object[] },
 *   bons: object[],                      // documents du fournisseur (tous types : seuls les bons ouverts sont retenus)
 *   lignesParBon?: Map<string, object[]>|object,
 *   blsParBon?: Map<string, object[]>|object,   // BL déjà rattachés, avec lignes
 *   regles?: object, toleranceHt?: number,
 * }} p
 * @returns Array<{ bon, raison: "numero"|"articles", articlesCommuns: number,
 *                  avant: object, apres: object, depasse: boolean }>
 *   triés : n° de commande d'abord, puis le plus d'articles communs.
 */
export function chercherBonsPourBl({ bl, bons = [], lignesParBon = {}, blsParBon = {}, regles = {}, toleranceHt = 0.05 } = {}) {
  if (!bl) return [];
  const lire = (m, id) => (m instanceof Map ? m.get(id) : m?.[id]) || [];
  const tolerance = centimes(toleranceHt) ?? 5;
  const clesBl = new Set((bl.lignes || []).map(cleArticle).filter(Boolean));
  const resultat = [];
  for (const bon of bons) {
    if (!estBonOuvert(bon) || bon.id === bl.id || !memeFournisseurDoc(bon, bl)) continue;
    const lignesBon = lire(lignesParBon, bon.id);
    const parNumero = [bl.numero_commande_fournisseur].some(n => memeCommande(n, numeroBon(bon), regles))
      || (bon.numero_commande_fournisseur && bon.doc_numero && memeCommande(bl.numero_commande_fournisseur, bon.doc_numero, regles));
    const clesBon = new Set(lignesBon.map(cleArticle).filter(Boolean));
    const communs = [...clesBl].filter(c => clesBon.has(c)).length;
    // « Mêmes articles » : chaque article du BL figure sur le bon.
    const parArticles = clesBl.size > 0 && communs === clesBl.size;
    if (!parNumero && !parArticles) continue;
    const dejaLivres = lire(blsParBon, bon.id);
    const avant = resteALivrer({ bon, lignesBon, bls: dejaLivres, toleranceHt });
    const apres = resteALivrer({ bon, lignesBon, bls: [...dejaLivres, bl], toleranceHt });
    // Le BL dépasse le reste à livrer (montant) : on le signale sans l'interdire.
    const montantBl = centimes(bl.montant_ht);
    const depasse = avant.resteCentimes != null && montantBl != null && montantBl - avant.resteCentimes > tolerance;
    // Un bon déjà soldé ne se propose plus.
    if (avant.resteCentimes != null && avant.solde) continue;
    resultat.push({ bon, raison: parNumero ? "numero" : "articles", articlesCommuns: communs, avant, apres, depasse });
  }
  return resultat.sort((a, b) => (a.raison === b.raison ? b.articlesCommuns - a.articlesCommuns : a.raison === "numero" ? -1 : 1));
}

/**
 * Reliquat au rapprochement : bons ouverts dont le n° de commande est celui de
 * la livraison (« Notre Réf ») et dont le reste à livrer est égal au montant
 * de la livraison (± tolérance).
 * @param {{ livraison: { commande_numero?, montant_ht? }, bons: Array<{ bon, reste: object }>, regles?, toleranceHt? }} p
 * @returns Array<{ bon, resteCentimes }>
 */
export function proposerReliquat({ livraison, bons = [], regles = {}, toleranceHt = 0.05 } = {}) {
  const tolerance = centimes(toleranceHt) ?? 5;
  const montantLiv = centimes(livraison?.montant_ht);
  if (montantLiv == null || !cleCommande(livraison?.commande_numero, regles)) return [];
  return bons
    .filter(({ bon, reste }) => estBonOuvert(bon)
      && [bon.numero_commande_fournisseur, bon.doc_numero].some(n => memeCommande(livraison.commande_numero, n, regles))
      && reste?.resteCentimes != null && reste.resteCentimes > tolerance
      && Math.abs(reste.resteCentimes - montantLiv) <= tolerance)
    .map(({ bon, reste }) => ({ bon, resteCentimes: reste.resteCentimes }));
}

/** Libellé court d'un bon : « bon de commande 4900-000915728 ». */
export function libelleBon(bon) {
  const type = bon?.doc_type === "accuse_reception" ? "accusé de réception" : "bon de commande";
  const n = numeroBon(bon);
  return n ? `${type} ${n}` : `${type} sans numéro`;
}

/** « 54,78 € » ; reste inconnu → « reste inconnu » (jamais 0). */
export function texteReste(reste) {
  if (!reste || reste.resteCentimes == null) return "reste inconnu (montant du bon absent)";
  return `${(reste.resteCentimes / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

/**
 * Ajoute les reliquats au résultat de rapprocherFacture() : chaque BL de la
 * facture resté SANS document reçoit `reliquats` (bons dont il est le reste).
 * Le bon est retiré des « correspondances possibles » de ce BL : le lier
 * directement au bon mélangerait l'engagement et la livraison ; le reliquat se
 * saisit comme un BL rattaché au bon (« Saisir ce BL comme reliquat »).
 * @param {{ rapprochements: object[], bons: Array<{ bon, reste }>, regles?, toleranceHt? }} p
 * @returns nouveau tableau (les entrées d'origine ne sont pas modifiées)
 */
export function ajouterReliquats({ rapprochements = [], bons = [], regles = {}, toleranceHt = 0.05 } = {}) {
  return rapprochements.map(r => {
    if (r.document) return r;
    const reliquats = proposerReliquat({ livraison: r.livraison, bons, regles, toleranceHt });
    if (!reliquats.length) return r;
    const ids = new Set(reliquats.map(x => x.bon.id));
    const propositions = (r.propositions || []).filter(p => !ids.has(p.document?.id));
    return { ...r, reliquats, propositions, confirmationRequise: true };
  });
}
