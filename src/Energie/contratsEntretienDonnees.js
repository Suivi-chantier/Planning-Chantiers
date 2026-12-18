// ─────────────────────────────────────────────────────────────────────────────
// contratsEntretienDonnees — lecture et écriture des contrats d'entretien
// (projet Pôle Énergie, tâche 4.1), tables public.energie_contrats_entretien
// et public.energie_contrats_equipements.
//
// Aucune suppression : un contrat se résilie (date + motif) ; un équipement
// se retire d'un contrat (date de retrait), et se rattache de nouveau en
// effaçant cette date.
// Chaque fonction renvoie { …, erreur } : une lecture en échec n'est jamais
// confondue avec « aucun contrat ».
// Règles (échéance, prochaine visite, total) : contratsEntretien.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { versLigne, changementsRattachements } from "./contratsEntretien.js";

export const TABLE_CONTRATS = "energie_contrats_entretien";
export const TABLE_CONTRATS_EQUIPEMENTS = "energie_contrats_equipements";
const COLS = "id, client_id, client_nom, adresse, chantier_id, formule, depannage_prioritaire, prix_annuel_ht, date_debut, duree_mois, reconduction_tacite, periodicite_mois, observations, resilie_le, motif_resiliation, created_at, updated_at, created_by, updated_by";
const COLS_LIAISON = "id, contrat_id, equipement_id, retire_le, created_at, updated_at";
const msg = (e) => e?.message || String(e);

/** Contrats et rattachements → { contrats, liaisons (null si illisibles), erreur }. */
export async function chargerContrats() {
  try {
    const [c, l] = await Promise.all([
      supabase.from(TABLE_CONTRATS).select(COLS).order("client_nom", { ascending: true }).order("created_at", { ascending: true }),
      supabase.from(TABLE_CONTRATS_EQUIPEMENTS).select(COLS_LIAISON),
    ]);
    const erreur = c.error?.message || l.error?.message || null;
    if (erreur) return { contrats: null, liaisons: null, erreur };
    return { contrats: c.data || [], liaisons: l.data || [], erreur: null };
  } catch (e) {
    return { contrats: null, liaisons: null, erreur: msg(e) };
  }
}

/** Met les équipements couverts à jour (ajouts, retraits datés, réactivations). → { erreur } */
async function ecrireRattachements(contratId, liaisons, choisis, aujourdhui, auteur) {
  const { ajouter, retirer, reactiver } = changementsRattachements(contratId, liaisons, choisis);
  if (ajouter.length) {
    const { error } = await supabase.from(TABLE_CONTRATS_EQUIPEMENTS)
      .insert(ajouter.map((equipement_id) => ({ contrat_id: contratId, equipement_id, created_by: auteur || null, updated_by: auteur || null })));
    if (error) return { erreur: error.message };
  }
  if (retirer.length) {
    const { error } = await supabase.from(TABLE_CONTRATS_EQUIPEMENTS).update({ retire_le: aujourdhui, updated_by: auteur || null }).in("id", retirer);
    if (error) return { erreur: error.message };
  }
  if (reactiver.length) {
    const { error } = await supabase.from(TABLE_CONTRATS_EQUIPEMENTS).update({ retire_le: null, updated_by: auteur || null }).in("id", reactiver);
    if (error) return { erreur: error.message };
  }
  return { erreur: null };
}

/** Crée un contrat et ses rattachements. → { ligne, erreur } */
export async function creerContrat(saisie, { auteur, aujourdhui } = {}) {
  try {
    const { data, error } = await supabase.from(TABLE_CONTRATS)
      .insert({ ...versLigne(saisie), created_by: auteur || null, updated_by: auteur || null })
      .select(COLS).single();
    if (error) return { ligne: null, erreur: error.message };
    const r = await ecrireRattachements(data.id, [], saisie.equipement_ids, aujourdhui, auteur);
    if (r.erreur) return { ligne: data, erreur: `contrat enregistré, mais équipements non rattachés : ${r.erreur}` };
    return { ligne: data, erreur: null };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

/**
 * Enregistre un contrat, seulement s'il n'a pas été modifié ailleurs depuis
 * la lecture (même updated_at), puis ses rattachements. → { ligne, erreur }
 */
export async function enregistrerContrat(id, saisie, { updatedAt, auteur, aujourdhui, liaisons = [] } = {}) {
  if (!id) return { ligne: null, erreur: "contrat inconnu" };
  try {
    let q = supabase.from(TABLE_CONTRATS).update({ ...versLigne(saisie), updated_by: auteur || null }).eq("id", id);
    if (updatedAt) q = q.eq("updated_at", updatedAt);
    const { data, error } = await q.select(COLS);
    if (error) return { ligne: null, erreur: error.message };
    if (!data || data.length !== 1) return { ligne: null, erreur: "le contrat a été modifié par quelqu'un d'autre (ou n'est pas visible avec vos droits) : rechargez la liste" };
    const r = await ecrireRattachements(id, liaisons, saisie.equipement_ids, aujourdhui, auteur);
    if (r.erreur) return { ligne: data[0], erreur: `contrat enregistré, mais équipements non mis à jour : ${r.erreur}` };
    return { ligne: data[0], erreur: null };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}
