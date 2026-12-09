// src/Invest/calcul/calculOpportunite.mjs — calcul d'une opération destiné aux
// opportunités investisseurs (Opportunités investisseurs, tâche 3).
//
// Pourquoi un module voisin et pas des ajouts dans `calculOperation.mjs` :
// `calculOperation.mjs` est la copie prouvée À L'IDENTIQUE du calcul du
// Simulateur (tâche 2), avec ses conventions (valeur par défaut quand un champ
// vaut 0, 0 renvoyé quand une donnée manque). Le Simulateur ne change pas dans
// cette tâche ; ce module applique au contraire la règle des opportunités :
// AUCUNE DONNÉE INVENTÉE. Les deux vivent côte à côte dans `src/Invest/calcul/`
// et partagent les mêmes briques (`pmt`, `actLots`, `GESTION_PRICES`).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données arrivent en paramètre. Façade front : `calculOpportunite.js`.
//
// ─── Entrées ─────────────────────────────────────────────────────────────────
// `entrees` est un objet explicite. Chaque champ vaut `{ valeur, nature }`
// (nature : "reel" | "estime" | "calcule" | "a_confirmer") ou est absent.
// Un champ absent, `null`, non numérique ou de nature "a_confirmer" est une
// donnée MANQUANTE : jamais remplacée par 0 ni par une valeur par défaut. Un 0
// déclaré (nature réelle ou estimée) vaut bien 0.
//
//   Acquisition et investissement
//     prixAffiche              prix affiché (information)
//     prixAcquisition          prix d'acquisition retenu
//     prixFAI                  booléen : true = frais d'agence inclus dans le prix
//     fraisAgence              montant des frais d'agence
//     fraisNotaire             frais de notaire saisis (prioritaires sur le taux)
//     tauxNotaire              taux de notaire (0,08 = 8 %), appliqué au prix hors frais d'agence
//     travaux                  travaux, imprévus COMPRIS (aucune ligne d'imprévus en plus)
//     honoraires               honoraires Profero Invest
//     mobilier                 mobilier
//     raccordements            raccordements et frais administratifs (Enedis…)
//     fraisFinanciers          frais financiers (dossier, garantie, intérêts intercalaires…)
//   Exploitation
//     lots                     { valeur: [{ type?, loyer, valeur? }] } — loyer mensuel, valeur de revente du lot
//     vacancePct               vacance locative en % des loyers annuels
//     taxeFonciere, assurancePNO, gestion, chargesNonRecuperables,
//     provisionEntretien, comptabilite      montants annuels
//   Financement
//     apport, tauxEmprunt (% annuel), dureeAnnees, assuranceEmprunteurPct (% annuel du capital)
//   Achat-revente
//     prixRevente, dureeMois
//   Division
//     lotsExistants, lotsProjetes, surfaceExistante, surfaceProjetee
//   Patrimonial
//     surface (surface retenue pour le prix au m²), valeurPatrimoniale
//
// ─── Deux familles de données ────────────────────────────────────────────────
// • Données de base : leur absence rend l'indicateur NON ÉVALUABLE
//   (`valeur: null`, `manquants: [...]`).
// • Postes complémentaires (frais d'agence, mobilier, frais financiers,
//   vacance, charges non récupérables, assurance emprunteur) : ce sont des
//   postes qui peuvent ne pas exister dans une opération (bien vendu sans
//   agence, location nue, achat comptant…). Absents, ils ne sont PAS comptés
//   ET ils restent visibles : chaque indicateur qui en dépend les liste dans
//   `aConfirmer`. Un indicateur dont `aConfirmer` n'est pas vide ne peut pas
//   figurer sur un support validé sans que le consultant les ait renseignés
//   (0 s'il n'y en a pas). Cette famille garantit qu'une simulation qui ne les
//   connaît pas garde son coût total, tout en signalant ce qui reste à
//   confirmer.
//
// ─── Sorties ─────────────────────────────────────────────────────────────────
// Chaque indicateur : `{ valeur, nature, manquants, aConfirmer, motif? }`.
//   nature = "calcule" pour un résultat, la nature d'origine pour une donnée
//   reprise telle quelle, "a_confirmer" quand la valeur est null.

import { GESTION_PRICES, pmt, actLots } from "./constantesSimulation.mjs";

export const NATURES = ["reel", "estime", "calcule", "a_confirmer"];
export const STRATEGIES = ["locatif", "achat_revente", "division", "patrimonial"];

export const POSTES_COMPLEMENTAIRES = [
  "fraisAgence", "mobilier", "fraisFinanciers", "vacancePct", "chargesNonRecuperables", "assuranceEmprunteurPct",
];

export const LIBELLES = {
  prixAffiche: "Prix affiché", prixAcquisition: "Prix d'acquisition", prixFAI: "Prix frais d'agence inclus",
  fraisAgence: "Frais d'agence", fraisNotaire: "Frais de notaire", tauxNotaire: "Taux de notaire",
  travaux: "Travaux (imprévus compris)", honoraires: "Honoraires Profero Invest", mobilier: "Mobilier",
  raccordements: "Raccordements et frais administratifs", fraisFinanciers: "Frais financiers",
  lots: "Lots", vacancePct: "Vacance locative", taxeFonciere: "Taxe foncière", assurancePNO: "Assurance propriétaire non occupant",
  gestion: "Gestion locative", chargesNonRecuperables: "Charges non récupérables", provisionEntretien: "Provision d'entretien",
  comptabilite: "Comptabilité", apport: "Apport", tauxEmprunt: "Taux d'emprunt", dureeAnnees: "Durée d'emprunt",
  assuranceEmprunteurPct: "Assurance emprunteur", prixRevente: "Prix de revente", dureeMois: "Durée de l'opération",
  lotsExistants: "Lots existants", lotsProjetes: "Lots projetés", surfaceExistante: "Surface existante",
  surfaceProjetee: "Surface projetée", surface: "Surface", valeurPatrimoniale: "Valeur patrimoniale",
};

// ─── Petits outils ───────────────────────────────────────────────────────────
const uniq = (xs) => [...new Set(xs)];
const estNombre = (v) => typeof v === "number" && Number.isFinite(v);

// Lit un champ numérique : { ok, valeur, nature } ou { ok:false }.
function lire(entrees, cle) {
  const c = entrees?.[cle];
  if (!c || typeof c !== "object" || c.nature === "a_confirmer") return { ok: false };
  const v = typeof c.valeur === "string" && c.valeur.trim() !== "" ? Number(c.valeur) : c.valeur;
  if (!estNombre(v)) return { ok: false };
  return { ok: true, valeur: v, nature: NATURES.includes(c.nature) ? c.nature : "estime" };
}

// Indicateur.
function ind(valeur, { nature = "calcule", manquants = [], aConfirmer = [], motif } = {}) {
  const m = uniq(manquants), a = uniq(aConfirmer);
  if (m.length || valeur === null || valeur === undefined || (typeof valeur === "number" && !Number.isFinite(valeur))) {
    const r = { valeur: null, nature: "a_confirmer", manquants: m, aConfirmer: a };
    if (motif) r.motif = motif;
    return r;
  }
  return { valeur, nature, manquants: [], aConfirmer: a };
}

// Reprise telle quelle d'une donnée d'entrée (garde sa nature d'origine).
function donnee(entrees, cle, { complementaire = false } = {}) {
  const l = lire(entrees, cle);
  if (l.ok) return ind(l.valeur, { nature: l.nature });
  return complementaire ? ind(null, { aConfirmer: [cle] }) : ind(null, { manquants: [cle] });
}

// Combine des indicateurs : si l'un est non évaluable, le résultat l'est aussi
// (avec la réunion des manquants) ; sinon `f(...valeurs)`.
function combiner(deps, f, opts = {}) {
  const manquants = deps.flatMap((d) => d.manquants);
  const aConfirmer = deps.flatMap((d) => d.aConfirmer);
  if (deps.some((d) => d.valeur === null)) {
    return ind(null, { manquants: manquants.length ? manquants : [], aConfirmer, motif: deps.find((d) => d.valeur === null && d.motif)?.motif });
  }
  const r = f(...deps.map((d) => d.valeur));
  if (r && typeof r === "object" && "motif" in r) return ind(null, { aConfirmer, motif: r.motif });
  return ind(r, { nature: opts.nature || "calcule", aConfirmer });
}

// Un poste complémentaire absent compte pour « non prévu » dans une somme,
// mais reste listé dans `aConfirmer`.
function posteComplementaire(entrees, cle) {
  const l = lire(entrees, cle);
  if (l.ok) return { indic: ind(l.valeur, { nature: l.nature }), montant: l.valeur };
  return { indic: ind(null, { aConfirmer: [cle] }), montant: 0, absent: true };
}

// ─── Calcul principal ────────────────────────────────────────────────────────
export function calculerOperation(entrees = {}) {
  const e = entrees || {};

  // ── Investissement ─────────────────────────────────────────────────────────
  const prix = donnee(e, "prixAcquisition");
  const prixAffiche = donnee(e, "prixAffiche");
  const fai = e.prixFAI && typeof e.prixFAI === "object" && typeof e.prixFAI.valeur === "boolean" && e.prixFAI.nature !== "a_confirmer"
    ? e.prixFAI.valeur : null;
  const agenceLue = lire(e, "fraisAgence");

  // Frais d'agence : ligne du plan de financement et montant ajouté.
  //  - prix FAI      → déjà dans le prix : rien n'est ajouté ;
  //  - net vendeur   → ajoutés (montant obligatoire) ;
  //  - non précisé   → si un montant est saisi, on ne sait pas s'il est déjà
  //                    dans le prix : non évaluable (risque de double compte) ;
  //                    sans montant : poste à confirmer, non compté.
  let agenceAjoutee; // indicateur du montant AJOUTÉ à l'investissement
  if (fai === true) agenceAjoutee = ind(0, { nature: "calcule" });
  else if (fai === false) agenceAjoutee = agenceLue.ok ? ind(agenceLue.valeur, { nature: agenceLue.nature }) : ind(null, { manquants: ["fraisAgence"] });
  else if (agenceLue.ok) agenceAjoutee = ind(null, { manquants: ["prixFAI"], motif: "frais d'agence saisis sans préciser si le prix est FAI ou net vendeur" });
  else agenceAjoutee = ind(0, { nature: "calcule", aConfirmer: ["fraisAgence"] });

  // Prix hors frais d'agence : assiette du taux de notaire.
  let prixHorsAgence;
  if (fai === true) prixHorsAgence = agenceLue.ok ? combiner([prix], (p) => p - agenceLue.valeur) : ind(null, { manquants: [...prix.manquants, "fraisAgence"] });
  else prixHorsAgence = combiner([prix], (p) => p);

  // Frais de notaire : montant saisi, sinon taux × prix hors frais d'agence.
  const notaireSaisi = lire(e, "fraisNotaire");
  const notaire = notaireSaisi.ok
    ? ind(notaireSaisi.valeur, { nature: notaireSaisi.nature })
    : combiner([prixHorsAgence, donnee(e, "tauxNotaire")], (p, t) => p * t);

  const travaux = donnee(e, "travaux");
  const honoraires = donnee(e, "honoraires");
  const raccordements = donnee(e, "raccordements");
  const mobilier = posteComplementaire(e, "mobilier");
  const fraisFinanciers = posteComplementaire(e, "fraisFinanciers");

  const agenceLigne = fai === true
    ? { ...(agenceLue.ok ? ind(agenceLue.valeur, { nature: agenceLue.nature }) : ind(null, { aConfirmer: ["fraisAgence"] })), inclusDansLePrix: true }
    : { ...agenceAjoutee, inclusDansLePrix: false };

  const lignes = [
    { cle: "prixAcquisition", libelle: LIBELLES.prixAcquisition, ...prix },
    { cle: "fraisAgence", libelle: LIBELLES.fraisAgence, ...agenceLigne },
    { cle: "fraisNotaire", libelle: LIBELLES.fraisNotaire, ...notaire },
    { cle: "travaux", libelle: LIBELLES.travaux, ...travaux },
    { cle: "honoraires", libelle: LIBELLES.honoraires, ...honoraires },
    { cle: "mobilier", libelle: LIBELLES.mobilier, ...mobilier.indic },
    { cle: "raccordements", libelle: LIBELLES.raccordements, ...raccordements },
    { cle: "fraisFinanciers", libelle: LIBELLES.fraisFinanciers, ...fraisFinanciers.indic },
  ];

  // Chaque poste compté une seule fois. Les frais d'agence inclus dans un prix
  // FAI ne sont pas rajoutés ; les postes complémentaires absents ne comptent
  // pas mais restent dans `aConfirmer`.
  const composantes = [prix, agenceAjoutee, notaire, travaux, honoraires, raccordements];
  const aConfCompl = [
    ...(mobilier.absent ? ["mobilier"] : []),
    ...(fraisFinanciers.absent ? ["fraisFinanciers"] : []),
  ];
  const horsFinancementBase = combiner(composantes, (...v) => v.reduce((s, x) => s + x, 0) + mobilier.montant);
  const investissementHorsFinancement = horsFinancementBase.valeur === null ? horsFinancementBase
    : ind(horsFinancementBase.valeur, { aConfirmer: [...horsFinancementBase.aConfirmer, ...(mobilier.absent ? ["mobilier"] : [])] });
  const investissementGlobal = investissementHorsFinancement.valeur === null
    ? ind(null, { manquants: investissementHorsFinancement.manquants, aConfirmer: uniq([...investissementHorsFinancement.aConfirmer, ...aConfCompl]), motif: investissementHorsFinancement.motif })
    : ind(investissementHorsFinancement.valeur + fraisFinanciers.montant, { aConfirmer: uniq([...investissementHorsFinancement.aConfirmer, ...aConfCompl]) });

  // ── Exploitation ───────────────────────────────────────────────────────────
  const lotsChamp = e.lots && typeof e.lots === "object" && Array.isArray(e.lots.valeur) && e.lots.nature !== "a_confirmer" ? e.lots : null;
  const lotsActifs = lotsChamp ? actLots(lotsChamp.valeur.map((l) => ({ ...l, type: l?.type ?? "" }))) : null;
  const natureLots = lotsChamp && NATURES.includes(lotsChamp.nature) ? lotsChamp.nature : "estime";
  const loyersParLot = (lotsActifs || []).map((l, i) => {
    const v = typeof l.loyer === "string" && l.loyer.trim() !== "" ? Number(l.loyer) : l.loyer;
    return estNombre(v) ? ind(v, { nature: natureLots }) : ind(null, { manquants: [`lots[${i + 1}].loyer`] });
  });
  const loyersMensuels = !lotsActifs ? ind(null, { manquants: ["lots"] })
    : !lotsActifs.length ? ind(null, { manquants: ["lots"], motif: "aucun lot renseigné" })
    : combiner(loyersParLot, (...v) => v.reduce((s, x) => s + x, 0));
  const loyersAnnuels = combiner([loyersMensuels], (m) => m * 12);

  const vacancePct = posteComplementaire(e, "vacancePct");
  const vacance = loyersAnnuels.valeur === null ? ind(null, { manquants: loyersAnnuels.manquants, aConfirmer: vacancePct.absent ? ["vacancePct"] : [] })
    : vacancePct.absent ? ind(0, { aConfirmer: ["vacancePct"] })
    : ind(loyersAnnuels.valeur * vacancePct.montant / 100);

  const taxeFonciere = donnee(e, "taxeFonciere");
  const assurancePNO = donnee(e, "assurancePNO");
  const gestion = donnee(e, "gestion");
  const chargesNonRecuperables = posteComplementaire(e, "chargesNonRecuperables");
  const provisionEntretien = donnee(e, "provisionEntretien");
  const comptabilite = donnee(e, "comptabilite");
  const chargesBase = combiner([taxeFonciere, assurancePNO, gestion, provisionEntretien, comptabilite], (...v) => v.reduce((s, x) => s + x, 0));
  const chargesAnnuelles = chargesBase.valeur === null
    ? ind(null, { manquants: chargesBase.manquants, aConfirmer: chargesNonRecuperables.absent ? ["chargesNonRecuperables"] : [] })
    : ind(chargesBase.valeur + chargesNonRecuperables.montant, { aConfirmer: chargesNonRecuperables.absent ? ["chargesNonRecuperables"] : [] });

  const revenuNetAnnuel = combiner([loyersAnnuels, vacance, chargesAnnuelles], (l, v, c) => l - v - c);
  const parInvestissement = (num) => combiner([num, investissementGlobal], (n, ig) => (ig > 0 ? n / ig : { motif: "investissement global nul" }));
  const rentabiliteBrute = parInvestissement(loyersAnnuels);
  const rentabiliteNette = parInvestissement(revenuNetAnnuel);

  // ── Financement ────────────────────────────────────────────────────────────
  const apport = donnee(e, "apport");
  const montantEmprunte = combiner([investissementGlobal, apport], (ig, a) => (ig - a < 0
    ? { motif: "apport supérieur à l'investissement global : aucun emprunt à calculer" } : ig - a));
  const taux = donnee(e, "tauxEmprunt");
  const duree = donnee(e, "dureeAnnees");
  const mensualite = combiner([montantEmprunte, taux, duree], (P, r, n) => {
    if (P === 0) return 0;
    if (n <= 0) return { motif: "durée d'emprunt nulle" };
    // `pmt` renvoie 0 pour un taux nul : un prêt à 0 % se rembourse en parts égales.
    return r === 0 ? P / (n * 12) : pmt(P, r, n);
  });
  const assurPct = posteComplementaire(e, "assuranceEmprunteurPct");
  const assuranceEmprunteurMensuelle = montantEmprunte.valeur === null
    ? ind(null, { manquants: montantEmprunte.manquants, aConfirmer: uniq([...montantEmprunte.aConfirmer, ...(assurPct.absent ? ["assuranceEmprunteurPct"] : [])]), motif: montantEmprunte.motif })
    : assurPct.absent ? ind(0, { aConfirmer: uniq([...montantEmprunte.aConfirmer, "assuranceEmprunteurPct"]) })
    : ind(montantEmprunte.valeur * assurPct.montant / 100 / 12, { aConfirmer: montantEmprunte.aConfirmer });
  const mensualiteAvecAssurance = combiner([mensualite, assuranceEmprunteurMensuelle], (m, a) => m + a);
  const cashflowMensuel = combiner([revenuNetAnnuel, mensualiteAvecAssurance], (r, m) => r / 12 - m);

  // ── Achat-revente ──────────────────────────────────────────────────────────
  const prixRevente = donnee(e, "prixRevente");
  // Coût de revient = investissement hors financement + frais financiers
  // (= investissement global, qui les contient déjà : rien n'est compté deux fois).
  const coutRevient = investissementGlobal;
  const margePrevisionnelle = combiner([prixRevente, coutRevient], (p, c) => p - c);
  const margePct = combiner([margePrevisionnelle, coutRevient], (m, c) => (c > 0 ? m / c : { motif: "coût de revient nul" }));
  const capitauxMobilises = apport;
  const dureeMois = donnee(e, "dureeMois");

  // ── Division ───────────────────────────────────────────────────────────────
  const lotsExistants = donnee(e, "lotsExistants");
  const lotsProjetes = donnee(e, "lotsProjetes");
  const lotsCrees = combiner([lotsExistants, lotsProjetes], (a, b) => b - a);
  const surfaceExistante = donnee(e, "surfaceExistante");
  const surfaceProjetee = donnee(e, "surfaceProjetee");
  const coutTransformation = combiner([travaux, raccordements], (t, r) => t + r);
  const valeursLots = !lotsActifs ? [ind(null, { manquants: ["lots"] })]
    : !lotsActifs.length ? [ind(null, { manquants: ["lots"], motif: "aucun lot renseigné" })]
    : lotsActifs.map((l, i) => (estNombre(l.valeur) ? ind(l.valeur, { nature: natureLots }) : ind(null, { manquants: [`lots[${i + 1}].valeur`] })));
  const valeurFinale = combiner(valeursLots, (...v) => v.reduce((s, x) => s + x, 0));
  const creationValeur = combiner([valeurFinale, investissementGlobal], (v, ig) => v - ig);

  // ── Patrimonial ────────────────────────────────────────────────────────────
  const surface = donnee(e, "surface");
  const prixM2 = combiner([investissementGlobal, surface], (ig, s) => (s > 0 ? ig / s : { motif: "surface nulle" }));
  const valeurPatrimoniale = donnee(e, "valeurPatrimoniale");
  const potentielValorisation = combiner([valeurPatrimoniale, investissementGlobal], (v, ig) => v - ig);

  return {
    investissement: {
      lignes,
      prixAffiche,
      prixHorsAgence,
      fraisNotaire: notaire,
      investissementHorsFinancement,
      investissementGlobal,
    },
    exploitation: {
      loyersParLot, loyersMensuels, loyersAnnuels, vacance, chargesAnnuelles, revenuNetAnnuel,
      rentabiliteBrute, rentabiliteNette,
    },
    financement: {
      apport, montantEmprunte, mensualite, assuranceEmprunteurMensuelle, mensualiteAvecAssurance, cashflowMensuel,
    },
    achatRevente: { prixRevente, coutRevient, margePrevisionnelle, margePct, capitauxMobilises, dureeMois },
    division: {
      lotsExistants, lotsProjetes, lotsCrees, surfaceExistante, surfaceProjetee, coutTransformation, valeurFinale, creationValeur,
    },
    patrimonial: { surface, prixM2, valeurPatrimoniale, potentielValorisation },
  };
}

// ─── Indicateurs mis en avant par stratégie ──────────────────────────────────
// Liste du dossier de conception (« Indicateurs par stratégie »). Les éléments
// qualitatifs (risques, emplacement, qualité de l'actif) ne sont pas des
// calculs : ils sont renvoyés dans `horsCalcul` pour être saisis en texte.
const CHOIX = {
  locatif: {
    indicateurs: [
      ["investissementGlobal", "Investissement global", (r) => r.investissement.investissementGlobal],
      ["loyersAnnuels", "Loyers annuels", (r) => r.exploitation.loyersAnnuels],
      ["rentabiliteNette", "Rentabilité nette avant financement et fiscalité", (r) => r.exploitation.rentabiliteNette],
      ["cashflowMensuel", "Cash-flow mensuel avant fiscalité", (r) => r.financement.cashflowMensuel],
      ["apport", "Apport", (r) => r.financement.apport],
      ["creationValeur", "Création de valeur", (r) => r.division.creationValeur],
    ],
    horsCalcul: [],
  },
  achat_revente: {
    indicateurs: [
      ["coutRevient", "Coût de revient", (r) => r.achatRevente.coutRevient],
      ["prixRevente", "Prix de revente", (r) => r.achatRevente.prixRevente],
      ["margePrevisionnelle", "Marge prévisionnelle", (r) => r.achatRevente.margePrevisionnelle],
      ["margePct", "Marge en % du coût de revient", (r) => r.achatRevente.margePct],
      ["capitauxMobilises", "Capitaux mobilisés", (r) => r.achatRevente.capitauxMobilises],
      ["dureeMois", "Durée estimée (mois)", (r) => r.achatRevente.dureeMois],
    ],
    horsCalcul: ["risques"],
  },
  division: {
    indicateurs: [
      ["surfaceExistante", "Surface existante", (r) => r.division.surfaceExistante],
      ["lotsCrees", "Lots créés", (r) => r.division.lotsCrees],
      ["coutTransformation", "Coût de transformation", (r) => r.division.coutTransformation],
      ["valeurFinale", "Valeur finale", (r) => r.division.valeurFinale],
      // « Potentiel locatif ou de revente » : les deux sont proposés, seul
      // celui qui est évaluable est mis en avant.
      ["loyersAnnuels", "Potentiel locatif (loyers annuels)", (r) => r.exploitation.loyersAnnuels],
      ["prixRevente", "Potentiel de revente (prix de revente)", (r) => r.achatRevente.prixRevente],
    ],
    horsCalcul: [],
  },
  patrimonial: {
    indicateurs: [
      ["prixM2", "Prix au m²", (r) => r.patrimonial.prixM2],
      ["valeurPatrimoniale", "Valeur patrimoniale", (r) => r.patrimonial.valeurPatrimoniale],
      ["rentabiliteNette", "Rendement net avant financement et fiscalité", (r) => r.exploitation.rentabiliteNette],
      ["potentielValorisation", "Potentiel de valorisation", (r) => r.patrimonial.potentielValorisation],
    ],
    horsCalcul: ["emplacement", "qualiteActif"],
  },
};

export function indicateursParStrategie(resultat, strategie) {
  const choix = CHOIX[strategie];
  if (!choix) throw new Error(`Stratégie inconnue : ${strategie}`);
  const misEnAvant = [], aConfirmer = [];
  for (const [cle, libelle, lireInd] of choix.indicateurs) {
    const i = lireInd(resultat);
    (i.valeur === null ? aConfirmer : misEnAvant).push({ cle, libelle, ...i });
  }
  return { strategie, misEnAvant, aConfirmer, horsCalcul: [...choix.horsCalcul] };
}

// ─── Adaptateur : simulation enregistrée du Simulateur → entrées ─────────────
// Convertit la structure enregistrée par le Simulateur (`inputs`, `selects`,
// `lots`…) en entrées explicites, sans rien inventer :
//  - prix affiché → "reel" ; les autres champs présents → "estime" ;
//  - un champ que le Simulateur remplace par une valeur par défaut quand il
//    est absent est ABSENT ici, pas la valeur par défaut ; à 0, il est aussi
//    ABSENT (« à confirmer ») : depuis le 09/12/2026 le Simulateur conserve le
//    0, mais la fiche bien pose des 0 d'attente (charges, apport) qu'on ne
//    distingue pas d'un 0 saisi — on ne les reprend donc pas comme de vrais 0 ;
//  - honoraires et raccordements (Enedis) à 0 → ABSENTS, donc « à confirmer »
//    (réponse de Matthieu du 30/11/2026 : un 0 de simulation n'est pas un vrai
//    0 ; le consultant saisit 0 explicitement dans l'opportunité s'il n'y en a
//    pas) ;
//  - un lot renseigné (type autre que « Sélectionner ») dont le loyer vaut 0
//    ou est absent → loyer « à confirmer » pour ce lot (même réponse) : tout
//    indicateur qui dépend des loyers devient non évaluable ;
//  - les champs que le Simulateur ne connaît pas (frais d'agence, mobilier,
//    vacance, assurance emprunteur, prix de revente…) sont absents. Aucune
//    valeur de départ n'est proposée pour la vacance locative ni pour
//    l'assurance emprunteur (réponse de Matthieu du 30/11/2026) : elles restent
//    « à confirmer » tant que le consultant ne les a pas saisies.
//  - Financement : scénario choisi (`options.scenario`, sinon le scénario
//    sélectionné dans la simulation, sinon le scénario 1).
// Les imprévus sont déjà dans `budgetTravaux` (le Simulateur ne les ajoute pas
// au coût total) : ils ne sont pas repris.
export const CHAMPS_REMPLACES_PAR_DEFAUT = [
  "prixAffiche", "prixNegocie", "tauxNotaire", "surface", "budgetTravaux", "honoraires", "enedis",
  "taxeFonciere", "assurance", "compta", "apport1", "apport2", "taux1", "taux2", "duree1", "duree2",
];

export function entreesDepuisSimulation(donnees, options = {}) {
  const d0 = donnees?.inputs || {};
  const s0 = donnees?.selects || {};
  const e = {};
  const num = (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v);
  // 0 ou absent → absent (« à confirmer »).
  const parDefaut = (cle, src, nature = "estime") => {
    const v = num(d0[src]);
    if (estNombre(v) && v !== 0) e[cle] = { valeur: v, nature };
  };
  // Champ lu avec `??` : 0 conservé, absent → absent.
  const conserveZero = (cle, src, nature = "estime") => {
    const v = num(d0[src]);
    if (estNombre(v)) e[cle] = { valeur: v, nature };
  };

  parDefaut("prixAffiche", "prixAffiche", "reel");
  parDefaut("prixAcquisition", "prixNegocie");
  if (d0.fraisNotaireManuel != null) conserveZero("fraisNotaire", "fraisNotaireManuel");
  parDefaut("tauxNotaire", "tauxNotaire");
  parDefaut("travaux", "budgetTravaux");
  parDefaut("honoraires", "honoraires");
  parDefaut("raccordements", "enedis");
  parDefaut("surface", "surface");
  parDefaut("taxeFonciere", "taxeFonciere");
  parDefaut("assurancePNO", "assurance");
  parDefaut("comptabilite", "compta");
  conserveZero("provisionEntretien", "provisions");

  if (Array.isArray(donnees?.lots)) {
    // Loyer 0 ou absent sur un lot renseigné → null (« à confirmer »).
    e.lots = {
      valeur: donnees.lots.map((l) => {
        const loyer = num(l?.loyer);
        return { type: l?.type, loyer: estNombre(loyer) && loyer !== 0 ? loyer : null };
      }),
      nature: "estime",
    };
    // Gestion : barème Profero par type de lot quand la gestion est cochée,
    // 0 quand elle est explicitement décochée, absente sinon.
    if (typeof s0.gestionActive === "boolean") {
      const actifs = actLots(donnees.lots.map((l) => ({ ...l, type: l?.type ?? "" })));
      e.gestion = { valeur: s0.gestionActive ? actifs.reduce((s, l) => s + (GESTION_PRICES[l.type] || 0), 0) * 12 : 0, nature: "estime" };
    }
  }

  const sc = Number(options.scenario ?? s0.selectedScenario) === 2 ? 2 : 1;
  parDefaut("apport", `apport${sc}`);
  parDefaut("tauxEmprunt", `taux${sc}`);
  parDefaut("dureeAnnees", `duree${sc}`);
  return e;
}
