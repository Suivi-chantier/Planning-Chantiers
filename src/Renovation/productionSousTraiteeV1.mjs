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
import { indexerRelevesV3, releveAuPlusTardV3, bandeauV3 } from "./bilanPeriodeV3.mjs";
import { fmtEurJour, productionJourneeV1 } from "./productionJourneeV1.mjs";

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

/**
 * Complément de la case « Argent produit · semaine » (tâche 2a pour la
 * Validation, tâche 4a pour le Planning semaine) : LA ligne « dont » et LE
 * texte d'info-bulle, communs aux deux écrans (même chiffre = même service +
 * même explication). null quand la ligne ne s'affiche pas (afficherLigneDontV1).
 * @returns {null|{ texteDont: string, info: string }}
 */
export function complementSemaineSousTraitanceV1(separation) {
  if (!afficherLigneDontV1(separation)) return null;
  return {
    texteDont: separation.texteDont,
    info: [separation.explication,
      separation.texteSousTraitanceChantiers && `Chantiers sous-traités de la semaine : ${separation.texteSousTraitanceChantiers}.`]
      .filter(Boolean).join("\n\n"),
  };
}

// ── Tâche 2b : la journée (Validation fin de journée) ───────────────────────
// Décision du 17/12/2026 : le chiffre du jour de nos équipes (« Argent
// produit », comptes rendus validés) reste INCHANGÉ ; la sous-traitance du
// jour s'affiche À CÔTÉ, sur sa propre ligne. Un chantier sous-traité n'a pas
// de compte rendu : on le trouve par son relevé du jour, marqué « chantier
// sous-traité » (même critère que la semaine : la marque du relevé de fin, ici
// le relevé du jour). Son montant du jour vient de productionJourneeV1, le
// même calcul que la pastille d'un compte rendu (relevé du jour − dernier
// relevé avant) : aucun recalcul parallèle, et les mêmes impossibilités
// (« pas de relevé de départ », « production inconnue dans le relevé »).

/** Complément de l'explication unique, pour la journée. */
export const EXPLICATION_SOUS_TRAITANCE_JOUR =
  "Sur la journée : argent produit ce jour-là par chaque chantier sous-traité = relevé du soir − dernier relevé avant ce jour "
  + "(même calcul que l'argent produit d'un compte rendu). Ce montant est à part : il n'entre pas dans « Argent produit » du jour, "
  + "qui ne compte que les comptes rendus validés de nos équipes.";

/**
 * Sous-traitance d'une journée : chantiers dont le relevé du jour porte la
 * marque « chantier sous-traité » et qui ont avancé ce jour-là (montant
 * différent de 0 €, ou inconnu : l'inconnu s'affiche toujours).
 * @param {object} args
 * @param {string} args.date     jour affiché (AAAA-MM-JJ)
 * @param {Array|null} args.releves relevés journaliers (colonnes de productionJourneeV1, plus warnings)
 *                               (le relevé du jour et le dernier avant) ; null = relevés illisibles
 * @param {Array}  [args.chantiers] chantiers { id, nom } pour les noms
 * @returns {{ erreur?: true, montant: number|null, montantConnu: number, nbChantiers: number, nbInconnus: number,
 *            chantiers: Array<{chantierId, nom, montant, etat, texte}>, afficher: boolean,
 *            texteValeur: string, texteChantiers: string, texteIncomplet: string, explication: string }}
 */
export function sousTraitanceJourneeV1({ date, releves, chantiers = [] } = {}) {
  const explication = [EXPLICATION_PRODUCTION_SOUS_TRAITEE, EXPLICATION_SOUS_TRAITANCE_JOUR].join("\n\n");
  if (!Array.isArray(releves)) {
    // Relevés illisibles : on ne sait pas si un sous-traité a avancé → la
    // ligne s'affiche « inconnue », jamais absente comme si c'était 0 €.
    return { erreur: true, montant: null, montantConnu: 0, nbChantiers: 0, nbInconnus: 0, chantiers: [], afficher: true,
      texteValeur: "inconnue", texteChantiers: "relevés illisibles : montant inconnu", texteIncomplet: "", explication };
  }
  const d = jour(date);
  const ids = [...new Set(releves
    .filter(r => jour(r?.date_releve) === d && natureProductionReleveV1(r) === NATURE_SOUS_TRAITANCE)
    .map(r => str(r.chantier_id)).filter(Boolean))];
  const pj = productionJourneeV1({ date: d, releves, rapportsValides: ids.map(id => ({ chantier_id: id })) });
  const noms = new Map((Array.isArray(chantiers) ? chantiers : []).map(c => [str(c?.id), str(c?.nom)]));
  const liste = ids
    .map(id => {
      const c = pj.parChantier[id];
      return { chantierId: id, nom: noms.get(id) || id, montant: c.montant, etat: c.etat, texte: c.texte };
    })
    .filter(c => c.montant == null || c.montant !== 0)
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  let montantConnu = 0, nbInconnus = 0;
  for (const c of liste) { if (c.montant == null) nbInconnus += 1; else montantConnu = round2(montantConnu + c.montant); }
  const nbChantiers = liste.length;
  const montant = nbInconnus === 0 ? montantConnu : null;
  const texteValeur = montant != null ? fmtEurJour(montant)
    : nbInconnus < nbChantiers ? `${fmtEurJour(montantConnu)} *` : "inconnue";
  const texteIncomplet = montant == null && nbInconnus < nbChantiers
    ? `* au moins ${fmtEurJour(montantConnu)} : ${nbInconnus} chantier${nbInconnus > 1 ? "s" : ""} sans montant du jour (total incomplet)` : "";
  return {
    montant, montantConnu, nbChantiers, nbInconnus, chantiers: liste,
    afficher: nbChantiers > 0,
    texteValeur,
    texteChantiers: liste.map(c => `${c.nom} ${c.texte}`).join(" · "),
    texteIncomplet,
    explication,
  };
}

// ── Tâche 3a : le Bilan de période (écran) et le bloc « Bilan de la semaine
// passée » de l'accueil ─────────────────────────────────────────────────────
// Décision « Total + détail » : la tuile « Production de la période » garde le
// total du bandeau (bandeauV3) ; dessous, « dont nos équipes / dont
// sous-traitance » ; le € produits / h se calcule sur nos équipes seulement.
// Aucun recalcul : les montants sont ceux de la synthèse par chantier
// (syntheseChantiersV3), le relevé de fin est le même que celui de la
// synthèse (dernier relevé au plus tard au dernier jour retenu), et le € / h
// est le € / h du bandeau (bandeauV3) appliqué aux chantiers qui ne sont pas
// sous-traités. Le bandeau lui-même n'est pas modifié : les PDF et la
// notification de la direction (tâche 3b) le lisent tel quel.

/** Mention posée sur la ligne d'un chantier sous-traité (tableau du Bilan). */
export const MENTION_SOUS_TRAITE = "sous-traité";

/** Complément de l'explication unique, pour le € produits / h du Bilan. */
export const EXPLICATION_EUR_PAR_HEURE_NOS_EQUIPES =
  "€ produits / h : production des chantiers de nos équipes ÷ heures validées de ces mêmes chantiers, "
  + "même calcul que le bandeau, sans les chantiers sous-traités (leur production n'a pas d'heures en face).";

/**
 * Sépare la production d'un Bilan de période déjà calculé.
 * @param {object} args
 * @param {Array}  args.synthese  syntheseChantiersV3(...) (montant = `production` de chaque ligne)
 * @param {Array}  args.releves   relevés utilisés par le Bilan (ceux du dernier jour retenu en version
 *                                complète, avec la colonne `warnings`)
 * @param {string} args.dateFin   bornes.dateFin (dernier jour retenu)
 * @returns {null | (ReturnType<typeof separerProductionSousTraiteeV1> & { afficher: boolean,
 *   idsSousTraites: string[], eurParHeureNosEquipes: number|null, explicationEurParHeure: string })}
 *   null si la synthèse n'est pas calculée : jamais un « 0 € » par défaut.
 */
export function separerProductionBilanV1({ synthese, releves = [], dateFin } = {}) {
  if (!Array.isArray(synthese)) return null;
  const lignes = joindreRelevesFinV1({
    lignes: synthese.map(s => ({ chantierId: s.chantierId, nom: s.nom, montant: s.production })),
    releves, dateFin,
  }).map(l => ({
    ...l,
    // Relevé de fin lu sans la colonne `warnings` (relecture complète en
    // échec) : on ne sait pas s'il est sous-traité → nature inconnue, jamais
    // « nos équipes » par défaut.
    releveFin: l.releveFin && Object.prototype.hasOwnProperty.call(l.releveFin, "warnings") ? l.releveFin : null,
  }));
  const sep = separerProductionSousTraiteeV1({ lignes });
  const idsSousTraites = sep.sousTraitance.chantiers.map(c => c.chantierId);
  const exclus = new Set(idsSousTraites);
  const bNosEquipes = bandeauV3({ synthese: synthese.filter(s => !exclus.has(String(s.chantierId))) });
  return {
    ...sep,
    heuresNosEquipes: bNosEquipes.heuresValidees,
    eurParHeureNosEquipes: bNosEquipes.eurParHeure,
    idsSousTraites,
    afficher: afficherLigneDontV1(sep),
    explicationEurParHeure: EXPLICATION_EUR_PAR_HEURE_NOS_EQUIPES,
  };
}
