// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — écran Contraintes (tâche 10) : validations du niveau.
//
// Les modifications du plan passent toutes par executerActionPlan
// (editionPlanDonnees.js : versions, annuler / rétablir, jalons, conflits).
// Ici : lecture des validations du niveau et validation technique, comme
// POST …/validations/technical de Profero Plan :
//   lire la version courante → vérifier qu'elle est celle affichée (sinon
//   conflit, rien n'est écrit) → calcul pur (contraintes/validationNiveau.mjs)
//   → ajouter la ligne dans division_validations_niveau (ajout seul), même
//   refusée (l'original l'enregistrait aussi, puis répondait VALIDATION_REFUSED).
// Chaque fonction renvoie { …, erreur } et ne lève pas.
// ─────────────────────────────────────────────────────────────────────────────
import { enregistrerValidation, listerValidations, lireVersionCourante } from "./planDonnees.js";
import { conflitVersion, derniereValidation, estCourante, validationTechnique } from "../contraintes/validationNiveau.js";
import { numeroEtat } from "../etat/versions.mjs";

/** Validations d'un niveau (géométrie et technique, la plus récente d'abord) → { validations, erreur }. */
export const lireValidationsNiveau = (client, niveauId) => listerValidations(client, niveauId);

/**
 * Validation technique du niveau sur la version affichée `versionBase`
 * → { validation (ligne enregistrée), conflit, erreur }.
 * Une validation refusée est enregistrée et renvoyée (statut REFUSED, bloquants listés).
 */
export async function validerTechniqueNiveau(client, { etudeId, niveauId, versionBase, note = null }) {
  const cur = await lireVersionCourante(client, niveauId);
  if (cur.erreur) return { validation: null, conflit: false, erreur: cur.erreur };
  if (!cur.version) return { validation: null, conflit: false, erreur: "Aucun plan pour ce niveau." };
  const conflit = conflitVersion(versionBase, cur.version.version);
  if (conflit) return { validation: null, conflit: true, erreur: `${conflit.message} Rechargez.` };
  const lues = await listerValidations(client, niveauId, "GEOMETRY");
  if (lues.erreur) return { validation: null, conflit: false, erreur: lues.erreur };
  const geometrie = derniereValidation(lues.validations, "GEOMETRY");
  const r = validationTechnique(cur.version.etat, estCourante(geometrie, cur.version));
  const e = await enregistrerValidation(client, {
    etudeId, niveauId, type: "TECHNICAL", versionPlan: cur.version.version, versionEtat: numeroEtat(cur.version),
    statut: r.statut, bloquants: r.bloquants, reserves: r.reserves, details: r.details, note: note || null,
  });
  return { validation: e.validation, conflit: false, erreur: e.erreur };
}
