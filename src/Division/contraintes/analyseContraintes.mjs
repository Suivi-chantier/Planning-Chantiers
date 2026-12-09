// Analyse de l'état COURANT du plan pour l'écran Contraintes (module pur) : tout est recalculé à
// chaque nouvelle version, à partir des mêmes modules que le reste de l'étude.
//
// - revue du plan et blocages de la géométrie (validationNiveau.mjs) ;
// - statut du niveau d'après les validations enregistrées ;
// - rapport de préparation du générateur 3A (tâche 12, paramètres par défaut comme l'écran d'origine) ;
// - revue guidée (revueGuidee.mjs) ;
// - données lues par les règles PRO sur ce plan (contexte construit depuis la préparation 3A,
//   regles/proContexte.mjs) ;
// - verdicts du moteur de règles pour l'élément sélectionné (mur : ouvrir / supprimer ; pièce :
//   usage habitable), dans la gamme choisie.
// Les règles PRO-001 à 010 jugent un DÉCOUPAGE (lots, usages des espaces) : sur le plan seul, elles
// sont listées « non évaluées », jamais « satisfaites ».

import { defaultConfig, gammeDe, TIER_KEYS } from "../regles/gammes.mjs";
import { evaluate as evaluerAction } from "../regles/moteurRegles.mjs";
import { effective } from "../regles/proReferentiel.mjs";
import { construireContexte } from "../regles/proContexte.mjs";
import { rapportPreparation } from "../generateur/generateur.mjs";
import { revueNiveau, statutNiveau } from "./validationNiveau.mjs";
import { numeroEtat } from "../etat/versions.mjs";
import { construireRevue, themesRevue } from "./revueGuidee.mjs";

export const GAMME_PAR_DEFAUT = "EQUILIBREE";
export const LIBELLE_GAMME = Object.freeze({ ECONOMIQUE: "économique", EQUILIBREE: "équilibrée", AMBITIEUSE: "ambitieuse" });
export { TIER_KEYS };

/** Niveau au format du générateur (BuildingLevel) ; une hauteur vide reste null (inconnue). */
export function niveauGenerateur(niveau, version) {
  const n = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
  return { level_id: niveau?.id ?? null, label: niveau?.libelle ?? null, elevation_m: n(niveau?.altitude_m),
    ceiling_height_m: n(niveau?.hsp_m), plan_version: version?.version ?? null, state_version: version ? numeroEtat(version) : null };
}

/** Paramètres de la gamme (réglages de l'étude, sinon réglages par défaut du moteur). */
export function parametresGamme(config, cle = GAMME_PAR_DEFAUT) {
  return gammeDe(config || defaultConfig(), cle);
}

/** Résumé des données que les règles PRO peuvent lire sur ce plan (contexte d'évaluation). */
export function resumeContexte(env) {
  return {
    liaisons: env.links.map((l) => ({ id: l.id, kind: l.kind, verdict: l.verdict ?? null, mur: l.wall ?? null })),
    entrees: env.entrances.map((e) => e.id),
    fenetres: env.windows.length,
    chutes: env.stacks.map(([k]) => k),
    statutsPieces: env.room_status,
    piecesVerrouillees: [...env.locked_sources],
  };
}

/**
 * Analyse complète d'un état → { revue, statut, preparation, groupes, themes, contexte, erreur }.
 * Un calcul qui échoue reste visible (`erreur`), jamais remplacé par un résultat vide.
 */
export function analyserContraintes({ etat, niveau, version, validations = [], configGammes = null, gamme = GAMME_PAR_DEFAUT }) {
  const revue = revueNiveau(etat);
  const statut = statutNiveau(version, validations);
  const out = { revue, statut, preparation: null, groupes: null, themes: null, contexte: null, erreur: null };
  const lvl = niveauGenerateur(niveau, version);
  try {
    const tier = parametresGamme(configGammes, gamme);
    out.preparation = rapportPreparation(etat, lvl, statut, { tier: gamme }, tier);
    out.contexte = resumeContexte(construireContexte({ plan: etat, level: lvl, status: statut, params: { tier: gamme }, tier }));
  } catch (e) {
    out.erreur = `Rapport de préparation impossible : ${e?.message || e}`;
  }
  out.groupes = construireRevue(revue, out.preparation);
  out.themes = themesRevue(revue, out.preparation);
  return out;
}

/** Actions évaluées par le moteur de règles pour un objet (selon son type). */
export function actionsPour(objet) {
  if (objet?.element_type === "WALL") return ["OPEN_WALL", "REMOVE_WALL"];
  if (objet?.element_type === "ROOM") return ["USE_AS_HABITABLE"];
  return [];
}
export const LIBELLE_ACTION = Object.freeze({
  OPEN_WALL: "Ouvrir ce mur (baie, passage)", REMOVE_WALL: "Supprimer ce mur", USE_AS_HABITABLE: "Compter cette pièce comme habitable",
});
export const LIBELLE_VERDICT = Object.freeze({ PASS: "possible", CONDITIONAL: "sous conditions", UNKNOWN: "inconnu", FAIL: "impossible" });

/** Verdicts du moteur de règles sur l'état courant pour un objet → [{ action, resultat }]. */
export function verdictsElement(etat, id, configGammes = null, gamme = GAMME_PAR_DEFAUT) {
  const o = etat.objects[id];
  if (!o) return [];
  const tier = parametresGamme(configGammes, gamme);
  return actionsPour(o).map((a) => ({ action: a, resultat: evaluerAction(etat, { action: a, target_stable_id: id }, tier) }));
}

export const LIBELLE_STATUT_PRO = Object.freeze({ PASS: "satisfaite", NOT_SATISFIED: "non satisfaite", NOT_EVALUABLE: "non évaluée", DISABLED: "désactivée" });
export const LIBELLE_CATEGORIE_PRO = Object.freeze({
  BLOCKING: "bloquante", CONDITIONAL: "conditionnelle", STRONG_PREFERENCE: "préférence forte", PREFERENCE: "préférence",
});

/**
 * Règles PRO-001 à 010 (réglages de l'étude) sur le plan seul : chaque règle active est « non évaluée »
 * (elle juge un découpage : lots, usages) avec les données qu'elle demande ; une règle désactivée
 * le reste. → [{ id, titre, categorie, priorite, statut, donnees }].
 */
export function reglesProSurPlan(reglages = {}) {
  return effective(reglages).sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : 1)).map((r) => ({
    id: r.id, titre: r.title, categorie: r.category, priorite: r.priority, statut: r.enabled ? "NOT_EVALUABLE" : "DISABLED",
    donnees: r.required_data,
  }));
}
