// ─────────────────────────────────────────────────────────────────────────────
// chantierNosEquipes — LA règle « ce chantier concerne-t-il nos équipes ? »
// (projet « Chantiers sous-traités », tâche 6 ; docs/projets/chantiers-sous-traites.md,
// étape 4).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. La
// façade chantierNosEquipes.js le rend au front ; le serveur (api/) importe ce
// .mjs.
//
// Seconde règle, posée À CÔTÉ de chantierActif.mjs (qui ne change pas) :
//   chantier « nos équipes » = chantier actif (estChantierActif, mêmes
//   options) ET non sous-traité (estSousTraite).
// Un chantier sous-traité reste un chantier actif : opérations, facturation,
// visites de chantier, Bilan et fiche chantier continuent de passer par
// estChantierActif() et le gardent. Seuls les écrans réservés à nos équipes
// passent par cette règle-ci (liste contrôlée par
// scripts/verif-chantier-nos-equipes.mjs).
//
// Portée : listes de CHOIX et listes de TRAVAIL (chantier à choisir, liste de
// l'espace ouvrier, articles à commander, objectifs de la semaine). Jamais un
// total d'heures déjà saisies : un historique ne disparaît pas.
//
// Chantier interne (mode_execution absent, 'interne' ou inconnu) : résultat
// strictement identique à estChantierActif().
// ─────────────────────────────────────────────────────────────────────────────

import { estChantierActif } from "./chantierActif.mjs";
import { estSousTraite } from "./sousTraitance.mjs";

/**
 * LA règle. `options` : celles de estChantierActif ({ inclureTermines }),
 * transmises telles quelles.
 */
export function estChantierNosEquipes(chantier, options) {
  return estChantierActif(chantier, options) && !estSousTraite(chantier);
}

/** Filtre une liste (non-tableau → liste vide). Conserve l'ordre. */
export function filtrerChantiersNosEquipes(chantiers, options) {
  return Array.isArray(chantiers) ? chantiers.filter((c) => estChantierNosEquipes(c, options)) : [];
}

/**
 * Identifiants (texte) des chantiers sous-traités d'une liste. Sert aux
 * listes de travail rangées par chantier_id (phasages des commandes à
 * passer) : on écarte les lignes d'un chantier sous-traité CONNU, sans rien
 * changer pour une ligne dont le chantier n'est pas dans la liste.
 */
export function idsChantiersSousTraites(chantiers) {
  const ids = new Set();
  for (const c of Array.isArray(chantiers) ? chantiers : []) {
    if (c && c.id != null && estSousTraite(c)) ids.add(String(c.id));
  }
  return ids;
}
