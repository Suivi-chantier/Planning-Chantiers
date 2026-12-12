// factureScannee — règles d'une FACTURE DE CHANTIER scannée, communes aux deux
// écrans qui l'enregistrent :
//   - « Rapprochement factures » (ordinateur, fonction `confirmer`) ;
//   - « Scanner un document » (téléphone, administrateurs seulement).
// Projet « Scanner un document », tâche 2 : un seul circuit. La facture arrive
// dans la table `factures`, statut « à rapprocher », avec la même lecture, les
// mêmes fichiers (bucket privé factures-privees) et le même refus de doublon
// (même fournisseur + même n°). Les liens BL (facture_bl) et les frais restent
// faits par Rapprochement factures.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : factureScannee.js. Écritures : factureScanneeDonnees.js.

import { normTva } from "../fournisseursNoms.mjs";

/** Notre propre n° de TVA (Profero, le client) : jamais celui d'un fournisseur. */
export const TVA_PROFERO = "FR52921024584";

/** Tolérance d'écart de montant (remises, arrondis) avant de signaler un « écart ». */
export const TOLERANCE_ECART = 0.05;

export const STATUT_A_RAPPROCHER = "a_rapprocher";

export const MESSAGE_FACTURE_EXISTANTE = "Cette facture existe déjà pour ce fournisseur.";
export const MESSAGE_FACTURE_ENREGISTREE = "Facture enregistrée — à rapprocher dans « Rapprochement factures ».";

/** Seul un administrateur scanne une facture depuis « Scanner un document ». */
export const peutScannerFacture = (profil) => profil?.role === "admin";

// ─── Tâche 3 : chantier ou frais généraux (administrateurs) ─────────────────
// Un administrateur choisit, pour un ticket ou une facture, « Chantier » ou
// « Frais généraux ». Les autres rôles ne voient aucun choix : leur scan suit
// toujours le circuit « achat » (BL, ticket, commande de chantier).

export const DESTINATION_CHANTIER = "chantier";
export const DESTINATION_FRAIS_GENERAUX = "frais_generaux";

/** Seul un administrateur scanne un ticket ou une facture de frais généraux. */
export const peutScannerFraisGeneraux = (profil) => profil?.role === "admin";

/**
 * Circuits d'enregistrement d'un document scanné :
 *  - achat            : BL, ticket ou commande de chantier (circuit historique de la page) ;
 *  - facture_chantier : facture « à rapprocher » (tâche 2, factureScanneeDonnees.js) ;
 *  - ticket_fg        : ticket de frais généraux, circuit de l'onglet Tickets de caisse
 *                       (ticketsCaisse.mjs / ticketsCaisseDonnees.js) ;
 *  - facture_fg       : facture de frais généraux (facturesFraisGeneraux.mjs /
 *                       facturesFraisGenerauxDonnees.js).
 */
export const CIRCUIT_ACHAT = "achat";
export const CIRCUIT_FACTURE_CHANTIER = "facture_chantier";
export const CIRCUIT_TICKET_FG = "ticket_fg";
export const CIRCUIT_FACTURE_FG = "facture_fg";

/**
 * Circuit à suivre selon le rôle, le type de document (« achat » ou
 * « facture ») et la destination choisie. Non-admin : toujours « achat »,
 * quels que soient les choix transmis (aucun nouveau circuit pour eux).
 */
export function circuitScan({ profil = null, typeScan = "achat", destination = DESTINATION_CHANTIER } = {}) {
  if (!peutScannerFacture(profil)) return CIRCUIT_ACHAT;
  const fg = destination === DESTINATION_FRAIS_GENERAUX && peutScannerFraisGeneraux(profil);
  if (typeScan === "facture") return fg ? CIRCUIT_FACTURE_FG : CIRCUIT_FACTURE_CHANTIER;
  return fg ? CIRCUIT_TICKET_FG : CIRCUIT_ACHAT;
}

/**
 * Facture de frais généraux : ce que la lecture n'a pas donné (libellés),
 * affiché « illisible », laissé vide (jamais 0). N°, date et HT restent
 * bloquants à l'enregistrement (controlerFactureFg).
 */
export function champsIllisiblesFactureFg(v = {}) {
  const manque = [];
  if (!String(v.numero || "").trim()) manque.push("n° de facture");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v.date_facture || ""))) manque.push("date");
  if (toNum(v.montant_ht) == null) manque.push("montant HT");
  if (toNum(v.montant_tva) == null) manque.push("TVA");
  if (toNum(v.montant_ttc) == null) manque.push("montant TTC");
  return manque;
}

/** Montant saisi ou lu → nombre, ou null (vide / illisible : jamais 0). */
export function toNum(v) {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/\s/g, "").replace(",", ".").replace(/[^0-9.\-]/g, ""));
  return isNaN(n) ? null : n;
}

/**
 * N° de TVA du fournisseur à utiliser pour le reconnaître : celui de la couche
 * texte du PDF quand il a reconnu un fournisseur, sinon celui lu par l'IA —
 * jamais le nôtre (TVA_PROFERO).
 * @param {object} lecture  lecture de la facture (forme IA)
 * @param {object|null} texte  lecture de la couche texte ({ tva, fournisseur })
 */
export function tvaFournisseurLue(lecture = {}, texte = null) {
  const tvaIa = normTva(lecture?.tva_fournisseur) === TVA_PROFERO ? "" : (lecture?.tva_fournisseur || "");
  return texte?.fournisseur ? (texte.tva || "") : tvaIa;
}

/** Champs d'en-tête modifiables, préremplis depuis la lecture (texte, jamais 0 inventé). */
export function valeursFactureLue(lecture = {}) {
  const p = lecture || {};
  return {
    numero: p.numero || "",
    date_facture: p.date_facture || "",
    periode: p.periode || "",
    montant_ht: p.montant_ht != null ? String(p.montant_ht) : "",
  };
}

/**
 * Ce que la lecture n'a pas pu donner : affiché « illisible », laissé vide en
 * base (jamais remplacé par 0), à compléter dans Rapprochement factures.
 * @returns {string[]} libellés
 */
export function champsIllisibles(valeurs = {}, extraction = null) {
  const manque = [];
  if (!String(valeurs.numero || "").trim()) manque.push("n° de facture");
  if (!valeurs.date_facture) manque.push("date");
  if (toNum(valeurs.montant_ht) == null) manque.push("montant HT");
  if (extraction && toNum(extraction.montant_ttc) == null) manque.push("montant TTC");
  return manque;
}

/**
 * Contrôle bloquant avant enregistrement (mêmes messages que Rapprochement
 * factures). @returns {string|null} message d'erreur, ou null si tout va bien.
 */
export function controlerFactureScannee({ fournisseurId, numero } = {}) {
  if (!fournisseurId) return "Fournisseur non reconnu : choisis-le dans la liste, ou crée-le avec le bouton prévu.";
  if (!String(numero || "").trim()) return "Numéro de facture obligatoire.";
  return null;
}

/**
 * Ligne à insérer dans `factures` pour une facture de chantier « à rapprocher ».
 * @param {{
 *   fournisseur: { id: string, nom: string },
 *   valeurs: { numero, date_facture, periode, montant_ht },
 *   fichiers: string[], extraction: object|null,
 *   factureUnitaire?: boolean, fraisHt?: number, saisiPar?: string|null,
 *   montantsTva?: { montant_tva: number|null, montant_ttc: number|null }|null,
 * }} p
 * `montantsTva` : TVA et TTC à enregistrer à la place de ceux de la lecture —
 * seulement pour un sous-traitant en franchise ou autoliquidation
 * (montantsTvaAEnregistrer, facturesSousTraitant.mjs). Absent : la lecture.
 */
export function ligneFactureARapprocher({ fournisseur, valeurs = {}, fichiers = [], extraction = null, factureUnitaire = false, fraisHt = 0, saisiPar = null, montantsTva = null } = {}) {
  const erreur = controlerFactureScannee({ fournisseurId: fournisseur?.id, numero: valeurs.numero });
  if (erreur) throw new Error(erreur);
  return {
    fournisseur_id: fournisseur.id, fournisseur_nom: fournisseur.nom, numero: valeurs.numero || null,
    date_facture: valeurs.date_facture || null, periode: valeurs.periode || null,
    montant_ht: toNum(valeurs.montant_ht), photo_url: null, fichiers: Array.isArray(fichiers) ? fichiers : [],
    // Marque « facture à l'unité » gardée avec la lecture : la vue Achats par
    // mois ne la compte pas comme la facture mensuelle du fournisseur.
    extraction: extraction && factureUnitaire ? { ...extraction, facture_unitaire: true } : extraction,
    frais_ht: fraisHt,
    montant_tva: montantsTva ? montantsTva.montant_tva : toNum(extraction?.montant_tva),
    montant_ttc: montantsTva ? montantsTva.montant_ttc : toNum(extraction?.montant_ttc),
    date_echeance: extraction?.date_echeance || null,
    statut: STATUT_A_RAPPROCHER, statut_rapprochement: STATUT_A_RAPPROCHER, saisi_par: saisiPar,
  };
}
