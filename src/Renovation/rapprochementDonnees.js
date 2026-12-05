// src/Renovation/rapprochementDonnees.js — lectures Supabase de l'historique
// de la page « Rapprochement factures » (écran d'accueil).
//
// Partagé par (MÊME CHIFFRE = MÊME SERVICE) :
//   - la page « Rapprochement factures » (RapprochementFactures.jsx) ;
//   - le bloc du jour « Administratif fournisseurs » (projet
//     docs/projets/organisation-par-jour.md, tâche 9), qui ne lit que les
//     factures (lireFacturesHistorique) : les reçus ne sont jamais « à
//     rapprocher ».
// Requêtes déplacées À L'IDENTIQUE de RapprochementFactures.jsx (mêmes
// tables, colonnes, filtres, tris, limites). Aucun calcul ici : la liste et
// les statuts sont dans historiqueRapprochementV1.mjs. Lecture seule.
import { supabase } from "../supabase";
import { idsFournisseurs30j } from "./historiqueRapprochementV1.js";

/** Factures de l'historique, plus récentes d'abord (1 000 au plus). Rend { data, error }. */
export function lireFacturesHistorique() {
  return supabase.from("factures")
    .select("id, fournisseur_id, fournisseur_nom, numero, date_facture, periode, montant_ht, statut, type_document, facture_origine_id, photo_url, fichiers, created_at")
    // Factures de frais généraux (tâche 6, banque-et-factures) : jamais « à
    // rapprocher », listées à part (onglet Frais généraux de la page).
    .neq("nature", "frais_generaux")
    .order("created_at", { ascending: false }).limit(1000);
}

/**
 * Lectures de l'historique complet (factures + reçus comptant / factures
 * directes 30j). Rend { fournisseurs, factures, commandes } (tableaux, vides si
 * la lecture a échoué) et `erreurs` : { factures, recus } (message ou null) —
 * la page dit alors que la liste est illisible ou incomplète, au lieu
 * d'afficher une liste vide comme un résultat.
 */
export async function chargerHistoriqueRapprochement() {
  // Fournisseurs en mode "30j" (facturés directement : une facture par achat,
  // payée à 30 jours). Leurs saisies valent facture -> à afficher ici.
  const { data: fournData, error: eFourn } = await supabase.from("fournisseurs").select("id, mode_paiement");
  const ids30j = idsFournisseurs30j(fournData);

  // Commandes à afficher comme documents de dépense : payées comptant, OU
  // facture directe d'un fournisseur 30j. Jamais celles rattachées à une facture.
  let cq = supabase.from("commandes")
    .select("id, fournisseur_id, fournisseur_nom, doc_numero, doc_type, type_evenement, date_doc, montant_ht, statut_completude, statut_facturation, photo_url, notes, created_at, lignes:commande_lignes(id, libelle, quantite, unite, prix_unitaire, prix_total, chantier_id, lot_id)")
    .is("facture_id", null)
    .neq("source", "migration") // anciennes saisies de l'ancien outil, closes le 30/11/2026 : pas des achats comptant
    .neq("doc_type", "accuse_reception"); // accusé de réception : ni dépense ni livraison
  cq = ids30j.length
    ? cq.or(`statut_facturation.eq.facture,fournisseur_id.in.(${ids30j.join(",")})`)
    : cq.eq("statut_facturation", "facture");

  const [fRes, cRes] = await Promise.all([
    lireFacturesHistorique(),
    cq.order("created_at", { ascending: false }).limit(1000),
  ]);
  // BL d'avant octobre 2026 clos le 30/11/2026 (facture traitée hors appli,
  // note datée posée par la reprise) : ce ne sont pas des achats comptant.
  const commandes = (cRes.data || []).filter(c => !/facture traitée hors appli/i.test(c.notes || ""));
  // Fournisseurs illisibles : les factures directes 30j manquent dans les reçus.
  const erreurs = {
    factures: fRes.error ? (fRes.error.message || String(fRes.error)) : null,
    recus: cRes.error ? (cRes.error.message || String(cRes.error)) : eFourn ? `fournisseurs 30j illisibles (${eFourn.message || eFourn})` : null,
  };
  return { fournisseurs: fournData || [], factures: fRes.data || [], commandes, erreurs };
}

/** Nombre d'identifiants de facture par requête (longueur d'adresse raisonnable). */
const TAILLE_LOT_LIAISONS = 150;

/**
 * Liaisons facture ↔ BL (facture_bl) des factures listées, pour la colonne
 * « BL liés » de la page. LECTURE SEULE, groupée : une requête pour la liste
 * (découpée en lots de 150 factures seulement au-delà). Mêmes colonnes de
 * statut que la fiche d'une facture (statut, resolution) ; le résumé est
 * calculé par liaisonsBlFacture.mjs. Rend { data, error } : en cas d'échec,
 * data = null (la page affiche « BL : lecture impossible », jamais « aucun
 * BL lié »).
 */
export async function lireLiaisonsBlFactures(factureIds = []) {
  const ids = [...new Set((factureIds || []).filter((id) => id != null))];
  if (!ids.length) return { data: [], error: null };
  const lots = [];
  for (let i = 0; i < ids.length; i += TAILLE_LOT_LIAISONS) lots.push(ids.slice(i, i + TAILLE_LOT_LIAISONS));
  const res = await Promise.all(lots.map((lot) => supabase.from("facture_bl")
    .select("id, facture_id, statut, resolution")
    .in("facture_id", lot)
    .limit(10000)));
  const err = res.find((r) => r.error)?.error;
  if (err) return { data: null, error: err };
  return { data: res.flatMap((r) => r.data || []), error: null };
}
