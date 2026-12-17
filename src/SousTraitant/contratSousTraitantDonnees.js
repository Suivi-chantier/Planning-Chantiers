// src/SousTraitant/contratSousTraitantDonnees.js — espace sous-traitant : CONTRAT DE SOUS-TRAITANCE
// (projet « Espace sous-traitant, suite », tâche 4).
//
// Aucun accès direct au stockage ni aux tables (la base les refuse au sous-traitant) :
//   - savoir si le contrat est déposé : fonction de la base sous_traitant_contrat_chantier
//     (son chantier seulement ; 42501 pour tout autre compte) ;
//   - l'ouvrir : fonction serveur « sous-traitant-depot », action « contrat_url », qui rappelle la
//     même fonction de la base avec le jeton du sous-traitant puis rend une adresse signée de
//     5 minutes vers ce seul fichier.
// Règles et messages : contratSousTraitantVue.mjs (module pur).
import { supabase } from "../supabase";
import { lectureContrat, resultatOuvertureContrat } from "./contratSousTraitantVue.js";

const FONCTION = "sous-traitant-depot";

/** Corps JSON d'une réponse en erreur de la fonction serveur (FunctionsHttpError), si lisible. */
async function corpsErreur(error) {
  try {
    const r = error?.context;
    if (r && typeof r.clone === "function") return await r.clone().json();
  } catch { /* corps illisible */ }
  return null;
}

/** Le contrat de ce chantier est-il déposé ? (nom et date seulement) */
export async function lireContrat(chantierId) {
  let r;
  try { r = await supabase.rpc("sous_traitant_contrat_chantier", { p_chantier_id: chantierId }); } catch { r = null; }
  return lectureContrat(r);
}

/** Adresse signée (5 minutes) du contrat de ce chantier. Rend { ok, url } ou { ok: false, message, indisponible }. */
export async function adresseContrat(chantierId) {
  let r;
  try { r = await supabase.functions.invoke(FONCTION, { body: { action: "contrat_url", chantierId } }); }
  catch (e) { r = { data: null, error: e || { message: "réseau" } }; }
  return resultatOuvertureContrat(r, r?.error ? await corpsErreur(r.error) : null);
}
