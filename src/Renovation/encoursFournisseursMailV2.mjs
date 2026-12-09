// ─────────────────────────────────────────────────────────────────────────────
// encoursFournisseursMailV2 — ce qu'annoncent le mail du vendredi et la
// notification F2 « Encours fournisseurs : X € HT à payer »
// (api/cron-encours-fournisseurs.js), tiré du calcul de la PAGE « Encours
// fournisseurs » (projet docs/projets/organisation-par-jour.md, tâche 14 ;
// décision de Loris du 24/11/2026 : « oui il faut »).
//
// Même chiffre = même service + même explication : aucun calcul ici, tout
// vient de encoursFournisseursPageV1.mjs (page, bloc du jour) et de
// administratifFournisseursV1.mjs (mois suivants du bloc du jour).
//
// Chiffre annoncé : « À payer · <mois en cours> », la première carte de la
// page (et la métrique du bloc « Administratif fournisseurs »). L'ancien
// « Total à payer (6 derniers mois) » n'existe pas sur la page : il n'est plus
// annoncé. Le détail du mail garde sa forme (6 mois d'échéance, du plus
// récent au plus ancien, fournisseurs avec saisi / facturé / écart / à payer) :
// ce sont les 6 premières lignes de mois de la page, avec leurs montants.
//
// Décision de François du 05/12/2026 : les « à payer » d'échéance
// antérieure au suivi bancaire (repartirEncoursSuivi, la règle de la page) ne
// sont plus détaillés comme « à payer » : les mois entièrement antérieurs
// sortent du détail (comme sur la page par défaut), un fournisseur antérieur
// d'un mois mixte aussi, et le mail porte la même explication que la page
// (« hors X € d'échéances antérieures au suivi bancaire du …, non
// vérifiables »). Le chiffre annoncé (« À payer · <mois en cours> ») ne
// change pas.
//
// Le mois en cours est passé en paramètre (« AAAA-MM », date de Paris côté
// serveur) : le serveur tourne en UTC, la page à l'heure de l'appareil.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Remplace, pour le mail et la notification, encoursFournisseursV1.mjs (non
// modifié, plus appelé par le job).
// Vérifié par scripts/verif-notifications-direction.mjs.
// ─────────────────────────────────────────────────────────────────────────────

import {
  itemsEncoursFournisseurs, regrouperEncoursParMois, chiffresMoisCourant, fournisseursTriesDuMois, aPayerOf,
  moisLabel, eur, EXPLICATION_ENCOURS, payeBanqueOf, noteBanqueEncours, EXPLICATION_BANQUE_ENCOURS,
  suiviBancaireEncours, repartirEncoursSuivi, moisAffichesEncours, estAnterieurAuSuivi,
} from "./encoursFournisseursPageV1.mjs";
import { partieEncoursV1 } from "./administratifFournisseursV1.mjs";

/** Nombre de mois détaillés dans le mail (inchangé). */
export const NB_MOIS_MAIL = 6;

/** Montant au format de la page : « 12 450,00 » (même fonction que la page). */
export const eurMail = eur;

/**
 * Contenu chiffré du mail et de la notification F2.
 * @param {{ donnees: { fournisseurs, commandes, factures, facturesBl }, moisCourant: string }} p
 *   donnees : lireDonneesEncoursFournisseurs (encoursFournisseursLecture.mjs),
 *   les lectures de la page ; moisCourant : « AAAA-MM » (date de Paris).
 * @returns {{
 *   moisCourant: { cle, libelle, aPayer: number, paye: number },
 *   mois: Array<{ mois, libelle, aPayer, paye, total, fourns: Array<{ nom, saisi, facture, paye, aPayer }> }>,
 *   suivants: Array<{ mois, libelle, aPayer: string }>,
 *   nbMoisPage: number, explication: string, explicationBanque: string, noteBanque: string|null }}
 *   (mois[].payeBanque, fourns[].payeBanque et fourns[].paiementsBanque : tâche 11
 *   banque-et-factures, factures de chantier payées par la banque)
 */
export function encoursDuMailV2({ donnees, moisCourant } = {}) {
  if (!/^\d{4}-\d{2}$/.test(String(moisCourant || ""))) {
    throw new Error(`Mois en cours invalide (« ${moisCourant} ») : attendu AAAA-MM.`);
  }
  if (!donnees) throw new Error("Données de l'encours absentes.");
  const { moisMap, moisList } = regrouperEncoursParMois(itemsEncoursFournisseurs(donnees));
  // Cartes « À payer · <mois> » et « Payé comptant · <mois> » : même fonction
  // que la page.
  const ceMois = chiffresMoisCourant(moisMap, moisCourant);
  // Mois d'échéance suivants : même fonction que le bloc du jour.
  const { suivants } = partieEncoursV1({ donnees, moisCourant });
  // Échéances antérieures au suivi bancaire : même règle que la page.
  const suivi = suiviBancaireEncours(donnees.debutSuivi);
  const rep = repartirEncoursSuivi(moisList, suivi);
  const affiches = moisAffichesEncours(moisList, rep);
  const mois = affiches.slice(0, NB_MOIS_MAIL).map((g) => ({
    mois: g.mois,
    libelle: moisLabel(g.mois),
    aPayer: rep.parMois.get(g.mois).aPayerCompte,
    paye: g.paye,
    payeBanque: g.payeBanque || 0,
    total: g.total - rep.parMois.get(g.mois).aPayerAnterieur,
    fourns: fournisseursTriesDuMois(g).filter((pf) => !estAnterieurAuSuivi(g.mois, pf, suivi)).map((pf) => ({
      nom: pf.nom, saisi: pf.saisi, facture: pf.facture, paye: pf.paye, aPayer: aPayerOf(pf),
      // Tâche 11 banque-et-factures : part payée par la banque et mentions
      // « Payée le … (compte) » des factures concernées (même texte que la page).
      payeBanque: payeBanqueOf(pf),
      paiementsBanque: (pf.docs || []).filter((d) => d.kind === "fact" && d.paiementBanque)
        .map((d) => `Facture${d.numero ? ` n° ${d.numero}` : ""} : ${d.paiementBanque.texte}`),
    })),
  }));
  return {
    moisCourant: ceMois,
    mois,
    suivants,
    nbMoisPage: affiches.length,
    // Montants antérieurs au suivi bancaire, non comptés (même texte que la page).
    anterieurs: { montant: rep.anterieur, nbMois: rep.nbMoisAnterieurs, libelle: rep.libelle, explication: rep.explication },
    noteSuivi: rep.note,
    explication: EXPLICATION_ENCOURS,
    explicationBanque: EXPLICATION_BANQUE_ENCOURS,
    noteBanque: noteBanqueEncours(donnees.banque),
  };
}
