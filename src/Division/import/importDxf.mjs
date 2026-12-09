// Import DXF de la division de bâtiments (point d'entrée, module pur).
// Réécriture en JavaScript de l'import DXF de Profero Plan (importers/dxf.py, classify.py,
// reconstruct.py, avec la lecture d'ezdxf), pour la page « Plan v2 ». Voir README.md.
//
// Usage (écran d'import) :
//   const r = importerDxf(octets, { unites, correspondance, groupePlan });
//   if (!r.ok) afficher(r.erreur.message);              // { code, message, field, recoverable, geometry_refs }
//   const etat = etatDepuisImport(r.import);             // objets obj-0001… (état initial du plan)
//   const analyse = analyserPlan(etat, niveau);          // contrôles, blocages, revue, sortie 3D

import { importerDxfBrut, ErreurImport } from "./importeur.mjs";

export { importerDxfBrut, ErreurImport, texteBrutMtext, INSUNITS_TO_M, INSUNITS_NAME, UNITES, FLATTEN_TOLERANCE_M } from "./importeur.mjs";
export { VERSION_CLASSIFIEUR, TYPES_ELEMENTS, classerNom, classerCalque, classerBloc, verifierCorrespondance } from "./classification.mjs";
export { etatDepuisImport, controlesGeometrie, blocagesGeometrie, statutApresValidation, revue, sortieParametrique, analyserPlan, statutMur, contraintesDe } from "./etatPlan.mjs";
export { lireDxf, ErreurDxf } from "./dxfLecture.mjs";

/**
 * Import d'un fichier DXF. Renvoie { ok: true, import } (format des réponses de référence :
 * unités, transformation, calques, éléments obj-0001…, rapport) ou { ok: false, erreur }.
 */
export function importerDxf(donnees, options = {}) {
  try {
    return { ok: true, import: importerDxfBrut(donnees, options) };
  } catch (e) {
    if (e instanceof ErreurImport) return { ok: false, erreur: e.erreur };
    throw e;
  }
}
