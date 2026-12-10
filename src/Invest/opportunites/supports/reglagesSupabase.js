// src/Invest/opportunites/supports/reglagesSupabase.js — lecture et écriture
// des réglages des modèles (planning_config, clé « opportunites_modeles ») et
// de la configuration de présentation d'une opportunité (tâche 10).
// Les règles sont dans reglagesModeles.mjs et presentation.mjs ; ici,
// uniquement Supabase.
//
// Droits : la table planning_config est déjà ouverte en lecture et écriture à
// tout compte du bureau (policy config_bureau_all) ; l'écran de réglages n'est
// montré qu'à l'administrateur, mais la base ne distingue pas l'admin d'un
// autre compte du bureau pour cette table (limite connue, aucune policy
// nouvelle dans cette tâche).
import { marquerEcritureConfig } from "../../../configSync";
import { CLE_REGLAGES_MODELES, lireReglagesPlanningConfig, validerReglages } from "./reglagesModeles.js";
import { selectionAvecPresentation } from "./presentation.js";
import { CLE_HASHTAGS, lireHashtagsPlanningConfig, validerHashtags } from "./hashtagsReseaux.js";

const msg = (e) => e?.message || "Erreur inconnue";

/** Réglages courants ; valeurs par défaut si la clé n'existe pas. `disponible` = false si la lecture a échoué. */
export async function lireReglages(supabase) {
  const { data, error } = await supabase.from("planning_config").select("value").eq("key", CLE_REGLAGES_MODELES).maybeSingle();
  return lireReglagesPlanningConfig(error, data);
}

/** Valide puis enregistre les réglages. Renvoie { ok, erreurs?, valeur? }. */
export async function enregistrerReglages(supabase, saisie) {
  const v = validerReglages(saisie);
  if (!v.ok) return { ok: false, erreurs: v.erreurs };
  marquerEcritureConfig(CLE_REGLAGES_MODELES);
  const { error } = await supabase.from("planning_config").upsert(
    { key: CLE_REGLAGES_MODELES, value: v.valeur, updated_at: new Date().toISOString() }, { onConflict: "key" },
  );
  marquerEcritureConfig(CLE_REGLAGES_MODELES);
  if (error) return { ok: false, erreurs: [`L'enregistrement a échoué : ${msg(error)}`] };
  return { ok: true, valeur: v.valeur };
}

/**
 * Enregistre la configuration de présentation (brouillon) dans
 * `invest_opportunites.selection.presentation`. La sélection est relue juste
 * avant l'écriture pour conserver les photos et toute autre clé.
 */
export async function enregistrerPresentation(supabase, opportuniteId, conf, auteurId) {
  const { data, error } = await supabase.from("invest_opportunites").select("selection").eq("id", opportuniteId).single();
  if (error || !data) return { ok: false, erreur: `Lecture impossible : ${msg(error)}` };
  const selection = selectionAvecPresentation(data.selection, conf);
  const { error: e2 } = await supabase.from("invest_opportunites").update({ selection }).eq("id", opportuniteId);
  if (e2) return { ok: false, erreur: msg(e2) };
  await supabase.from("invest_opportunite_evenements").insert({ opportunite_id: opportuniteId, type: "presentation", detail: { format: conf.format }, auteur: auteurId || null });
  return { ok: true, selection };
}

// ─── Hashtags des textes par réseau (réseaux sociaux, tâche 5) ───────────────
// Même table et mêmes droits que les réglages des modèles (planning_config,
// clé « opportunites_hashtags ») : aucune migration, aucune policy nouvelle.

/** Réglage des hashtags ; valeurs par défaut si la clé n'existe pas. `disponible` = false si la lecture a échoué. */
export async function lireHashtags(supabase) {
  const { data, error } = await supabase.from("planning_config").select("value").eq("key", CLE_HASHTAGS).maybeSingle();
  return lireHashtagsPlanningConfig(error, data);
}

/** Valide puis enregistre le réglage des hashtags. Renvoie { ok, erreurs?, valeur? }. */
export async function enregistrerHashtags(supabase, saisie) {
  const v = validerHashtags(saisie);
  if (!v.ok) return { ok: false, erreurs: v.erreurs };
  marquerEcritureConfig(CLE_HASHTAGS);
  const { error } = await supabase.from("planning_config").upsert(
    { key: CLE_HASHTAGS, value: v.valeur, updated_at: new Date().toISOString() }, { onConflict: "key" },
  );
  marquerEcritureConfig(CLE_HASHTAGS);
  if (error) return { ok: false, erreurs: [`L'enregistrement a échoué : ${msg(error)}`] };
  return { ok: true, valeur: v.valeur };
}
