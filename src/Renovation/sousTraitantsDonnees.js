// src/Renovation/sousTraitantsDonnees.js — lectures et écritures des
// sous-traitants pour le bloc « Exécution » de la fiche chantier (projet
// Chantiers sous-traités, tâche 2). Un sous-traitant est une ligne de
// `fournisseurs` (marque est_sous_traitant) ; aucune autre table n'est écrite.
//
// Création rapide : MÊME circuit que Rapprochement factures et « Scanner un
// document » (creerFournisseur : anti-doublon sur la liste à jour, puis
// insertion de ligneFournisseurACreer), avec la seule marque sous-traitant en
// plus. Le chantier, lui, s'enregistre par le circuit des chantiers
// (saveConfig("chantiers") → chantiersTables.mjs), pas ici.
import { supabase } from "../supabase";
import { creerFournisseur } from "./creationFournisseurDonnees";

export const COLONNES_SOUS_TRAITANT = "id, nom, est_sous_traitant";

/** Fournisseurs (id, nom, marque) : la liste du bloc est filtrée par optionsSousTraitants. */
export async function chargerFournisseursSousTraitance() {
  const { data, error } = await supabase.from("fournisseurs").select(COLONNES_SOUS_TRAITANT).order("nom");
  if (error) return { fournisseurs: [], erreur: "Lecture des sous-traitants impossible : " + error.message };
  return { fournisseurs: data || [], erreur: null };
}

/**
 * Crée un sous-traitant par son nom seul (autres champs vides).
 * @returns {Promise<{ fournisseur?: object, existant?: { fournisseur, par }, erreur?: string }>}
 */
export async function creerSousTraitantRapide(nom, { confirmeProche = false } = {}) {
  return creerFournisseur({ nom, tva: "", sousTraitant: true }, { colonnes: COLONNES_SOUS_TRAITANT, confirmeProche });
}

/** Marque un fournisseur existant comme sous-traitant (choisi après un « existe déjà »). */
export async function marquerSousTraitant(id) {
  const { data, error } = await supabase.from("fournisseurs").update({ est_sous_traitant: true })
    .eq("id", id).select(COLONNES_SOUS_TRAITANT).single();
  if (error || !data) return { erreur: "Marquage impossible : " + (error?.message || "fournisseur introuvable") };
  return { fournisseur: data };
}
