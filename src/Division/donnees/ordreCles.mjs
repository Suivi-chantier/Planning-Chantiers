// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — ordre des clés conservé malgré jsonb. Module pur.
//
// Une colonne jsonb range les clés d'un objet par longueur puis ordre binaire ;
// Profero Plan garde l'ordre d'insertion, dont dépendent certains calculs (ordre
// des listes de la revue, des règles, du bilan, égalités « première rencontrée »).
// À l'écriture, l'ordre des clés de l'objet et des dictionnaires indiqués est
// enregistré sous `_ordre_cles` ; à la lecture, il est rétabli puis retiré.
// Lignes anciennes sans `_ordre_cles` : l'ordre lu est gardé.
// Service unique : variantes (redecoupage/etatBase.mjs), état du plan
// (planDonnees.js), données des fiches du relevé (reglagesDonnees.js, releveDonnees.js).
// ─────────────────────────────────────────────────────────────────────────────
export const CLE_ORDRE = "_ordre_cles";
const CLE_ETAT = "_etat"; // ordre des clés de l'objet lui-même

/** Objet → copie portant `_ordre_cles` (ordre de ses clés et de celles des dictionnaires `dicts`). */
export function avecOrdreCles(obj, dicts = []) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj;
  const { [CLE_ORDRE]: _ancien, ...st } = obj;
  return { ...st, [CLE_ORDRE]: { [CLE_ETAT]: Object.keys(st),
    ...Object.fromEntries(dicts.filter((k) => st[k] && typeof st[k] === "object").map((k) => [k, Object.keys(st[k])])) } };
}

/** Objet lu en base → ordre des clés rétabli, `_ordre_cles` retiré (null / non-objet : rendu tel quel). */
export function sansOrdreCles(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj;
  const { [CLE_ORDRE]: ordre, ...st } = obj;
  const { [CLE_ETAT]: haut = [], ...dicts } = ordre ?? {};
  for (const [k, cles] of Object.entries(dicts)) {
    if (st[k] && typeof st[k] === "object") st[k] = Object.fromEntries([...cles.filter((c) => c in st[k]), ...Object.keys(st[k]).filter((c) => !cles.includes(c))].map((c) => [c, st[k][c]]));
  }
  return Object.fromEntries([...haut.filter((k) => k in st), ...Object.keys(st).filter((k) => !haut.includes(k))].map((k) => [k, st[k]]));
}
