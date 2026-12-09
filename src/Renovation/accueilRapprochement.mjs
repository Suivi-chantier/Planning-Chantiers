// ─────────────────────────────────────────────────────────────────────────────
// accueilRapprochement — écran d'accueil de « Rapprochement factures »
// (RapprochementFactures.jsx : nouvelle présentation, demande de François du
// 04/12/2026, sur le modèle de « Scanner un document »).
//
// Rôle : filtres rapides de l'onglet « Factures de chantier », recherche,
// regroupement par mois et chiffres du bandeau. AUCUN calcul de montant
// nouveau : la liste vient de construireHistoriqueRapprochement, les états de
// statutHistorique / estARapprocher (historiqueRapprochementV1.mjs, mêmes
// règles que le bloc du jour « Administratif fournisseurs »), le total d'un
// mois est la somme déjà affichée par la page (déplacée à l'identique). Un
// chiffre du bandeau = le nombre de lignes du filtre du même nom (même
// prédicat, correspondFiltreRapprochement).
//
// Module PUR : aucun accès Supabase, aucune horloge (le mois courant arrive
// en paramètre), aucun effet de bord. Façade front : accueilRapprochement.js.
// Vérifié par scripts/verif-rapprochement-accueil.mjs (données fictives).
// ─────────────────────────────────────────────────────────────────────────────
import { estARapprocher, facturesARapprocherV1 } from "./historiqueRapprochementV1.mjs";
import { STATUT_FG } from "./facturesFraisGeneraux.mjs";
import { aEcartBl, lectureBlIndisponible } from "./liaisonsBlFacture.mjs";

/** Filtres rapides de l'onglet « Factures de chantier ». */
export const FILTRES_RAPPROCHEMENT = Object.freeze({
  TOUS: "tous",
  A_RAPPROCHER: "a_rapprocher",
  RAPPROCHEES: "rapprochees",
  ARCHIVEES: "archivees",
  RECUS: "recus",
  CE_MOIS: "ce_mois",
  ECART_BL: "ecart_bl",
});

/** Libellés des pastilles de filtre (mêmes mots que les badges de la liste). */
export const LIBELLES_FILTRES_RAPPROCHEMENT = Object.freeze({
  [FILTRES_RAPPROCHEMENT.TOUS]: "Tous",
  [FILTRES_RAPPROCHEMENT.A_RAPPROCHER]: "À rapprocher",
  [FILTRES_RAPPROCHEMENT.RAPPROCHEES]: "Rapprochées",
  [FILTRES_RAPPROCHEMENT.ARCHIVEES]: "Archivées",
  [FILTRES_RAPPROCHEMENT.RECUS]: "Reçus et factures 30j",
  [FILTRES_RAPPROCHEMENT.CE_MOIS]: "Ce mois-ci",
  [FILTRES_RAPPROCHEMENT.ECART_BL]: "Écart ou BL manquant",
});

const moisDe = (it) => (it?.dateISO || "").slice(0, 7);

/**
 * Le document appartient-il au filtre ? « À rapprocher » = estARapprocher
 * (badge « À rapprocher » de la liste, même règle que le bloc du jour) ;
 * « Rapprochées » / « Archivées » = badges « Rapprochée » / « Archivée » ;
 * « Reçus » = reçus comptant et factures directes 30j ; « Ce mois-ci » =
 * date du document dans le mois `mois` (« AAAA-MM ») ; « Écart ou BL
 * manquant » = même règle que la colonne « BL liés » (aEcartBl,
 * liaisonsBlFacture.mjs), `liaisonsBl` = lecture groupée des liaisons
 * (lecture indisponible : aucun document, la page le dit). Filtre inconnu : tout.
 */
export function correspondFiltreRapprochement(it, filtre, { mois = "", liaisonsBl = null } = {}) {
  switch (filtre) {
    case FILTRES_RAPPROCHEMENT.A_RAPPROCHER: return estARapprocher(it);
    case FILTRES_RAPPROCHEMENT.RAPPROCHEES: return it?.kind === "facture" && it.statut === "rapprochee";
    case FILTRES_RAPPROCHEMENT.ARCHIVEES: return it?.kind === "facture" && it.statut === "archivee";
    case FILTRES_RAPPROCHEMENT.RECUS: return it?.kind === "recu";
    case FILTRES_RAPPROCHEMENT.CE_MOIS: return !!mois && moisDe(it) === mois;
    case FILTRES_RAPPROCHEMENT.ECART_BL: return aEcartBl(it, liaisonsBl || {});
    default: return true;
  }
}

/**
 * Recherche (fournisseur, n°) : règle de la page déplacée à l'identique
 * (casse ignorée ; le n° est aussi comparé sans espaces).
 */
export function correspondRechercheRapprochement(it, texte = "") {
  const q = String(texte || "").trim().toLowerCase();
  if (!q) return true;
  const qn = q.replace(/\s+/g, "");
  return (it?.fournisseur || "").toLowerCase().includes(q)
    || (it?.numero || "").toLowerCase().includes(q)
    || (it?.numero || "").toLowerCase().replace(/\s+/g, "").includes(qn);
}

/** Historique filtré (filtre rapide + recherche), ordre d'origine conservé. */
export function filtrerHistoriqueRapprochement(historique = [], { filtre = FILTRES_RAPPROCHEMENT.TOUS, texte = "", mois = "", liaisonsBl = null } = {}) {
  return (historique || []).filter((it) => correspondFiltreRapprochement(it, filtre, { mois, liaisonsBl }) && correspondRechercheRapprochement(it, texte));
}

/**
 * Regroupement par mois du document, du plus récent au plus ancien — calcul
 * de la page déplacé à l'identique (clé « ____ » sans date ; total = somme des
 * montants HT écrits, un montant absent compte 0). `sansMontant` : nombre de
 * documents sans montant HT, pour le dire au lieu de le taire.
 */
export function regrouperParMoisRapprochement(liste = []) {
  const groupes = new Map();
  for (const it of liste || []) {
    const mois = moisDe(it) || "____";
    if (!groupes.has(mois)) groupes.set(mois, { mois, items: [], total: 0, sansMontant: 0 });
    const g = groupes.get(mois);
    g.items.push(it);
    g.total += Number(it.montant) || 0;
    if (it.montant == null || it.montant === "") g.sansMontant += 1;
  }
  return [...groupes.values()].sort((a, b) => b.mois.localeCompare(a.mois));
}

/** Factures et tickets de frais généraux d'un statut (vide = tous). */
export function filtrerFgParStatut(factures = [], statut = "") {
  return statut ? (factures || []).filter((f) => f?.statut === statut) : (factures || []);
}

/**
 * Chiffres du bandeau et des pastilles. Chaque nombre = longueur du filtre du
 * même nom. `fgAValider` = factures / tickets de frais généraux au statut
 * « Enregistrée » (pas encore validés). `plusAncienneARapprocher` : date
 * (« AAAA-MM-JJ ») de la plus ancienne facture à rapprocher, ou null.
 * `ecartBl` : null tant que les liaisons BL ne sont pas lisibles (affiché
 * « — » ou « … », jamais 0).
 */
export function compterAccueilRapprochement({ historique = [], facturesFg = [], mois = "", liaisonsBl = null } = {}) {
  const h = historique || [];
  const n = (filtre) => h.filter((it) => correspondFiltreRapprochement(it, filtre, { mois, liaisonsBl })).length;
  const aRapprocher = facturesARapprocherV1(h);
  return {
    total: h.length,
    aRapprocher: aRapprocher.length,
    plusAncienneARapprocher: aRapprocher[0]?.dateISO || null,
    rapprochees: n(FILTRES_RAPPROCHEMENT.RAPPROCHEES),
    archivees: n(FILTRES_RAPPROCHEMENT.ARCHIVEES),
    recus: n(FILTRES_RAPPROCHEMENT.RECUS),
    ceMois: n(FILTRES_RAPPROCHEMENT.CE_MOIS),
    ecartBl: lectureBlIndisponible(liaisonsBl || {}) ? null : n(FILTRES_RAPPROCHEMENT.ECART_BL),
    fgTotal: (facturesFg || []).length,
    fgAValider: filtrerFgParStatut(facturesFg, STATUT_FG.enregistree).length,
  };
}

/** Taille d'une tranche de liste (« Afficher les suivants »). */
export const TAILLE_TRANCHE = 100;

/**
 * Affichage par tranches d'une liste regroupée par mois (les trois onglets).
 * Ne garde que les `nbAffiches` premières lignes, dans l'ordre des groupes ;
 * chaque groupe garde TOUS ses champs d'origine (total du mois, nombre de
 * lignes, sans montant…) calculés sur la liste complète — seule la liste
 * des lignes (`cle`) est raccourcie. `nbLignes` = nombre complet de lignes
 * du mois ; `coupe` = des lignes du mois restent à afficher (« suite » sur
 * la tranche suivante). `restants` = lignes non affichées.
 * @param {Array} groupes groupes déjà calculés sur toutes les lignes filtrées
 * @param {number} nbAffiches nombre de lignes à afficher
 * @param {string} cle nom du tableau de lignes du groupe (items, factures, tickets)
 */
export function trancherGroupes(groupes = [], nbAffiches = TAILLE_TRANCHE, cle = "items") {
  let reste = Math.max(0, Math.floor(Number(nbAffiches) || 0));
  let total = 0;
  const visibles = [];
  for (const g of groupes || []) {
    const lignes = g?.[cle] || [];
    total += lignes.length;
    if (reste <= 0) continue;
    const pris = lignes.slice(0, reste);
    reste -= pris.length;
    visibles.push({ ...g, [cle]: pris, nbLignes: lignes.length, coupe: pris.length < lignes.length });
  }
  const affiches = visibles.reduce((n, g) => n + g[cle].length, 0);
  return { groupes: visibles, affiches, total, restants: total - affiches };
}
