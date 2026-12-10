// ─────────────────────────────────────────────────────────────────────────────
// financeOperationsDonnees — LE chargement côté navigateur des données qui
// alimentent computeChantierFinance pour la page Opérations (projet
// Passerelles Invest ↔ Rénovation, lot 4, décision A de François du
// 10/12/2026).
//
// Code DÉPLACÉ tel quel du chargement initial de PageOperations.jsx : mêmes
// tables, mêmes colonnes, même lecture par tranches, mêmes réglages. La page
// Opérations l'appelle sans filtre (comportement inchangé) ; l'Invest
// l'appelle limité aux chantiers d'une opération transmise. Le rangement et
// les entrées du calcul sont dans financeOperations.mjs (pur).
//
// LECTURE SEULE. Aucune écriture.
// Avoirs fournisseurs et écarts de factures : non lus, exactement comme avant
// (la page Opérations ne les lisait pas ; le chargeur du serveur
// api/_partage/donneesFinanceChantiers.js les lit — divergence connue, notée
// dans le compte rendu, hors périmètre du lot 4).
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { lireToutParTranches } from "./lectureParTranches";
import { chargerAchatsTermines } from "./achatsLotsTermines";
import { assemblerDonneesFinance, CLES_CONFIG_FINANCE_OPERATIONS, COLONNES_COMMANDE_LIGNES_OPERATIONS } from "./financeOperations.js";

// Pagination Supabase : au-delà de 1 000 lignes une requête simple TRONQUE en
// silence — même garde-fou que Bilan semaine.
// Tranches lues en parallèle (lireToutParTranches) et triées par id : sans
// tri, deux tranches peuvent se recouvrir ou sauter des lignes (09/11/2026).
// `ids` (facultatif) : limite la lecture à ces chantiers.
function fetchTout(table, select, ids = null) {
  return lireToutParTranches((a, b) => {
    let q = supabase.from(table).select(select);
    if (ids) q = q.in("chantier_id", ids);
    return q.order("id").range(a, b);
  });
}

/**
 * Lit tout ce dont la finance de la page Opérations a besoin.
 * @param {{ chantierIds?: string[]|null }} [o]
 *   sans `chantierIds` : tous les chantiers (page Opérations, comme avant) ;
 *   avec : seulement ces chantiers (Invest). Liste vide : aucune lecture de
 *   chantier, réglages seuls.
 * → sortie d'assemblerDonneesFinance (financeOperations.mjs)
 */
export async function chargerDonneesFinanceOperations({ chantierIds = null } = {}) {
  const ids = Array.isArray(chantierIds) ? [...new Set(chantierIds.map(String).filter(Boolean))] : null;
  const vide = Promise.resolve({ data: [], error: null });
  const [phRes, ptsRes, clRes, cfgRes, achatsRes] = await Promise.all([
    // select("*") volontaire : évite d'échouer si une colonne manque dans
    // le schéma de cette instance (même précaution que la fiche Chantier).
    // Lu par petites tranches de 10 phasages (11/11/2026) : la table pèse
    // ~2,5 Mo (ouvrages + plan de travaux) ; d'un seul bloc, une connexion
    // instable coupait le téléchargement (« Failed to fetch ») et toute la
    // page tombait à 0 €. Une tranche coupée est relancée automatiquement.
    ids && ids.length === 0 ? vide : lireToutParTranches((a, b) => {
      let q = supabase.from("phasages").select("*");
      if (ids) q = q.in("chantier_id", ids);
      return q.order("id").range(a, b);
    }, 10),
    ids && ids.length === 0 ? vide : fetchTout("pointages", "*", ids),
    ids && ids.length === 0 ? vide : fetchTout("commande_lignes", COLONNES_COMMANDE_LIGNES_OPERATIONS, ids),
    supabase.from("planning_config").select("key,value").in("key", [...CLES_CONFIG_FINANCE_OPERATIONS]),
    chargerAchatsTermines(),
  ]);
  return assemblerDonneesFinance({ phRes, ptsRes, clRes, cfgRes, achatsRes });
}
