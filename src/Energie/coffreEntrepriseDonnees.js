// ─────────────────────────────────────────────────────────────────────────────
// coffreEntrepriseDonnees — lecture et écriture du coffre administratif du
// pôle Énergie (projet Pôle Énergie, tâche 3.3) : table
// public.energie_documents_entreprise et bucket privé « energie-coffre ».
//
// Aucune suppression : un document renouvelé est marqué « remplacé par » le
// nouveau. Un fichier déposé ne s'écrase pas (upsert: false) et ne s'efface pas.
// Chaque fonction renvoie { …, erreur } : une lecture en échec n'est jamais
// confondue avec « coffre vide ».
// Règles (états, échéances, attestation en vigueur) : coffreEntreprise.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { versLigne, cheminFichier } from "./coffreEntreprise.js";

export const TABLE_COFFRE = "energie_documents_entreprise";
export const BUCKET_COFFRE = "energie-coffre";
const COLS = "id, type_document, libelle, numero, categorie, organisme, date_delivrance, date_fin_validite, fichier_chemin, fichier_nom, remplace_par, remplace_le, notes, created_at, updated_at, created_by, updated_by";
const msg = (e) => e?.message || String(e);

/** Tous les documents (remplacés compris) → { liste (null si illisible), erreur }. */
export async function chargerDocuments() {
  try {
    const { data, error } = await supabase.from(TABLE_COFFRE).select(COLS)
      .order("type_document", { ascending: true }).order("date_fin_validite", { ascending: false, nullsFirst: true });
    if (error) return { liste: null, erreur: error.message };
    return { liste: data || [], erreur: null };
  } catch (e) {
    return { liste: null, erreur: msg(e) };
  }
}

/** Crée un document à partir de la saisie. → { ligne, erreur } */
export async function creerDocument(saisie, auteur) {
  try {
    const { data, error } = await supabase.from(TABLE_COFFRE)
      .insert({ ...versLigne(saisie), created_by: auteur || null, updated_by: auteur || null })
      .select(COLS).single();
    if (error) return { ligne: null, erreur: error.message };
    return { ligne: data, erreur: null };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

/**
 * Écrit un changement seulement si le document n'a pas été modifié ailleurs
 * depuis la dernière lecture (même updated_at) : jamais d'écrasement silencieux.
 */
async function ecrireSiInchange(id, valeurs, updatedAt) {
  if (!id) return { ligne: null, erreur: "document inconnu" };
  try {
    let q = supabase.from(TABLE_COFFRE).update(valeurs).eq("id", id);
    if (updatedAt) q = q.eq("updated_at", updatedAt);
    const { data, error } = await q.select(COLS);
    if (error) return { ligne: null, erreur: error.message };
    if (data && data.length === 1) return { ligne: data[0], erreur: null };
    return { ligne: null, erreur: "le document a été modifié par quelqu'un d'autre (ou n'est pas visible avec vos droits) : rechargez la liste" };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

/** Enregistre la saisie d'un document existant. → { ligne, erreur } */
export function enregistrerDocument(id, saisie, { updatedAt, auteur } = {}) {
  return ecrireSiInchange(id, { ...versLigne(saisie), updated_by: auteur || null }, updatedAt);
}

/** Marque l'ancien document comme remplacé par le nouveau, à la date donnée. → { ligne, erreur } */
export function marquerRemplace(ancienId, nouveauId, { date, updatedAt, auteur } = {}) {
  if (!nouveauId || !date) return Promise.resolve({ ligne: null, erreur: "remplacement incomplet" });
  return ecrireSiInchange(ancienId, { remplace_par: nouveauId, remplace_le: date, updated_by: auteur || null }, updatedAt);
}

/**
 * Dépose le fichier d'un document (PDF ou image) dans le bucket privé, puis
 * enregistre sa référence sur la ligne. Le fichier précédent reste dans le
 * bucket (rien ne s'efface). → { ligne, erreur }
 */
export async function deposerFichier(ligne, fichier, { auteur } = {}) {
  if (!ligne?.id || !fichier) return { ligne: null, erreur: "document ou fichier manquant" };
  const identifiant = (globalThis.crypto?.randomUUID?.() || String(Date.now()));
  const chemin = cheminFichier(ligne.id, identifiant, fichier.name);
  try {
    const { error } = await supabase.storage.from(BUCKET_COFFRE).upload(chemin, fichier, { upsert: false, contentType: fichier.type || undefined });
    if (error) return { ligne: null, erreur: `fichier non déposé : ${error.message}` };
  } catch (e) {
    return { ligne: null, erreur: `fichier non déposé : ${msg(e)}` };
  }
  return ecrireSiInchange(ligne.id, { fichier_chemin: chemin, fichier_nom: fichier.name || null, updated_by: auteur || null }, ligne.updated_at);
}

/** Lien temporaire (5 minutes) vers le fichier d'un document. → { url, erreur } */
export async function lienFichier(chemin) {
  if (!chemin) return { url: null, erreur: "aucun fichier" };
  try {
    const { data, error } = await supabase.storage.from(BUCKET_COFFRE).createSignedUrl(chemin, 300);
    if (error) return { url: null, erreur: error.message };
    return { url: data?.signedUrl || null, erreur: data?.signedUrl ? null : "lien indisponible" };
  } catch (e) {
    return { url: null, erreur: msg(e) };
  }
}
