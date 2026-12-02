// src/Renovation/banqueJustificatifDonnees.js — écritures de la page « Banque »
// (projet « Banque connectée et toutes les factures », tâche 5).
//
// Écrit SEULEMENT les décisions « pas de justificatif attendu » / « proposition
// refusée » (banque_justificatif_decisions) et les règles de classement
// (banque_regles_justificatif). Jamais les mouvements ni les comptes : la
// synchronisation Qonto reste seule à y écrire. Droits : administrateurs
// actifs (migration *_banque_justificatif_ecriture_admin.sql).
// Les lignes à écrire sont préparées et contrôlées par classementMouvements.mjs.
import { supabase } from "../supabase";

async function utilisateurId() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user?.id) throw new Error("session expirée : reconnectez-vous");
  return data.user.id;
}

const message = (error) => error?.message || String(error);

/** Enregistre (ou remplace) la décision d'un mouvement. ligne : préparée par decisionAEnregistrer. */
export async function enregistrerDecision(ligne) {
  const decide_par = await utilisateurId();
  const { error } = await supabase.from("banque_justificatif_decisions")
    .upsert({ ...ligne, decide_par, decide_le: new Date().toISOString() }, { onConflict: "qonto_transaction_id" });
  if (error) throw new Error(message(error));
}

/** Annule la décision d'un mouvement : il retrouve son classement automatique. */
export async function annulerDecision(qontoTransactionId) {
  const { error } = await supabase.from("banque_justificatif_decisions").delete().eq("qonto_transaction_id", qontoTransactionId);
  if (error) throw new Error(message(error));
}

/** Active / désactive une règle, ou change son application (automatique / proposition). */
export async function modifierRegle(id, champs) {
  const autorises = {};
  if (typeof champs?.actif === "boolean") autorises.actif = champs.actif;
  if (champs?.application === "automatique" || champs?.application === "proposition") autorises.application = champs.application;
  if (!Object.keys(autorises).length) throw new Error("rien à modifier");
  const { error } = await supabase.from("banque_regles_justificatif")
    .update({ ...autorises, mis_a_jour_le: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(message(error));
}

/** Ajoute une règle. regle : préparée par regleAEnregistrer. */
export async function ajouterRegle(regle) {
  const cree_par = await utilisateurId();
  const { error } = await supabase.from("banque_regles_justificatif").insert({ ...regle, cree_par });
  if (error) throw new Error(message(error));
}
