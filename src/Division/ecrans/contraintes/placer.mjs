// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — écran Contraintes : « Que voulez-vous placer ? » (projet
// design, tâche 8, constat E3 de l'audit). On choisit d'abord CE QU'ON PLACE
// (chute EU/EV, arrivée d'eau, entrée, mur porteur…) ; l'outil de dessin (point,
// ligne, zone) en découle, d'après les géométries admises par le référentiel
// (regles/catalogue.mjs). L'opération produite ne change pas : c'est celle de
// l'outil (outilsSaisie.operationOutil / opAjout, opNatureMur).
// Module pur : aucun accès à la base, aucune horloge. Façade : placer.js.
// ─────────────────────────────────────────────────────────────────────────────
import { BY_TYPE, CATEGORIES, TYPES } from "../../regles/catalogue.mjs";
import { CHOIX_PLACER, libelleEquipement } from "../vocabulaire.mjs";

/** Choix « Mur porteur » : désigner un mur existant (aucun dessin). */
export const MUR_PORTEUR = "MUR_PORTEUR";
/** Outil de dessin par géométrie du référentiel. */
export const OUTIL_GEOMETRIE = Object.freeze({ Point: "point", LineString: "line", Polygon: "polygon" });
export const LIBELLE_DESSIN = Object.freeze({ point: "Point", line: "Ligne", polygon: "Zone", mur: "Désigner un mur" });

/** Outils possibles pour un choix, dans l'ordre du référentiel (le premier est pris d'office). */
export function outilsPourChoix(cle) {
  if (cle === MUR_PORTEUR) return ["mur"];
  return (BY_TYPE[cle]?.geometries ?? []).map((g) => OUTIL_GEOMETRIE[g]).filter(Boolean);
}
/** Outil choisi automatiquement ; null si le type ne se dessine pas. */
export const outilPourChoix = (cle) => outilsPourChoix(cle)[0] ?? null;

/** Nom affiché d'un choix : libellé court (CHOIX_PLACER) ou libellé du référentiel. */
export const nomChoix = (cle) => CHOIX_PLACER.find((c) => c.cle === cle)?.libelle ?? libelleEquipement(cle) ?? String(cle ?? "");

/** Tous les types qui se dessinent, par catégorie (liste « Autre… ») : [{ categorie, libelle, types: [{ type, label }] }]. */
export function typesAPlacer() {
  return Object.entries(CATEGORIES).map(([categorie, libelle]) => ({
    categorie, libelle,
    types: TYPES.filter((t) => t.category === categorie && t.geometries.length).map((t) => ({ type: t.type, label: libelleEquipement(t.type) })),
  })).filter((g) => g.types.length);
}

/** Consigne affichée pendant la pose. */
export function aidePlacer(cle, outil) {
  const nom = nomChoix(cle);
  if (outil === "mur") return `${nom} : cliquez sur un mur du plan pour le déclarer porteur (Ctrl+Z pour annuler).`;
  if (outil === "point") return `${nom} : cliquez sur le plan pour la placer (accrochage aux sommets).`;
  if (outil === "line") return `${nom} : cliquez les points du tracé ; double-clic ou Entrée pour terminer ; Échap pour annuler.`;
  if (outil === "polygon") return `${nom} : cliquez les sommets de la zone ; double-clic ou Entrée pour la fermer ; Échap pour annuler.`;
  return "";
}

/**
 * Nombre de clics pour poser un élément ponctuel depuis l'écran : 1 clic sur son bouton
 * de « Que voulez-vous placer ? » (choix direct) ou 2 (liste « Autre… » : ouvrir, choisir), plus 1 clic sur le plan.
 * null si l'élément ne se pose pas d'un seul clic sur le plan.
 */
export function clicsPourPoser(cle) {
  if (!["point", "mur"].includes(outilPourChoix(cle))) return null;
  return (CHOIX_PLACER.some((c) => c.cle === cle) ? 1 : 2) + 1;
}
