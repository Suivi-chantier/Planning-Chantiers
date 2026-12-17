// ─────────────────────────────────────────────────────────────────────────────
// interventionsDonnees — lecture et écriture des interventions sur le parc
// (projet Pôle Énergie, tâche 1.3a), table public.energie_interventions.
//
// Une intervention se crée « saisie » ; le bureau la valide ou la rejette
// (motif). Validée ou rejetée, elle ne se modifie plus ; aucune suppression.
// La base le garantit (déclencheur energie_interventions_verrou) ; l'écran ne
// fait que le refléter. La mise en service signée devient la première
// intervention de chaque équipement, en base, à la signature (déclencheur
// energie_equipements_vers_interventions) : rien à écrire ici pour elle.
//
// Chaque fonction renvoie { …, erreur } : une lecture en échec n'est jamais
// confondue avec « aucune intervention ».
// Règles (historique, prochain contrôle, cumuls) : interventions.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { versLigne } from "./interventions.js";

export const TABLE_INTERVENTIONS = "energie_interventions";
const COLS = "id, equipement_id, chantier_id, mise_en_service_id, type, date_intervention, technicien_nom, technicien_attestation, fluide, kg_charges, kg_recuperes, resultat_etancheite, localisation_fuite, mesures, observations, numero_bsff, photos, statut, validee_par, validee_le, rejetee_par, rejetee_le, motif_rejet, created_at, updated_at, created_by, updated_by";
const msg = (e) => e?.message || String(e);
const PLUS_EN_ATTENTE = "l'intervention n'est plus en attente de validation, ou a été modifiée ailleurs (ou n'est pas visible avec vos droits) : rechargez la liste";

/** Toutes les interventions → { liste (null si illisible), erreur }. */
export async function chargerInterventions() {
  try {
    const { data, error } = await supabase.from(TABLE_INTERVENTIONS).select(COLS)
      .order("date_intervention", { ascending: false }).order("created_at", { ascending: false });
    if (error) return { liste: null, erreur: error.message };
    return { liste: data || [], erreur: null };
  } catch (e) {
    return { liste: null, erreur: msg(e) };
  }
}

/** Crée une intervention « saisie » à partir du formulaire. → { ligne, erreur } */
export async function creerIntervention(saisie, auteur) {
  try {
    const { data, error } = await supabase.from(TABLE_INTERVENTIONS)
      .insert({ ...versLigne(saisie), created_by: auteur || null, updated_by: auteur || null })
      .select(COLS).single();
    if (error) return { ligne: null, erreur: error.message };
    return { ligne: data, erreur: null };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

/**
 * Enregistre une intervention encore « saisie », seulement si elle n'a pas
 * bougé depuis la lecture (même updated_at). → { ligne, erreur }
 */
export async function enregistrerIntervention(id, saisie, { updatedAt, auteur } = {}) {
  if (!id) return { ligne: null, erreur: "intervention inconnue" };
  try {
    let q = supabase.from(TABLE_INTERVENTIONS).update({ ...versLigne(saisie), updated_by: auteur || null })
      .eq("id", id).eq("statut", "saisie");
    if (updatedAt) q = q.eq("updated_at", updatedAt);
    const { data, error } = await q.select(COLS);
    if (error) return { ligne: null, erreur: error.message };
    if (data && data.length === 1) return { ligne: data[0], erreur: null };
    return { ligne: null, erreur: PLUS_EN_ATTENTE };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

async function decider(id, colonnes, updatedAt) {
  if (!id) return { ligne: null, erreur: "intervention inconnue" };
  try {
    let q = supabase.from(TABLE_INTERVENTIONS).update(colonnes).eq("id", id).eq("statut", "saisie");
    if (updatedAt) q = q.eq("updated_at", updatedAt);
    const { data, error } = await q.select(COLS);
    if (error) return { ligne: null, erreur: error.message };
    if (data && data.length === 1) return { ligne: data[0], erreur: null };
    return { ligne: null, erreur: PLUS_EN_ATTENTE };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

/** Validation par le bureau (l'heure est posée par la base). → { ligne, erreur } */
export function validerIntervention(id, auteur, { updatedAt } = {}) {
  if (!String(auteur || "").trim()) return Promise.resolve({ ligne: null, erreur: "auteur de la validation inconnu" });
  return decider(id, { statut: "validee", validee_par: auteur, updated_by: auteur }, updatedAt);
}

/** Rejet par le bureau, motif obligatoire (l'heure est posée par la base). → { ligne, erreur } */
export function rejeterIntervention(id, motif, auteur, { updatedAt } = {}) {
  const m = String(motif || "").trim();
  if (!m) return Promise.resolve({ ligne: null, erreur: "motif du rejet obligatoire" });
  return decider(id, { statut: "rejetee", motif_rejet: m, rejetee_par: auteur || null, updated_by: auteur || null }, updatedAt);
}
