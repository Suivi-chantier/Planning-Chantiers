// Worker d'import DXF (page « Plan v2 », tâche 6) : le moteur d'import tourne
// hors du fil de l'écran (≈ 10 s pour un relevé de 5 700 éléments), la page
// reste utilisable. Même fonction que le test de bout en bout
// (scripts/verif-division-ecran-import.mjs) : executerImport → importerDxf.
import { executerImport } from "./importPlan.mjs";

self.onmessage = (e) => {
  const { id, octets, options } = e.data || {};
  let resultat;
  try {
    resultat = executerImport(octets, options);
  } catch (err) {
    resultat = { ok: false, import: null, etat: null, erreur: { code: "IMPORT_INTERNAL_ERROR", message: `Lecture impossible : ${err?.message || err}`, recoverable: false } };
  }
  self.postMessage({ id, resultat });
};
