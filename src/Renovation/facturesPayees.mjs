// src/Renovation/facturesPayees.mjs — statut « payée » d'une facture ou d'un
// ticket, CALCULÉ à partir des liens bancaires (projet « Banque connectée et
// toutes les factures », tâche 11).
//
// LE module du statut de paiement (même chiffre = même service + même
// explication). Il est lu par :
//   - Rapprochement factures, onglets Factures de chantier / Frais généraux /
//     Tickets de caisse (PaiementsBanque.jsx) ;
//   - la page Banque (pièces liées et recherche, PanneauLiaisonBanque.jsx) ;
//   - l'encours fournisseurs (page, bloc du jour, mail du vendredi et
//     notification F2), via encoursFournisseursPageV1.mjs — factures de
//     CHANTIER seulement (les frais généraux n'y entrent jamais, décision de
//     François du 02/12/2026).
//
// Aucune colonne recopiée dans `factures` : le statut se déduit à chaque
// lecture de banque_liens_justificatifs (tâche 8). Calculs de base : ceux de
// banqueLiaison.mjs (resumePiece, mentionPaiements), réutilisés tels quels.
//
// Statuts :
//   payee                    : le total lié couvre le TTC (au centime, ou écart
//                              accepté avec motif) ;
//   partielle                : une partie seulement, reste dû affiché ;
//   non_payee                : aucun paiement bancaire lié ;
//   payee_reference_inconnue : des paiements sont liés mais la pièce n'a pas de
//                              TTC — jamais présentée comme soldée ;
//   avant_suivi              : (tâche 11b) aucun lien et pièce datée d'avant le
//                              début du suivi bancaire (planning_config
//                              banque_debut_suivi_justificatifs, le paramètre de
//                              la page Banque) — « non vérifié », jamais
//                              « non payée » ;
//   indisponible             : (tâche 11b) aucun lien et date de début du suivi
//                              (ou date de la pièce) illisible — dit tel quel.
// Une pièce ancienne qui a un lien garde le statut calculé normal.
// Le calcul de l'encours fournisseurs ne dépend que des liens : avant_suivi /
// indisponible n'y changent aucun montant. Depuis le 05/12/2026 (décision de
// François), l'encours AFFICHÉ écarte à part les « à payer » d'échéance
// entièrement antérieure au suivi bancaire et sans lien : règle dans
// encoursFournisseursPageV1.mjs (estAnterieurAuSuivi), pas ici.
//
// Encours fournisseurs (montants HT) : une facture de chantier payée en
// entier sort du « à payer » ; partiellement payée, elle y reste pour la part
// HT de son reste dû (HT × reste TTC / TTC) ; sans TTC, elle y reste en entier
// (le reste dû ne peut pas être calculé).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade navigateur : facturesPayees.js. Vérifié par
// scripts/verif-factures-payees.mjs (données fictives).

import { lireDebutSuivi, dateSuiviLisible } from "./classementMouvements.mjs";
import {
  resumePiece, mentionPaiements, indexerLiens, piecesDepuisDonnees, clePiece, eurosCts, centimes,
  ETATS_PIECE, TYPES_PIECE,
} from "./banqueLiaison.mjs";

export const STATUTS_PAIEMENT = Object.freeze({
  PAYEE: "payee",
  PARTIELLE: "partielle",
  NON_PAYEE: "non_payee",
  PAYEE_REFERENCE_INCONNUE: "payee_reference_inconnue",
  AVANT_SUIVI: "avant_suivi",
  INDISPONIBLE: "indisponible",
});

/** Libellé court de chaque statut (le même partout). */
export const LIBELLES_STATUT_PAIEMENT = Object.freeze({
  payee: "Payée",
  partielle: "Partiellement payée",
  non_payee: "Non payée (aucun paiement bancaire lié)",
  payee_reference_inconnue: "Payée (montant de référence inconnu)",
  avant_suivi: "Paiement antérieur au suivi bancaire — non vérifié",
  indisponible: "Statut de paiement indisponible",
});

/**
 * Statut d'une pièce SANS lien bancaire, selon la date de début du suivi.
 * @param piece       { date: "AAAA-MM-JJ"|null }
 * @param debutSuivi  valeur brute de planning_config (banque_debut_suivi_justificatifs),
 *                    ou { date, erreur } déjà lu par lireDebutSuivi, ou { erreur } si la
 *                    lecture a échoué.
 * @returns {{ statut, texte }}
 */
export function statutSansLien(piece, debutSuivi) {
  const d = debutSuivi && typeof debutSuivi === "object" && ("erreur" in debutSuivi)
    ? (debutSuivi.erreur ? { date: null, erreur: debutSuivi.erreur } : lireDebutSuivi(debutSuivi.date))
    : lireDebutSuivi(debutSuivi);
  if (d.erreur || !d.date) {
    return { statut: STATUTS_PAIEMENT.INDISPONIBLE, texte: `Statut de paiement indisponible (date de début du suivi bancaire illisible : ${d.erreur || "absente"})` };
  }
  const jour = /^\d{4}-\d{2}-\d{2}/.test(String(piece?.date || "")) ? String(piece.date).slice(0, 10) : null;
  if (!jour) return { statut: STATUTS_PAIEMENT.INDISPONIBLE, texte: "Statut de paiement indisponible (date de la pièce inconnue)" };
  if (jour < d.date) {
    return { statut: STATUTS_PAIEMENT.AVANT_SUIVI, texte: `Paiement antérieur au suivi bancaire (${dateSuiviLisible(d.date)}) — non vérifié` };
  }
  return { statut: STATUTS_PAIEMENT.NON_PAYEE, texte: LIBELLES_STATUT_PAIEMENT.non_payee };
}

/** Explication commune, affichée en info-bulle et sous l'encours. */
export const EXPLICATION_STATUT_PAIEMENT =
  "Statut calculé à partir des débits bancaires liés à la pièce (page Banque) : payée quand le total lié couvre son TTC, "
  + "partiellement payée sinon (reste dû affiché), non payée sans aucun lien. Sans TTC enregistré, le solde ne peut pas être vérifié.";

const STATUT_DE_ETAT = {
  [ETATS_PIECE.NON_LIEE]: STATUTS_PAIEMENT.NON_PAYEE,
  [ETATS_PIECE.PAYEE]: STATUTS_PAIEMENT.PAYEE,
  [ETATS_PIECE.PARTIELLE]: STATUTS_PAIEMENT.PARTIELLE,
  [ETATS_PIECE.TTC_INCONNU]: STATUTS_PAIEMENT.PAYEE_REFERENCE_INCONNUE,
};

/**
 * Statut de paiement d'une pièce.
 * @param piece           pièce de piecesDepuisDonnees (au moins { cle, ttcCts })
 * @param liensDeLaPiece  liens de banque_liens_justificatifs de cette pièce
 * @param mouvementsParQid Map identifiant Qonto → mouvement (facultatif : sans
 *                        elle, ni date ni compte dans le détail)
 * @param nomsComptes     { compte_id: nom }
 * @param contexte        { debutSuivi } (tâche 11b) : date de début du suivi
 *                        bancaire (voir statutSansLien). Fourni par tous les
 *                        affichages ; absent (encours), une pièce sans lien
 *                        reste « non payée » : l'encours ne dépend que des liens.
 * @returns {{ statut, libelle, texte, payeCts, resteCts: number|null, ttcCts: number|null,
 *             paiements: Array<{ jour, compte, montantCts, texte }>, dernierPaiement: object|null,
 *             aVerifier: boolean }}
 *   texte : détail prêt à afficher (« Payée le 03/12/2026 (Compte courant) »,
 *   « Payée en partie : … reste 120,00 € »…). resteCts null si le TTC est
 *   inconnu (jamais calculé sur 0).
 */
export function statutPaiementPiece(piece, liensDeLaPiece, mouvementsParQid = null, nomsComptes = {}, contexte = null) {
  const liens = Array.isArray(liensDeLaPiece) ? liensDeLaPiece : [];
  const p = piece || { ttcCts: null };
  const r = resumePiece(p, liens);
  const statut = STATUT_DE_ETAT[r.etat] || STATUTS_PAIEMENT.NON_PAYEE;
  const m = mentionPaiements(p, liens, mouvementsParQid || new Map(), nomsComptes);
  const paiements = mouvementsParQid ? m.paiements : [];
  const dernierPaiement = paiements.length ? paiements[paiements.length - 1] : null;
  let texte;
  let statutFinal = statut;
  if (statut === STATUTS_PAIEMENT.NON_PAYEE && contexte && "debutSuivi" in contexte) {
    const sl = statutSansLien(p, contexte.debutSuivi);
    statutFinal = sl.statut;
    texte = sl.texte;
  } else if (statut === STATUTS_PAIEMENT.NON_PAYEE) texte = LIBELLES_STATUT_PAIEMENT.non_payee;
  else if (mouvementsParQid) texte = m.texte;
  else texte = r.texte.charAt(0).toUpperCase() + r.texte.slice(1);
  if (statut === STATUTS_PAIEMENT.PAYEE_REFERENCE_INCONNUE) {
    texte = `${LIBELLES_STATUT_PAIEMENT.payee_reference_inconnue} : ${eurosCts(r.payeCts)} liés, solde impossible à vérifier${paiements.length ? ` — ${paiements.map((x) => x.texte).join(" ; ")}` : ""}`;
  }
  return {
    statut: statutFinal, libelle: LIBELLES_STATUT_PAIEMENT[statutFinal], texte,
    payeCts: r.payeCts, resteCts: r.resteCts, ttcCts: p.ttcCts ?? null,
    paiements, dernierPaiement,
    // Payée plus que son TTC (TTC corrigé après coup) : affichée « à vérifier ».
    aVerifier: r.etat === ETATS_PIECE.PARTIELLE && r.resteCts === 0,
  };
}

/**
 * Index bancaire prêt à l'emploi, à partir des lectures.
 * @param {{ liens?: Array, mouvements?: Array, comptes?: Array }} b
 * @returns {{ parPiece: Map, mouvementsParQid: Map, noms: object }}
 */
export function indexBanque({ liens = [], mouvements = [], comptes = [] } = {}) {
  const { parPiece } = indexerLiens(liens);
  return {
    parPiece,
    mouvementsParQid: new Map((mouvements || []).map((m) => [m.qonto_transaction_id, m])),
    noms: Object.fromEntries((comptes || []).map((c) => [c.id, c.nom])),
  };
}

/**
 * Statut de paiement d'une facture (ligne de la table `factures`).
 * @param facture { id, nature, type_document, montant_ht, montant_ttc, … }
 * @param index   résultat de indexBanque
 */
export function statutPaiementFacture(facture, index) {
  if (!facture?.id) return statutPaiementPiece(null, []);
  const cle = clePiece(TYPES_PIECE.FACTURE, facture.id);
  const piece = piecesDepuisDonnees({ factures: [facture] })[0] || { cle, ttcCts: null };
  return statutPaiementPiece(piece, index?.parPiece?.get(cle) || [], index?.mouvementsParQid || null, index?.noms || {});
}

/**
 * Part d'une facture de CHANTIER réglée par la banque, pour l'encours
 * fournisseurs (montants HT).
 * @param facture ligne de `factures` (montant_ht, montant_ttc)
 * @param index   indexBanque(…) ou null (banque non lue : rien n'est réglé)
 * @returns {{ statut, regleHt: number, resteHt: number, mention: string|null }}
 *   regleHt : part HT sortie du « à payer » ; resteHt : part HT restante ;
 *   mention : texte du paiement (null si aucun paiement lié).
 */
export function reglementBancaireEncours(facture, index) {
  const ht = Number(facture?.montant_ht) || 0;
  const aucun = { statut: STATUTS_PAIEMENT.NON_PAYEE, regleHt: 0, resteHt: ht, mention: null };
  if (!index || !facture?.id || facture.nature === "frais_generaux") return aucun;
  const s = statutPaiementFacture(facture, index);
  if (s.statut === STATUTS_PAIEMENT.NON_PAYEE) return aucun;
  if (s.statut === STATUTS_PAIEMENT.PAYEE_REFERENCE_INCONNUE || s.ttcCts == null || s.ttcCts <= 0 || ht <= 0) {
    // Reste dû incalculable : la facture reste comptée en entier, avec la mention.
    return { statut: s.statut, regleHt: 0, resteHt: ht, mention: s.texte };
  }
  if (s.statut === STATUTS_PAIEMENT.PAYEE || s.resteCts === 0) {
    return { statut: s.statut, regleHt: ht, resteHt: 0, mention: s.texte };
  }
  const resteHtCts = Math.round((centimes(ht) * s.resteCts) / s.ttcCts);
  const resteHt = resteHtCts / 100;
  return { statut: s.statut, regleHt: Math.round((ht - resteHt) * 100) / 100, resteHt, mention: s.texte };
}
