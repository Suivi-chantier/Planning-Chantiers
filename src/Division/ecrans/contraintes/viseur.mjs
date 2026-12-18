// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — pose au viseur sur téléphone (projet design, tâche 10b).
// Sur écran étroit, « Que voulez-vous placer ? » ne propose que les éléments
// posés EN UN POINT (types du référentiel qui admettent la géométrie Point) et
// « Mur porteur » (toucher un mur, comme à l'ordinateur). Un élément ponctuel se
// pose au viseur : viseur fixe au centre du plan, on déplace le plan dessous,
// « Placer ici » pose l'élément sous le viseur.
//
// Le point posé est celui d'un clic d'ordinateur au même endroit de l'écran
// (centre du plan) : même passage écran → plan (versMonde), même accrochage aux
// sommets (accrocher, même tolérance), même géométrie (geometrieSaisie) et même
// opération (opAjout). Aucun nouveau calcul, aucune nouvelle écriture.
// Module pur : aucun accès à la base, aucune horloge. Façade : viseur.js.
// ─────────────────────────────────────────────────────────────────────────────
import { BY_TYPE, CATEGORIES, TYPES } from "../../regles/catalogue.mjs";
import { CHOIX_PLACER, libelleEquipement } from "../vocabulaire.mjs";
import { versMonde } from "../plan/affichagePlan.mjs";
import { TOLERANCE_ACCROCHAGE_PX, accrocher, geometrieSaisie, opAjout } from "../../contraintes/outilsSaisie.mjs";
import { MUR_PORTEUR, nomChoix } from "./placer.mjs";

/** Vrai si le type du référentiel se pose en un point. */
export const estPonctuel = (type) => !!BY_TYPE[type]?.geometries?.includes("Point");

/** Vrai si le choix est proposé sur téléphone (élément ponctuel ou mur porteur). */
export const choixTelephone = (cle) => cle === MUR_PORTEUR || estPonctuel(cle);

/** Choix directs proposés sur téléphone : ceux de l'ordinateur, limités aux éléments ponctuels et au mur porteur. */
export const CHOIX_TELEPHONE = Object.freeze(CHOIX_PLACER.filter((c) => choixTelephone(c.cle)));

/** Liste « Autre… » sur téléphone : tous les types ponctuels du référentiel, par catégorie. */
export function typesPonctuels() {
  return Object.entries(CATEGORIES).map(([categorie, libelle]) => ({
    categorie, libelle,
    types: TYPES.filter((t) => t.category === categorie && estPonctuel(t.type)).map((t) => ({ type: t.type, label: libelleEquipement(t.type) })),
  })).filter((g) => g.types.length);
}

/** Outil sur téléphone : « mur » (toucher un mur), « point » (pose au viseur) ; null si le choix n'est pas proposé. */
export function outilTelephone(cle) {
  if (cle === MUR_PORTEUR) return "mur";
  return estPonctuel(cle) ? "point" : null;
}

/** Position du viseur à l'écran : le centre du plan (px). */
export const centreViseur = (taille) => [taille.w / 2, taille.h / 2];

/** Point du plan (m) sous le viseur : exactement celui d'un clic d'ordinateur au centre du plan (accrochage compris). */
export function pointViseur(vue, taille, sommets = []) {
  return accrocher(versMonde(vue, centreViseur(taille)), sommets, TOLERANCE_ACCROCHAGE_PX / vue.echelle).point;
}

/** Opération enregistrée par « Placer ici » : celle de l'outil Point de l'ordinateur (opAjout). */
export function operationViseur(type, vue, taille, sommets = []) {
  const g = geometrieSaisie("point", [pointViseur(vue, taille, sommets)]);
  return g && estPonctuel(type) ? opAjout(type, g) : null;
}

/** Consigne affichée sur téléphone pendant la pose. */
export function aideTelephone(cle) {
  const nom = nomChoix(cle);
  if (cle === MUR_PORTEUR) return `${nom} : touchez un mur du plan pour le déclarer porteur (« Annuler » en haut pour revenir en arrière).`;
  return `${nom} : faites glisser le plan (pincer pour zoomer) pour amener l'emplacement sous le viseur, puis « Placer ici ».`;
}
