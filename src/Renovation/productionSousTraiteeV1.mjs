// ─────────────────────────────────────────────────────────────────────────────
// Production sous-traitée à part (projet docs/projets/production-sous-traitee-a-part.md,
// tâche 1). LE module qui sépare, pour une journée ou une période, l'argent
// produit en « total », « dont nos équipes » et « dont sous-traitance », par
// chantier et en total, et donne le € par heure de nos équipes.
//
// MÊME CHIFFRE = MÊME SERVICE : ce module ne recalcule aucune production. Il
// reçoit les montants déjà lus dans les relevés par les modules existants
// (productionJourneeV1, productionSemaineV1, syntheseChantiersV3…) et le
// relevé de fin de chaque chantier ; il ne fait que les ranger. Le total qu'il
// rend est donc, au centime, celui que ces modules affichaient déjà.
//
// Critère « sous-traité » (décision de la tâche 0) : la marque
// `chantier_sous_traite` posée par le serveur dans la colonne `warnings` du
// relevé de FIN (lue par sousTraitanceDuReleve, chantierFinance.mjs), et non le
// réglage actuel du chantier : un chantier qui change de mode ne réécrit pas
// le passé.
//
// Une impossibilité reste visible :
//   - production inconnue d'un chantier → la part qui le contient est
//     « inconnue » (null), jamais 0 € ; le montant connu reste disponible
//     (montantConnu) pour un affichage « total incomplet » ;
//   - chantier sans relevé de fin → on ne sait pas s'il est sous-traité :
//     il est rangé à part (natureInconnue) et, s'il a produit, les deux parts
//     deviennent inconnues (le total, lui, reste juste) ;
//   - 0 € de sous-traitance seulement si tous les chantiers sont classés.
//
// Module PUR : aucune dépendance Supabase, aucune horloge, aucun effet de bord.
// Façade front : productionSousTraiteeV1.js.
// ─────────────────────────────────────────────────────────────────────────────

import { sousTraitanceDuReleve } from "../chantierFinance.mjs";
import { indexerRelevesV3, releveAuPlusTardV3 } from "./bilanPeriodeV3.mjs";
import { fmtEurJour } from "./productionJourneeV1.mjs";

const str = v => (v == null ? "" : String(v).trim());
const num = v => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const round2 = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const jour = v => str(v).slice(0, 10);

/** L'explication unique, affichée partout où la séparation apparaît. */
export const EXPLICATION_PRODUCTION_SOUS_TRAITEE =
  "Sous-traitance : argent produit sur les chantiers confiés à un sous-traitant (valeur au devis des travaux avancés), "
  + "lu dans les mêmes relevés que le total, sans aucun recalcul. Un chantier compte comme sous-traité quand son relevé "
  + "de fin de période porte la marque « chantier sous-traité » posée par le serveur : un chantier qui change de mode "
  + "ne réécrit pas le passé. Nos équipes = total − sous-traitance. Le € par heure se calcule sur nos équipes seulement "
  + "(les sous-traitants ne pointent pas d'heures). Une production inconnue reste affichée « inconnue », jamais 0 €.";

export const NATURE_NOS_EQUIPES = "nos_equipes";
export const NATURE_SOUS_TRAITANCE = "sous_traitance";

/**
 * Nature d'un relevé de fin : NATURE_SOUS_TRAITANCE si la marque est posée,
 * NATURE_NOS_EQUIPES sinon, null si pas de relevé (nature inconnue).
 */
export function natureProductionReleveV1(releve) {
  if (!releve || typeof releve !== "object") return null;
  return sousTraitanceDuReleve(releve) ? NATURE_SOUS_TRAITANCE : NATURE_NOS_EQUIPES;
}

/**
 * Joint à chaque ligne { chantierId, nom, montant } son relevé de fin : le
 * dernier relevé du chantier au plus tard à `dateFin` (même règle que le
 * Bilan et la semaine). Pour une journée, dateFin = le jour affiché.
 */
export function joindreRelevesFinV1({ lignes = [], releves = [], dateFin } = {}) {
  const idx = indexerRelevesV3(releves);
  const d = jour(dateFin);
  return (Array.isArray(lignes) ? lignes : []).map(l => ({
    ...l,
    releveFin: releveAuPlusTardV3(idx.get(str(l?.chantierId ?? l?.chantier_id)) || [], d),
  }));
}

function partVide() {
  return { montant: 0, montantConnu: 0, nbChantiers: 0, nbInconnus: 0, chantiers: [] };
}
function ajouter(part, ligne) {
  part.chantiers.push(ligne);
  part.nbChantiers += 1;
  if (ligne.montant == null) part.nbInconnus += 1;
  else part.montantConnu = round2(part.montantConnu + ligne.montant);
}

/**
 * Texte « dont nos équipes X € · dont sous-traitance Y € », LA règle
 * d'affichage (une seule source) : à l'écran, les montants arrondis à l'euro
 * doivent se recomposer (le lecteur additionne). Quand les trois montants
 * sont connus, on arrondit le total et la sous-traitance à l'euro et on
 * affiche nos équipes = total arrondi − sous-traitance arrondie
 * (ex. 24 365,52 = 10 590,12 + 13 775,40 → 24 366 = 10 591 + 13 775).
 * Affichage seulement : les montants au centime rendus par le module ne
 * changent pas. Une part inconnue garde son texte (« inconnue », « connus »).
 */
export function arrondisRecomposesV1({ total, nosEquipes, sousTraitance }) {
  if (total?.montant == null || nosEquipes?.montant == null || sousTraitance?.montant == null) return null;
  const t = Math.round(total.montant), st = Math.round(sousTraitance.montant);
  return { total: t, nosEquipes: t - st, sousTraitance: st };
}
function texteDontV1({ total, nosEquipes, sousTraitance, textePart }) {
  const a = arrondisRecomposesV1({ total, nosEquipes, sousTraitance });
  const eq = a ? fmtEurJour(a.nosEquipes) : textePart(nosEquipes);
  const st = a ? fmtEurJour(a.sousTraitance) : textePart(sousTraitance);
  return `dont nos équipes ${eq} · dont sous-traitance ${st}`;
}

/**
 * @param {object} args
 * @param {Array}  args.lignes  une ligne par chantier : { chantierId, nom?, montant (number|null), releveFin (relevé avec warnings | null) }
 *                              — montant = production déjà lue dans les relevés par le module de l'écran
 * @param {number|null} [args.heuresNosEquipes] heures validées de nos équipes sur la même journée / période
 * @returns {{ total, nosEquipes, sousTraitance, natureInconnue, heuresNosEquipes, eurParHeureNosEquipes,
 *            texteDont, texteSousTraitanceChantiers, explication }}
 *   Chaque part : { montant (null = inconnu), montantConnu, nbChantiers, nbInconnus, chantiers: [{ chantierId, nom, montant, nature }] }
 */
export function separerProductionSousTraiteeV1({ lignes = [], heuresNosEquipes = null } = {}) {
  const total = partVide(), nosEquipes = partVide(), sousTraitance = partVide(), natureInconnue = partVide();
  for (const l of Array.isArray(lignes) ? lignes : []) {
    const chantierId = str(l?.chantierId ?? l?.chantier_id);
    if (!chantierId) continue;
    const montantBrut = num(l?.montant);
    const nature = natureProductionReleveV1(l?.releveFin);
    const ligne = { chantierId, nom: str(l?.nom) || str(l?.releveFin?.chantier_nom) || chantierId,
      montant: montantBrut == null ? null : round2(montantBrut), nature };
    ajouter(total, ligne);
    if (nature === NATURE_SOUS_TRAITANCE) ajouter(sousTraitance, ligne);
    else if (nature === NATURE_NOS_EQUIPES) ajouter(nosEquipes, ligne);
    else ajouter(natureInconnue, ligne);
  }
  // Une ligne de nature inconnue qui a produit (ou dont la production est
  // inconnue) peut appartenir à l'une ou l'autre part : les deux deviennent
  // inconnues. À 0 €, elle ne change rien.
  const naturePese = natureInconnue.chantiers.some(c => c.montant == null || c.montant !== 0);
  const clore = (part, avecNature) => {
    part.montant = part.nbInconnus === 0 && !(avecNature && naturePese) ? part.montantConnu : null;
    return part;
  };
  clore(total, false);
  clore(nosEquipes, true);
  clore(sousTraitance, true);
  clore(natureInconnue, false);

  const h = num(heuresNosEquipes);
  const eurParHeureNosEquipes = nosEquipes.montant != null && h != null && h > 0 ? round2(nosEquipes.montant / h) : null;

  const textePart = part => (part.montant != null ? fmtEurJour(part.montant)
    : part.montantConnu !== 0 || part.nbChantiers > part.nbInconnus
      ? `${fmtEurJour(part.montantConnu)} connus (total incomplet)` : "inconnue");
  const texteDont = texteDontV1({ total, nosEquipes, sousTraitance, textePart })
    + (natureInconnue.nbChantiers > 0 && naturePese
      ? ` · ${natureInconnue.nbChantiers} chantier${natureInconnue.nbChantiers > 1 ? "s" : ""} sans relevé (sous-traité ou non : inconnu)` : "");
  const texteSousTraitanceChantiers = sousTraitance.chantiers
    .map(c => `${c.nom} ${c.montant == null ? "production inconnue" : fmtEurJour(c.montant)}`).join(" · ");

  return {
    total, nosEquipes, sousTraitance, natureInconnue,
    heuresNosEquipes: h, eurParHeureNosEquipes,
    texteDont, texteSousTraitanceChantiers,
    explication: EXPLICATION_PRODUCTION_SOUS_TRAITEE,
  };
}

/**
 * Tâche 2a (Validation fin de journée, puis Planning en 4a) : sépare la
 * production d'une semaine déjà calculée par productionSemaineV1, sans rien
 * recalculer — mêmes montants par chantier, relevé de fin = dernier relevé
 * au plus tard à la fin de la semaine. `releves` = les relevés qui ont servi
 * au calcul de la semaine (avec la colonne `warnings`).
 * Rend null tant que la semaine n'est pas calculée (chargement ou erreur) :
 * jamais un « 0 € » par défaut.
 */
export function separerProductionSemaineV1({ productionSemaine, releves = [], heuresNosEquipes = null } = {}) {
  const ps = productionSemaine;
  if (!ps || ps.erreur || !ps.parChantier || typeof ps.parChantier !== "object") return null;
  const lignes = joindreRelevesFinV1({ lignes: Object.values(ps.parChantier), releves, dateFin: ps.dateFin });
  return separerProductionSousTraiteeV1({ lignes, heuresNosEquipes });
}

/**
 * Faut-il afficher la ligne « dont nos équipes / dont sous-traitance » ?
 * Oui dès qu'un chantier sous-traité figure dans la période (même à 0 €), ou
 * que la part sous-traitée est inconnue (production inconnue d'un chantier
 * sous-traité, ou chantier qu'on ne sait pas classer) : l'inconnu s'écrit
 * toujours. Non quand tous les chantiers sont classés « nos équipes » : la
 * sous-traitance vaut alors 0 € avec certitude et le total est déjà celui de
 * nos équipes ; la ligne n'apprendrait rien.
 */
export function afficherLigneDontV1(separation) {
  if (!separation) return false;
  return separation.sousTraitance.nbChantiers > 0 || separation.sousTraitance.montant == null;
}
