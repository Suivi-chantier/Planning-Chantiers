// src/Invest/opportunites/envoiClientSupabase.js — accès base de la section « Envoyer au client » (tâche 9 du
// projet portail-client-invest). Les règles sont dans envoiClient.mjs ; ici, uniquement les appels Supabase.
// L'écriture passe EXCLUSIVEMENT par les fonctions de la base (aucune policy d'écriture sur la table) :
// invest_envoyer_opportunite (vérifie la version validée et les droits) et invest_retirer_envoi_opportunite.
// Aucun e-mail n'est envoyé.

/** Envois de l'opportunité (colonnes du bureau). Erreur rendue telle quelle : « base pas à jour » se reconnaît au code. */
export async function chargerEnvois(supabase, opportuniteId) {
  const { data, error } = await supabase.from("invest_opportunite_envois")
    .select("id,client_id,version_id,statut,envoye_le,repondre_avant,retiree_le")
    .eq("opportunite_id", opportuniteId).order("envoye_le", { ascending: false });
  return error ? { ok: false, erreur: error, envois: [] } : { ok: true, envois: data || [] };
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
