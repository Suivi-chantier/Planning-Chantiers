// ─────────────────────────────────────────────────────────────────────────────
// stockBouteillesDonnees — lecture et écriture du stock de bouteilles de fluide
// (projet Pôle Énergie, tâche 3.4), tables public.energie_bouteilles et
// public.energie_bouteilles_mouvements.
//
// Aucune suppression (la base n'en donne pas le droit) : une erreur de saisie
// se corrige par modification. Chaque fonction renvoie { …, erreur } : une
// lecture en échec n'est jamais confondue avec « aucune bouteille ».
// Bilan (kg restant depuis les pesées) : stockBouteilles.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { versLigneBouteille, versLigneMouvement } from "./stockBouteilles.js";

export const TABLE_BOUTEILLES = "energie_bouteilles";
export const TABLE_MOUVEMENTS = "energie_bouteilles_mouvements";
const COLS_B = "id, fluide, numero, fournisseur, type, tare_kg, poids_entree_kg, date_entree, observations, created_at, updated_at, created_by, updated_by";
const COLS_M = "id, bouteille_id, type, date_mouvement, poids_kg, chantier_id, equipement_id, intervention_id, technicien_nom, observations, created_at, updated_at, created_by, updated_by";
const msg = (e) => e?.message || String(e);

async function lire(table, cols, ordre) {
  try {
    let q = supabase.from(table).select(cols);
    for (const [col, asc] of ordre) q = q.order(col, { ascending: asc });
    const { data, error } = await q;
    if (error) return { liste: null, erreur: error.message };
    return { liste: data || [], erreur: null };
  } catch (e) {
    return { liste: null, erreur: msg(e) };
  }
}

/** Toutes les bouteilles → { liste (null si illisible), erreur }. */
export function chargerBouteilles() {
  return lire(TABLE_BOUTEILLES, COLS_B, [["date_entree", false], ["created_at", false]]);
}
/** Tous les mouvements → { liste (null si illisible), erreur }. */
export function chargerMouvements() {
  return lire(TABLE_MOUVEMENTS, COLS_M, [["date_mouvement", true], ["created_at", true]]);
}

async function ecrire(requete, cols) {
  try {
    const { data, error } = await requete.select(cols);
    if (error) return { ligne: null, erreur: error.message };
    if (data && data.length === 1) return { ligne: data[0], erreur: null };
    return { ligne: null, erreur: "enregistrement non effectué (ligne modifiée ailleurs ou non visible avec vos droits) : rechargez la page" };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

/** Nouvelle bouteille. → { ligne, erreur } */
export function creerBouteille(saisie, auteur) {
  return ecrire(supabase.from(TABLE_BOUTEILLES).insert({ ...versLigneBouteille(saisie), created_by: auteur || null, updated_by: auteur || null }), COLS_B);
}
/** Modification d'une bouteille, seulement si elle n'a pas bougé depuis la lecture. → { ligne, erreur } */
export function enregistrerBouteille(id, saisie, { updatedAt, auteur } = {}) {
  if (!id) return Promise.resolve({ ligne: null, erreur: "bouteille inconnue" });
  let q = supabase.from(TABLE_BOUTEILLES).update({ ...versLigneBouteille(saisie), updated_by: auteur || null }).eq("id", id);
  if (updatedAt) q = q.eq("updated_at", updatedAt);
  return ecrire(q, COLS_B);
}
/** Nouveau mouvement d'une bouteille. → { ligne, erreur } */
export function creerMouvement(bouteilleId, saisie, auteur) {
  if (!bouteilleId) return Promise.resolve({ ligne: null, erreur: "bouteille inconnue" });
  return ecrire(supabase.from(TABLE_MOUVEMENTS).insert({ ...versLigneMouvement(saisie, bouteilleId), created_by: auteur || null, updated_by: auteur || null }), COLS_M);
}
/** Correction d'un mouvement, seulement s'il n'a pas bougé depuis la lecture. → { ligne, erreur } */
export function enregistrerMouvement(id, saisie, { updatedAt, auteur } = {}) {
  if (!id) return Promise.resolve({ ligne: null, erreur: "mouvement inconnu" });
  let q = supabase.from(TABLE_MOUVEMENTS).update({ ...versLigneMouvement(saisie), updated_by: auteur || null }).eq("id", id);
  if (updatedAt) q = q.eq("updated_at", updatedAt);
  return ecrire(q, COLS_M);
}
