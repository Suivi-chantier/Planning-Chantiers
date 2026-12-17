// Profero Plan — pièces qui se recouvrent, avec la surface recouverte (projet
// plan-decoupe-premiers-retours, tâche 1). Module PUR (aucune base, aucune
// horloge) ; façade chevauchements.js.
//
// Le rapport de préparation (generateur/preparation.mjs, blocage ROOMS_OVERLAP)
// dit COMBIEN de paires de pièces se chevauchent et lesquelles (`refs`), sans
// garder la surface recouverte. Pour que la barre d'avancement puisse écrire
// « Pièce à définir 2 et Pièce à définir 3 se recouvrent sur environ 45 m² »,
// les paires sont recalculées ici avec EXACTEMENT les mêmes fonctions que la
// préparation (polygonesPieces, intersecte, intersection, aire) et la même
// tolérance (OVERLAP_TOLERANCE_M2). Affichage seulement : aucun moteur ne lit
// ce résultat, la préparation et ses réponses de référence ne changent pas.
import { OVERLAP_TOLERANCE_M2, polygonesPieces } from "../generateur/preparation.mjs";
import { aire, intersecte, intersection } from "../geometrie/geometrie.mjs";

/**
 * Paires de pièces qui se recouvrent parmi `ids` (toutes les pièces si absent) :
 * [{ a, b, surface_m2 }], dans l'ordre des identifiants (celui de la préparation).
 * Plan illisible → [] ; une paire dont la géométrie est illisible n'est pas affirmée.
 */
export function chevauchementsPieces(plan, ids = null) {
  let polys;
  try { polys = polygonesPieces({ objects: plan?.objects || {} }); } catch { return []; }
  const cles = (ids || Object.keys(polys)).filter((k) => polys[k]).sort();
  const out = [];
  for (let i = 0; i < cles.length; i += 1) {
    for (let j = i + 1; j < cles.length; j += 1) {
      try {
        const a = polys[cles[i]], b = polys[cles[j]];
        if (!intersecte(a, b)) continue;
        const s = aire(intersection(a, b));
        if (s > OVERLAP_TOLERANCE_M2) out.push({ a: cles[i], b: cles[j], surface_m2: s });
      } catch { /* géométrie illisible */ }
    }
  }
  return out;
}
