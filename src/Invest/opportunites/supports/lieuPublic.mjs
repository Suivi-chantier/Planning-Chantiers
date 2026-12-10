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
//
// Tâche P2c réseaux (décision de Matthieu du 10/12/2026) : la VILLE affichée
// suit les majuscules des noms de communes (« Sablé-sur-sarthe » →
// « Sablé-sur-Sarthe », « ANGERS » → « Angers ») : `majusculesCommune`.
// Mise en forme à l'affichage seulement (versions figées et base inchangées).
// Le secteur public, texte libre (« centre-ville », « quartier gare »), garde
// la casse saisie : il n'est pas forcément un nom de commune.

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

// ─── Majuscules d'un nom de commune (tâche P2c réseaux) ─────────────────────
// Règle française : chaque élément prend une majuscule, sauf les articles et
// prépositions de liaison à l'intérieur du nom ; « Saint » / « Sainte » sont
// des éléments comme les autres (donc capitalisés) ; un article en tête garde
// sa majuscule (« Le Mans », « L'Hermitage ») ; élision « d' » / « l' »
// gérée (« Saint-Barthélemy-d'Anjou ») ; accents préservés.
const LIAISONS = new Set(["sur", "sous", "lès", "lés", "lez", "les", "en", "de", "du", "des", "la", "le", "et", "aux", "au", "à"]);
const capitale = (mot) => mot.charAt(0).toUpperCase() + mot.slice(1);
function motCommune(mot, enTete) {
  const elision = /^([dl])(['’])(.+)$/.exec(mot); // « d'anjou », « l'hermitage »
  if (elision) return (enTete ? elision[1].toUpperCase() : elision[1]) + elision[2] + capitale(elision[3]);
  if (!enTete && LIAISONS.has(mot)) return mot;
  return capitale(mot);
}

/** Nom de commune mis en forme pour l'affichage (« sablé-sur-sarthe » → « Sablé-sur-Sarthe ») ; "" si vide. */
export function majusculesCommune(ville) {
  const v = propre(ville);
  if (!v) return "";
  let enTete = true;
  return v.toLowerCase().split(/([\s-]+)/).map((morceau) => {
    if (!morceau || /^[\s-]+$/.test(morceau)) return morceau; // séparateurs conservés tels quels
    const r = motCommune(morceau, enTete);
    enTete = false;
    return r;
  }).join("");
}

/**
 * Lieu court d'un en-tête (image, fiche, mémorandum) : la ville mise en forme,
 * à défaut le secteur tel qu'il est saisi, sinon "".
 */
export function villeOuSecteur(ville, secteur) {
  return majusculesCommune(ville) || propre(secteur);
}

/**
 * Parties à afficher, dans l'ordre ville puis secteur ; le secteur n'apparaît
 * pas s'il répète la ville. Rien d'inventé : un libellé vide est omis.
 * La ville est mise en forme (`majusculesCommune`, tâche P2c réseaux).
 */
export function partiesLieu(ville, secteur) {
  const v = majusculesCommune(ville), s = propre(secteur);
  if (v && s && memeLieu(v, s)) return [v];
  return [v, s].filter(Boolean);
}

/** « ville · secteur », ou un seul des deux (égaux ou l'autre absent), ou "" . */
export function lieuPublic(ville, secteur, separateur = " · ") {
  return partiesLieu(ville, secteur).join(separateur);
}
