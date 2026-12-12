// ─────────────────────────────────────────────────────────────────────────────
// sousTraitance — règles des chantiers sous-traités (projet « Chantiers
// sous-traités », tâche 1 ; docs/projets/chantiers-sous-traites.md).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. La
// façade sousTraitance.js le rend au front ; le serveur (api/) importe ce .mjs.
//
// Le réglage est porté par le CHANTIER (colonne chantiers.mode_execution) :
// 'interne' (par défaut) ou 'sous_traite'. Une valeur absente ou inconnue vaut
// 'interne' : un chantier n'est jamais sous-traité par accident, et tous les
// chantiers existants restent internes.
//
// L'opération n'a pas de réglage propre : son état se déduit de ses chantiers
// (etatSousTraitanceOperation). Chantiers pris en compte : ceux qui ne sont ni
// archivés, ni « à l'étude », ni « perdus » — même règle que chantierActif.mjs
// avec inclureTermines (un chantier terminé fait toujours partie de
// l'opération). Raison : un chantier perdu ou supprimé ne doit pas transformer
// une opération entièrement sous-traitée en « partiellement sous-traitée ».
// ─────────────────────────────────────────────────────────────────────────────

import { estChantierActif } from "./chantierActif.mjs";

export const MODE_INTERNE = "interne";
export const MODE_SOUS_TRAITE = "sous_traite";
/** Valeurs permises par la contrainte chantiers_mode_execution_valide. */
export const MODES_EXECUTION = Object.freeze([MODE_INTERNE, MODE_SOUS_TRAITE]);
export const LIBELLES_MODE_EXECUTION = Object.freeze({
  [MODE_INTERNE]: "Interne",
  [MODE_SOUS_TRAITE]: "Sous-traité",
});

/** Mode nettoyé : seul 'sous_traite' (espaces ignorés) est sous-traité ; tout le reste → 'interne'. */
export function normaliserModeExecution(valeur) {
  const s = typeof valeur === "string" ? valeur.trim() : "";
  return s === MODE_SOUS_TRAITE ? MODE_SOUS_TRAITE : MODE_INTERNE;
}

/** Le chantier est-il sous-traité ? (valeur absente ou inconnue → non) */
export function estSousTraite(chantier) {
  return !!chantier && typeof chantier === "object"
    && normaliserModeExecution(chantier.mode_execution) === MODE_SOUS_TRAITE;
}

/**
 * Montant HT du contrat : nombre >= 0, ou null s'il n'est pas renseigné ou
 * illisible. Jamais 0 par défaut (« montant sous-traité non renseigné »).
 */
export function normaliserMontantSousTraite(valeur) {
  if (valeur == null) return null;
  if (typeof valeur === "number") return Number.isFinite(valeur) && valeur >= 0 ? valeur : null;
  const s = String(valeur).replace(/[\s  €]/g, "").replace(",", ".");
  if (!s || !/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// ─── Opération ──────────────────────────────────────────────────────────────
export const ETAT_OPERATION_INTERNE = "interne";
export const ETAT_OPERATION_PARTIELLE = "partielle";
export const ETAT_OPERATION_TOTALE = "totale";
/** Libellé du badge d'opération (aucun badge pour une opération interne). */
export const LIBELLES_ETAT_OPERATION = Object.freeze({
  [ETAT_OPERATION_INTERNE]: null,
  [ETAT_OPERATION_PARTIELLE]: "Partiellement sous-traitée",
  [ETAT_OPERATION_TOTALE]: "Sous-traitée",
});

/**
 * État de sous-traitance d'une opération, d'après ses chantiers :
 *   - 'totale'    : tous les chantiers pris en compte sont sous-traités ;
 *   - 'partielle' : certains seulement ;
 *   - 'interne'   : aucun (ou aucun chantier pris en compte).
 * Chantiers pris en compte : voir l'en-tête (archivés, à l'étude, perdus écartés).
 */
export function etatSousTraitanceOperation(chantiersDeLOperation) {
  const pris = (Array.isArray(chantiersDeLOperation) ? chantiersDeLOperation : [])
    .filter((c) => estChantierActif(c, { inclureTermines: true }));
  const n = pris.filter(estSousTraite).length;
  if (n === 0) return ETAT_OPERATION_INTERNE;
  return n === pris.length ? ETAT_OPERATION_TOTALE : ETAT_OPERATION_PARTIELLE;
}

/** Libellé du badge (null pour une opération interne). */
export function libelleEtatOperation(etat) {
  return LIBELLES_ETAT_OPERATION[etat] ?? null;
}

// ─── TVA du sous-traitant (fournisseurs.regime_tva) ─────────────────────────
export const REGIME_FRANCHISE = "franchise";
export const REGIME_AUTOLIQUIDATION = "autoliquidation";
export const REGIME_NORMALE = "normale";
/** Valeurs permises par la contrainte fournisseurs_regime_tva_valide. */
export const REGIMES_TVA = Object.freeze([REGIME_FRANCHISE, REGIME_AUTOLIQUIDATION, REGIME_NORMALE]);
export const LIBELLES_REGIME_TVA = Object.freeze({
  [REGIME_FRANCHISE]: "Franchise (auto-entrepreneur, sans TVA)",
  [REGIME_AUTOLIQUIDATION]: "Autoliquidation (TVA due par Profero)",
  [REGIME_NORMALE]: "Normale",
});

/** Régime nettoyé, ou null s'il est absent ou inconnu (non renseigné). */
export function normaliserRegimeTva(valeur) {
  const s = typeof valeur === "string" ? valeur.trim() : "";
  return REGIMES_TVA.includes(s) ? s : null;
}

/**
 * La facture du sous-traitant arrive-t-elle sans TVA facturée ?
 * Vrai en franchise et en autoliquidation : le rapprochement ne doit alors
 * signaler aucun écart de TVA. Faux en régime normal ou non renseigné.
 */
export function regimeSansTvaFacturee(regime) {
  const r = normaliserRegimeTva(regime);
  return r === REGIME_FRANCHISE || r === REGIME_AUTOLIQUIDATION;
}
