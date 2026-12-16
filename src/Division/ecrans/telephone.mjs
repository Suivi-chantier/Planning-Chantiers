// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — règles d'affichage sur téléphone (projet design-profero-plan,
// tâche 10a, constats F3–F4 de l'audit). Module pur : aucune donnée, aucune
// horloge, aucun accès à la base ; façade telephone.js pour les écrans.
//
// Écran étroit = largeur ≤ 600 px, détectée par média-requête (jamais par le
// type d'appareil) : la même requête sert à la feuille de style ci-dessous et
// au hook useEcranEtroit.js, pour que le CSS et les composants soient toujours
// d'accord. Au-delà de 600 px (tablette, ordinateur), rien ne change.
//
// Sur écran étroit :
// - toute cible tactile (bouton, liste, champ, case et son libellé, bloc
//   repliable) mesure au moins 44 px de haut ;
// - les outils de tracé (zones, lignes) ne sont pas proposés : une indication
//   dit qu'ils se trouvent sur ordinateur (INDICATION_TRACE_ORDINATEUR).
// ─────────────────────────────────────────────────────────────────────────────

/** Largeur maximale d'un écran étroit (téléphone), en pixels CSS. */
export const ECRAN_ETROIT_PX = 600;
/** Média-requête unique de l'écran étroit (CSS et hook). */
export const REQUETE_ECRAN_ETROIT = `(max-width: ${ECRAN_ETROIT_PX}px)`;
/** Hauteur minimale d'une cible tactile (recommandation d'accessibilité). */
export const CIBLE_TACTILE_PX = 44;

/** Indication affichée sur téléphone à la place des outils de tracé. */
export const INDICATION_TRACE_ORDINATEUR = "Le tracé des zones et des lignes se fait sur ordinateur.";

const RACINE = "[data-espace-profero-plan]";
const CHAMPS = "button, select, textarea, summary, input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden])";

/**
 * Feuille de style de l'écran étroit, posée par la coquille de l'espace
 * (EspaceProferoPlan.jsx). « !important » : les écrans posent leurs tailles en
 * style en ligne, que seule une règle importante peut relever (min-height
 * l'emporte sur height ; rien n'est rétréci).
 */
export function cssTelephone() {
  const c = CIBLE_TACTILE_PX;
  return `
  @media ${REQUETE_ECRAN_ETROIT} {
    ${RACINE} :is(${CHAMPS}) { min-height: ${c}px !important; }
    ${RACINE} summary { padding-top: 12px !important; padding-bottom: 12px !important; }
    ${RACINE} input:is([type=checkbox], [type=radio]) { width: 22px !important; height: 22px !important; flex-shrink: 0; }
    ${RACINE} label:has(input:is([type=checkbox], [type=radio])) { min-height: ${c}px !important; display: inline-flex; align-items: center; }
  }`;
}
