// src/Renovation/blEnAttenteDonnees.js — lectures Supabase de la page
// « BL en attente de facture » (projet rapprochement-factures, tâche 15).
// Lecture seule, avec le client du navigateur. Aucun calcul ici : la liste,
// l'ancienneté et les totaux sont dans blEnAttente.mjs.
import { supabase } from "../supabase";
import { chargerChantiers } from "./chantiersDonnees";

/**
 * Rend { commandes, facturesBl, fournisseurs, chantiers, erreur } : tableaux
 * (vides si la lecture a échoué) et `erreur` (message de la première lecture
 * en échec, sinon null). La page n'affiche aucune liste tant qu'il y a une
 * erreur : une lecture ratée ne doit pas ressembler à « aucun BL en attente ».
 */
export async function chargerBlEnAttente() {
  const [cRes, blRes, fRes, chantiers] = await Promise.all([
    // Même filtre que le rapprochement des factures (documents encore
    // rattachables) ; bons de commande / accusés écartés par le module.
    supabase.from("commandes")
      .select("id, fournisseur_id, fournisseur_nom, doc_type, doc_numero, date_doc, montant_ht, source, statut_facturation, facture_id, remplace_par_id, created_at, lignes:commande_lignes(chantier_id, prix_total)")
      .eq("statut_facturation", "en_attente_facture")
      .is("facture_id", null).is("remplace_par_id", null)
      .limit(5000),
    supabase.from("facture_bl").select("commande_id").not("commande_id", "is", null).limit(10000),
    supabase.from("fournisseurs").select("id, nom"),
    chargerChantiers({ inclureArchives: true }).catch(() => null),
  ]);
  const erreur = [cRes, blRes, fRes].map((r) => r?.error).find(Boolean);
  return {
    commandes: cRes?.data || [],
    facturesBl: blRes?.data || [],
    fournisseurs: fRes?.data || [],
    chantiers: chantiers || [],
    erreur: erreur ? (erreur.message || String(erreur)) : (chantiers == null ? "liste des chantiers illisible" : null),
  };
}
