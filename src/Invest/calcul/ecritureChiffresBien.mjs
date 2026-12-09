// src/Invest/calcul/ecritureChiffresBien.mjs — qui a le droit d'écrire les
// chiffres agrégés d'un bien (`cout_total`, `rendement_brut`,
// `cashflow_estime` dans `invest_biens`) ?
//
// Opportunités investisseurs, tâche 4. Constat de l'audit : le formulaire
// « Modifier le bien » recalculait `cout_total = prix affiché + travaux`
// (sans notaire, sans honoraires) et l'enregistrait, écrasant le coût total
// écrit par le Simulateur. Règle retenue :
//
//   - le Simulateur est la source de ces trois chiffres ;
//   - le formulaire du bien ne les écrit jamais : il n'a aucun champ pour les
//     saisir (il ne faisait que renvoyer la valeur chargée, ou la recalculer) ;
//     si un jour un champ de saisie est ajouté, la valeur saisie n'est écrite
//     que s'il n'existe aucune simulation sur le bien ;
//   - l'« Analyse rapide du bien » ne les écrit que pour un bien sans
//     simulation (estimation de dépannage).
//
// Module pur : aucune base, aucune horloge, aucun effet de bord.

export const CHAMPS_CHIFFRES_BIEN = Object.freeze(["cout_total", "rendement_brut", "cashflow_estime"]);

const estObjetNonVide = (v) => !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length > 0;

/**
 * Le bien a-t-il au moins une simulation enregistrée ?
 * Lit `visite_data.simulateurs` (simulations nommées) et `visite_data.simulateur`
 * (simulation active), comme `getActiveSimulationEntry` dans `Biens.jsx`.
 */
export function bienASimulation(bien) {
  const visite = bien?.visite_data;
  if (!visite || typeof visite !== "object") return false;
  if (Array.isArray(visite.simulateurs) && visite.simulateurs.some((s) => s && s.id)) return true;
  const sim = visite.simulateur;
  if (!estObjetNonVide(sim)) return false;
  return estObjetNonVide(sim.inputs) || (Array.isArray(sim.lots) && sim.lots.length > 0);
}

/**
 * Faut-il écrire `cout_total` ?
 *   source "simulateur"      → oui (c'est lui qui le calcule) ;
 *   source "formulaire"      → seulement une saisie faite par l'utilisateur
 *                              lui-même, et seulement sans simulation ;
 *   source "analyse_rapide"  → seulement sans simulation ;
 *   toute autre source       → non.
 */
export function doitEcrireCoutTotal({ source, aSimulation = false, saisieManuelle = false } = {}) {
  if (source === "simulateur") return true;
  if (aSimulation) return false;
  if (source === "formulaire") return saisieManuelle === true;
  if (source === "analyse_rapide") return true;
  return false;
}

/**
 * Champs chiffrés à ajouter au payload d'enregistrement d'un bien.
 *
 * @param {object} p
 * @param {"formulaire"|"analyse_rapide"|"simulateur"} p.source
 * @param {object} p.bien              bien tel que chargé (pour savoir s'il a une simulation)
 * @param {object} [p.valeurs]         { cout_total, rendement_brut, cashflow_estime } proposés
 * @param {object} [p.saisiesManuelles] pour le formulaire : { cout_total: true } si l'utilisateur
 *                                      a saisi lui-même la valeur (aucun champ de ce type aujourd'hui)
 * @returns {object} sous-ensemble de `valeurs` à écrire (objet vide si rien)
 */
export function champsChiffresAEcrire({ source, bien, valeurs = {}, saisiesManuelles = {} } = {}) {
  const aSimulation = bienASimulation(bien);
  const out = {};
  for (const champ of CHAMPS_CHIFFRES_BIEN) {
    if (!(champ in valeurs)) continue;
    const ok = doitEcrireCoutTotal({
      source,
      aSimulation,
      saisieManuelle: saisiesManuelles?.[champ] === true,
    });
    if (ok) out[champ] = valeurs[champ];
  }
  return out;
}

/**
 * Valeur que l'ANCIEN formulaire réécrivait à l'enregistrement (pour le
 * tableau avant / après) : prix affiché + travaux s'il est positif, sinon la
 * valeur chargée.
 */
export function coutTotalAncienFormulaire(bien) {
  const ct = (parseFloat(bien?.prix_vente) || 0) + (parseFloat(bien?.prix_travaux) || 0);
  return ct > 0 ? ct : (parseFloat(bien?.cout_total) || 0);
}
