// ─────────────────────────────────────────────────────────────────────────────
// parcEquipementsDonnees — lecture et écriture du parc d'équipements clim
// (projet Pôle Énergie, tâche 1.1), table public.energie_equipements.
//
// Aucune suppression : un équipement se « retire du parc » (date + motif).
// Chaque fonction renvoie { …, erreur } : une lecture en échec n'est jamais
// confondue avec « aucun équipement ».
// Règles (t éq. CO₂, contrôle d'étanchéité, garantie) : parcEquipements.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { versLigne } from "./parcEquipements.js";

export const TABLE_PARC = "energie_equipements";
const COLS = "id, client_id, client_nom, adresse, chantier_id, mise_en_service_id, mise_en_service_unite, type_unite, marque, modele, numero_serie, puissance_kw, fluide, charge_kg, date_mise_en_service, fin_garantie, retire_le, retrait_motif, created_at, updated_at, created_by, updated_by";
const msg = (e) => e?.message || String(e);

/** Tous les équipements → { liste (null si illisible), erreur }. */
export async function chargerEquipements() {
  try {
    const { data, error } = await supabase.from(TABLE_PARC).select(COLS)
      .order("client_nom", { ascending: true }).order("created_at", { ascending: true });
    if (error) return { liste: null, erreur: error.message };
    return { liste: data || [], erreur: null };
  } catch (e) {
    return { liste: null, erreur: msg(e) };
  }
}

/** Crée un équipement à partir de la saisie. → { ligne, erreur } */
export async function creerEquipement(saisie, auteur) {
  try {
    const { data, error } = await supabase.from(TABLE_PARC)
      .insert({ ...versLigne(saisie), created_by: auteur || null, updated_by: auteur || null })
      .select(COLS).single();
    if (error) return { ligne: null, erreur: error.message };
    return { ligne: data, erreur: null };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

/**
 * Enregistre un équipement, seulement s'il n'a pas été modifié ailleurs
 * depuis la dernière lecture (même updated_at) : sinon rien n'est écrit et
 * l'écran dit pourquoi (jamais d'écrasement silencieux).
 * Le rattachement à une fiche de mise en service (tâche 1.2) n'est pas
 * modifiable depuis le formulaire. → { ligne, erreur }
 */
export async function enregistrerEquipement(id, saisie, { updatedAt, auteur } = {}) {
  if (!id) return { ligne: null, erreur: "équipement inconnu" };
  try {
    let q = supabase.from(TABLE_PARC).update({ ...versLigne(saisie), updated_by: auteur || null }).eq("id", id);
    if (updatedAt) q = q.eq("updated_at", updatedAt);
    const { data, error } = await q.select(COLS);
    if (error) return { ligne: null, erreur: error.message };
    if (data && data.length === 1) return { ligne: data[0], erreur: null };
    return { ligne: null, erreur: "l'équipement a été modifié par quelqu'un d'autre (ou n'est pas visible avec vos droits) : rechargez la liste" };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}
