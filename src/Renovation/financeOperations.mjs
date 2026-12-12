// ─────────────────────────────────────────────────────────────────────────────
// financeOperations — assemblage des entrées de computeChantierFinance pour la
// page Opérations ET pour l'Invest (projet Passerelles Invest ↔ Rénovation,
// lot 4 : docs/project/PASSERELLES-INVEST-RENOVATION-COMPTE-RENDU.md).
//
// Code DÉPLACÉ tel quel de PageOperations.jsx (chargement initial + useMemo
// « Finance par chantier ») le 10/12/2026, pour que le « coût réel » montré
// côté Invest soit, par construction, le coût total réel de la page Opération
// (MO + matériaux + frais généraux, agregerOperation). Aucune formule ici :
// les calculs vivent dans chantierFinance.mjs et operationExportModele.mjs.
//
// Module PUR : aucun accès Supabase, aucune horloge (la date du jour arrive en
// paramètre), aucun effet de bord. Façade front : financeOperations.js. Les
// lectures sont dans financeOperationsDonnees.js.
//
// Filtre par chantiers : chaque entrée est rangée PAR CHANTIER (phasage le plus
// récent du chantier, ses pointages, ses lignes de commande, ses lots « achats
// terminés ») ; seuls les réglages (taux, taux MO prévisionnel, lots, barème
// FG) sont communs, et ils sont lus en entier dans les deux cas. Un chargement
// limité aux chantiers d'une opération donne donc exactement les mêmes
// entrées, chantier par chantier, que le chargement complet de la page.
// ─────────────────────────────────────────────────────────────────────────────
import { computeChantierFinance } from "../chantierFinance.mjs";
import { estChantierActif } from "./chantierActif.mjs";
import { achatsTerminesParChantier } from "./achatsLotsTerminesLecture.mjs";

/** Clés planning_config lues par la page Opérations pour la finance. */
export const CLES_CONFIG_FINANCE_OPERATIONS = Object.freeze(["taux_horaires", "taux_mo_previsionnel", "etats_financiers", "lots_travaux", "fg_taux_horaires"]);

/** Colonnes des lignes de commande lues par la page Opérations. */
export const COLONNES_COMMANDE_LIGNES_OPERATIONS = "id, libelle, reference, quantite, prix_unitaire, prix_total, materiau_id, lot_id, nature, ouvrage_id, chantier_id, created_at, commande:commandes(date_doc, created_at, fournisseur_nom, doc_type)";

/**
 * Range les lignes lues (sorties { data, error } de Supabase) comme la page
 * Opérations les rangeait.
 * @param {object} r { phRes, ptsRes, clRes, cfgRes, achatsRes }
 * → { phasages, phasagesParChantier, nbPhasagesParChantier, tousPhasages,
 *     ptsByChantier, clByChantier, cfg, achatsParChantier, erreurs }
 */
export function assemblerDonneesFinance({ phRes, ptsRes, clRes, cfgRes, achatsRes } = {}) {
  const erreurs = [];
  [["phasages", phRes], ["pointages", ptsRes], ["lignes de commande", clRes], ["réglages", cfgRes], ["lots « achats terminés »", achatsRes]]
    .forEach(([nom, r]) => { if (r?.error) erreurs.push(`${nom} : ${r.error.message}`); });

  // Un phasage par chantier : le plus récent (même règle que le cron snapshot).
  const parChantier = {};
  (phRes?.data || []).forEach((ph) => {
    const cur = parChantier[ph.chantier_id];
    if (!cur || String(ph.updated_at || "") > String(cur.updated_at || "")) parChantier[ph.chantier_id] = ph;
  });
  const phasages = Object.values(parChantier).filter((ph) => (ph.ouvrages || []).length > 0);
  // Nombre de phasages par chantier : le voyant QCD d'un logement n'est
  // affiché que s'il n'en a qu'un (sinon la fiche chantier et cette page
  // pourraient ne pas lire le même phasage).
  const nbPhasagesParChantier = {};
  (phRes?.data || []).forEach((ph) => { nbPhasagesParChantier[ph.chantier_id] = (nbPhasagesParChantier[ph.chantier_id] || 0) + 1; });

  const ptsByChantier = {};
  (ptsRes?.data || []).forEach((p) => { (ptsByChantier[p.chantier_id] ||= []).push(p); });
  const clByChantier = {};
  (clRes?.data || []).forEach((l) => { (clByChantier[l.chantier_id] ||= []).push(l); });
  const cfg = Object.fromEntries((cfgRes?.data || []).map((r) => [r.key, r.value]));

  return {
    phasages, phasagesParChantier: parChantier, nbPhasagesParChantier, tousPhasages: phRes?.data || [],
    ptsByChantier, clByChantier, cfg, achatsParChantier: achatsTerminesParChantier(achatsRes?.data), erreurs,
  };
}

/**
 * Entrées de computeChantierFinance pour un phasage, exactement celles de la
 * page Opérations.
 * @param {object} donnees  sortie d'assemblerDonneesFinance
 * @param {object} ph       phasage (un de donnees.phasages)
 * @param {{ aujourdhui: string, reglagesMarges?: object, chantier?: object }} o
 *   chantier : ligne chantiers (mode_execution, montant_sous_traite_ht) —
 *   un chantier sous-traité a ses marges contre le montant du contrat.
 */
export function entreesFinanceChantier(donnees, ph, { aujourdhui, reglagesMarges = {}, chantier = null } = {}) {
  const cfg = donnees?.cfg || {};
  return {
    phasage: ph,
    pointages: donnees?.ptsByChantier?.[ph.chantier_id] || [],
    commandeLignes: donnees?.clByChantier?.[ph.chantier_id] || [],
    tauxHoraires: cfg.taux_horaires || {},
    tauxMOPrev: parseFloat(cfg.taux_mo_previsionnel) || 0,
    lots: cfg.lots_travaux?.items || [],
    tauxFG: cfg.fg_taux_horaires, aujourdhui,
    achatsTermines: donnees?.achatsParChantier?.[ph.chantier_id] || [],
    seuilsMarges: reglagesMarges?.seuilsMarges, derivesHistoriques: reglagesMarges?.derivesHistoriques,
    chantier,
  };
}

/**
 * Finance par chantier, comme la page Opérations : seulement les chantiers
 * rattachés à une opération et en exploitation (règle unique
 * estChantierActif, terminés compris), avec un phasage chiffré.
 * → { [chantierId]: finance (computeChantierFinance) }
 */
export function financeParChantier({ donnees, chantiers = [], aujourdhui, reglagesMarges = {} } = {}) {
  const rattaches = new Map((chantiers || []).filter((c) => c?.operation_id && estChantierActif(c, { inclureTermines: true })).map((c) => [c.id, c]));
  const out = {};
  (donnees?.phasages || []).forEach((ph) => {
    if (!rattaches.has(ph.chantier_id)) return;
    out[ph.chantier_id] = computeChantierFinance(entreesFinanceChantier(donnees, ph, { aujourdhui, reglagesMarges, chantier: rattaches.get(ph.chantier_id) }));
  });
  return out;
}
