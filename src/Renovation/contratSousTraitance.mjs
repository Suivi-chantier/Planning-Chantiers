// ─────────────────────────────────────────────────────────────────────────────
// contratSousTraitance — contrat de sous-traitance réalisé par Profero, déposé
// dans le bloc « Exécution » de la fiche chantier (projet « Espace
// sous-traitant, suite », tâche 4 ; docs/projets/espace-sous-traitant-suite.md).
//
// Même mécanique que le devis du sous-traitant (devisSousTraitant.mjs) : le
// PDF est rangé dans le bucket privé « chantier-documents », dossier
// sous-traitance-contrat/<chantier>/ ; sa fiche (chemin, nom, date, auteur)
// est gardée dans le chantier, clé `contrat_sous_traitance` (colonne jsonb
// `donnees`, par chantiersTables.mjs : aucune colonne ajoutée). Aucune lecture
// automatique de montant : un contrat n'écrit jamais montant_sous_traite_ht.
//
// Le sous-traitant l'ouvre depuis son espace : la base (fonction
// sous_traitant_contrat_chantier) ne rend que le chemin rangé dans CE dossier,
// pour SON chantier ; d'où la règle du dossier, identique ici, dans la base et
// dans la fonction serveur sous-traitant-depot (regles.mjs).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : contratSousTraitance.js.
// ─────────────────────────────────────────────────────────────────────────────

import { libelleDepot } from "./devisSousTraitant.mjs";

const txt = (v) => (v == null ? "" : String(v));
const texteOuNull = (v) => { const s = txt(v).trim(); return s || null; };

/** Clé du chantier qui porte la fiche du contrat (rangée dans `donnees`). */
export const CLE_CONTRAT_SOUS_TRAITANCE = "contrat_sous_traitance";

/** Le contrat se dépose en PDF seulement. */
export const ACCEPT_CONTRAT = "application/pdf,.pdf";

export const MESSAGE_CONTRAT_REFUSE = "Fichier refusé : déposez le contrat en PDF.";

/** Dossier du bucket chantier-documents où ranger le contrat d'un chantier. */
export function dossierContratSousTraitance(chantierId) {
  const id = txt(chantierId).trim().replace(/[^A-Za-z0-9_-]+/g, "_");
  return id ? `sous-traitance-contrat/${id}` : null;
}

/** Un fichier peut-il être déposé comme contrat ? (PDF seulement) */
export function fichierContratAccepte(fichier) {
  if (!fichier) return false;
  return txt(fichier.type).toLowerCase() === "application/pdf" || /\.pdf$/i.test(txt(fichier.name));
}

/**
 * Fiche du contrat enregistrée sur le chantier, ou null s'il n'y en a pas.
 * @returns {{ chemin, nom, taille, deposeLe, deposePar } | null}
 */
export function contratDuChantier(chantier) {
  const d = chantier && typeof chantier === "object" ? chantier[CLE_CONTRAT_SOUS_TRAITANCE] : null;
  if (!d || typeof d !== "object" || !texteOuNull(d.chemin)) return null;
  return {
    chemin: txt(d.chemin).trim(),
    nom: texteOuNull(d.nom) || "contrat.pdf",
    taille: Number.isFinite(Number(d.taille)) ? Number(d.taille) : null,
    deposeLe: texteOuNull(d.depose_le),
    deposePar: texteOuNull(d.depose_par),
  };
}

/**
 * Champs à écrire sur le chantier après le dépôt d'un contrat (remplace la
 * fiche précédente). `deposeLe` : horodatage fourni par l'appelant (module
 * sans horloge). N'écrit jamais de montant.
 */
export function champsDepotContrat({ depot, deposeLe = null, deposePar = null } = {}) {
  if (!depot || !texteOuNull(depot.path)) return null;
  return {
    [CLE_CONTRAT_SOUS_TRAITANCE]: {
      chemin: txt(depot.path).trim(),
      nom: texteOuNull(depot.nom) || "contrat.pdf",
      taille: Number.isFinite(Number(depot.taille)) ? Number(depot.taille) : null,
      type: texteOuNull(depot.type),
      depose_le: texteOuNull(deposeLe),
      depose_par: texteOuNull(deposePar),
    },
  };
}

/** Date de dépôt lisible (« déposé le 17/12/2026 par … ») : même libellé que le devis. */
export const libelleDepotContrat = libelleDepot;
