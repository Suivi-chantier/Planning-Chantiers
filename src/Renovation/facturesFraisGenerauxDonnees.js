// src/Renovation/facturesFraisGenerauxDonnees.js — lectures et écritures
// Supabase des factures de FRAIS GÉNÉRAUX (projet banque-et-factures,
// tâche 6), pour la page « Rapprochement factures ».
//
// Aucun calcul ici : contrôle, ligne à insérer, catégorie proposée et
// regroupements vivent dans facturesFraisGeneraux.mjs. Les écritures ne
// touchent que la table `factures` (jamais facture_bl, facture_frais ni
// facture_couts_chantiers : une facture de frais généraux n'entre dans aucun
// coût chantier — garanti aussi par les déclencheurs SQL).
import { supabase } from "../supabase";
import { ligneFactureFg, STATUT_FG, NATURE_FRAIS_GENERAUX, estCategorieFg } from "./facturesFraisGeneraux.js";
import { refusEnregistrementAvoir } from "./detectionAvoir.js";
import { refusEnregistrementDevise } from "./detectionDevise.js";

const COLONNES = "id, nature, type_document, categorie_fg, fournisseur_id, fournisseur_nom, numero, date_facture, date_echeance, montant_ht, montant_tva, montant_ttc, statut, fichiers, notes, saisi_par, created_at";

/** Factures de frais généraux, plus récentes d'abord. Rend { data, error }. */
export function lireFacturesFraisGeneraux() {
  return supabase.from("factures").select(COLONNES)
    .eq("nature", NATURE_FRAIS_GENERAUX)
    .order("date_facture", { ascending: false, nullsFirst: false })
    .limit(2000);
}

/**
 * Enregistre une facture de frais généraux (statut « enregistrée », ou
 * « validée » si `valider`). Refuse un doublon (même fournisseur, même n°,
 * quelle que soit la nature). Rend { id } ou { erreur }.
 */
export async function enregistrerFactureFraisGeneraux(facture, { saisiPar = null, valider = false, pasUnAvoir = false, nomsFichiers = [], montantsEnEuros = false } = {}) {
  // Un avoir n'est JAMAIS enregistré comme facture : même règle que l'import groupé (detectionAvoir.mjs).
  const refusAvoir = refusEnregistrementAvoir({ valeurs: facture, extraction: facture?.extraction, nomsFichiers, pasUnAvoir });
  if (refusAvoir) return { erreur: refusAvoir, avoir: true };
  // Facture en devise étrangère (detectionDevise.mjs) : enregistrée seulement
  // si « J'ai saisi les montants en euros » est coché (jamais de conversion).
  const refusDevise = refusEnregistrementDevise({ extraction: facture?.extraction, nomsFichiers, montantsEnEuros });
  if (refusDevise) return { erreur: refusDevise, devise: true };
  let ligne;
  try { ligne = ligneFactureFg(facture, { saisiPar, valider }); } catch (e) { return { erreur: e.message }; }
  const { data: doublon, error: eD } = await supabase.from("factures").select("id")
    .eq("fournisseur_id", ligne.fournisseur_id).ilike("numero", ligne.numero).limit(1);
  if (eD) return { erreur: "Contrôle des doublons impossible : " + eD.message };
  if (doublon?.length) return { erreur: "Cette facture existe déjà pour ce fournisseur." };
  const { data, error } = await supabase.from("factures").insert(ligne).select("id").single();
  if (error || !data) return { erreur: "Erreur facture : " + (error?.message || "inconnue") };
  return { id: data.id };
}

/** Passe une facture de frais généraux « enregistrée » à « validée ». */
export async function validerFactureFraisGeneraux(id) {
  const { error } = await supabase.from("factures").update({ statut: STATUT_FG.validee, statut_rapprochement: STATUT_FG.validee })
    .eq("id", id).eq("nature", NATURE_FRAIS_GENERAUX).eq("statut", STATUT_FG.enregistree);
  return error ? { erreur: error.message } : {};
}

/** Change la catégorie d'une facture de frais généraux. */
export async function changerCategorieFraisGeneraux(id, categorie) {
  if (!estCategorieFg(categorie)) return { erreur: "Catégorie inconnue." };
  const { error } = await supabase.from("factures").update({ categorie_fg: categorie })
    .eq("id", id).eq("nature", NATURE_FRAIS_GENERAUX);
  return error ? { erreur: error.message } : {};
}

/** Liens temporaires (15 min) vers les pages archivées d'une facture. */
export async function liensFichiersFacture(fichiers) {
  const chemins = Array.isArray(fichiers) ? fichiers.filter(Boolean) : [];
  const rows = await Promise.all(chemins.map((p) => supabase.storage.from("factures-privees").createSignedUrl(p, 900)));
  return rows.map((r, i) => ({ url: r.data?.signedUrl || null, path: chemins[i] }));
}
