// src/Invest/donneesFicheClient.mjs — données transmises à la « Fiche client »
// (fiche 4c, `openFicheClientInvestisseurPDF`).
//
// Un seul constructeur, deux appelants : le Simulateur (valeurs à l'écran) et la
// fiche du bien (simulation active du bien, relue avec le moteur de calcul
// unique). Même chiffre = même service : les deux écrans lisent ici.
//
// Les montants « prix négocié » et « budget travaux » ne sont jamais transmis
// (voir `CHAMPS_MASQUES_FICHE_CLIENT`). Une donnée absente reste absente.
//
// Module PUR : aucun accès Supabase, aucune horloge (la date arrive en
// paramètre), aucun effet de bord. Façade front : `donneesFicheClient.js`.

import { GESTION_PRICES, lireEntreesSimulation, calculerEntrees } from "./calcul/calculOperation.mjs";

export const MESSAGE_SIMULATION_INSUFFISANTE =
  "La fiche client a besoin d'une simulation avec un prix et au moins un logement avec son loyer. Ouvrez l'onglet Simulateur du bien, saisissez-les, puis relancez la fiche client.";

const nombre = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/**
 * Construit les données de la fiche client.
 * `calcul` : résultat de `calculerEntrees` (ou les mêmes noms lus à l'écran) ;
 * `entrees` : { gestionActive, surface, apport1, taux1, duree1 }.
 */
export function donneesFicheClient({ nom = "", client = "", adresse = "", dateEdition, entrees = {}, calcul = {}, description = "", travaux = "", atouts = "" } = {}) {
  const c = calcul;
  const aLots = Array.isArray(c.aLots) ? c.aLots : [];
  const rb = nombre(c.rb), pe1 = nombre(c.pe1), cfm1 = nombre(c.cfm1);
  const lots = aLots.map((l) => ({
    type: l.type, niveau: l.niveau, m2: l.m2, loyer: l.loyer,
    gestion: entrees.gestionActive ? (GESTION_PRICES[l.type] || 0) : 0,
    comment: l.comment || "",
  }));
  const eurosFr = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(cfm1);
  return {
    title: nom,
    subtitle: "Analyse de Rentabilité",
    client,
    address: adresse,
    dateEdition,
    lots,
    surface: entrees.surface,
    logements: aLots.length,
    coutTotal: c.coutTotal,
    totLoyer: c.totLoyer,
    totLoyerAn: c.totLoyerAn,
    chargesAnnuelles: c.totCharges,
    annuiteS1: c.ann1,
    mensualiteS1: c.m1,
    cashflowS1: c.cfm1,
    rendementBrutPct: rb * 100,
    rendementNetPct: nombre(c.rn) * 100,
    pointEquilibreMois: pe1 * 12,
    margeSecuritePct: (1 - pe1) * 100,
    totalGestionMois: c.totGestMois,
    apportS1: entrees.apport1,
    tauxS1: entrees.taux1,
    dureeS1: entrees.duree1,
    // Texte vide : la fiche affiche « Non renseigné ».
    description,
    travaux,
    atouts: atouts || `Rentabilité brute estimée à ${(rb * 100).toFixed(2).replace(".", ",")} %. Cash-flow S1 estimé à ${eurosFr} €/mois.`,
    recommandation: nombre(c.cfSel) >= 0 && rb >= 0.08 ? "Opportunité à approfondir" : "Analyse à confirmer",
  };
}

/** Une simulation est exploitable si elle porte un prix négocié et au moins un logement avec son loyer. */
export function simulationExploitable(donnees) {
  if (!donnees || typeof donnees !== "object") return false;
  const prix = Number(donnees.inputs?.prixNegocie);
  if (!(prix > 0)) return false;
  const lots = Array.isArray(donnees.lots) ? donnees.lots : [];
  return lots.some((l) => l && (l.type || "") !== "Sélectionner" && Number(l.loyer) > 0);
}

/**
 * Fiche client depuis une simulation enregistrée (fiche du bien).
 * Renvoie { ok: true, data } ou { ok: false, message }.
 */
export function ficheClientDepuisSimulation(donnees, { client = "", dateEdition } = {}) {
  if (!simulationExploitable(donnees)) return { ok: false, message: MESSAGE_SIMULATION_INSUFFISANTE };
  const entrees = lireEntreesSimulation(donnees);
  const calcul = calculerEntrees(entrees);
  const d = donnees.descriptions || {};
  const data = donneesFicheClient({
    nom: donnees.projectName || "Simulation", client, adresse: d.adresse || "", dateEdition,
    entrees, calcul, description: d.description || "", travaux: d.travaux || "", atouts: d.atouts || "",
  });
  return { ok: true, data };
}
