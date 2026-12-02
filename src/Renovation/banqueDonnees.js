// src/Renovation/banqueDonnees.js — lectures Supabase de la page « Banque »
// (projet « Banque connectée et toutes les factures », tâche 4).
// Lecture seule, avec le client du navigateur (policy « lecture admin » :
// administrateurs actifs seulement). Aucun calcul ici : états, filtres et
// totaux sont dans banquePage.mjs. La réponse brute de Qonto (colonne brut)
// n'est jamais lue.
import { supabase } from "../supabase";

const COLONNES_COMPTES = "id, nom, banque, iban, devise, solde, solde_le, statut_qonto, derniere_synchro_le, derniere_tentative_le, derniere_synchro_erreur, actif";
const COLONNES_MOUVEMENTS = "id, compte_id, montant, sens, devise, settled_at, emitted_at, libelle, contrepartie, reference, categorie_qonto, type_operation, attachment_ids";
// Supabase renvoie au plus 1 000 lignes par requête : lecture par tranches.
const TRANCHE = 1000;
const TRANCHES_MAX = 100;

/**
 * Rend { comptes, mouvements, erreur }. `erreur` = message de la première
 * lecture en échec, sinon null. La page n'affiche aucune liste tant qu'il y a
 * une erreur : une lecture ratée ne doit pas ressembler à « aucun mouvement ».
 */
export async function chargerBanque() {
  const cRes = await supabase.from("comptes_bancaires").select(COLONNES_COMPTES).order("nom");
  if (cRes.error) return { comptes: [], mouvements: [], erreur: cRes.error.message || String(cRes.error) };

  const mouvements = [];
  for (let i = 0; i < TRANCHES_MAX; i++) {
    const { data, error } = await supabase.from("transactions_bancaires")
      .select(COLONNES_MOUVEMENTS)
      .order("settled_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .range(i * TRANCHE, (i + 1) * TRANCHE - 1);
    if (error) return { comptes: cRes.data || [], mouvements: [], erreur: error.message || String(error) };
    mouvements.push(...(data || []));
    if (!data || data.length < TRANCHE) {
      return { comptes: cRes.data || [], mouvements, erreur: null };
    }
  }
  return { comptes: cRes.data || [], mouvements: [], erreur: `plus de ${TRANCHE * TRANCHES_MAX} mouvements : lecture arrêtée` };
}
