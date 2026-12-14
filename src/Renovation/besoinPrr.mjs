// src/Renovation/besoinPrr.mjs — « Besoin PRR » : chiffre d'affaires à
// produire par mois, semaine, jour, heure et année, et seuil de rentabilité
// horaire de Profero Rénovation.
//
// Reprise fidèle du classeur « Analyse financière PRR – version éditable »
// (onglets Hypothèses PRR, Masse Salariale, PRR Charges/Dépenses 2026,
// Besoin PRR), demande de Matthieu du 14/12/2026. Mêmes formules que le
// classeur corrigé : aucune règle ajoutée, aucune correction supplémentaire.
//
// Module de calcul pur : aucune base, aucune horloge, aucun effet de bord.
// Les hypothèses arrivent en paramètre (enregistrées par l'écran dans
// planning_config, clé `besoin_prr`).

const num = (v) => {
  if (v === null || v === undefined || v === "") return 0;
  const n = typeof v === "number" ? v : Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const div = (a, b) => (b ? a / b : null);

// ─── Valeurs initiales : celles du classeur (version éditable) ──────────────
// Modes de calcul d'un salarié :
//  - "taux"    : taux horaire normal + taux heures supp, coefficient de charges ;
//  - "horaire" : coût horaire chargé saisi directement (cas de KEV : 15 / 0,739) ;
//  - "mensuel" : coût mensuel chargé saisi directement (MF, Camille).
export const HYPOTHESES_CLASSEUR = Object.freeze({
  source: "classeur",
  parametres: {
    coefCharges: 1.54,
    heuresHebdo: 39,
    heuresPayeesMois: 169,
    partHeuresNormales: 0.8975,
    tauxProductivite: 0.8,
    productiviteReference: 0.8,
    majoration: 0.4,
    margeMateriaux: 0.33,
    moisParAn: 12,
    objectifCaMensuel: 90000,
    objectifMargeBrute: 0.25,
    masseSalarialeReleve: 18478.4,
  },
  salaries: [
    { id: "davy", nom: "DAVY", productif: true, mode: "taux", tauxNormal: 13.34, tauxSupp: 16.67 },
    { id: "sd", nom: "SD", productif: true, mode: "taux", tauxNormal: 12.31, tauxSupp: 15.39 },
    { id: "tonyo", nom: "TONYO", productif: true, mode: "taux", tauxNormal: 13.6, tauxSupp: 17 },
    { id: "quentin", nom: "QUENTIN", productif: true, mode: "taux", tauxNormal: 13.61, tauxSupp: 17 },
    { id: "margaux", nom: "MARGAUX", productif: true, mode: "taux", tauxNormal: 12.31, tauxSupp: 15.39 },
    { id: "keita", nom: "KEITA", productif: true, mode: "taux", tauxNormal: 7.39, tauxSupp: 9.23 },
    { id: "kev", nom: "KEV", productif: true, mode: "horaire", coutHoraire: 15 / 0.739 },
    { id: "w", nom: "W", productif: true, mode: "taux", tauxNormal: 15.6, tauxSupp: 19.5 },
    { id: "fh", nom: "FH", productif: false, mode: "taux", tauxNormal: 12.02, tauxSupp: 15.02 },
    { id: "mf", nom: "MF", productif: false, mode: "mensuel", coutMensuel: 1839.54 },
    { id: "loris", nom: "LORIS", productif: false, mode: "taux", tauxNormal: 13.32, tauxSupp: 16.65 },
    { id: "camille", nom: "CAMILLE", productif: false, mode: "mensuel", coutMensuel: 1918.84 },
  ],
  // categorie : "frais_generaux" | "variable" (hors matériaux) | "materiaux"
  depenses: [
    { id: "decennale", libelle: "Décennale + PJ", montant: 645.74, categorie: "frais_generaux" },
    { id: "assurance_local", libelle: "Assurance local", montant: 50.63, categorie: "frais_generaux" },
    { id: "edf", libelle: "EDF", montant: 81, categorie: "frais_generaux" },
    { id: "box", libelle: "Box internet", montant: 42.99, categorie: "frais_generaux" },
    { id: "logiciel", libelle: "Logiciel", montant: 514, categorie: "frais_generaux" },
    { id: "banque", libelle: "Banque", montant: 104.93, categorie: "frais_generaux" },
    { id: "loyer", libelle: "Loyer", montant: 2016, categorie: "frais_generaux" },
    { id: "loc_camion", libelle: "Location camion", montant: 1326.69, categorie: "frais_generaux" },
    { id: "comptable", libelle: "Comptable (juridique)", montant: 911.6, categorie: "frais_generaux" },
    { id: "assurance_vehicules", libelle: "Assurance véhicules", montant: 696, categorie: "frais_generaux" },
    { id: "credit", libelle: "Crédit bancaire", montant: 786, categorie: "frais_generaux" },
    { id: "assistance", libelle: "Assistance Nadine", montant: 955, categorie: "frais_generaux" },
    { id: "alimentaire", libelle: "Alimentaire", montant: 115.2, categorie: "frais_generaux" },
    { id: "cibtp", libelle: "Cotisations CIBTP / PRO BTP / URSSAF (si hors coefficient)", montant: 0, categorie: "frais_generaux", aChiffrer: true },
    { id: "paniers", libelle: "Paniers repas, indemnités de trajet", montant: 0, categorie: "frais_generaux", aChiffrer: true },
    { id: "epi", libelle: "EPI, vêtements, petit outillage, consommables", montant: 0, categorie: "frais_generaux", aChiffrer: true },
    { id: "mutuelle", libelle: "Mutuelle, prévoyance, médecine du travail, formation", montant: 0, categorie: "frais_generaux", aChiffrer: true },
    { id: "amortissements", libelle: "Amortissement véhicules et matériel", montant: 0, categorie: "frais_generaux", aChiffrer: true },
    { id: "provision_sav", libelle: "Provision garantie / SAV / impayés", montant: 0, categorie: "frais_generaux", aChiffrer: true },
    { id: "dirigeant", libelle: "Rémunération du dirigeant (si hors ligne MF)", montant: 0, categorie: "frais_generaux", aChiffrer: true },
    { id: "autres", libelle: "Autres frais", montant: 0, categorie: "frais_generaux", aChiffrer: true },
    { id: "carburant", libelle: "Carburant", montant: 1488.2, categorie: "variable" },
    { id: "materiaux", libelle: "Matériaux", montant: 14996, categorie: "materiaux" },
  ],
  chantiersTypes: [
    { id: "dupre1", nom: "Dupré 1 – St Jacques", prixHt: 24540, heures: 307, sousTraitance: 0, materiaux: 0, observation: "Mauvaise orga, pas de suivi, collaborateur ralenti" },
    { id: "dupre2", nom: "Dupré 2 – Rue des fruits", prixHt: 22830, heures: 178.42, sousTraitance: 2000, materiaux: 0, observation: "Sous-traitant ; heures supp non optimisées" },
    { id: "ritzenthaler", nom: "Ritzenthaler", prixHt: 21520, heures: 266, sousTraitance: 1880, materiaux: 0, observation: "Sous-traitant ; mauvaise orga" },
    { id: "ferreux", nom: "Ferreux", prixHt: 22870, heures: 184.5, sousTraitance: 0, materiaux: 0, observation: "Très bien vendu et géré" },
    { id: "loire_auction", nom: "Loire Auction", prixHt: 11370, heures: 254, sousTraitance: 0, materiaux: 0, observation: "Mauvais suivi des tâches" },
  ],
});

// Points laissés « à confirmer » ou « à renseigner » par le classeur
// (onglet Corrections & explications, section 4).
export const POINTS_A_CONFIRMER = Object.freeze([
  "Réconcilier la masse salariale modélisée avec le relevé des dépenses (ligne « collaborateur ») : c'est l'incertitude la plus forte sur le coût horaire.",
  "Confirmer la liste des salariés productifs / improductifs et la clé de répartition Profero Invest / Profero Rénovation (MF, Camille, loyer).",
  "Trancher le coût de Camille (1 918,84 € ou 1 170 €) et le statut de KEV et KEITA.",
  "Chiffrer les postes de frais généraux encore à 0 €, puis renseigner les matériaux des chantiers types.",
  "Tester la productivité à 75-80 % et décider du nombre de mois facturés (11 ou 12).",
]);

// ─── Normalisation des hypothèses enregistrées ─────────────────────────────
export function normaliserHypotheses(brut) {
  const base = HYPOTHESES_CLASSEUR;
  if (!brut || typeof brut !== "object") {
    return JSON.parse(JSON.stringify(base));
  }
  return {
    source: brut.source === "enregistre" ? "enregistre" : "classeur",
    parametres: { ...base.parametres, ...(brut.parametres || {}) },
    salaries: Array.isArray(brut.salaries) ? brut.salaries : base.salaries.map((s) => ({ ...s })),
    depenses: Array.isArray(brut.depenses) ? brut.depenses : base.depenses.map((d) => ({ ...d })),
    chantiersTypes: Array.isArray(brut.chantiersTypes) ? brut.chantiersTypes : base.chantiersTypes.map((c) => ({ ...c })),
  };
}

// Coût mensuel chargé d'un salarié (onglet Masse Salariale).
export function coutSalarie(s, p) {
  const heures = num(p.heuresPayeesMois);
  if (s.mode === "mensuel") {
    const mensuel = num(s.coutMensuel);
    return { horaireCharge: div(mensuel, heures), mensuel };
  }
  if (s.mode === "horaire") {
    const horaireCharge = num(s.coutHoraire);
    return { horaireCharge, mensuel: horaireCharge * heures };
  }
  const partN = num(p.partHeuresNormales);
  const brutHoraire = num(s.tauxNormal) * partN + num(s.tauxSupp) * (1 - partN);
  const horaireCharge = brutHoraire * num(p.coefCharges);
  return { brutHoraire, horaireCharge, mensuel: horaireCharge * heures };
}

// Décline un montant mensuel en semaine / jour / heure / année.
function declinaisons(mensuel, u) {
  return {
    mois: mensuel,
    semaine: div(mensuel, u.semainesParMois),
    jour: div(mensuel, u.joursParMois),
    heure: div(mensuel, u.heuresProductivesSalarie),
    annee: mensuel * u.moisParAn,
  };
}
const parCollab = (d, n) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v === null || !n ? null : v / n]));

// ─── Calcul complet ────────────────────────────────────────────────────────
export function calculerBesoinPrr(hypotheses) {
  const h = normaliserHypotheses(hypotheses);
  const p = h.parametres;

  // Masse salariale
  const salaries = h.salaries.map((s) => ({ ...s, ...coutSalarie(s, p) }));
  const productifs = salaries.filter((s) => s.productif);
  const improductifs = salaries.filter((s) => !s.productif);
  const masseProd = productifs.reduce((t, s) => t + s.mensuel, 0);
  const masseNonProd = improductifs.reduce((t, s) => t + s.mensuel, 0);
  const masseSalariale = masseProd + masseNonProd;
  const nbProductifs = productifs.length;

  // Unités de temps
  const heuresPayees = num(p.heuresPayeesMois);
  const heuresHebdo = num(p.heuresHebdo);
  const heuresProductivesSalarie = heuresPayees * num(p.tauxProductivite);
  const u = {
    semainesParMois: div(heuresPayees, heuresHebdo),
    joursParMois: heuresHebdo ? heuresPayees / (heuresHebdo / 5) : null,
    heuresProductivesSalarie,
    moisParAn: num(p.moisParAn),
  };
  const heuresProductivesTotales = heuresProductivesSalarie * nbProductifs;

  // Dépenses
  const somme = (cat) => h.depenses.filter((d) => d.categorie === cat).reduce((t, d) => t + num(d.montant), 0);
  const fraisGeneraux = somme("frais_generaux");
  const variablesHorsMateriaux = somme("variable");
  const materiaux = somme("materiaux");

  const fraisVariables = masseSalariale + variablesHorsMateriaux + materiaux;
  const totalFrais = fraisVariables + fraisGeneraux;
  const totalSansMateriaux = totalFrais - materiaux;
  const horsCollaborateurs = totalSansMateriaux - masseSalariale;

  const charges = {
    fraisVariables: declinaisons(fraisVariables, u),
    fraisGeneraux: declinaisons(fraisGeneraux, u),
    totalFrais: declinaisons(totalFrais, u),
    horsCollaborateurs: declinaisons(horsCollaborateurs, u),
    totalSansMateriaux: declinaisons(totalSansMateriaux, u),
  };
  charges.totalFraisParCollab = parCollab(charges.totalFrais, nbProductifs);

  // Seuil de rentabilité : coût complet hors matériaux par heure productive d'un salarié.
  const seuilHoraire = div(totalSansMateriaux, heuresProductivesTotales);

  // CA à produire (onglet Besoin PRR, lignes 13 à 17)
  const majoration = num(p.majoration);
  const margeMat = num(p.margeMateriaux);
  const caMainOeuvre = div(totalSansMateriaux * (1 + majoration) * num(p.tauxProductivite), num(p.productiviteReference));
  const margeHorsMateriaux = caMainOeuvre === null ? null : caMainOeuvre - totalSansMateriaux;
  const margeMateriaux = materiaux * margeMat;
  const caHorsRefacturation = caMainOeuvre === null ? null : caMainOeuvre + margeMateriaux;
  const caAvecMateriaux = caMainOeuvre === null ? null : caMainOeuvre + materiaux * (1 + margeMat);

  const dec = (v) => (v === null ? { mois: null, semaine: null, jour: null, heure: null, annee: null } : declinaisons(v, u));
  const ca = {
    caMainOeuvre: dec(caMainOeuvre),
    margeHorsMateriaux: dec(margeHorsMateriaux),
    margeMateriaux: dec(margeMateriaux),
    caHorsRefacturation: dec(caHorsRefacturation),
    caAvecMateriaux: dec(caAvecMateriaux),
  };
  const parCollaborateur = {
    prixVente: parCollab(ca.caMainOeuvre, nbProductifs),
    marge: parCollab(ca.margeHorsMateriaux, nbProductifs),
    margeMateriaux: parCollab(ca.margeMateriaux, nbProductifs),
    caHorsRefacturation: parCollab(ca.caHorsRefacturation, nbProductifs),
    caAvecMateriaux: parCollab(ca.caAvecMateriaux, nbProductifs),
  };
  const prixVenteHoraire = parCollaborateur.prixVente.heure; // prix cible par heure productive

  // Équipe de 2 (Besoin PRR F26/G26) et 3 équipes de 2 (F25/G25)
  const heuresEquipe2 = heuresProductivesSalarie * 2;
  const caHoraireCollabAvecMat = parCollaborateur.caAvecMateriaux.heure;
  const equipes = {
    heuresEquipe2,
    caEquipe2: caHoraireCollabAvecMat === null ? null : caHoraireCollabAvecMat * heuresEquipe2,
    heures3Equipes: heuresEquipe2 * 3,
    ca3Equipes: caHoraireCollabAvecMat === null ? null : caHoraireCollabAvecMat * heuresEquipe2 * 3,
  };

  // Objectifs
  const objectifCa = num(p.objectifCaMensuel);
  const ecartObjectif = caAvecMateriaux === null || !objectifCa ? null : caAvecMateriaux / objectifCa - 1;
  const tauxMargeSurCa = majoration / (1 + majoration);

  // Réconciliation masse salariale (Hypothèses PRR, section C)
  const releve = num(p.masseSalarialeReleve);
  const reconciliation = {
    modele: masseSalariale,
    releve,
    ecart: masseSalariale - releve,
    ecartPct: releve ? (masseSalariale - releve) / releve : null,
    seuilSiReleve: div(totalSansMateriaux - masseSalariale + releve, heuresProductivesTotales),
  };

  // Chantiers types (Hypothèses PRR, section E)
  const chantiersTypes = h.chantiersTypes.map((c) => {
    const prix = num(c.prixHt), heures = num(c.heures), st = num(c.sousTraitance), mat = num(c.materiaux);
    const net = prix - st - mat;
    const coutAuSeuil = seuilHoraire === null ? null : heures * seuilHoraire;
    const valeurCible = prixVenteHoraire === null ? null : heures * prixVenteHoraire;
    return {
      ...c,
      prixNetHeure: div(net, heures),
      coutAuSeuil,
      margeVsSeuil: coutAuSeuil === null ? null : net - coutAuSeuil,
      valeurCible,
      ecartVsCible: valeurCible === null ? null : net - valeurCible,
    };
  });

  return {
    hypotheses: h,
    unites: { ...u, heuresPayees, heuresProductivesTotales, nbProductifs, nbImproductifs: improductifs.length },
    masse: { salaries, masseProd, masseNonProd, masseSalariale },
    depenses: { fraisGeneraux, variablesHorsMateriaux, materiaux },
    charges,
    seuilHoraire,
    ca,
    parCollaborateur,
    prixVenteHoraire,
    equipes,
    objectifs: { objectifCa, ecartObjectif, tauxMargeSurCa, objectifMarge: num(p.objectifMargeBrute) },
    reconciliation,
    chantiersTypes,
  };
}
