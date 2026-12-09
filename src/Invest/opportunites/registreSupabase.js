// src/Invest/opportunites/registreSupabase.js — accès base du registre (tâche 13).
// Les règles sont dans registre.mjs ; ici, uniquement les appels Supabase.
const msg = (e) => e?.message || "Erreur inconnue";

export async function enregistrerSupport(supabase, ligne) {
  const { data, error } = await supabase.from("invest_opportunite_supports").insert(ligne).select("id").single();
  return error ? { ok: false, erreur: msg(error) } : { ok: true, id: data.id };
}

export async function chargerRegistre(supabase, opportuniteId) {
  const [s, d] = await Promise.all([
    supabase.from("invest_opportunite_supports").select("*").eq("opportunite_id", opportuniteId).order("genere_le", { ascending: false }),
    supabase.from("invest_opportunite_diffusions").select("*").eq("opportunite_id", opportuniteId).order("diffuse_le", { ascending: false }),
  ]);
  if (s.error || d.error) return { ok: false, erreur: msg(s.error || d.error), supports: [], diffusions: [] };
  return { ok: true, supports: s.data || [], diffusions: d.data || [] };
}

/** Supports d'images de la version courante (section « Page publique » : état de l'aperçu de lien). */
export async function chargerSupportsImages(supabase, opportuniteId, versionId) {
  if (!opportuniteId || !versionId) return { ok: true, supports: [] };
  const { data, error } = await supabase.from("invest_opportunite_supports")
    .select("id,opportunite_id,version_id,type,variante,diffusable,chemin,genere_le")
    .eq("opportunite_id", opportuniteId).eq("version_id", versionId).eq("type", "image")
    .order("genere_le", { ascending: false });
  return error ? { ok: false, erreur: msg(error), supports: [] } : { ok: true, supports: data || [] };
}

export async function enregistrerDiffusion(supabase, ligne, auteurId) {
  const { data, error } = await supabase.from("invest_opportunite_diffusions").insert(ligne).select("id").single();
  if (error) return { ok: false, erreur: msg(error) };
  await supabase.from("invest_opportunite_evenements").insert({
    opportunite_id: ligne.opportunite_id, type: "diffusion", detail: { canal: ligne.canal, support_id: ligne.support_id }, auteur: auteurId || null,
  });
  return { ok: true, id: data.id };
}
