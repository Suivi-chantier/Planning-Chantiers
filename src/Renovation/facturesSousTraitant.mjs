// ─────────────────────────────────────────────────────────────────────────────
// facturesSousTraitant — la facture d'un SOUS-TRAITANT dans « Rapprochement
// factures » (projet « Chantiers sous-traités », tâche 8, étape 5 ;
// docs/projets/chantiers-sous-traites.md).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. La
// façade facturesSousTraitant.js le rend au front. Les données (fiche
// fournisseur, chantiers) arrivent en paramètre.
//
// Règles :
//   1. Fournisseur sous-traitant (fournisseurs.est_sous_traitant) : ses lignes
//      sont proposées en nature « sous_traitance » (modifiable) et imputées au
//      chantier dont il est le sous-traitant (chantiers.sous_traitant_id), s'il
//      n'y en a qu'un seul en cours ; sinon, choix normal.
//      Une facture de sous-traitant n'a pas de BL : une « prestation
//      sous-traitée » (montant HT de la facture, frais déduits) tient la place
//      du BL, pour que la facture s'impute au chantier par le circuit habituel
//      (commande + lignes, puis validation sans écart).
//   2. Régime de TVA « franchise » ou « autoliquidation » : TVA attendue = 0.
//      Aucune remarque de lecture sur la TVA n'est affichée comme « point à
//      vérifier », et une TVA ou un TTC non lus valent 0 € / le HT. Une mention
//      visible le dit : « TVA non applicable (franchise) » ou « Autoliquidation ».
//      Régime « normale » ou non renseigné : comportement inchangé.
//   3. Fournisseur NON sous-traitant : toutes les fonctions rendent la valeur
//      d'avant (null, liste inchangée, nature matériaux) — strictement rien ne
//      change pour lui.
// La façon de comptabiliser franchise et autoliquidation reste à faire
// confirmer par le comptable (fichier projet, règle « TVA du sous-traitant »).
// ─────────────────────────────────────────────────────────────────────────────

import {
  normaliserRegimeTva, regimeSansTvaFacturee, estSousTraite,
  REGIME_FRANCHISE, REGIME_AUTOLIQUIDATION,
} from "./sousTraitance.mjs";
import { estChantierActif } from "./chantierActif.mjs";
import { NATURE_DEFAUT } from "./saisieLotNature.mjs";

/** Nature des coûts d'un sous-traitant (existe déjà dans NATURES_COUT). */
export const NATURE_SOUS_TRAITANCE = "sous_traitance";

/** Mention affichée sur la facture, par régime sans TVA facturée. */
export const MENTIONS_TVA = Object.freeze({
  [REGIME_FRANCHISE]: "TVA non applicable (franchise)",
  [REGIME_AUTOLIQUIDATION]: "Autoliquidation",
});

/** Libellé de la ligne qui tient la place du BL. */
export const LIBELLE_PRESTATION = "Prestation sous-traitée";

/** Le fournisseur est-il un sous-traitant ? (absent ou faux → non) */
export function estFournisseurSousTraitant(fournisseur) {
  return !!fournisseur && typeof fournisseur === "object" && fournisseur.est_sous_traitant === true;
}

/** Régime de TVA du sous-traitant (null si non sous-traitant ou non renseigné). */
export function regimeTvaFacture(fournisseur) {
  return estFournisseurSousTraitant(fournisseur) ? normaliserRegimeTva(fournisseur.regime_tva) : null;
}

/** TVA attendue nulle (franchise ou autoliquidation d'un sous-traitant) ? */
export function tvaAttendueNulle(fournisseur) {
  return estFournisseurSousTraitant(fournisseur) && regimeSansTvaFacturee(fournisseur.regime_tva);
}

/** Mention à afficher sur la facture, ou null (régime normal, non renseigné, non sous-traitant). */
export function mentionTvaFacture(fournisseur) {
  if (!tvaAttendueNulle(fournisseur)) return null;
  return MENTIONS_TVA[regimeTvaFacture(fournisseur)] || null;
}

/** Nature proposée par défaut pour les lignes de la facture de ce fournisseur. */
export function natureParDefautLignes(fournisseur) {
  return estFournisseurSousTraitant(fournisseur) ? NATURE_SOUS_TRAITANCE : NATURE_DEFAUT;
}

/**
 * Chantiers EN COURS (non terminés, non archivés, ni à l'étude ni perdus) dont
 * ce fournisseur est le sous-traitant. Liste vide pour un non-sous-traitant.
 */
export function chantiersDuSousTraitant(fournisseur, chantiers = []) {
  if (!estFournisseurSousTraitant(fournisseur) || fournisseur.id == null) return [];
  return (Array.isArray(chantiers) ? chantiers : []).filter((c) =>
    c && String(c.sous_traitant_id ?? "") === String(fournisseur.id)
    && estSousTraite(c) && estChantierActif(c));
}

/**
 * Chantier proposé pour les lignes de la facture.
 * - sous-traitant avec UN SEUL chantier en cours : ce chantier, motif « sous_traitant » ;
 * - sinon : la proposition habituelle (référence client), inchangée.
 * @param {{ fournisseur?: object, chantiers?: object[], propositionsReference?: { propose?: string|null, candidats?: string[] }|null }} p
 * - facture déposée par le sous-traitant (chantierDepose) : ce chantier s'il est
 *   bien un des siens, motif « depot_sous_traitant » (tâche 13) ;
 * @returns {{ propose: string|null, candidats: string[], motif: "depot_sous_traitant"|"sous_traitant"|"reference"|null }}
 */
export function propositionChantierFacture({ fournisseur = null, chantiers = [], propositionsReference = null, chantierDepose = null } = {}) {
  const siens = chantiersDuSousTraitant(fournisseur, chantiers);
  // Facture déposée par le sous-traitant depuis son espace (tâche 13) : le
  // chantier qu'il a choisi, s'il est bien un de ses chantiers sous-traités.
  if (chantierDepose != null && siens.some((c) => String(c.id) === String(chantierDepose))) {
    const id = String(chantierDepose);
    return { propose: id, candidats: [...new Set([id, ...siens.map((c) => String(c.id))])], motif: "depot_sous_traitant" };
  }
  if (siens.length === 1) {
    const id = String(siens[0].id);
    return { propose: id, candidats: [id], motif: "sous_traitant" };
  }
  const ref = propositionsReference || {};
  return {
    propose: ref.propose ?? null,
    candidats: Array.isArray(ref.candidats) ? ref.candidats : [],
    motif: ref.propose ? "reference" : null,
  };
}

/** Texte d'explication de la proposition de chantier (null si aucune). */
export function texteMotifProposition(proposition, nomChantier = "", referenceClient = "") {
  if (!proposition?.propose) return null;
  if (proposition.motif === "depot_sous_traitant") {
    return `Proposé : ${nomChantier || "le chantier"}, choisi par le sous-traitant en déposant sa facture — modifiable.`;
  }
  if (proposition.motif === "sous_traitant") {
    return `Proposé : ${nomChantier || "le chantier"} est le chantier sous-traité à ce fournisseur — modifiable.`;
  }
  return `Proposé d'après la référence client « ${referenceClient || ""} » — modifiable.`;
}

/** Arrondi au centime. */
const centimes = (n) => Math.round(n * 100) / 100;
const nombre = (v) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/**
 * Montant HT de la prestation sous-traitée : HT de la facture moins ses frais
 * lus à part. null si le HT n'est pas lu (jamais 0 inventé).
 */
export function montantPrestation(montantHt, frais = []) {
  const ht = nombre(montantHt);
  if (ht == null) return null;
  const f = (Array.isArray(frais) ? frais : []).reduce((s, x) => s + (nombre(x?.montant_ht) || 0), 0);
  return centimes(ht - f);
}

/**
 * Ligne qui tient la place du BL sur la facture d'un sous-traitant, quand la
 * lecture n'a trouvé AUCUN BL. null dans tous les autres cas (non
 * sous-traitant, ou BL lus : le circuit habituel s'applique).
 * Même forme qu'un BL de l'écran (statut « manquant » tant qu'elle n'est pas
 * imputée), marquée `prestation_sous_traitee`.
 */
export function prestationSousTraitee({ fournisseur = null, bls = [], numero = "", montantHt = null, frais = [] } = {}) {
  if (!estFournisseurSousTraitant(fournisseur)) return null;
  if (Array.isArray(bls) && bls.length > 0) return null;
  const m = montantPrestation(montantHt, frais);
  return {
    prestation_sous_traitee: true,
    bl_numero: String(numero || "").trim(),
    montant_ht: m == null ? "" : m,
    commande_id: null, commandeMontant: null, statut: "manquant",
    propositions: [], reliquats: [], mode_rapprochement: null,
  };
}

/**
 * Lignes proposées pour imputer la prestation (une seule ligne : le HT de la
 * prestation, quantité 1). Forme des lignes lues par l'IA (preparerLignesBl).
 */
export function lignesPrestation({ numero = "", montant = null } = {}) {
  const m = nombre(montant);
  const n = String(numero || "").trim();
  return [{
    reference: "", libelle: n ? `${LIBELLE_PRESTATION} — facture ${n}` : LIBELLE_PRESTATION,
    quantite: 1, unite: "U", prix_unitaire: m, prix_total: m,
  }];
}

/** Remarque de lecture qui parle de TVA (absence, franchise, autoliquidation…). */
const RE_TVA = /\bt\.?\s?v\.?\s?a\b|autoliquid|auto-liquid|293\s?b|franchise en base/i;

/**
 * Remarques de lecture à afficher en « Points à vérifier ». TVA attendue
 * nulle : les remarques sur la TVA ne sont PAS des points à vérifier (elles
 * sont comptées dans `masquees`, pour le dire à l'écran). Sinon : inchangé.
 * @returns {{ visibles: string[], masquees: number }}
 */
export function incertitudesAAfficher(incertitudes, fournisseur) {
  const liste = Array.isArray(incertitudes) ? incertitudes : [];
  if (!tvaAttendueNulle(fournisseur)) return { visibles: liste, masquees: 0 };
  const visibles = liste.filter((x) => !RE_TVA.test(String(x ?? "")));
  return { visibles, masquees: liste.length - visibles.length };
}

/**
 * TVA et TTC à enregistrer. TVA attendue nulle : une TVA non lue vaut 0 € et
 * un TTC non lu vaut le HT (la facture est sans TVA). Une valeur LUE est
 * toujours gardée telle quelle. Sinon : valeurs inchangées.
 */
export function montantsTvaAEnregistrer({ montantHt = null, montantTva = null, montantTtc = null, fournisseur = null } = {}) {
  const ht = nombre(montantHt);
  const tva = nombre(montantTva);
  const ttc = nombre(montantTtc);
  if (!tvaAttendueNulle(fournisseur)) return { montant_tva: tva, montant_ttc: ttc };
  return {
    montant_tva: tva == null ? 0 : tva,
    montant_ttc: ttc == null ? ht : ttc,
  };
}
