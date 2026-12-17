// ─────────────────────────────────────────────────────────────────────────────
// habilitationsDonnees — lecture et écriture de la fiche compétences
// (projet Pôle Énergie, tâche 3.1) : table public.energie_habilitations,
// collaborateurs de public.planning_resources, justificatifs du bucket privé
// « energie-habilitations » (administrateurs seulement).
//
// Aucune suppression : une attestation est « remplacée » ou « retirée ». Aucun
// justificatif n'est écrasé ni effacé (dépôt sous un chemin nouveau).
// Chaque fonction renvoie { …, erreur } : une lecture en échec n'est jamais
// confondue avec « aucune habilitation ».
// Règles (états, contrôles) : habilitations.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { versLigne } from "./habilitations.js";

export const TABLE_HABILITATIONS = "energie_habilitations";
export const BUCKET_HABILITATIONS = "energie-habilitations";
const COLS = "id, resource_id, type, categorie, numero_attestation, organisme, date_delivrance, date_fin_validite, justificatif_chemin, justificatif_nom, statut, remplacee_par, statut_le, statut_motif, created_at, updated_at, created_by, updated_by";
const MAX_OCTETS = 10 * 1024 * 1024;
const msg = (e) => e?.message || String(e);
const nomSur = (n) => String(n || "justificatif").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);

/** Collaborateurs du planning → { liste (null si illisible), erreur }. */
export async function chargerRessources() {
  try {
    const { data, error } = await supabase.from("planning_resources")
      .select("id, nom, nom_planning, kind, actif, utilisateur_id").order("nom_planning", { ascending: true });
    if (error) return { liste: null, erreur: error.message };
    return { liste: data || [], erreur: null };
  } catch (e) {
    return { liste: null, erreur: msg(e) };
  }
}

/** Toutes les habilitations → { liste (null si illisible), erreur }. */
export async function chargerHabilitations() {
  try {
    const { data, error } = await supabase.from(TABLE_HABILITATIONS).select(COLS).order("created_at", { ascending: true });
    if (error) return { liste: null, erreur: error.message };
    return { liste: data || [], erreur: null };
  } catch (e) {
    return { liste: null, erreur: msg(e) };
  }
}

/** Crée une habilitation. → { ligne, erreur } */
export async function creerHabilitation(saisie, auteur) {
  try {
    const { data, error } = await supabase.from(TABLE_HABILITATIONS)
      .insert({ ...versLigne(saisie), created_by: auteur || null, updated_by: auteur || null })
      .select(COLS).single();
    if (error) return { ligne: null, erreur: error.message };
    return { ligne: data, erreur: null };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

/**
 * Enregistre une habilitation, seulement si elle n'a pas été modifiée ailleurs
 * depuis la dernière lecture (même updated_at) : sinon rien n'est écrit et
 * l'écran dit pourquoi. Le collaborateur n'est pas modifiable. → { ligne, erreur }
 */
export async function enregistrerHabilitation(id, saisie, { updatedAt, auteur } = {}) {
  if (!id) return { ligne: null, erreur: "habilitation inconnue" };
  try {
    const ligne = versLigne(saisie);
    delete ligne.resource_id;
    let q = supabase.from(TABLE_HABILITATIONS).update({ ...ligne, updated_by: auteur || null }).eq("id", id);
    if (updatedAt) q = q.eq("updated_at", updatedAt);
    const { data, error } = await q.select(COLS);
    if (error) return { ligne: null, erreur: error.message };
    if (data && data.length === 1) return { ligne: data[0], erreur: null };
    return { ligne: null, erreur: "l'habilitation a été modifiée par quelqu'un d'autre (ou n'est pas visible avec vos droits) : rechargez la liste" };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

/** Marque l'ancienne attestation « remplacée » par la nouvelle. → { erreur } */
export async function marquerRemplacee(ancienneId, nouvelleId, { aDate, auteur } = {}) {
  try {
    const { data, error } = await supabase.from(TABLE_HABILITATIONS)
      .update({ statut: "remplacee", remplacee_par: nouvelleId, statut_le: aDate || null, statut_motif: "Remplacée par une nouvelle attestation", updated_by: auteur || null })
      .eq("id", ancienneId).eq("statut", "active").select("id");
    if (error) return { erreur: error.message };
    if (!data || data.length !== 1) return { erreur: "l'ancienne attestation n'était plus en cours : rien modifié" };
    return { erreur: null };
  } catch (e) {
    return { erreur: msg(e) };
  }
}

/** Dépose un justificatif (PDF, JPEG, PNG ; 10 Mo) sous {resource_id}/… → { chemin, nom, erreur } */
export async function deposerJustificatif(resourceId, fichier, horodatage) {
  if (!resourceId || !fichier) return { chemin: null, nom: null, erreur: "aucun fichier sélectionné" };
  if (fichier.size > MAX_OCTETS) return { chemin: null, nom: null, erreur: "fichier trop volumineux (10 Mo au plus)" };
  if (!["application/pdf", "image/jpeg", "image/png"].includes(fichier.type)) return { chemin: null, nom: null, erreur: "format accepté : PDF, JPEG ou PNG" };
  const chemin = `${resourceId}/${horodatage}_${nomSur(fichier.name)}`;
  try {
    const { error } = await supabase.storage.from(BUCKET_HABILITATIONS).upload(chemin, fichier, { upsert: false, contentType: fichier.type });
    if (error) return { chemin: null, nom: null, erreur: `envoi refusé : ${error.message}` };
    return { chemin, nom: fichier.name, erreur: null };
  } catch (e) {
    return { chemin: null, nom: null, erreur: msg(e) };
  }
}

/** Lien temporaire (10 min) vers un justificatif (administrateurs). → { url, erreur } */
export async function lienJustificatif(chemin) {
  if (!chemin) return { url: null, erreur: "aucun justificatif" };
  try {
    const { data, error } = await supabase.storage.from(BUCKET_HABILITATIONS).createSignedUrl(chemin, 600);
    if (error) return { url: null, erreur: `lecture refusée : ${error.message}` };
    return { url: data?.signedUrl || null, erreur: data?.signedUrl ? null : "lien indisponible" };
  } catch (e) {
    return { url: null, erreur: msg(e) };
  }
}
