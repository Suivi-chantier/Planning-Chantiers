// lignesCoutChantier — quelles lignes de commande entrent dans le coût d'un
// chantier (projet rapprochement-factures, tâche 9, §6 cas 5.4).
//
// Décision de François du 28/11/2026 : « pas du tout dans le coût ». Un bon de
// commande ou un accusé de réception est un ENGAGEMENT (on a commandé), pas un
// coût réel. Seuls ses BL, tickets ou la facture entrent dans le coût
// chantier, sans exception. Les 9 bons « payé » sans autre document ont été
// retypés en tickets le 30/11/2026 : ils restent dans le coût.
//
// Critère unique : `estEngagement` de rapprochementFactures.mjs (bon_commande,
// accuse_reception) — le même que pour le rapprochement des factures.
//
// Le type du document est lu sur l'en-tête de commande joint à la ligne
// (`commande.doc_type`, ou `commandes.doc_type` selon l'alias de la
// lecture). Une ligne SANS en-tête joint (ajustement de facture ajouté par un
// chargeur, ancienne ligne) n'est pas un engagement : elle reste comptée.
// Chaque lecture de lignes qui alimente un coût doit donc joindre
// `doc_type` (contrôlé par scripts/verif-cout-chantier-engagements.mjs).
//
// Appliqué à la source, dans src/chantierFinance.mjs (coût matériaux, marges,
// reste à commander, marge à une date, marge de la semaine) et dans la série
// des dépenses du diagramme financier : tous les écrans qui affichent ces
// chiffres restent cohérents.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : lignesCoutChantier.js.
import { estEngagement } from "./rapprochementFactures.mjs";

/** Type du document d'achat d'une ligne (null si l'en-tête n'est pas joint). */
export function typeDocumentLigne(ligne) {
  const t = ligne?.commande?.doc_type ?? ligne?.commandes?.doc_type ?? ligne?.doc_type ?? null;
  return t == null || t === "" ? null : t;
}

/** La ligne appartient-elle à un bon de commande / accusé de réception ? */
export const estLigneEngagement = (ligne) => estEngagement({ doc_type: typeDocumentLigne(ligne) });

/** Lignes qui entrent dans le coût chantier (engagements retirés). */
export function lignesDeCout(lignes) {
  if (!Array.isArray(lignes)) return [];
  return lignes.some(estLigneEngagement) ? lignes.filter((l) => !estLigneEngagement(l)) : lignes;
}

/** Lignes d'engagement (bons de commande / accusés), hors coût — pour information. */
export function lignesEngagement(lignes) {
  return Array.isArray(lignes) ? lignes.filter(estLigneEngagement) : [];
}
