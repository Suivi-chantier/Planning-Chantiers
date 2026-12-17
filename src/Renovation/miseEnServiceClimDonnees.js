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
//
// Tâche 5 : signature (signerMiseEnService) et « Refaire une mise en service »
// (refaireMiseEnService). Les images de signature sont stockées DANS la ligne
// (data URL PNG) : aucun bucket, aucune table nouvelle. L'empreinte sha256 est
// calculée par le même service que la fiche sécurité (sha256Hex,
// serialisationCanonique). La base refuse toute modification d'une fiche
// signée (déclencheur chantier_mises_en_service_clim_verrou).
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import {
  attestationCapaciteDepuisConfig, listeTechniciens, champsManquants, depuisLigne, contenuSigne, valeurSignature, ficheRefaite,
} from "./miseEnServiceClim.js";
import { serialisationCanonique } from "./securiteVersion.js";
import { sha256Hex } from "./securiteDonnees.js";

export const TABLE_MISE_EN_SERVICE = "chantier_mises_en_service_clim";
const COLS = "id, chantier_id, statut, date_intervention, unites, fluide, etancheite, tirage_vide, mesures, technicien, created_at, updated_at, created_by, updated_by, contenu_signe, empreinte, signature_client, signature_technicien, signee_le, signee_par, refait_depuis, photos";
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

// ─── Tâche 5 : signature et « Refaire » ─────────────────────────────────────

/** Blob PNG (tracé de SignatureFicheSecurite) → data URL, stockée dans la ligne. */
export function blobVersDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(r.error || new Error("lecture de l'image impossible"));
    r.readAsDataURL(blob);
  });
}

/**
 * Fait signer une fiche : relit la ligne EN BASE, vérifie qu'elle est
 * toujours le brouillon complet affiché (même updated_at), fige son contenu,
 * calcule l'empreinte, puis passe la fiche en « signee » en une seule
 * écriture. La base vérifie que le contenu figé est celui de la ligne et
 * pose l'heure de signature.
 * → { ligne, erreur }
 */
export async function signerMiseEnService({ id, updatedAtAttendu, chantier, client = null, adresse = null, signatureClient, signatureTechnicien = null, auteur = null }) {
  if (!id) return { ligne: null, erreur: "fiche inconnue" };
  try {
    const { data: ligne, error } = await supabase.from(TABLE_MISE_EN_SERVICE).select(COLS).eq("id", id).maybeSingle();
    if (error) return { ligne: null, erreur: error.message };
    if (!ligne) return { ligne: null, erreur: "fiche introuvable (ou non visible avec vos droits)" };
    if (ligne.statut !== "brouillon") return { ligne, erreur: "la fiche n'est plus en brouillon (déjà signée)" };
    if (updatedAtAttendu && ligne.updated_at !== updatedAtAttendu) return { ligne, erreur: "la fiche a été modifiée par quelqu'un d'autre : rechargez-la avant de faire signer" };
    const manquants = champsManquants(depuisLigne(ligne));
    if (manquants.length) return { ligne, erreur: `champs manquants : ${manquants.join(" ; ")}` };
    const contenu = contenuSigne({ ligne, chantier, client, adresse });
    const empreinte = await sha256Hex(serialisationCanonique(contenu));
    const patch = {
      statut: "signee",
      contenu_signe: contenu,
      empreinte,
      signature_client: valeurSignature(signatureClient),
      signature_technicien: signatureTechnicien ? valeurSignature(signatureTechnicien) : null,
      signee_par: auteur || null,
      updated_by: auteur || null,
    };
    const { data, error: e2 } = await supabase.from(TABLE_MISE_EN_SERVICE).update(patch)
      .eq("id", id).eq("statut", "brouillon").eq("updated_at", ligne.updated_at).select(COLS);
    if (e2) return { ligne: null, erreur: e2.message };
    if (!data || data.length !== 1) return { ligne: null, erreur: "signature non enregistrée : la fiche a changé entre-temps, rechargez-la" };
    return { ligne: data[0], erreur: null };
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}

/**
 * « Refaire une mise en service » : crée une NOUVELLE fiche en brouillon à
 * partir d'une fiche signée (matériel, fluide et technicien repris). La fiche
 * signée reste telle quelle, consultable. → { ligne, erreur }
 */
export async function refaireMiseEnService(ligneSignee, { auteur = null, attestationCapacite = "" } = {}) {
  try {
    const contenu = ficheRefaite(ligneSignee, { attestationCapacite });
    return await creerMiseEnService(ligneSignee.chantier_id, contenu, auteur);
  } catch (e) {
    return { ligne: null, erreur: msg(e) };
  }
}
