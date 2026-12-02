// src/Renovation/classementMouvements.mjs — classement PUR des mouvements
// bancaires selon le justificatif attendu (projet « Banque connectée et toutes
// les factures », tâche 5).
//
// Aucun accès Supabase, aucune horloge, aucun effet de bord : la page fournit
// les mouvements, les comptes de l'entreprise, les règles (table
// banque_regles_justificatif) et les décisions humaines (table
// banque_justificatif_decisions) ; ce module tranche. Façade navigateur :
// classementMouvements.js. Vérifié par scripts/verif-banque-justificatif.mjs.
//
// États d'un mouvement :
//   justifie_qonto : un justificatif est déjà déposé dans Qonto ;
//   non_requis     : pas de justificatif attendu (motif + source) ;
//   a_confirmer    : une règle PROPOSE « pas de justificatif attendu » ; un
//                    humain confirme ou refuse (proposer, jamais imposer) ;
//   a_justifier    : débit qui attend sa facture ou son ticket ;
//   sans_objet     : crédit (encaissement) — hors périmètre du justificatif ;
//   justifie       : débit lié à ses factures / tickets pour tout son montant
//                    (au centime, ou écart accepté avec motif) — tâche 8 ;
//   partiel        : débit lié à des pièces pour une partie seulement (le
//                    reste est affiché) — tâche 8 ;
//   avant_suivi    : débit antérieur au début du suivi des justificatifs
//                    (décision de François du 02/12/2026 : justificatifs
//                    exigés à partir du 01/12/2026). Ni « justifié » ni
//                    « rien à fournir » : simplement hors suivi, et affiché
//                    comme tel. La date vient de planning_config
//                    (clé banque_debut_suivi_justificatifs), en paramètre.
//
// Ordre de décision (le premier qui s'applique l'emporte) :
//   1. crédit → sans_objet ;
//   2. justificatif dans Qonto → justifie_qonto ;
//   2 bis. pièces liées (table banque_liens_justificatifs, tâche 8) →
//      justifie ou partiel (banqueLiaison.mjs). Passe AVANT la décision
//      humaine et AVANT « avant le suivi » : un débit ancien peut être lié,
//      et il est alors justifié. Le résumé de liaison est aussi joint
//      (`liaison`) aux débits justifiés dans Qonto qui ont des liens ;
//   3. décision humaine (non requis avec motif, ou proposition refusée) ;
//   3 bis. date (jour de Paris) antérieure au début du suivi → avant_suivi
//      (un justificatif Qonto ou une décision explicite sur un mouvement
//      ancien restent affichés tels quels ; date inconnue → suite normale) ;
//   4. contrepartie = IBAN d'un de nos comptes → non_requis (virement interne
//      PROUVÉ, sans confirmation) ;
//   5. paire prouvée : un seul crédit du même montant sur un autre de nos
//      comptes, à 3 jours au plus, dont la contrepartie est l'IBAN du compte
//      débité, et réciproquement unique → non_requis (prouvé) ; plusieurs
//      crédits prouvés possibles → a_confirmer (étape 7) ;
//   6. règle « automatique » → non_requis ;
//   7. paire non prouvée, pour un virement émis seulement (même montant,
//      autre de nos comptes, 3 jours, unique
//      dans les deux sens) → a_confirmer ;
//   8. règle « proposition » → a_confirmer ;
//   9. sinon → a_justifier.
//
// Invariant « une impossibilité reste visible » : une règle illisible
// (expression invalide, critère inconnu) n'est pas appliquée en silence ;
// elle est rendue dans `reglesIgnorees` pour être affichée.

import { resumeMouvement, ETATS_LIAISON } from "./banqueLiaison.mjs";

export const ETATS = Object.freeze({
  A_JUSTIFIER: "a_justifier",
  NON_REQUIS: "non_requis",
  JUSTIFIE_QONTO: "justifie_qonto",
  A_CONFIRMER: "a_confirmer",
  SANS_OBJET: "sans_objet",
  AVANT_SUIVI: "avant_suivi",
  JUSTIFIE: "justifie",
  PARTIEL: "partiel",
});

export const SOURCES = Object.freeze({
  CREDIT: "credit",
  QONTO: "justificatif_qonto",
  DECISION: "decision",
  IBAN: "iban_interne",
  PAIRE_IBAN: "paire_iban",
  REGLE: "regle",
  PAIRE: "paire",
  AVANT_SUIVI: "avant_suivi",
  LIAISON: "liaison",
  AUCUNE: "aucune",
});

export const LIBELLES_ETATS = Object.freeze({
  a_justifier: "à justifier",
  non_requis: "pas de justificatif attendu",
  justifie_qonto: "justificatif dans Qonto",
  a_confirmer: "à confirmer",
  sans_objet: "—",
  avant_suivi: "avant le suivi",
  justifie: "justifié",
  partiel: "partiellement justifié",
});

/** Clé planning_config de la date de début du suivi des justificatifs. */
export const CLE_DEBUT_SUIVI = "banque_debut_suivi_justificatifs";

/**
 * Lit la date de début du suivi (valeur jsonb de planning_config : "AAAA-MM-JJ"
 * ou { date: "AAAA-MM-JJ" }).
 * @returns {{ date: string|null, erreur: string|null }} — date absente ou
 *   illisible : `erreur` renseignée (la page l'affiche), `date` null.
 */
export function lireDebutSuivi(valeur) {
  const v = valeur && typeof valeur === "object" ? valeur.date : valeur;
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return { date: null, erreur: "date de début du suivi des justificatifs non réglée" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(`${s}T00:00:00Z`))) {
    return { date: null, erreur: `date de début du suivi illisible (« ${s} »)` };
  }
  return { date: s, erreur: null };
}

/** « 01/12/2026 » à partir de « 2026-12-01 » (null → « date inconnue »). */
export function dateSuiviLisible(jour) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(jour || "")) ? `${jour.slice(8, 10)}/${jour.slice(5, 7)}/${jour.slice(0, 4)}` : "date inconnue";
}

export const CRITERES = Object.freeze(["type_operation", "categorie_qonto", "texte", "expression"]);
export const LIBELLES_CRITERES = Object.freeze({
  type_operation: "type d'opération (banque)",
  categorie_qonto: "catégorie Qonto",
  texte: "mot dans le libellé",
  expression: "format du libellé",
});

/** Écart de dates maximal entre les deux côtés d'un virement interne. */
export const ECART_PAIRE_JOURS = 3;
const JOUR_MS = 86_400_000;

const normaliserIban = (v) => String(v ?? "").replace(/\s+/g, "").toUpperCase();

/** Texte normalisé pour les règles « mot » : sans accents, majuscules, ponctuation → espaces. */
export function normaliserTexte(s) {
  return String(s ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
}

/** IBAN de la contrepartie, quel que soit le type d'opération (virement, encaissement, prélèvement). */
export function ibanContrepartie(m) {
  const v = m?.iban_contrepartie || m?.iban_virement || m?.iban_recu || m?.iban_prelevement || "";
  const n = normaliserIban(v);
  return n || null;
}

const montantCts = (m) => {
  const n = Number(m?.montant);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
const tempsMouvement = (m) => {
  const t = Date.parse(String(m?.settled_at || m?.emitted_at || ""));
  return Number.isFinite(t) ? t : NaN;
};
const FORMAT_JOUR_PARIS = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });
/** Jour (AAAA-MM-JJ, heure de Paris) du mouvement, ou null si date inconnue. */
const jourMouvement = (m) => {
  const t = tempsMouvement(m);
  return Number.isFinite(t) ? FORMAT_JOUR_PARIS.format(new Date(t)) : null;
};
const aJustificatifQonto = (m) => Array.isArray(m?.attachment_ids) && m.attachment_ids.length > 0;
const cleDecision = (m) => m?.qonto_transaction_id || null;

/**
 * Prépare les règles : actives seulement, triées par ordre ; les illisibles
 * sont mises de côté avec leur raison.
 * @returns {{ regles: Array, ignorees: Array<{ id, motif, raison }> }}
 */
export function preparerRegles(regles) {
  const ok = [], ignorees = [];
  for (const r of Array.isArray(regles) ? regles : []) {
    if (!r || r.actif === false) continue;
    const valeur = String(r.valeur ?? "").trim();
    const motif = String(r.motif ?? "").trim();
    const base = { id: r.id ?? null, motif: motif || "règle sans motif" };
    if (!CRITERES.includes(r.critere)) { ignorees.push({ ...base, raison: `critère inconnu « ${r.critere} »` }); continue; }
    if (!valeur) { ignorees.push({ ...base, raison: "valeur vide" }); continue; }
    if (!motif) { ignorees.push({ ...base, raison: "motif vide" }); continue; }
    if (r.application !== "automatique" && r.application !== "proposition") {
      ignorees.push({ ...base, raison: `application inconnue « ${r.application} »` }); continue;
    }
    const regle = {
      id: r.id ?? null, critere: r.critere, valeur, motif,
      application: r.application, ordre: Number.isFinite(Number(r.ordre)) ? Number(r.ordre) : 100,
      seulementType: r.seulement_type_operation ? String(r.seulement_type_operation) : null,
    };
    if (r.critere === "expression") {
      try { regle.re = new RegExp(valeur, "i"); } catch (e) {
        ignorees.push({ ...base, raison: `expression illisible (${e.message})` }); continue;
      }
    }
    if (r.critere === "texte") {
      regle.mot = normaliserTexte(valeur);
      if (!regle.mot) { ignorees.push({ ...base, raison: "valeur sans lettre ni chiffre" }); continue; }
    }
    ok.push(regle);
  }
  ok.sort((a, b) => a.ordre - b.ordre || String(a.id).localeCompare(String(b.id)));
  return { regles: ok, ignorees };
}

/** Vrai si la règle (préparée) s'applique au mouvement. */
export function regleCorrespond(regle, m) {
  if (regle.seulementType && m?.type_operation !== regle.seulementType) return false;
  switch (regle.critere) {
    case "type_operation": return m?.type_operation === regle.valeur;
    case "categorie_qonto": return m?.categorie_qonto === regle.valeur;
    case "texte": {
      const botte = ` ${normaliserTexte([m?.contrepartie, m?.libelle, m?.reference].join(" "))} `;
      return botte.includes(` ${regle.mot} `);
    }
    case "expression":
      return [m?.contrepartie, m?.libelle, m?.reference].some((v) => v != null && v !== "" && regle.re.test(String(v)));
    default: return false;
  }
}

/**
 * Contexte de classement, à calculer une fois pour toute la liste.
 * @param {{ mouvements, comptes, regles, decisions, debutSuivi }} p
 *   comptes    : [{ id, nom, iban }] — les comptes de l'entreprise
 *   decisions  : [{ qonto_transaction_id, decision, motif, proposition }]
 *   debutSuivi : "AAAA-MM-JJ" (premier jour où un justificatif est exigé) ;
 *                null ou illisible → aucun débit n'est « avant le suivi »
 *                (la page signale alors que la date n'est pas lisible).
 *   liens      : [{ qonto_transaction_id, facture_id, commande_id,
 *                montant_affecte, ecart_accepte, motif_ecart }] — pièces liées
 *                (tâche 8) ; absent ou vide → aucun débit n'est « justifié »
 *                ni « partiel ».
 */
export function preparerContexte({ mouvements = [], comptes = [], regles = [], decisions = [], debutSuivi = null, liens = [] } = {}) {
  const ibanVersCompte = new Map();
  const compteParId = new Map();
  for (const c of Array.isArray(comptes) ? comptes : []) {
    compteParId.set(c.id, c);
    const i = normaliserIban(c.iban);
    if (i) ibanVersCompte.set(i, c);
  }
  const decisionsParCle = new Map();
  for (const d of Array.isArray(decisions) ? decisions : []) {
    if (d?.qonto_transaction_id && (d.decision === ETATS.NON_REQUIS || d.decision === ETATS.A_JUSTIFIER)) {
      decisionsParCle.set(d.qonto_transaction_id, d);
    }
  }
  const { regles: reglesPretes, ignorees } = preparerRegles(regles);
  const liensParCle = new Map();
  for (const l of Array.isArray(liens) ? liens : []) {
    if (!l?.qonto_transaction_id) continue;
    if (!liensParCle.has(l.qonto_transaction_id)) liensParCle.set(l.qonto_transaction_id, []);
    liensParCle.get(l.qonto_transaction_id).push(l);
  }

  // Paires débit ↔ crédit entre deux de nos comptes : même montant, ≤ 3 jours.
  const liste = (Array.isArray(mouvements) ? mouvements : []).filter((m) => compteParId.has(m?.compte_id));
  const creditsParMontant = new Map();
  for (const m of liste) {
    if (m.sens !== "credit") continue;
    const k = Math.abs(montantCts(m));
    if (!k) continue;
    if (!creditsParMontant.has(k)) creditsParMontant.set(k, []);
    creditsParMontant.get(k).push(m);
  }
  const candidats = new Map(); // id débit → [crédits]
  const candidatsInverses = new Map(); // id crédit → nb de débits candidats
  for (const m of liste) {
    if (m.sens !== "debit") continue;
    const k = Math.abs(montantCts(m));
    const t = tempsMouvement(m);
    if (!k || !Number.isFinite(t)) continue;
    const c = (creditsParMontant.get(k) || []).filter((cr) => {
      const tc = tempsMouvement(cr);
      return cr.compte_id !== m.compte_id && Number.isFinite(tc) && Math.abs(tc - t) <= ECART_PAIRE_JOURS * JOUR_MS;
    });
    if (c.length) {
      candidats.set(m.id, c);
      for (const cr of c) candidatsInverses.set(cr.id, (candidatsInverses.get(cr.id) || 0) + 1);
    }
  }
  const paires = new Map(); // id débit → crédit (seulement si unique dans les deux sens)
  for (const [id, c] of candidats) {
    if (c.length === 1 && candidatsInverses.get(c[0].id) === 1) paires.set(id, c[0]);
  }
  // Candidats PROUVÉS : le crédit désigne par son IBAN le compte débité.
  const prouves = new Map(); // id débit → [crédits prouvés]
  const prouvesInverses = new Map();
  for (const m of liste) {
    const c = candidats.get(m.id);
    const ibanDebite = normaliserIban(compteParId.get(m.compte_id)?.iban);
    if (!c || !ibanDebite) continue;
    const p = c.filter((cr) => ibanContrepartie(cr) === ibanDebite);
    if (p.length) {
      prouves.set(m.id, p);
      for (const cr of p) prouvesInverses.set(cr.id, (prouvesInverses.get(cr.id) || 0) + 1);
    }
  }
  const pairesProuvees = new Map(); // id débit → crédit prouvé, unique dans les deux sens
  const pairesAmbigues = new Map(); // id débit → [crédits prouvés] quand plusieurs possibilités
  for (const [id, p] of prouves) {
    if (p.length === 1 && prouvesInverses.get(p[0].id) === 1) pairesProuvees.set(id, p[0]);
    else pairesAmbigues.set(id, p);
  }
  const suivi = lireDebutSuivi(debutSuivi).date;
  return { debutSuivi: suivi, liensParCle, ibanVersCompte, compteParId, decisionsParCle, regles: reglesPretes, reglesIgnorees: ignorees, paires, pairesProuvees, pairesAmbigues };
}

const dateCourte = (m) => {
  const t = tempsMouvement(m);
  if (!Number.isFinite(t)) return "date inconnue";
  const j = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit" }).format(new Date(t));
  return j;
};

/**
 * Classe un mouvement.
 * @returns {{ etat, motif, source, regleId?, proposition? }}
 *   motif       : phrase affichée sous l'état (null si à justifier sans raison)
 *   proposition : pour a_confirmer, le motif qui sera enregistré si confirmé
 */
export function classerMouvement(m, ctx) {
  if (m?.sens !== "debit") return { etat: ETATS.SANS_OBJET, motif: null, source: SOURCES.CREDIT };
  const liaison = resumeMouvement(m, ctx?.liensParCle?.get(cleDecision(m)));
  if (aJustificatifQonto(m)) {
    const r = { etat: ETATS.JUSTIFIE_QONTO, motif: "Justificatif déposé dans Qonto", source: SOURCES.QONTO };
    return liaison ? { ...r, liaison } : r;
  }
  // Pièces liées (tâche 8) : justifié au centime (ou écart accepté), sinon partiel.
  if (liaison) {
    return {
      etat: liaison.etat === ETATS_LIAISON.JUSTIFIE ? ETATS.JUSTIFIE : ETATS.PARTIEL,
      motif: liaison.texte, source: SOURCES.LIAISON, liaison,
    };
  }

  const d = ctx?.decisionsParCle?.get(cleDecision(m));
  if (d?.decision === ETATS.NON_REQUIS) {
    return { etat: ETATS.NON_REQUIS, motif: String(d.motif || "pas de justificatif attendu (motif non précisé)"), source: SOURCES.DECISION };
  }
  // Une proposition refusée par un humain ne revient pas, quelle que soit la règle.
  if (d?.decision === ETATS.A_JUSTIFIER) {
    return { etat: ETATS.A_JUSTIFIER, motif: `Proposition refusée${d.motif ? ` : ${d.motif}` : ""}`, source: SOURCES.DECISION };
  }

  // Avant le début du suivi : aucun justificatif n'est exigé, sans pour autant
  // être « justifié » ni « rien à fournir ». Date inconnue : suite normale.
  if (ctx?.debutSuivi) {
    const jour = jourMouvement(m);
    if (jour && jour < ctx.debutSuivi) {
      return {
        etat: ETATS.AVANT_SUIVI,
        motif: `Antérieur au début du suivi des justificatifs (${dateSuiviLisible(ctx.debutSuivi)})`,
        source: SOURCES.AVANT_SUIVI,
      };
    }
  }

  const iban = ibanContrepartie(m);
  const interne = iban ? ctx?.ibanVersCompte?.get(iban) : null;
  if (interne && interne.id !== m.compte_id) {
    return { etat: ETATS.NON_REQUIS, motif: `Virement vers notre compte « ${interne.nom || "sans nom"} » (IBAN reconnu)`, source: SOURCES.IBAN };
  }

  const prouvee = ctx?.pairesProuvees?.get(m.id);
  if (prouvee) {
    const cpt = ctx?.compteParId?.get(prouvee.compte_id);
    return {
      etat: ETATS.NON_REQUIS,
      motif: `Virement vers notre compte « ${cpt?.nom || "sans nom"} » (reçu le ${dateCourte(prouvee)}, IBAN reconnu)`,
      source: SOURCES.PAIRE_IBAN,
    };
  }

  const regles = ctx?.regles || [];
  const auto = regles.find((r) => r.application === "automatique" && regleCorrespond(r, m));
  if (auto) return { etat: ETATS.NON_REQUIS, motif: auto.motif, source: SOURCES.REGLE, regleId: auto.id };

  const ambigues = ctx?.pairesAmbigues?.get(m.id);
  if (ambigues) {
    const noms = [...new Set(ambigues.map((cr) => ctx?.compteParId?.get(cr.compte_id)?.nom || "sans nom"))].join(", ");
    return {
      etat: ETATS.A_CONFIRMER,
      motif: `Virement entre nos comptes probable : ${ambigues.length} mouvements du même montant reçus sur « ${noms} » à quelques jours (plusieurs possibilités)`,
      proposition: `Virement entre nos comptes (vers « ${noms} »)`,
      source: SOURCES.PAIRE,
    };
  }
  // Paire non prouvée : seulement pour un virement émis (un paiement carte ou
  // un prélèvement du même montant qu'un encaissement n'est qu'une coïncidence).
  const paire = m.type_operation === "transfer" ? ctx?.paires?.get(m.id) : null;
  if (paire) {
    const cpt = ctx?.compteParId?.get(paire.compte_id);
    const motif = `Virement entre nos comptes probable : même montant reçu sur « ${cpt?.nom || "sans nom"} » le ${dateCourte(paire)}`;
    return { etat: ETATS.A_CONFIRMER, motif, proposition: `Virement entre nos comptes (vers « ${cpt?.nom || "sans nom"} »)`, source: SOURCES.PAIRE };
  }
  const prop = regles.find((r) => r.application === "proposition" && regleCorrespond(r, m));
  if (prop) return { etat: ETATS.A_CONFIRMER, motif: prop.motif, proposition: prop.motif, source: SOURCES.REGLE, regleId: prop.id };

  return { etat: ETATS.A_JUSTIFIER, motif: null, source: SOURCES.AUCUNE };
}

/**
 * Classe toute une liste.
 * @returns {{ parId: Map<id, classement>, reglesIgnorees }}
 */
export function classerMouvements({ mouvements = [], comptes = [], regles = [], decisions = [], debutSuivi = null, liens = [] } = {}) {
  const ctx = preparerContexte({ mouvements, comptes, regles, decisions, debutSuivi, liens });
  const parId = new Map();
  for (const m of Array.isArray(mouvements) ? mouvements : []) parId.set(m.id, classerMouvement(m, ctx));
  return { parId, reglesIgnorees: ctx.reglesIgnorees };
}

/**
 * Compte les débits par état (nombre et montant en centimes), et les « non
 * requis » par motif.
 */
export function compterEtats(mouvements, parId) {
  const vide = () => ({ nb: 0, cts: 0 });
  const r = { a_justifier: vide(), non_requis: vide(), justifie_qonto: vide(), a_confirmer: vide(), avant_suivi: vide(), justifie: vide(), partiel: vide(), nonRequisParMotif: {} };
  for (const m of Array.isArray(mouvements) ? mouvements : []) {
    if (m?.sens !== "debit") continue;
    const c = parId?.get(m.id);
    if (!c || !r[c.etat]) continue;
    const cts = Math.abs(montantCts(m));
    r[c.etat].nb++; r[c.etat].cts += cts;
    if (c.etat === ETATS.NON_REQUIS) {
      const k = c.source === SOURCES.IBAN || c.source === SOURCES.PAIRE_IBAN ? "Virement entre nos comptes (IBAN reconnu)" : c.motif;
      r.nonRequisParMotif[k] = (r.nonRequisParMotif[k] || 0) + 1;
    }
  }
  return r;
}

/**
 * Prépare la ligne à écrire dans banque_justificatif_decisions.
 *   action : "confirmer" | "refuser" | "non_requis"
 * @returns {{ ok: true, ligne } | { ok: false, raison }}
 */
export function decisionAEnregistrer(m, classement, action, motifSaisi) {
  if (!m?.qonto_transaction_id) return { ok: false, raison: "Mouvement sans identifiant Qonto : décision impossible à enregistrer." };
  if (m.sens !== "debit") return { ok: false, raison: "Seuls les débits attendent un justificatif." };
  const motif = String(motifSaisi ?? "").trim();
  if (action === "confirmer") {
    if (classement?.etat !== ETATS.A_CONFIRMER) return { ok: false, raison: "Aucune proposition à confirmer sur ce mouvement." };
    return { ok: true, ligne: { qonto_transaction_id: m.qonto_transaction_id, decision: ETATS.NON_REQUIS, motif: classement.proposition || classement.motif, proposition: classement.motif } };
  }
  if (action === "refuser") {
    if (classement?.etat !== ETATS.A_CONFIRMER) return { ok: false, raison: "Aucune proposition à refuser sur ce mouvement." };
    return { ok: true, ligne: { qonto_transaction_id: m.qonto_transaction_id, decision: ETATS.A_JUSTIFIER, motif: motif || "justificatif attendu", proposition: classement.motif } };
  }
  if (action === "non_requis") {
    if (classement?.etat !== ETATS.A_JUSTIFIER && classement?.etat !== ETATS.A_CONFIRMER) {
      return { ok: false, raison: "Ce mouvement n'est pas « à justifier »." };
    }
    if (motif.length < 3) return { ok: false, raison: "Indiquez pourquoi aucun justificatif n'est attendu (3 caractères au moins)." };
    if (motif.length > 300) return { ok: false, raison: "Motif trop long (300 caractères au plus)." };
    return { ok: true, ligne: { qonto_transaction_id: m.qonto_transaction_id, decision: ETATS.NON_REQUIS, motif, proposition: classement?.etat === ETATS.A_CONFIRMER ? classement.motif : null } };
  }
  return { ok: false, raison: `Action inconnue « ${action} ».` };
}

/**
 * Prépare une règle saisie dans la page avant enregistrement.
 * @returns {{ ok: true, regle } | { ok: false, raison }}
 */
export function regleAEnregistrer(saisie) {
  const critere = String(saisie?.critere || "");
  const valeur = String(saisie?.valeur ?? "").trim();
  const motif = String(saisie?.motif ?? "").trim();
  const application = saisie?.application === "automatique" ? "automatique" : "proposition";
  if (!CRITERES.includes(critere)) return { ok: false, raison: "Choisissez un critère." };
  if (!valeur) return { ok: false, raison: "Indiquez la valeur recherchée." };
  if (valeur.length > 200) return { ok: false, raison: "Valeur trop longue (200 caractères au plus)." };
  if (motif.length < 3) return { ok: false, raison: "Indiquez le motif affiché (3 caractères au moins)." };
  if (motif.length > 200) return { ok: false, raison: "Motif trop long (200 caractères au plus)." };
  if (critere === "expression") {
    try { new RegExp(valeur, "i"); } catch (e) { return { ok: false, raison: `Expression illisible : ${e.message}` }; }
  }
  if (critere === "texte" && !normaliserTexte(valeur)) return { ok: false, raison: "La valeur doit contenir au moins une lettre ou un chiffre." };
  return { ok: true, regle: { critere, valeur, motif, application, seulement_type_operation: null, actif: true, ordre: 100 } };
}
