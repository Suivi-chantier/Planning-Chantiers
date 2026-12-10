// src/Invest/opportunites/envoiClientSupabase.js — accès base de la section « Envoyer au client » (tâche 9 du
// projet portail-client-invest). Les règles sont dans envoiClient.mjs ; ici, uniquement les appels Supabase.
// L'écriture passe EXCLUSIVEMENT par les fonctions de la base (aucune policy d'écriture sur la table) :
// invest_envoyer_opportunite (vérifie la version validée et les droits) et invest_retirer_envoi_opportunite.
// Aucun e-mail n'est envoyé.

/** Colonnes de la vue bureau des envois (tâche 10) : envoi + état de la réponse calculé par la base à la lecture. */
export const COLONNES_SUIVI_ENVOIS = "id,opportunite_id,version_id,client_id,statut,envoye_le,repondre_avant,retiree_le,titre,etat_reponse,reponse,reponse_motif,reponse_texte,repondu_le,reponse_tache_id";

/** Vue invest_opportunite_envois_suivi absente (migration de la tâche 10 pas encore appliquée). */
const suiviAbsent = (e) => !!e && (["42P01", "PGRST205"].includes(String(e.code || "")) || /invest_opportunite_envois_suivi/.test(`${e.message || ""}`));

/**
 * Envois de l'opportunité (colonnes du bureau) avec la réponse du client (vue invest_opportunite_envois_suivi, même
 * calcul d'état que l'espace client). Vue absente : relecture de la table de la tâche 9, sans état (affiché comme
 * « réponse pas encore disponible », jamais inventé). Erreur rendue telle quelle.
 */
export async function chargerEnvois(supabase, opportuniteId) {
  const suivi = await supabase.from("invest_opportunite_envois_suivi").select(COLONNES_SUIVI_ENVOIS)
    .eq("opportunite_id", opportuniteId).order("envoye_le", { ascending: false });
  if (!suivi.error) return { ok: true, envois: suivi.data || [] };
  if (!suiviAbsent(suivi.error)) return { ok: false, erreur: suivi.error, envois: [] };
  const { data, error } = await supabase.from("invest_opportunite_envois")
    .select("id,client_id,version_id,statut,envoye_le,repondre_avant,retiree_le")
    .eq("opportunite_id", opportuniteId).order("envoye_le", { ascending: false });
  return error ? { ok: false, erreur: error, envois: [] } : { ok: true, envois: data || [] };
}

/**
 * Propositions envoyées à UN client (fiche client), avec la réponse : même vue, même état que la fiche opportunité.
 * @returns { etat: "pret", envois } | { etat: "indisponible" } (base pas à jour) | { etat: "erreur", erreur }
 */
export async function chargerEnvoisClient(supabase, clientId) {
  const { data, error } = await supabase.from("invest_opportunite_envois_suivi").select(COLONNES_SUIVI_ENVOIS)
    .eq("client_id", clientId).order("envoye_le", { ascending: false });
  if (!error) return { etat: "pret", envois: data || [] };
  return suiviAbsent(error) ? { etat: "indisponible" } : { etat: "erreur", erreur: error };
}

/** Clients ayant un accès ACTIF à leur espace client (seuls destinataires possibles). */
export async function chargerClientsAvecAcces(supabase) {
  const c = await supabase.from("invest_portail_comptes").select("client_id").eq("statut", "actif");
  if (c.error) return { ok: false, erreur: c.error, clients: [] };
  const ids = [...new Set((c.data || []).map((l) => l.client_id).filter(Boolean))];
  if (!ids.length) return { ok: true, clients: [] };
  const { data, error } = await supabase.from("invest_clients").select("id,prenom,nom").in("id", ids);
  return error ? { ok: false, erreur: error, clients: [] } : { ok: true, clients: data || [] };
}

export async function envoyerAuClient(supabase, versionId, clientId) {
  const { data, error } = await supabase.rpc("invest_envoyer_opportunite", { p_version_id: versionId, p_client_id: clientId });
  return error ? { ok: false, erreur: error } : { ok: true, id: data };
}

export async function retirerEnvoi(supabase, envoiId) {
  const { error } = await supabase.rpc("invest_retirer_envoi_opportunite", { p_envoi_id: envoiId });
  return error ? { ok: false, erreur: error } : { ok: true };
}

// ─── Mémorandum au client (tâche 9b) ─────────────────────────────────────────────────────────────────────
// Le contenu est préparé par memorandumClient.mjs (même module que le mémorandum du bureau) ; la base le vérifie
// ligne à ligne contre la version validée (invest_figer_memorandum) et le fige une seule fois par version.

/** Le mémorandum de cette version est-il déjà figé ? Erreur rendue telle quelle (« base pas à jour » au code). */
export async function chargerMemorandumFige(supabase, versionId) {
  const { data, error } = await supabase.from("invest_opportunite_memorandums").select("version_id").eq("version_id", versionId).limit(1);
  return error ? { ok: false, erreur: error } : { ok: true, fige: (data || []).length > 0 };
}

export async function figerMemorandum(supabase, versionId, contenu) {
  const { error } = await supabase.rpc("invest_figer_memorandum", { p_version_id: versionId, p_contenu: contenu });
  return error ? { ok: false, erreur: error } : { ok: true };
}
