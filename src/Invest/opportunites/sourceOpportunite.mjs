// src/Invest/opportunites/sourceOpportunite.mjs — pré-remplissage d'une
// opportunité investisseur à partir d'un bien et d'une simulation (tâche 7).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données arrivent en paramètre. Façade front : `sourceOpportunite.js`.
//
// Règle d'or : RIEN D'INVENTÉ. Chaque donnée reprise porte sa nature
// (reel / estime / calcule / a_confirmer). Une donnée absente est « à
// compléter » (nature a_confirmer), jamais remplacée par 0 ni par une valeur
// par défaut. Un 0 SAISI par le consultant est un vrai 0.
//
// ─── FORMAT DE `invest_opportunite_versions.donnees` (FORMAT_DONNEES = 1) ────
// Format documenté et stable ; tout changement de forme incrémente le numéro.
//   {
//     format: 1,
//     strategie: "locatif" | "achat_revente" | "division" | "patrimonial",
//     source: { bien_id, simulation_id, simulation_nom },
//     bien: {                                  // JAMAIS l'adresse
//       ville, code_postal, nb_lots, surface,  // chacun { valeur, nature }
//       lots: [{ type }]
//     },
//     textes: { description, points_forts, risques },   // { valeur, nature }
//     saisies: { <cle>: { valeur, nature } },  // postes saisis par le consultant
//     entrees: { <cle>: { valeur, nature } },  // entrées du moteur de calcul
//     resultat: <résultat de calculerOperation(entrees)>,
//     indicateurs: { misEnAvant: [...], aConfirmer: [...], horsCalcul: [...] },
//     manquants: [{ cle, libelle }],           // ce qui reste « à compléter »
//     // Ajouts de la tâche 8 (clés facultatives, le format reste 1) :
//     valeurs_lots: [nombre | null],           // valeur de revente de chaque lot (division)
//     source_champs: { ... }                   // relevé de la source (voir empreinte.mjs)
//     source_empreinte: "e1-..."               // facultatif (tâche 8d) : empreinte de ce relevé
//   }
// Les chiffres de la liste (`chiffreVersion`) se lisent dans `resultat`.

import {
  calculerOperation, entreesDepuisSimulation, indicateursParStrategie, LIBELLES, STRATEGIES,
} from "../calcul/calculOpportunite.mjs";
import { champsSource, empreinteSource } from "./empreinte.mjs";

export const FORMAT_DONNEES = 1;

export const NATURES_LIBELLES = {
  reel: "Réel", estime: "Estimé", calcule: "Calculé", a_confirmer: "À compléter",
};

export const STRATEGIES_CHOIX = [
  { id: "locatif", libelle: "Locatif" },
  { id: "achat_revente", libelle: "Achat-revente" },
  { id: "division", libelle: "Division" },
  { id: "patrimonial", libelle: "Patrimonial" },
];

// ─── Postes que le consultant peut compléter ─────────────────────────────────
// type : "euros" | "pct" (5 = 5 %) | "ratio" (0,05 = 5 %) | "nombre" | "faiOuNet"
const POSTES_COMMUNS = [
  { cle: "prixFAI", libelle: "Le prix d'acquisition inclut-il les frais d'agence ?", type: "faiOuNet" },
  { cle: "fraisAgence", libelle: LIBELLES.fraisAgence, type: "euros" },
  { cle: "honoraires", libelle: LIBELLES.honoraires, type: "euros" },
  { cle: "mobilier", libelle: LIBELLES.mobilier, type: "euros" },
  { cle: "raccordements", libelle: LIBELLES.raccordements, type: "euros" },
  { cle: "fraisFinanciers", libelle: LIBELLES.fraisFinanciers, type: "euros" },
];
const POSTES_EXPLOITATION = [
  { cle: "vacancePct", libelle: LIBELLES.vacancePct + " (% des loyers)", type: "pct" },
  { cle: "chargesNonRecuperables", libelle: LIBELLES.chargesNonRecuperables + " (par an)", type: "euros" },
  { cle: "assuranceEmprunteurPct", libelle: LIBELLES.assuranceEmprunteurPct + " (% du capital par an)", type: "pct" },
];
const POSTES_PAR_STRATEGIE = {
  locatif: POSTES_EXPLOITATION,
  achat_revente: [
    { cle: "prixRevente", libelle: LIBELLES.prixRevente, type: "euros" },
    { cle: "dureeMois", libelle: LIBELLES.dureeMois, type: "nombre" },
  ],
  division: [
    { cle: "prixRevente", libelle: LIBELLES.prixRevente + " (si revente)", type: "euros" },
    { cle: "lotsExistants", libelle: LIBELLES.lotsExistants, type: "nombre" },
    { cle: "lotsProjetes", libelle: LIBELLES.lotsProjetes, type: "nombre" },
    { cle: "surfaceExistante", libelle: LIBELLES.surfaceExistante + " (m²)", type: "nombre" },
    { cle: "surfaceProjetee", libelle: LIBELLES.surfaceProjetee + " (m²)", type: "nombre" },
    ...POSTES_EXPLOITATION,
  ],
  patrimonial: [
    { cle: "valeurPatrimoniale", libelle: LIBELLES.valeurPatrimoniale, type: "euros" },
    ...POSTES_EXPLOITATION,
  ],
};

/** Postes à proposer en saisie pour une stratégie. */
export function postesASaisir(strategie) {
  return [...POSTES_COMMUNS, ...(POSTES_PAR_STRATEGIE[strategie] || [])];
}

// ─── Simulations du bien ─────────────────────────────────────────────────────
/**
 * Liste des simulations enregistrées d'un bien : `visite_data.simulateurs[]`,
 * sinon l'éventuelle simulation unique `visite_data.simulateur` (ancien format).
 * Aucune simulation fictive n'est fabriquée : sans simulation, la liste est
 * vide. `active` marque la simulation active du bien.
 */
export function simulationsDuBien(bien) {
  const v = bien?.visite_data || {};
  const activeId = v.simulateur_active_id || null;
  let liste = Array.isArray(v.simulateurs) ? v.simulateurs.filter((s) => s && s.id) : [];
  if (!liste.length && v.simulateur && typeof v.simulateur === "object" && Object.keys(v.simulateur).length) {
    const id = v.simulateur.simulation_id || activeId;
    if (id) liste = [{ id, nom: v.simulateur.projectName, donnees: v.simulateur, updated_at: v.simulateur.savedAt }];
  }
  return liste.map((s, i) => ({
    id: s.id,
    nom: s.nom || s.donnees?.projectName || `Simulation ${i + 1}`,
    donnees: s.donnees || {},
    majLe: s.updated_at || s.created_at || null,
    active: s.id === activeId,
  }));
}

/** Simulation à proposer par défaut : l'active, sinon la première. */
export function simulationParDefaut(simulations) {
  return (simulations || []).find((s) => s.active) || (simulations || [])[0] || null;
}

// ─── Textes (description, atouts, risques) ───────────────────────────────────
/** Invite affichée à la place d'un texte public non encore rédigé. */
export const INVITE_REDACTION = "À rédiger pour l'investisseur";

// Décision de Matthieu du 01/12/2026 : les textes du Simulateur (description,
// atouts, travaux, note interne) et du dossier investisseur servent de notes
// internes : ils ne sont JAMAIS repris dans les textes publics de l'opportunité.
const vide = () => ({ valeur: null, nature: "a_confirmer" });

const CHAMPS_DOSSIER = ["synthese_executive", "projet_global", "points_forts", "points_vigilance", "reponse_aux_risques"];
const CHAMPS_SIMULATION = ["description", "atouts", "travaux", "note_interne"];

/**
 * Textes de la simulation source et du dossier investisseur du bien, utilisés
 * UNIQUEMENT pour détecter qu'un texte public en est une copie.
 * Renvoie [{ lieu, texte }] (textes non vides seulement).
 */
export function textesDeLaSource({ bien, simulation } = {}) {
  const sim = simulation?.donnees || {};
  const desc = sim.descriptions || {};
  const dossier = bien?.visite_data?.dossier_presentation || {};
  const t = [
    ...CHAMPS_SIMULATION.map((c) => [`Simulateur (${c})`, c === "note_interne" ? sim.note_interne ?? desc.note_interne : desc[c]]),
    ...CHAMPS_DOSSIER.map((c) => [`Dossier investisseur (${c})`, dossier[c]]),
  ];
  return t.filter(([, x]) => typeof x === "string" && x.trim() !== "").map(([lieu, texte]) => ({ lieu, texte }));
}

/** Comparaison de textes : sans casse, sans accent, espaces et retours à la ligne réduits. */
export const normaliserTexte = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Vrai si `texte` est identique à l'un des textes de la source. */
export function texteVientDeLaSource(texte, source) {
  const n = normaliserTexte(texte);
  return n !== "" && textesDeLaSource(source).some((x) => normaliserTexte(x.texte) === n);
}

// ─── Saisies du consultant → entrées du moteur ───────────────────────────────
const estVide = (v) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");
const nombreSaisi = (v) => (typeof v === "number" ? v : Number(String(v).replace(/\s/g, "").replace(",", ".")));

/**
 * Convertit les saisies du formulaire en entrées du moteur. Un champ vide est
 * IGNORÉ (il reste « à compléter ») ; un 0 saisi est un vrai 0 (nature estimée).
 * `prixFAI` : "fai" | "net" ; vide = non précisé.
 */
export function saisiesVersEntrees(saisies = {}) {
  const e = {};
  for (const [cle, brut] of Object.entries(saisies || {})) {
    if (estVide(brut)) continue;
    if (cle === "prixFAI") {
      if (brut === "fai" || brut === true) e.prixFAI = { valeur: true, nature: "reel" };
      else if (brut === "net" || brut === false) e.prixFAI = { valeur: false, nature: "reel" };
      continue;
    }
    const n = nombreSaisi(brut);
    if (Number.isFinite(n)) e[cle] = { valeur: n, nature: "estime" };
  }
  return e;
}

// ─── Valeur de revente par lot (division) ────────────────────────────────────
// `valeursLots` : une valeur par lot ACTIF (type autre que « Sélectionner »),
// dans l'ordre des lots. Vide ou absente : la valeur reste « à compléter ».
const valeurLotSaisie = (v) => {
  if (estVide(v)) return null;
  const n = nombreSaisi(v);
  return Number.isFinite(n) ? n : null;
};

function appliquerValeursLots(entrees, valeursLots) {
  if (!Array.isArray(valeursLots) || !Array.isArray(entrees.lots?.valeur)) return entrees;
  let j = -1;
  const lots = entrees.lots.valeur.map((l) => {
    if ((l?.type ?? "") === "Sélectionner") return l;
    j++;
    const n = valeurLotSaisie(valeursLots[j]);
    return n === null ? l : { ...l, valeur: n };
  });
  return { ...entrees, lots: { ...entrees.lots, valeur: lots } };
}

/** Lots actifs d'une version : [{ rang, type, loyer, valeur }] (rang à partir de 1). */
export function lotsActifsDeVersion(donnees) {
  const lots = Array.isArray(donnees?.entrees?.lots?.valeur) ? donnees.entrees.lots.valeur : [];
  return lots.filter((l) => (l?.type ?? "") !== "Sélectionner")
    .map((l, i) => ({ rang: i + 1, type: l?.type ?? "", loyer: typeof l?.loyer === "number" ? l.loyer : null, valeur: typeof l?.valeur === "number" ? l.valeur : null }));
}

/** Saisies d'une version, au format attendu par `construireSource` (valeurs brutes). */
export function saisiesBrutesDeVersion(donnees) {
  const brut = {};
  for (const [cle, c] of Object.entries(donnees?.saisies || {})) {
    if (cle === "prixFAI") brut.prixFAI = c?.valeur === true ? "fai" : c?.valeur === false ? "net" : "";
    else brut[cle] = c?.valeur;
  }
  return brut;
}

/**
 * Complète une version brouillon SANS retoucher la source : ajoute des saisies
 * (postes) et/ou des valeurs de lots, recalcule et renvoie les nouvelles
 * `donnees`. Un champ vide dans `saisies` est ignoré ; un 0 saisi est un vrai 0.
 */
export function completerDonnees(donnees, { saisies = {}, valeursLots = null } = {}) {
  const ajouts = saisiesVersEntrees(saisies);
  const entrees = appliquerValeursLots({ ...(donnees.entrees || {}), ...ajouts }, valeursLots);
  const resultat = calculerOperation(entrees);
  const { vue, manquants } = manquantsDe(resultat, donnees.strategie, entrees);
  const saisiesMaj = { ...(donnees.saisies || {}), ...Object.fromEntries(Object.entries(ajouts).map(([k, e]) => [k, { valeur: e.valeur, nature: e.nature }])) };
  const suite = { ...donnees, saisies: saisiesMaj, entrees, resultat, indicateurs: vue, manquants };
  if (Array.isArray(valeursLots)) suite.valeurs_lots = lotsActifsDeVersion(suite).map((l) => l.valeur);
  return suite;
}

// ─── Récapitulatif et manquants ──────────────────────────────────────────────
function libelleCle(cle) {
  const m = /^lots\[(\d+)\]\.(loyer|valeur)$/.exec(cle);
  if (m) return `${m[2] === "loyer" ? "Loyer" : "Valeur"} du lot ${m[1]}`;
  return LIBELLES[cle] || cle;
}

// Indicateurs facultatifs d'une stratégie : leur absence n'est pas un manquant.
//  - locatif : la création de valeur (qui demande la valeur de chaque lot) ;
//  - division : le potentiel locatif OU le potentiel de revente (un seul suffit).
function indicateursIgnores(resultat, strategie) {
  if (strategie === "locatif") return new Set(["creationValeur"]);
  if (strategie === "division") {
    const loyers = resultat.exploitation.loyersAnnuels.valeur !== null;
    const revente = resultat.achatRevente.prixRevente.valeur !== null;
    if (loyers) return new Set(["prixRevente"]);
    if (revente) return new Set(["loyersAnnuels"]);
  }
  return new Set();
}

function manquantsDe(resultat, strategie, entrees) {
  const vue = indicateursParStrategie(resultat, strategie);
  const ignores = indicateursIgnores(resultat, strategie);
  const cles = new Set();
  const ajouter = (i) => { (i.manquants || []).forEach((c) => cles.add(c)); (i.aConfirmer || []).forEach((c) => cles.add(c)); };
  [...vue.misEnAvant, ...vue.aConfirmer].filter((i) => !ignores.has(i.cle)).forEach(ajouter);
  // Le global sert à toutes les stratégies : ses manquants comptent aussi.
  ajouter(resultat.investissement.investissementGlobal);
  // Prix FAI ou net vendeur : sans cette précision, le frais d'agence est ambigu.
  if (typeof entrees?.prixFAI?.valeur !== "boolean") cles.add("prixFAI");
  return { vue, ignores, manquants: [...cles].map((cle) => ({ cle, libelle: libelleCle(cle) })) };
}

const REPRISES = [
  ["prixAffiche", "euros"], ["prixAcquisition", "euros"], ["tauxNotaire", "ratio"], ["fraisNotaire", "euros"], ["travaux", "euros"],
  ["honoraires", "euros"], ["raccordements", "euros"], ["fraisAgence", "euros"], ["mobilier", "euros"], ["fraisFinanciers", "euros"],
  ["taxeFonciere", "euros"], ["assurancePNO", "euros"], ["gestion", "euros"], ["provisionEntretien", "euros"], ["comptabilite", "euros"],
  ["vacancePct", "pct"], ["chargesNonRecuperables", "euros"], ["apport", "euros"], ["tauxEmprunt", "pct"], ["dureeAnnees", "nombre"],
  ["assuranceEmprunteurPct", "pct"], ["prixRevente", "euros"], ["dureeMois", "nombre"], ["lotsExistants", "nombre"], ["lotsProjetes", "nombre"],
  ["surfaceExistante", "nombre"], ["surfaceProjetee", "nombre"], ["surface", "nombre"], ["valeurPatrimoniale", "euros"],
];

/**
 * Lignes du récapitulatif : { cle, libelle, valeur, nature, unite, origine }.
 * `origine` : "simulation" (reprise) | "saisie" (consultant) | "calcul".
 * Une donnée absente est `{ valeur: null, nature: "a_confirmer" }`.
 */
function recapitulatif({ entrees, saisiesEntrees, resultat, strategie, manquants, ignores }) {
  const lignes = [];
  const absents = new Set(manquants.map((m) => m.cle));
  const faiBrut = entrees.prixFAI;
  for (const [cle, unite] of REPRISES) {
    const e = entrees[cle];
    if (e && typeof e.valeur === "number" && e.nature !== "a_confirmer") {
      lignes.push({ cle, libelle: LIBELLES[cle], valeur: e.valeur, nature: e.nature, unite, origine: saisiesEntrees[cle] ? "saisie" : "simulation" });
    } else if (absents.has(cle)) {
      lignes.push({ cle, libelle: LIBELLES[cle], valeur: null, nature: "a_confirmer", unite, origine: null });
    }
  }
  if (faiBrut && typeof faiBrut.valeur === "boolean") {
    lignes.push({ cle: "prixFAI", libelle: LIBELLES.prixFAI, valeur: faiBrut.valeur, nature: faiBrut.nature, unite: "faiOuNet", origine: "saisie" });
  } else {
    lignes.push({ cle: "prixFAI", libelle: LIBELLES.prixFAI, valeur: null, nature: "a_confirmer", unite: "faiOuNet", origine: null });
  }
  const lots = entrees.lots?.valeur;
  if (Array.isArray(lots)) {
    lots.forEach((l, i) => {
      const cle = `lots[${i + 1}].loyer`;
      if (typeof l?.loyer === "number") lignes.push({ cle, libelle: libelleCle(cle), valeur: l.loyer, nature: entrees.lots.nature, unite: "euros", origine: "simulation" });
      else if (absents.has(cle)) lignes.push({ cle, libelle: libelleCle(cle), valeur: null, nature: "a_confirmer", unite: "euros", origine: null });
    });
  }
  // Résultats calculés mis en avant
  const vue = indicateursParStrategie(resultat, strategie);
  const unites = { rentabiliteNette: "ratio", margePct: "ratio" };
  for (const i of [...vue.misEnAvant, ...vue.aConfirmer]) {
    if (i.valeur === null && ignores.has(i.cle)) continue;
    lignes.push({ cle: i.cle, libelle: i.libelle, valeur: i.valeur, nature: i.valeur === null ? "a_confirmer" : i.nature, unite: unites[i.cle] || "euros", origine: "calcul", aConfirmer: i.aConfirmer || [] });
  }
  return lignes;
}

// ─── Construction de la source ───────────────────────────────────────────────
/**
 * Pré-remplissage complet. Entrées : le bien (ligne `invest_biens`), la
 * simulation choisie (élément de `simulationsDuBien`), la stratégie, et les
 * saisies du consultant (postes complémentaires). Sorties : le contenu de
 * `donnees` (format 1) et le récapitulatif affichable.
 */
export function construireSource({ bien, simulation, strategie, saisies = {}, valeursLots = null } = {}) {
  if (!STRATEGIES.includes(strategie)) throw new Error(`Stratégie inconnue : ${strategie}`);
  if (!simulation) throw new Error("Aucune simulation source");
  const sim = simulation.donnees || {};

  const entreesSim = entreesDepuisSimulation(sim);
  const saisiesEntrees = saisiesVersEntrees(saisies);
  const entrees = appliquerValeursLots({ ...entreesSim, ...saisiesEntrees }, valeursLots);
  const resultat = calculerOperation(entrees);
  const { vue, ignores, manquants } = manquantsDe(resultat, strategie, entrees);

  const ville = typeof bien?.ville === "string" && bien.ville.trim() ? { valeur: bien.ville.trim(), nature: "reel" } : { valeur: null, nature: "a_confirmer" };
  const codePostal = typeof bien?.code_postal === "string" && bien.code_postal.trim() ? { valeur: bien.code_postal.trim(), nature: "reel" } : { valeur: null, nature: "a_confirmer" };
  const lotsSim = (Array.isArray(sim.lots) ? sim.lots : []).filter((l) => l && (l.type || "") !== "" && l.type !== "Sélectionner");
  const surface = entrees.surface ? { valeur: entrees.surface.valeur, nature: entrees.surface.nature } : { valeur: null, nature: "a_confirmer" };

  // Textes publics : jamais repris du Simulateur ni du dossier (voir plus haut).
  const textes = { description: vide(), points_forts: vide(), risques: vide() };

  const donnees = {
    format: FORMAT_DONNEES,
    strategie,
    source: { bien_id: bien?.id || null, simulation_id: simulation.id, simulation_nom: simulation.nom || null },
    bien: {
      ville, code_postal: codePostal,
      nb_lots: lotsSim.length ? { valeur: lotsSim.length, nature: "estime" } : { valeur: null, nature: "a_confirmer" },
      surface,
      lots: lotsSim.map((l) => ({ type: String(l.type) })),
    },
    textes,
    saisies: Object.fromEntries(Object.entries(saisiesEntrees).map(([k, e]) => [k, { valeur: e.valeur, nature: e.nature }])),
    entrees,
    resultat,
    indicateurs: vue,
    manquants,
    ...(valeursLots ? { valeurs_lots: valeursLots.map(valeurLotSaisie) } : {}),
    source_champs: champsSource(bien, simulation),
    source_empreinte: empreinteSource(bien, simulation), // tâche 8d : témoin « la simulation a changé depuis ce brouillon »
  };

  return {
    donnees,
    manquants,
    recapitulatif: recapitulatif({ entrees, saisiesEntrees, resultat, strategie, manquants, ignores }),
    postes: postesASaisir(strategie),
    secteurSuggere: ville.valeur,
  };
}

// ─── Secteur public : jamais l'adresse ───────────────────────────────────────
const sansAccent = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const MOTS_VOIE = /\b(rue|avenue|av|boulevard|bd|chemin|impasse|allee|place|route|quai|cours|square|passage|residence|lotissement|lieu-dit|lieu dit)\b/;
const MOTS_NEUTRES = new Set(["rue", "avenue", "boulevard", "chemin", "impasse", "allee", "place", "route", "quai", "cours", "square", "passage", "de", "du", "des", "la", "le", "les", "sur", "sous", "saint", "sainte", "bis", "ter"]);

/**
 * Vérifie que le secteur public ne trahit pas l'adresse du bien : pas de
 * numéro de voie, pas de nom de voie, pas de morceau significatif de l'adresse
 * (hors nom de la ville). Renvoie { ok, raison }.
 */
export function verifierSecteurPublic(secteur, bien) {
  const s = sansAccent(secteur).trim();
  if (!s) return { ok: false, raison: "Le secteur public est obligatoire (ville ou quartier)." };
  if (/\d/.test(s.replace(/\b(1er|2e|2eme)\b/g, ""))) {
    const cp = sansAccent(bien?.code_postal || "");
    const sansCp = cp ? s.split(cp).join("") : s;
    if (/\d/.test(sansCp)) return { ok: false, raison: "Le secteur public ne doit contenir aucun numéro (ni numéro de voie)." };
  }
  if (MOTS_VOIE.test(s)) return { ok: false, raison: "Le secteur public ne doit pas citer une rue ou une voie : indiquez la ville ou le quartier." };
  const adresse = sansAccent(bien?.adresse);
  if (adresse && s.includes(adresse)) return { ok: false, raison: "Le secteur public ne doit pas reprendre l'adresse du bien." };
  const ville = new Set(sansAccent(bien?.ville).split(/[^a-z]+/).filter(Boolean));
  const jetons = adresse.split(/[^a-z]+/).filter((m) => m.length >= 4 && !MOTS_NEUTRES.has(m) && !ville.has(m));
  const mots = new Set(s.split(/[^a-z]+/).filter(Boolean));
  const commun = jetons.find((j) => mots.has(j));
  if (commun) return { ok: false, raison: "Le secteur public reprend un mot de l'adresse du bien : indiquez la ville ou le quartier seulement." };
  return { ok: true, raison: null };
}

// ─── Lignes à enregistrer ────────────────────────────────────────────────────
const lignesDeTexte = (t) => (t ? t.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim()).filter(Boolean) : []);

/**
 * Prépare les trois lignes à écrire : l'opportunité (statut en préparation),
 * la version brouillon n°1 (non validée) et l'événement « creation ».
 * Refuse (erreurs) un titre ou un secteur public manquant ou une adresse
 * dans le secteur public.
 */
export function preparerEnregistrement({ bien, simulation, strategie, saisies = {}, titre, accroche, secteurPublic, consultantId }) {
  const erreurs = [];
  if (!String(titre || "").trim()) erreurs.push("Le titre commercial est obligatoire.");
  const sp = verifierSecteurPublic(secteurPublic, bien);
  if (!sp.ok) erreurs.push(sp.raison);
  if (!consultantId) erreurs.push("Consultant inconnu : reconnectez-vous.");
  if (!bien?.id) erreurs.push("Bien inconnu.");
  if (erreurs.length) return { ok: false, erreurs };

  const source = construireSource({ bien, simulation, strategie, saisies });
  const t = source.donnees.textes;
  return {
    ok: true,
    erreurs: [],
    source,
    opportunite: {
      bien_id: bien.id,
      simulation_id: simulation.id,
      strategie,
      statut: "en_preparation",
      consultant_id: consultantId,
      created_by: consultantId,
      titre: String(titre).trim(),
      accroche: String(accroche || "").trim() || null,
      secteur_public: String(secteurPublic).trim(),
      description: t.description.valeur,
      points_forts: lignesDeTexte(t.points_forts.valeur),
      risques: lignesDeTexte(t.risques.valeur),
    },
    version: (opportuniteId) => ({
      opportunite_id: opportuniteId,
      numero: 1,
      donnees: source.donnees,
      preparee_par: consultantId,
      validee_le: null,
    }),
    evenement: (opportuniteId) => ({
      opportunite_id: opportuniteId,
      type: "creation",
      detail: { bien_id: bien.id, simulation_id: simulation.id, strategie, version: 1, format: FORMAT_DONNEES, manquants: source.manquants.length },
      auteur: consultantId,
    }),
  };
}
