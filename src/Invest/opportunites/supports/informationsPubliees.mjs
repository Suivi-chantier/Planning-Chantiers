// src/Invest/opportunites/supports/informationsPubliees.mjs — choix, opportunité
// par opportunité, des informations publiées (tâche 3l réseaux, tableau validé
// par Matthieu le 10/12/2026).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : `informationsPubliees.js`.
//
// C'est le SEUL endroit qui décide si un bloc est publié. Les données publiques
// (`donneesPubliques.mjs`) l'appliquent une fois ; tous les supports en
// découlent (fiche A et C et leur pagination A4, mémorandum, image, texte de
// publication, contenu figé de la page publique, e-mail de confirmation), et la
// liste blanche serveur (`pagePublique.mjs`, `reponsePublique`) le réapplique à
// la lecture.
//
// Stockage : avec le reste de la configuration des supports,
// `invest_opportunites.selection.presentation.informations` (brouillon), figée
// dans la version validée (`donnees.presentation.informations`) et recopiée,
// sous forme de visibilité résolue, dans `donnees_publiques.informations`.
//
//   informations: { financement, logements, carte_ville, points_forts, projet, conseiller }  // booléens
//
// Valeur par défaut : tout est affiché. Les blocs OBLIGATOIRES (points
// d'attention, mention prévisionnelle, validité, « adresse communiquée aux
// investisseurs qualifiés », référence) ne figurent pas dans la configuration :
// toute tentative de les retirer est ignorée.
//
// Version validée AVANT la tâche 3l (sans clé `informations`) : visibilité
// « héritée », strictement celle d'avant (anciens `blocs` de la fiche ; le
// mémorandum montrait tout). Rien ne change pour un support déjà diffusé.

/** Blocs activables (cochés par défaut), dans l'ordre de l'éditeur. */
export const INFORMATIONS_ACTIVABLES = Object.freeze([
  { cle: "financement", libelle: "Plan de financement estimé" },
  { cle: "logements", libelle: "Logements et loyers" },
  { cle: "carte_ville", libelle: "Carte de la ville" },
  { cle: "points_forts", libelle: "Points forts" },
  { cle: "projet", libelle: "« Le projet » (description)" },
  { cle: "conseiller", libelle: "Carte du conseiller", aide: "Décochée : coordonnées générales des Réglages des modèles." },
]);

/** Blocs toujours affichés, non retirables. */
export const INFORMATIONS_OBLIGATOIRES = Object.freeze([
  { cle: "risques", libelle: "Points d'attention (risques)" },
  { cle: "mention", libelle: "Mention prévisionnelle" },
  { cle: "validite", libelle: "Validité" },
  { cle: "adresse", libelle: "« Adresse communiquée aux investisseurs qualifiés »" },
  { cle: "reference", libelle: "Référence" },
]);

const CLES = INFORMATIONS_ACTIVABLES.map((i) => i.cle);
const objet = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);

/**
 * Configuration propre : uniquement les blocs activables, booléens, true par défaut.
 * Toute autre clé (dont un bloc obligatoire mis à false) est ignorée.
 */
export function normaliserInformations(brut) {
  const b = objet(brut) || {};
  return Object.fromEntries(CLES.map((c) => [c, typeof b[c] === "boolean" ? b[c] : true]));
}

/** Tout affiché (valeur par défaut). */
export const informationsParDefaut = () => normaliserInformations(null);

/**
 * Visibilité appliquée par les supports :
 * { financement, logements, carte_ville, points_forts, projet, conseiller, risques, localisation }.
 * @param {object} conf configuration de présentation normalisée (`informations`, `blocs`)
 * @param {object} o
 * @param {boolean} o.heritee version validée avant la tâche 3l (pas de clé `informations` figée)
 */
export function visibiliteInformations(conf, { heritee = false } = {}) {
  if (heritee) {
    // Strictement le comportement d'avant : anciens « blocs visibles » de la fiche.
    const bl = objet(conf?.blocs) || {};
    return {
      financement: bl.financement !== false, logements: bl.lots !== false, carte_ville: true,
      points_forts: true, projet: true, conseiller: true,
      risques: bl.risques !== false, localisation: bl.localisation !== false,
    };
  }
  return { ...normaliserInformations(conf?.informations), risques: true, localisation: true };
}

/**
 * Visibilité relue dans un contenu public figé (`donnees_publiques.informations`),
 * pour la liste blanche serveur. Absente (version validée avant la tâche 3l) :
 * tout ce qui a été figé est affiché, comme avant. Les obligatoires restent affichés.
 */
export function visibiliteFigee(colonne) {
  const i = objet(colonne?.informations);
  return { ...normaliserInformations(i), risques: true, localisation: true };
}

/**
 * Blocs qui ont des données (l'éditeur ne propose une case que pour eux ; un bloc
 * sans donnée reste traité comme avant). `pub` : données publiques construites
 * AVANT le choix (tout affiché, `construireDonneesPubliquesCompletes`) ; `carteDisponible` :
 * une carte de ville peut s'afficher ; `conseillerPossible` : la carte du conseiller sera
 * ajoutée à la validation (brouillon lu sans droit sur les fiches collaborateurs).
 */
export function informationsDisponibles(pub, { carteDisponible = false, conseillerPossible = false } = {}) {
  const p = pub || {};
  const c = p.coordonnees || {};
  return {
    financement: (p.financement || []).length > 0,
    logements: (p.logements || []).length > 0,
    carte_ville: !!carteDisponible && !!String(p.ville || "").trim(),
    points_forts: (p.points_forts || []).length > 0,
    projet: !!String(p.description || "").trim(),
    conseiller: c.source === "conseiller" || !!conseillerPossible,
  };
}

/** Clés retirées (décochées) d'une configuration. */
export const informationsRetirees = (conf) => Object.entries(normaliserInformations(conf?.informations)).filter(([, v]) => !v).map(([k]) => k);
