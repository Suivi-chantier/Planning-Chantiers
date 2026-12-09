// supabase/functions/qonto-synchro/qontoSynchro.mjs
//
// Règles PURES de l'import des mouvements bancaires Qonto (projet « Banque
// connectée et toutes les factures », tâches 2+3). Aucun accès Supabase, aucun
// réseau, aucune horloge, aucun effet de bord : index.ts fournit les réponses
// de Qonto, les lignes déjà en base et l'heure ; ce module tranche et met en
// forme (réponse Qonto → ligne de comptes_bancaires / transactions_bancaires).
// Importé tel quel par Deno (index.ts), par le navigateur via la façade
// qontoSynchro.js (future page Banque) et par Node (scripts/verif-qonto-synchro.mjs).
//
// Ce qui est réutilisé de la tâche 1 (qonto-connexion/qontoConnexion.mjs) :
// liste des comptes (extraireComptes), type Qonto / externe, chemin et
// pagination des mouvements, messages d'erreur de Qonto.
//
// Invariant « une impossibilité doit rester visible » : un compte n'est
// marqué synchronisé (derniere_synchro_le) que s'il a été lu EN ENTIER sans
// erreur ; sinon derniere_synchro_erreur reçoit la raison, et la date de la
// dernière synchronisation complète reste celle d'avant.

import { extraireComptes } from "../qonto-connexion/qontoConnexion.mjs";

export const ACTIONS = Object.freeze(["synchroniser"]);

// Premier passage : historique depuis le 01/01/2026 à 0 h, heure de Paris
// (décision de François du 02/12/2026). 01/01/2026 0 h Paris = 31/12/2025 23 h UTC.
export const DEBUT_HISTORIQUE = "2025-12-31T23:00:00.000Z";
// Passages suivants (toutes les 15 minutes) : on relit depuis la dernière
// synchronisation complète moins 3 jours, pour rattraper les mouvements
// passés en banque avec retard ou modifiés chez Qonto.
export const MARGE_JOURS = 3;
// Garde-fou par compte : 200 pages × 100 = 20 000 mouvements par passage.
// Au-delà, le compte est marqué « lecture incomplète » (jamais synchronisé).
export const PAGES_MAX_SYNCHRO = 200;
// Un verrou pris depuis plus longtemps est considéré comme abandonné (passage
// interrompu) : la fonction Edge ne peut pas tourner plus de quelques minutes.
export const VERROU_MINUTES = 10;

const JOUR_MS = 86_400_000;

/** Valide le corps de la demande (action unique « synchroniser »). */
export function validerDemande(corps) {
  const action = String(corps?.action || "synchroniser");
  if (!ACTIONS.includes(action)) return { ok: false, statut: 400, erreur: "Action inconnue." };
  return { ok: true, action };
}

function iso(v) {
  if (v == null || v === "") return null;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/**
 * Date à partir de laquelle relire les mouvements d'un compte.
 * Jamais synchronisé → 01/01/2026 ; sinon dernière synchro complète − 3 jours,
 * sans remonter avant le 01/01/2026.
 */
export function debutLecture(derniereSynchroLe, margeJours = MARGE_JOURS) {
  const t = Date.parse(String(derniereSynchroLe ?? ""));
  if (!Number.isFinite(t)) return DEBUT_HISTORIQUE;
  const debut = t - margeJours * JOUR_MS;
  return new Date(Math.max(debut, Date.parse(DEBUT_HISTORIQUE))).toISOString();
}

/** Limite « verrou abandonné » : un verrou pris avant cette date peut être repris. */
export function limiteVerrou(maintenantIso, minutes = VERROU_MINUTES) {
  const t = Date.parse(maintenantIso);
  if (!Number.isFinite(t)) throw new Error("Date de référence invalide.");
  return new Date(t - minutes * 60_000).toISOString();
}

/** Le verrou est-il libre (jamais pris, libéré, ou abandonné) ? */
export function verrouLibre(ligne, maintenantIso, minutes = VERROU_MINUTES) {
  if (!ligne || !ligne.pris_le) return true;
  const pris = Date.parse(ligne.pris_le);
  const libere = Date.parse(ligne.libere_le ?? "");
  if (Number.isFinite(libere) && libere >= pris) return true;
  return pris < Date.parse(limiteVerrou(maintenantIso, minutes));
}

// ── Montants ────────────────────────────────────────────────────────────────

function nombre(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
}

/** Arrondi au centime, sans « -0 ». */
function centimes(euros) {
  const r = Math.round(euros * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

/**
 * Montant SIGNÉ en euros (débit négatif, crédit positif) et sens.
 * Qonto donne un montant positif (`amount` ou `amount_cents`) et le sens
 * (`side` : debit / credit). Sans sens reconnu ou sans montant : null.
 */
export function montantSigne(tx) {
  const sens = String(tx?.side || "").toLowerCase();
  if (sens !== "debit" && sens !== "credit") return null;
  const cents = nombre(tx?.amount_cents);
  let euros = cents != null && Number.isInteger(cents) ? cents / 100 : nombre(tx?.amount);
  if (euros == null) return null;
  euros = Math.abs(euros);
  return { montant: centimes(sens === "debit" ? -euros : euros), sens };
}

// ── Comptes ─────────────────────────────────────────────────────────────────

function soldeEuros(c) {
  const cents = nombre(c?.balance_cents);
  if (cents != null && Number.isInteger(cents)) return centimes(cents / 100);
  const e = nombre(c?.balance);
  return e == null ? null : centimes(e);
}

/**
 * Lignes de comptes_bancaires à partir de la réponse de
 * GET /organization?include_external_accounts=true.
 * Le solde est daté par `updated_at` du compte chez Qonto, sinon par l'heure
 * de la lecture. Un compte sans identifiant Qonto est écarté et signalé.
 */
export function lignesComptes(reponse, maintenantIso) {
  const org = reponse?.organization ?? reponse ?? {};
  const bruts = new Map();
  for (const liste of [org.bank_accounts, org.external_bank_accounts, org.external_accounts].filter(Array.isArray)) {
    for (const c of liste) if (c && c.id != null && !bruts.has(String(c.id))) bruts.set(String(c.id), c);
  }
  const lignes = [];
  const ecartes = [];
  for (const c of extraireComptes(reponse)) {
    if (!c.id) { ecartes.push(c.nom); continue; }
    const brut = bruts.get(c.id) || {};
    const statut = c.statut ? c.statut.toLowerCase() : null;
    lignes.push({
      qonto_id: c.id,
      nom: c.nom,
      banque: c.type,
      iban: c.iban ? c.iban.replace(/\s+/g, "").toUpperCase() : null,
      devise: c.devise,
      solde: soldeEuros(brut),
      solde_le: iso(brut.updated_at) || maintenantIso,
      statut_qonto: c.statut,
      actif: statut !== "closed",
      mis_a_jour_le: maintenantIso,
    });
  }
  return { lignes, ecartes };
}

// ── Mouvements ──────────────────────────────────────────────────────────────

function texte(v, max = 500) {
  if (v == null) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
}

/** Nom de la contrepartie : nom nettoyé par Qonto, sinon objet counterparty, sinon libellé. */
export function contrepartie(tx) {
  const cp = tx?.counterparty;
  const nomCp = cp && typeof cp === "object" ? cp.name : typeof cp === "string" ? cp : null;
  return texte(tx?.clean_counterparty_name) || texte(nomCp) || texte(tx?.label);
}

/**
 * Ligne de transactions_bancaires à partir d'un mouvement Qonto.
 * `importe_le` n'est jamais fourni : il garde la date du premier import
 * (valeur par défaut de la base), même quand la ligne est mise à jour.
 * @returns {{ ok: true, ligne: object } | { ok: false, erreur: string }}
 */
export function ligneTransaction(tx, compteId, maintenantIso) {
  if (!tx || typeof tx !== "object") return { ok: false, erreur: "Mouvement illisible (format inattendu)." };
  const id = tx.id ?? tx.transaction_id;
  if (id == null || String(id).trim() === "") return { ok: false, erreur: "Mouvement sans identifiant Qonto." };
  const m = montantSigne(tx);
  if (!m) return { ok: false, erreur: "Mouvement sans montant ou sans sens (débit / crédit) reconnu." };
  if (!compteId) return { ok: false, erreur: "Compte inconnu pour ce mouvement." };
  return {
    ok: true,
    ligne: {
      qonto_transaction_id: String(id),
      compte_id: compteId,
      montant: m.montant,
      sens: m.sens,
      devise: texte(tx.currency, 10),
      settled_at: iso(tx.settled_at),
      emitted_at: iso(tx.emitted_at),
      statut_qonto: texte(tx.status, 50),
      libelle: texte(tx.label),
      contrepartie: contrepartie(tx),
      reference: texte(tx.reference),
      categorie_qonto: texte(tx.category, 100),
      type_operation: texte(tx.operation_type, 100),
      attachment_ids: Array.isArray(tx.attachment_ids) ? tx.attachment_ids.map(String) : [],
      brut: tx,
      mis_a_jour_le: maintenantIso,
    },
  };
}

/**
 * Lignes d'une page de mouvements. Un même identifiant présent deux fois dans
 * la page (pagination qui glisse) n'est gardé qu'une fois : l'upsert de la
 * base refuserait sinon la page entière.
 */
export function lignesPage(transactions, compteId, maintenantIso) {
  const parId = new Map();
  const erreurs = [];
  for (const tx of Array.isArray(transactions) ? transactions : []) {
    const r = ligneTransaction(tx, compteId, maintenantIso);
    if (r.ok) parId.set(r.ligne.qonto_transaction_id, r.ligne);
    else erreurs.push(r.erreur);
  }
  return { lignes: [...parId.values()], erreurs };
}

// ── Bilan d'un compte ───────────────────────────────────────────────────────

/**
 * Mise à jour de la ligne du compte après sa lecture.
 * `lecture` vient de index.ts :
 *   { complet: true, lus, ecrits }                         lecture entière, sans erreur
 *   { complet: false, message, statut?, lus?, ecrits? }    interrompue
 * Seule une lecture complète avance derniere_synchro_le et efface l'erreur.
 */
export function bilanCompte(lecture, maintenantIso) {
  if (lecture && lecture.complet === true) {
    return { derniere_synchro_le: maintenantIso, derniere_tentative_le: maintenantIso, derniere_synchro_erreur: null };
  }
  const message = texte(lecture?.message, 500) || "Synchronisation interrompue (raison inconnue).";
  return { derniere_tentative_le: maintenantIso, derniere_synchro_erreur: message };
}

/** Message noté sur un compte non lu parce que Qonto a limité les appels plus tôt. */
export function messageNonLu429() {
  return "Non lu à ce passage : Qonto limite le nombre d'appels (429). Reprise automatique au passage suivant.";
}

/**
 * Phrase d'état d'un compte pour la future page Banque. Une synchronisation
 * jamais réussie ou en erreur ne s'affiche jamais comme « à jour ».
 */
export function etatSynchro(compte, formaterDate = (d) => d) {
  if (!compte) return "Compte inconnu";
  if (compte.derniere_synchro_erreur) {
    return compte.derniere_synchro_le
      ? `Synchronisation interrompue depuis le ${formaterDate(compte.derniere_synchro_le)} : ${compte.derniere_synchro_erreur}`
      : `Jamais synchronisé : ${compte.derniere_synchro_erreur}`;
  }
  if (!compte.derniere_synchro_le) return "Jamais synchronisé";
  return `À jour au ${formaterDate(compte.derniere_synchro_le)}`;
}

/** Résumé agrégé du passage (aucun libellé, aucun montant, aucun IBAN). */
export function resumeSynchro(resultats) {
  const liste = Array.isArray(resultats) ? resultats : [];
  const complets = liste.filter((r) => r.complet === true).length;
  return {
    comptes: liste.length,
    complets,
    en_erreur: liste.length - complets,
    mouvements_lus: liste.reduce((s, r) => s + (Number(r.lus) || 0), 0),
    mouvements_ecrits: liste.reduce((s, r) => s + (Number(r.ecrits) || 0), 0),
  };
}
