// Fusion d'une saisie en cours avec une relecture serveur — module pur.
//
// Avant : chaque action de la fiche (cocher une case, changer le statut…) rechargeait
// le détail, et un effet réinitialisait TOUS les champs de saisie : un titre en cours de
// frappe disparaissait. Règle : un champ que l'utilisateur n'a pas touché (égal à la
// valeur serveur précédente) reprend la nouvelle valeur serveur ; un champ modifié est
// conservé tel quel.

/**
 * @param {object|null} courant   saisie actuelle de l'écran (null = rien encore)
 * @param {object|null} precedent valeurs serveur au chargement précédent
 * @param {object}      nouveau   valeurs serveur qui viennent d'arriver
 */
export function fusionnerSaisies(courant, precedent, nouveau) {
  if (!courant || !precedent) return { ...nouveau };
  const r = {};
  for (const k of Object.keys(nouveau)) {
    r[k] = courant[k] === precedent[k] || courant[k] === undefined ? nouveau[k] : courant[k];
  }
  return r;
}

/** Vrai si la saisie diffère des valeurs serveur (sert à l'indicateur « non enregistré »). */
export function saisieModifiee(courant, serveur) {
  if (!courant || !serveur) return false;
  return Object.keys(serveur).some((k) => courant[k] !== undefined && courant[k] !== serveur[k]);
}
