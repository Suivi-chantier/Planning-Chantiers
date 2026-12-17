// src/Invest/crm/crmPresentation.mjs — Présentation du CRM Clients « style Rénovation »
// (projet refonte-invest-audit, tâche 8).
//
// Module PUR : données et date du jour en paramètres, aucun accès base, aucune horloge.
// AUCUNE règle métier ici : les signaux (retard, blocage, sans action) et les chiffres
// viennent de avancementVue.mjs / crmV2Vue.mjs. Ce module range, libelle et décide
// quoi afficher (ordre des vues, tuiles, colonnes visibles, texte « Où en est-on »).
// Façade front : ./crmPresentation.js.

import { BALLES, ETAPES_PARCOURS } from "../dossiers/parcours.mjs";
import { VUES_CRM } from "./crmV2Vue.mjs";

/**
 * Ordre des vues dans la barre : « Frise & cartes » en premier (projet crm-frise-cartes, tâche 3), puis les autres
 * dans leur ordre d'avant (Avancement, Synthèse, Actions & planning), puis « Archives » en dernier (projet
 * crm-frise-4-phases, tâche 4 : dossiers clos et abandonnés). Le CRM s'ouvre sur la frise par défaut.
 */
export const VUES_ORDRE = Object.freeze(["frise", "avancement", "synthese", "planning", "archive"]);
export const VUE_PAR_DEFAUT = "frise";
/** Clé du stockage local du navigateur où est retenu le dernier choix de vue du conseiller. */
export const CLE_VUE_MEMORISEE = "crm.vue";

/** La clé si c'est une vue du CRM, sinon null (valeur inconnue, périmée ou vide). */
export function vueValide(cle, vues = VUES_CRM) {
  return typeof cle === "string" && vues.some((v) => v.cle === cle) ? cle : null;
}

/**
 * Vue ouverte à l'arrivée sur le CRM : la vue demandée explicitement (lien, adresse, notification) l'emporte, puis le
 * dernier choix retenu dans le navigateur, puis « Frise & cartes ». Une valeur inconnue est ignorée, jamais affichée.
 * Le stockage est lu par le composant : ce module reçoit seulement la valeur.
 */
export function vueInitiale({ demandee = null, memorisee = null } = {}, vues = VUES_CRM) {
  return vueValide(demandee, vues) ?? vueValide(memorisee, vues) ?? VUE_PAR_DEFAUT;
}

/**
 * Vue demandée par une cible de navigation (résultat de readNavTarget) : seul le filtre « statut » (ancien lien du
 * tableau de bord) demande une vue, la Synthèse. Ouvrir une fiche ou des actions ne demande aucune vue (null).
 */
export function vueDemandeeParCible(cible) {
  return cible?.action === "filter" && cible?.key === "statut" ? "synthese" : null;
}

/** Les vues dans l'ordre voulu ; une vue inconnue part en fin de liste (rien n'est perdu). */
export function vuesOrdonnees(vues = []) {
  const rang = (v) => { const i = VUES_ORDRE.indexOf(v.cle); return i === -1 ? VUES_ORDRE.length : i; };
  return [...vues].sort((a, b) => rang(a) - rang(b));
}

/** Compteur de l'onglet « Actions & planning » : null (rien d'affiché) si les actions n'ont pas pu être lues. */
export function compteurOngletPlanning(enRetard, actionsLisibles) {
  if (!actionsLisibles || !Number.isInteger(enRetard)) return null;
  return enRetard;
}

// ── Les six tuiles ──────────────────────────────────────────────────────────
export const TONS_TUILES = Object.freeze({ tous: "bleu", actifs: "vert", recherche: "bleu", attente: "violet", termines: "gris", retard: "rouge" });
export const EXPLICATIONS_TUILES = Object.freeze({
  tous: "Fiches clients dans le périmètre affiché.",
  actifs: "Clients dont le statut est « Actif ».",
  recherche: "Clients avec un projet en cours à l'étape de recherche.",
  attente: "Statut « En attente » ou « En pause », ou projet suspendu.",
  termines: "Clients ayant au moins un dossier terminé.",
  retard: "Clients avec au moins une action en retard (le nombre d'actions est sur l'onglet Actions & planning).",
});
/** Tuiles qui dépendent des dossiers et des actions : « non disponible » si ceux-ci n'ont pas pu être lus (jamais 0). */
const DEPEND_DU_PILOTAGE = new Set(["recherche", "attente", "termines", "retard"]);

/** Valeur de chaque tuile : le compteur, ou null (« non disponible ») s'il ne peut pas être calculé. */
export function valeursTuiles(compteurs, pilotageLisible) {
  const sortie = {};
  for (const cle of Object.keys(TONS_TUILES)) {
    const v = compteurs ? compteurs[cle] : null;
    sortie[cle] = !Number.isFinite(v) || (DEPEND_DU_PILOTAGE.has(cle) && !pilotageLisible) ? null : v;
  }
  return sortie;
}

// ── Lignes d'Avancement ─────────────────────────────────────────────────────
/** Trait de couleur à gauche : rouge si retard ou blocage, orange si l'échéance est aujourd'hui, sinon neutre. */
export function urgenceLigne(ligne, aujourdhui) {
  if (ligne?.signaux?.enRetard || ligne?.signaux?.bloquee) return "retard";
  if (ligne?.enCours && ligne?.echeance && String(ligne.echeance).slice(0, 10) === aujourdhui) return "aujourdhui";
  return "normal";
}

const joursEntre = (de, a) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);
const jjmm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Échéance en clair : « en retard de 3 jours », « aujourd'hui », « demain », « dans 5 jours », « sans date ». */
export function echeanceEnClair(iso, aujourdhui) {
  const d = iso ? String(iso).slice(0, 10) : null;
  if (!d || !aujourdhui) return { texte: "sans date", ton: "neutre", vide: true };
  const n = joursEntre(aujourdhui, d);
  if (n < 0) return { texte: `en retard de ${-n} jour${-n > 1 ? "s" : ""} (le ${jjmm(d)})`, ton: "rouge" };
  if (n === 0) return { texte: "aujourd'hui", ton: "orange" };
  if (n === 1) return { texte: `demain (le ${jjmm(d)})`, ton: "orange" };
  if (n <= 30) return { texte: `dans ${n} jours (le ${jjmm(d)})`, ton: n <= 3 ? "orange" : "neutre" };
  return { texte: `le ${jjmm(d)}/${d.slice(0, 4)}`, ton: "neutre" };
}

/** « Où en est-on » en trois lignes : étape + qui a la main, prochaine action, échéance en clair. */
export function ouEnEstOn(ligne, aujourdhui) {
  if (!ligne.enCours) {
    return { etape: ligne.statutProjet?.libelle || "Dossier clos", main: null, action: null, aucuneAction: false, echeance: null };
  }
  const courante = (ligne.cellules || []).find((c) => c.actuelle) || null;
  const e = ligne.etapeActuelle;
  const etape = e ? `${e.numero}. ${e.libelle}` : "Étape non renseignée";
  const main = courante ? (BALLES[courante.balle] || null) : null;
  return {
    etape,
    main: e ? (main || "non renseignée") : null,
    action: ligne.action || null,
    aucuneAction: !ligne.action,
    echeance: echeanceEnClair(ligne.echeance, aujourdhui),
  };
}

/** Couleur du fil entre l'étape i et la suivante : vert tant que l'étape de gauche est terminée, gris sinon. */
export function tonDuFil(cellules, i) {
  const c = cellules?.[i];
  return c && c.etat?.cle === "terminee" ? "vert" : "gris";
}

/** Nombre d'étapes affichées sur chaque ligne : toutes, sans défilement. */
export const NB_ETAPES_VISIBLES = ETAPES_PARCOURS.length;

// ── Synthèse : colonnes ─────────────────────────────────────────────────────
/** Colonnes presque toujours vides : masquées par défaut, affichables depuis « Filtres ». */
export const COLONNES_OPTIONNELLES = Object.freeze([
  { cle: "objectif", libelle: "Objectif" },
  { cle: "secteur", libelle: "Secteur" },
  { cle: "echange", libelle: "Dernier échange" },
]);
export const COLONNES_PAR_DEFAUT = Object.freeze({ objectif: false, secteur: false, echange: false });

const COLONNES_SYNTHESE = Object.freeze([
  { cle: "client", titre: "Client", w: "minmax(160px,1.3fr)" },
  { cle: "conseiller", titre: "Conseiller", w: "104px" },
  { cle: "budget", titre: "Budget", w: "88px" },
  { cle: "objectif", titre: "Objectif", w: "minmax(96px,.8fr)", optionnelle: true },
  { cle: "secteur", titre: "Secteur", w: "minmax(96px,.8fr)", optionnelle: true },
  { cle: "statut", titre: "Statut", w: "128px" },
  { cle: "etape", titre: "Étape actuelle", w: "136px" },
  { cle: "echange", titre: "Dernier échange", w: "92px", optionnelle: true },
  { cle: "commentaire", titre: "Dernier commentaire", w: "minmax(150px,1.3fr)" },
  { cle: "action", titre: "Prochaine action", w: "minmax(240px,2.2fr)" },
]);

/** Colonnes affichées selon les choix `{ objectif, secteur, echange }` (vrai = affichée). */
export function colonnesSynthese(choix = COLONNES_PAR_DEFAUT) {
  const cols = COLONNES_SYNTHESE.filter((c) => !c.optionnelle || choix[c.cle] === true);
  return { cles: cols.map((c) => c.cle), titres: cols.map((c) => c.titre), grille: cols.map((c) => c.w).join(" ") };
}

// ── Contraste et filtres ────────────────────────────────────────────────────
/** Teinte neutre qui marche en thème clair et sombre ; plus marquée que l'ancienne (3 %). */
export const FOND_LIGNE_ALTERNEE = "rgba(127,127,127,0.13)";
export const FOND_LIGNE_SURVOL = "rgba(91,138,245,0.18)";

/** Nombre de filtres actifs rangés derrière « Filtres » (le bouton l'affiche entre parenthèses). */
export function nombreFiltresRanges(vue, filtres = {}, colonnes = COLONNES_PAR_DEFAUT, seuilParDefaut = null) {
  let n = 0;
  if (vue === "synthese") {
    if (filtres.statutClient) n++;
    if (filtres.recherche) n++;
    for (const c of COLONNES_OPTIONNELLES) if (colonnes[c.cle] === true) n++;
  } else if (vue === "avancement") {
    if (filtres.statutProjet) n++;
    if (filtres.termines) n++;
  } else if (vue === "planning") {
    if (filtres.dossierId) n++;
    if (filtres.clientId) n++;
  }
  if (vue !== "planning" && seuilParDefaut !== null && filtres.seuil !== undefined && filtres.seuil !== seuilParDefaut) n++;
  return n;
}

/** Tranches de budget proposées dans les filtres (valeur « min-max » en k€). */
export const TRANCHES_BUDGET = Object.freeze([["", "Budget"], ["0-150", "Moins de 150 k€"], ["150-300", "150 à 300 k€"], ["300-500", "300 à 500 k€"], ["500-", "Plus de 500 k€"]]);
