// src/Renovation/banqueDonnees.js — lectures Supabase de la page « Banque »
// (projet « Banque connectée et toutes les factures », tâche 4).
// Lecture seule, avec le client du navigateur (policy « lecture admin » :
// administrateurs actifs seulement). Aucun calcul ici : états, filtres et
// totaux sont dans banquePage.mjs, classement du justificatif dans
// classementMouvements.mjs. De la réponse brute de Qonto, seul l'IBAN de la
// contrepartie est lu (tâche 5 : reconnaître un virement entre nos comptes).
import { supabase } from "../supabase";

const COLONNES_COMPTES = "id, nom, banque, iban, devise, solde, solde_le, statut_qonto, derniere_synchro_le, derniere_tentative_le, derniere_synchro_erreur, actif";
const COLONNES_MOUVEMENTS = [
  "id, qonto_transaction_id, compte_id, montant, sens, devise, settled_at, emitted_at, libelle, contrepartie, reference, categorie_qonto, type_operation, attachment_ids",
  // IBAN de la contrepartie (virement émis, encaissement, prélèvement) : rien d'autre de la réponse brute.
  "iban_virement:brut->transfer->>counterparty_account_number",
  "iban_recu:brut->income->>counterparty_account_number",
  "iban_prelevement:brut->direct_debit->>counterparty_account_number",
].join(", ");
const COLONNES_REGLES = "id, critere, valeur, seulement_type_operation, motif, application, actif, ordre";
const COLONNES_DECISIONS = "qonto_transaction_id, decision, motif, proposition, decide_le";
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

/**
 * Règles de classement et décisions par mouvement (tâche 5).
 * Rend { regles, decisions, erreur }. En cas d'erreur, la page le dit
 * (« règles illisibles ») : une lecture ratée ne doit pas ressembler à
 * « rien à confirmer ».
 */
export async function chargerJustificatifs() {
  const r = await supabase.from("banque_regles_justificatif").select(COLONNES_REGLES).order("ordre");
  if (r.error) return { regles: [], decisions: [], erreur: r.error.message || String(r.error) };
  const decisions = [];
  for (let i = 0; i < TRANCHES_MAX; i++) {
    const { data, error } = await supabase.from("banque_justificatif_decisions")
      .select(COLONNES_DECISIONS).order("qonto_transaction_id").range(i * TRANCHE, (i + 1) * TRANCHE - 1);
    if (error) return { regles: r.data || [], decisions: [], erreur: error.message || String(error) };
    decisions.push(...(data || []));
    if (!data || data.length < TRANCHE) return { regles: r.data || [], decisions, erreur: null };
  }
  return { regles: r.data || [], decisions: [], erreur: `plus de ${TRANCHE * TRANCHES_MAX} décisions : lecture arrêtée` };
}

/**
 * Date de début du suivi des justificatifs (planning_config, clé
 * banque_debut_suivi_justificatifs ; décision de François du 02/12/2026 :
 * justificatifs exigés à partir du 01/12/2026).
 * Rend { valeur, erreur } : valeur brute (lue par lireDebutSuivi de
 * classementMouvements.mjs). Lecture ratée : `erreur` renseignée, la page le
 * dit au lieu de compter en silence tous les débits « à justifier ».
 */
export async function chargerDebutSuivi() {
  const { data, error } = await supabase.from("planning_config").select("value").eq("key", "banque_debut_suivi_justificatifs").maybeSingle();
  if (error) return { valeur: null, erreur: error.message || String(error) };
  return { valeur: data?.value ?? null, erreur: null };
}
