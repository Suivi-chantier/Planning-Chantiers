// ─────────────────────────────────────────────────────────────────────────────
// miseEnServiceClimDonnees — lecture et écriture des fiches de mise en service
// clim (projet Profero Énergie, tâche 4), sur le modèle de securiteDonnees.js.
//
//   - fiches d'un chantier : table chantier_mises_en_service_clim (plusieurs
//     fiches par chantier, les plus récentes d'abord) ;
//   - liste des ouvriers (planning_config.ouvriers, la même que Rénovation) et
//     n° d'attestation de capacité de l'entreprise (planning_config.societe),
//     en lecture seule.
//
// Aucune suppression. Chaque fonction renvoie { …, erreur } : une lecture en
// échec n'est jamais confondue avec « aucune fiche ».
// Règles (fiche vide, charge totale, champs manquants) : miseEnServiceClim.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { attestationCapaciteDepuisConfig, listeTechniciens } from "./miseEnServiceClim.js";

export const TABLE_MISE_EN_SERVICE = "chantier_mises_en_service_clim";
const COLS = "id, chantier_id, statut, date_intervention, unites, fluide, etancheite, tirage_vide, mesures, technicien, created_at, updated_at, created_by, updated_by";
const msg = (e) => e?.message || String(e);

/** Fiches d'un chantier → { liste (null si illisible), erreur }. */
export async function chargerMisesEnService(chantierId) {
  if (!chantierId) return { liste: null, erreur: "chantier inconnu" };
  try {
    const { data, error } = await supabase.from(TABLE_MISE_EN_SERVICE).select(COLS)
      .eq("chantier_id", String(chantierId)).order("created_at", { ascending: false });
    if (error) return { liste: null, erreur: error.message };
    return { liste: data || [], erreur: null };
  } catch (e) {
    return { liste: null, erreur: msg(e) };
  }
}

/**
 * Ouvriers et attestation de capacité de l'entreprise (lecture seule).
 * → { techniciens: [noms] | null, attestationCapacite: "" , erreur }
 */
export async function chargerReferentielMiseEnService() {
  try {
    const { data, error } = await supabase.from("planning_config").select("key, value").in("key", ["ouvriers", "societe"]);
    if (error) return { techniciens: null, attestationCapacite: "", erreur: error.message };
    const val = (k) => (data || []).find((r) => r.key === k)?.value;
    return { techniciens: listeTechniciens(val("ouvriers")), attestationCapacite: attestationCapaciteDepuisConfig(val("societe")), erreur: null };
  } catch (e) {
    return { techniciens: null, attestationCapacite: "", erreur: msg(e) };
  }
}

/** Crée une fiche en brouillon avec le contenu préparé par versLigne(). → { ligne, erreur } */
export async function creerMiseEnService(chantierId, contenu, auteur) {
  if (!chantierId) return { ligne: null, erreur: "chantier inconnu" };
  try {
    const { data, error } = await supabase.from(TABLE_MISE_EN_SERVICE)
      .insert({ ...contenu, chantier_id: String(chantierId), created_by: auteur || null, updated_by: auteur || null })
      .select(COLS).single();
    if (error) return { ligne: null, erreur: error.message };
    return { ligne: data, erreur: null };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

/**
 * Enregistre une fiche EN BROUILLON, seulement si elle n'a pas été modifiée
 * ailleurs depuis la dernière lecture (même updated_at) : sinon rien n'est
 * écrit et l'écran dit pourquoi (jamais d'écrasement silencieux).
 * → { ligne, erreur, conflit }
 */
export async function enregistrerMiseEnService(id, contenu, { updatedAt, auteur } = {}) {
  if (!id) return { ligne: null, erreur: "fiche inconnue", conflit: null };
  try {
    let q = supabase.from(TABLE_MISE_EN_SERVICE)
      .update({ ...contenu, updated_by: auteur || null })
      .eq("id", id).eq("statut", "brouillon");
    if (updatedAt) q = q.eq("updated_at", updatedAt);
    const { data, error } = await q.select(COLS);
    if (error) return { ligne: null, erreur: error.message, conflit: null };
    if (data && data.length === 1) return { ligne: data[0], erreur: null, conflit: null };
    const { data: actuelle, error: e2 } = await supabase.from(TABLE_MISE_EN_SERVICE).select(COLS).eq("id", id).maybeSingle();
    if (e2) return { ligne: null, erreur: e2.message, conflit: null };
    if (!actuelle) return { ligne: null, erreur: "fiche introuvable (ou non visible avec vos droits)", conflit: null };
    if (actuelle.statut !== "brouillon") return { ligne: actuelle, erreur: "la fiche n'est plus en brouillon", conflit: "statut" };
    return { ligne: actuelle, erreur: "la fiche a été modifiée par quelqu'un d'autre : rechargez-la", conflit: "modifiee_ailleurs" };
  } catch (e) {
    return { ligne: null, erreur: msg(e), conflit: null };
  }
}
