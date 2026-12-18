// Validation TECHNIQUE d'un niveau — réécriture PURE de app/persistence/validation.py de
// Profero Plan (validate_technical). La validation de la géométrie, le statut du niveau
// (level_status, _is_current) et les libellés viennent de la tâche 7 (niveaux/validationNiveau.mjs).
//
// - GEOMETRY (tâche 7) : la géométrie est exploitable ; préalable du générateur et de la validation
//   technique.
// - TECHNICAL : l'utilisateur atteste avoir revu éléments et contraintes. Les inconnues restent des
//   RÉSERVES listées (jamais converties en conformité) : statut VALIDATED_WITH_RESERVES.
// Toute modification du plan (nouvel état) rend une validation caduque (« STALE »).
//
// Les validations arrivent en paramètre (lignes de division_validations_niveau : type, statut,
// version_plan, version_etat, bloquants, reserves, created_at). Module pur : ni base, ni horloge.

import { blocagesGeometrie, revue } from "../import/etatPlan.mjs";

// Statut du niveau, dernière validation, validation « courante » et libellés : ceux de la tâche 7
// (niveaux/validationNiveau.mjs, un seul service pour la géométrie et le statut).
export { statutNiveau, derniereValidation, estCourante, conflitVersion, LIBELLES_STATUT } from "../niveaux/validationNiveau.mjs";

/**
 * Ce que regarde la validation technique, en clair (même règle que validationTechnique ci-dessous) :
 * affiché sous la barre d'avancement et dans la section « Validation technique du niveau ».
 */
export const REGLE_VALIDATION_TECHNIQUE = "La validation technique est refusée tant qu'un élément proposé ou une contrainte n'est pas confirmé. "
  + "Les inconnues (nature des murs, hauteurs sous plafond, valeurs de contraintes) n'empêchent pas de valider : "
  + "le niveau est alors validé avec réserves, jamais déclaré conforme.";

/** Revue de l'état (review) avec les blocages de la géométrie (geometry_blockers), comme l'API d'origine. */
export function revueNiveau(etat) {
  return { ...revue(etat), geometry_blockers: blocagesGeometrie(etat).blocages };
}

/**
 * Validation technique (validate_technical) → { statut, bloquants, reserves, details }.
 * `geometrieCourante` : vrai si la dernière validation de la géométrie vaut pour cet état.
 */
export function validationTechnique(etat, geometrieCourante) {
  const bloquants = [];
  if (!geometrieCourante) {
    bloquants.push({ code: "GEOMETRY_NOT_VALIDATED", message: "La géométrie de cet état du plan doit d'abord être validée.", refs: [] });
  }
  const rv = revue(etat);
  if (rv.unconfirmed_count) {
    bloquants.push({ code: "ELEMENTS_UNCONFIRMED", message: `${rv.unconfirmed_count} élément(s) proposé(s) non confirmé(s).`,
      refs: Object.values(rv.unconfirmed_elements).flat().slice(0, 100) });
  }
  if (rv.unconfirmed_constraints.length) {
    bloquants.push({ code: "CONSTRAINTS_UNCONFIRMED", message: "Contraintes non confirmées.", refs: rv.unconfirmed_constraints });
  }
  const reserves = [];
  if (rv.walls_structure_unknown.length) {
    reserves.push({ code: "STRUCTURE_UNKNOWN", message: `${rv.walls_structure_unknown.length} mur(s) de nature structurelle inconnue.`,
      refs: rv.walls_structure_unknown.slice(0, 100) });
  }
  if (rv.rooms_without_ceiling_height.length) {
    reserves.push({ code: "CEILING_HEIGHT_UNKNOWN", message: "Hauteurs sous plafond inconnues : surfaces habitables et volumes non certifiables.",
      refs: rv.rooms_without_ceiling_height });
  }
  if (rv.constraints_with_unknown_values.length) {
    reserves.push({ code: "VALUES_UNKNOWN", message: "Valeurs de contraintes inconnues.",
      refs: rv.constraints_with_unknown_values.map((x) => x.stable_id) });
  }
  const statut = bloquants.length ? "REFUSED" : reserves.length ? "VALIDATED_WITH_RESERVES" : "VALIDATED";
  return { statut, bloquants, reserves, details: { review: rv } };
}
