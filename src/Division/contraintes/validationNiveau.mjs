// Validation technique d'un niveau et statut du niveau — réécriture PURE de
// app/persistence/validation.py de Profero Plan (validate_technical, level_status, _is_current).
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

const tri = (vs) => [...(vs || [])].sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));

/** Dernière validation d'un type (la plus récente), ou null. */
export function derniereValidation(validations, type) {
  return tri(validations).find((v) => v.type === type) || null;
}

/** Numéro d'état d'une version (version_etat, à défaut le numéro de version). */
export const numeroEtat = (version) => (version ? (version.version_etat ?? version.version) : null);

/** Une validation vaut pour la version courante : non refusée ET faite sur le même état (_is_current). */
export function estCourante(v, version) {
  return !!v && v.statut !== "REFUSED" && v.version_etat === numeroEtat(version);
}

function statutType(v, version) {
  if (estCourante(v, version)) return v.statut;
  if (v && v.statut !== "REFUSED") return "STALE";
  return v ? v.statut : "NONE";
}

/**
 * Statut du niveau (level_status) : { plan_version, state_version, geometry: { status,
 * validated_version }, technical: {…}, available_for_generator, technically_validated }.
 * status : NONE | VALIDATED | VALIDATED_WITH_RESERVES | REFUSED | STALE (à revalider).
 */
export function statutNiveau(validations, version) {
  const g = derniereValidation(validations, "GEOMETRY");
  const t = derniereValidation(validations, "TECHNICAL");
  return {
    plan_version: version?.version ?? null,
    state_version: numeroEtat(version),
    geometry: { status: statutType(g, version), validated_version: g ? g.version_plan : null },
    technical: { status: statutType(t, version), validated_version: t ? t.version_plan : null },
    available_for_generator: estCourante(g, version),
    technically_validated: estCourante(t, version),
  };
}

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

/** Libellés des statuts (écran). */
export const LIBELLE_STATUT = Object.freeze({
  NONE: "non validée", VALIDATED: "validée", VALIDATED_WITH_RESERVES: "validée avec réserves",
  REFUSED: "refusée", STALE: "à revalider (plan modifié)",
});
