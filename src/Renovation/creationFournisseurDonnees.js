// src/Renovation/creationFournisseurDonnees.js — création d'un fournisseur
// depuis un document lu, commune à « Rapprochement factures » et « Scanner un
// document ». Seule écriture : une ligne dans la table `fournisseurs`
// (déjà accessible en écriture au bureau par la policy existante).
// Règles (anti-doublon, TVA Profero exclue, champs) : creationFournisseur.mjs.
import { supabase } from "../supabase";
import { controlerNouveauFournisseur, ligneFournisseurACreer, tvaFournisseurValide, messageFournisseurExistant } from "./creationFournisseur.js";
import { normTva } from "../fournisseursNoms.js";

const COLONNES_DOUBLON = "id, nom, tva_intracom, regles_numero";

/**
 * Crée le fournisseur après un contrôle anti-doublon sur la liste À JOUR de
 * la base (pas seulement celle chargée à l'ouverture de la page).
 * @param {{ nom: string, tva: string }} brouillon
 * @param {{ colonnes?: string, confirmeProche?: boolean }} options
 *   colonnes : colonnes renvoyées pour le fournisseur créé ou existant.
 * @returns {Promise<{ fournisseur?: object, existant?: { fournisseur, par }, erreur?: string }>}
 *   fournisseur : créé ; existant : déjà présent (rien n'a été créé).
 */
export async function creerFournisseur(brouillon, { colonnes = "id, nom, tva_intracom", confirmeProche = false } = {}) {
  const { data: liste, error: eL } = await supabase.from("fournisseurs").select(COLONNES_DOUBLON);
  if (eL) return { erreur: "Vérification des fournisseurs existants impossible : " + eL.message + ". Rien n'a été créé." };
  const c = controlerNouveauFournisseur(brouillon, liste || [], { confirmeProche });
  if (!c.ok) {
    if (!c.existant.fournisseur) return { erreur: c.erreur };
    const { data: ex } = await supabase.from("fournisseurs").select(colonnes).eq("id", c.existant.fournisseur.id).maybeSingle();
    return { existant: { fournisseur: ex || c.existant.fournisseur, par: c.existant.par }, erreur: c.erreur };
  }
  const { data: nf, error } = await supabase.from("fournisseurs").insert(ligneFournisseurACreer(brouillon)).select(colonnes).single();
  if (error || !nf) {
    // Créé entre-temps par quelqu'un d'autre (index unique sur le n° de TVA) : on le propose.
    const tva = tvaFournisseurValide(brouillon?.tva);
    if (error?.code === "23505" && tva) {
      const { data: tous } = await supabase.from("fournisseurs").select(colonnes);
      const ex = (tous || []).find((f) => normTva(f.tva_intracom) === tva);
      if (ex) {
        const existant = { fournisseur: ex, par: "tva" };
        return { existant, erreur: messageFournisseurExistant(existant) };
      }
    }
    return { erreur: "Création impossible : " + (error?.message || "erreur inconnue") };
  }
  return { fournisseur: nf };
}
