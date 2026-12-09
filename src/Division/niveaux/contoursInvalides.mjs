// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — contours invalides d'un plan (module pur).
// Profero Plan marque à l'import toute polyligne fermée dont le contour est
// invalide (par exemple, qui se croise lui-même : règle R01) ; la validation de
// la géométrie est alors refusée (GEOMETRY_INVALID). Aucune opération du plan
// ne lève ce blocage (décision du 09/12/2026 : comme l'original) : le contour se
// corrige dans le DXF, puis le relevé est réimporté. Ici : la liste à corriger
// (identifiant, calque, type), d'après les références du blocage.
// ─────────────────────────────────────────────────────────────────────────────
import { blocagesGeometrie } from "../import/etatPlan.mjs";

export const CONSIGNE_CONTOURS_INVALIDES = "À corriger dans le fichier DXF (logiciel de dessin), puis réimporter le relevé.";

/**
 * Contours invalides à corriger → [{ id, calque, type (element_type, null = sans type), message }],
 * dans l'ordre du blocage GEOMETRY_INVALID (au plus 50, comme l'original).
 */
export function contoursInvalides(etat) {
  if (!etat?.objects) return [];
  const b = blocagesGeometrie(etat).blocages.find((x) => x.code === "GEOMETRY_INVALID");
  return (b?.refs || []).map((id) => {
    const o = etat.objects[id];
    const e = o.properties.geometry_error || {};
    return { id, calque: o.layer ?? null, type: o.element_type ?? null, message: e.message ?? e.code ?? null };
  });
}
