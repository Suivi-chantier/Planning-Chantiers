// src/Invest/opportunites/fichiersSupabase.js — dépôt et lecture des fichiers
// figés des supports (tâche 13b). Les règles sont dans
// supports/fichiersSupports.mjs ; ici, uniquement le stockage.
import { BUCKET_OPPORTUNITES } from "./photosOpportunite.js";

/** Dépose un fichier sans jamais en écraser un (upsert refusé). */
export async function deposerFichier(supabase, chemin, blob, mime) {
  const { error } = await supabase.storage.from(BUCKET_OPPORTUNITES).upload(chemin, blob, { contentType: mime, upsert: false });
  return error ? { ok: false, erreur: error.message || "Dépôt refusé" } : { ok: true };
}

/** Lien temporaire (une heure) vers le fichier figé ; null si impossible. */
export async function urlFichierFige(supabase, chemin) {
  if (!chemin) return null;
  const { data, error } = await supabase.storage.from(BUCKET_OPPORTUNITES).createSignedUrl(chemin, 3600);
  return error || !data?.signedUrl ? null : data.signedUrl;
}
