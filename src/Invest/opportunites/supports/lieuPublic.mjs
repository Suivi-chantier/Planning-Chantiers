// src/Invest/opportunites/supports/lieuPublic.mjs — libellé du lieu public
// d'une opportunité : « ville · secteur », ou une seule fois quand le secteur
// public répète la ville (tâche 3j réseaux : « Sablé-sur-sarthe ·
// Sablé-sur-sarthe » sur la page publique).
//
// Module PUR : aucun import, aucune base, aucune horloge. Façade : `lieuPublic.js`.
// Une seule règle pour tous les rendus : page publique (bandeau, bloc
// Localisation), aperçu de lien (titre Open Graph), texte de publication,
// bloc Localisation de la fiche et du mémorandum. Les données figées ne sont
// jamais modifiées : seul l'affichage regroupe.

const propre = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** Forme de comparaison : sans casse, sans accents, sans espaces (ni tirets ni apostrophes). */
export function cleLieu(v) {
  return propre(v).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[\s\-'’.]/g, "");
}

/** Vrai quand les deux libellés désignent le même lieu (« Sablé-sur-sarthe » = « sable sur Sarthe »). */
export function memeLieu(a, b) {
  const ka = cleLieu(a);
  return !!ka && ka === cleLieu(b);
}

/**
 * Parties à afficher, dans l'ordre ville puis secteur ; le secteur n'apparaît
 * pas s'il répète la ville. Rien d'inventé : un libellé vide est omis.
 */
export function partiesLieu(ville, secteur) {
  const v = propre(ville), s = propre(secteur);
  if (v && s && memeLieu(v, s)) return [v];
  return [v, s].filter(Boolean);
}

/** « ville · secteur », ou un seul des deux (égaux ou l'autre absent), ou "" . */
export function lieuPublic(ville, secteur, separateur = " · ") {
  return partiesLieu(ville, secteur).join(separateur);
}
