// src/Renovation/banquePropositions.mjs — propositions AUTOMATIQUES de liaison
// d'un débit bancaire à ses pièces (factures, tickets) — projet « Banque
// connectée et toutes les factures », tâche 9.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. La
// page fournit les débits, les pièces (piecesDepuisDonnees de banqueLiaison.mjs),
// les liens existants, les fournisseurs (nom + autres noms regles_numero.alias)
// et les propositions déjà ignorées. Façade navigateur : banquePropositions.js.
// Vérifié par scripts/verif-banque-propositions.mjs (données fictives).
//
// PROPOSER, JAMAIS IMPOSER : ce module ne lie rien. Il rend, pour chaque débit,
// la ou les pièces les plus probables ; l'administrateur confirme (« Lier » :
// lien créé par le circuit de la tâche 8, mêmes contrôles — controlerLien) ou
// ignore (la proposition ne revient plus pour ce débit). Quand plusieurs
// propositions sont au même niveau, elles sont TOUTES rendues (« 2 pièces
// possibles ») : le module n'en choisit jamais une.
//
// Indices (un débit = montant restant à justifier, date de passage en banque,
// contrepartie / libellé / référence) :
//   montant     : reste à payer de la pièce (TTC − déjà lié) = reste du débit,
//                 au centime ; ou somme exacte de 2 à 3 pièces du même
//                 fournisseur (virement groupé) ;
//   fournisseur : nom du fournisseur ou l'un de ses autres noms
//                 (fournisseurs.regles_numero.alias, via nomsFournisseur de
//                 src/fournisseursNoms.mjs) retrouvé dans le libellé ;
//   n°          : n° de la pièce retrouvé dans la référence / le libellé ;
//   date        : débit entre 5 jours AVANT et 60 jours APRÈS la date de la
//                 pièce, ou à 10 jours ou moins de son échéance. Pièce sans
//                 TTC (en pratique : ticket payé sur place) : fenêtre serrée,
//                 de la veille à 5 jours après la date de la pièce (mesure du
//                 02/12/2026 : avec la fenêtre large, un même débit carte
//                 désignait en moyenne plusieurs tickets du même magasin) ;
//   échéance    : débit à 3 jours ou moins de l'échéance de la pièce (effet
//                 domicilié / LCR : prélevé à l'échéance, libellé sans nom
//                 de fournisseur).
//
// Niveaux de confiance :
//   sûr      : montant + fournisseur + n° ;
//   probable : montant + n°, ou montant + fournisseur + date, ou montant +
//              échéance ; somme exacte de
//              pièces du même fournisseur reconnu, dans la fenêtre de date ;
//              TTC inconnu : n° + fournisseur ;
//   possible : montant + date seulement ; TTC inconnu : n° seul, ou
//              fournisseur + date.
// Une pièce déjà entièrement payée n'est jamais proposée. Une pièce sans TTC
// n'est proposée que si son n°, ou son fournisseur et sa date, la désignent ;
// elle porte la mention « TTC inconnu » (jamais comptée à 0).

import {
  resumePiece, controlerLien, montantPropose, correspondanceFournisseur, normaliser, clePieceDuLien,
  jourMouvement, montantMouvementCts, centimes, eurosCts, jourLisible, ETATS_PIECE, TYPES_PIECE,
  piecesDepuisDonnees, indexerLiens,
} from "./banqueLiaison.mjs";
import { nomsFournisseur } from "../fournisseursNoms.mjs";
import { classerMouvements, lireDebutSuivi, dateSuiviLisible, ETATS } from "./classementMouvements.mjs";
import { comptesEtMouvementsAffiches } from "./banquePage.mjs";

export const NIVEAUX = Object.freeze({ SUR: "sur", PROBABLE: "probable", POSSIBLE: "possible" });
export const LIBELLES_NIVEAUX = Object.freeze({ sur: "sûr", probable: "probable", possible: "possible" });
const RANG = { sur: 3, probable: 2, possible: 1 };

/** Fenêtre de date : débit entre AVANT jours avant et APRES jours après la date de la pièce. */
export const FENETRE_JOURS = Object.freeze({ AVANT: 5, APRES: 60, ECHEANCE: 10 });
/** Débit « à l'échéance » : 3 jours au plus d'écart avec la date d'échéance. */
export const ECHEANCE_EXACTE_JOURS = 3;
/** Fenêtre serrée, pièce sans TTC (ticket payé sur place). */
export const FENETRE_TTC_INCONNU = Object.freeze({ AVANT: 1, APRES: 5 });
/** Virement groupé : 2 à 3 pièces du même fournisseur. */
export const GROUPE_MAX = 3;
const GROUPE_CANDIDATES_MAX = 25;

const JOUR_MS = 86_400_000;
const serre = (s) => normaliser(s).replace(/ /g, "");

/** Jours signés de `a` à `b` (b − a), dates AAAA-MM-JJ ; null si illisible. */
function joursEntre(a, b) {
  const ta = Date.parse(`${a}T00:00:00Z`), tb = Date.parse(`${b}T00:00:00Z`);
  return Number.isFinite(ta) && Number.isFinite(tb) ? Math.round((tb - ta) / JOUR_MS) : null;
}

/** Date du débit compatible avec la date ou l'échéance de la pièce (fenêtre serrée si son TTC est inconnu). */
export function dateCompatible(jourDebit, piece) {
  if (!jourDebit || !piece) return false;
  const f = piece.ttcCts == null ? FENETRE_TTC_INCONNU : FENETRE_JOURS;
  const d = piece.date ? joursEntre(piece.date, jourDebit) : null;
  if (d != null && d >= -f.AVANT && d <= f.APRES) return true;
  const e = piece.echeance ? joursEntre(piece.echeance, jourDebit) : null;
  return e != null && Math.abs(e) <= FENETRE_JOURS.ECHEANCE;
}

/** Débit passé à l'échéance de la pièce (± ECHEANCE_EXACTE_JOURS). */
export function aEcheance(jourDebit, piece) {
  const e = jourDebit && piece?.echeance ? joursEntre(piece.echeance, jourDebit) : null;
  return e != null && Math.abs(e) <= ECHEANCE_EXACTE_JOURS;
}

const texteDebit = (m) => [m?.reference, m?.libelle, m?.contrepartie].filter(Boolean).join(" ");

/**
 * N° de la pièce retrouvé dans la référence / le libellé / la contrepartie du
 * débit. N° de 4 caractères au moins avec un chiffre (évite « 1 », « A »…).
 */
export function numeroReconnu(numero, m) {
  const n = serre(numero);
  if (n.length < 4 || !/\d/.test(n)) return false;
  const botte = serre(texteDebit(m));
  if (botte.includes(n)) return true;
  // Même n° sans ses lettres ni ses zéros de tête (« FAC-000123456 » ↔
  // « 123456 ») : suite de chiffres identique, 5 chiffres au moins.
  const sansZeros = (x) => x.replace(/^0+/, "");
  const chiffres = sansZeros(n.replace(/\D/g, ""));
  if (chiffres.length < 5) return false;
  return (normaliser(texteDebit(m)).match(/\d+/g) || []).some((run) => sansZeros(run) === chiffres);
}

/**
 * Fournisseur de la pièce reconnu dans le débit : nom de la pièce, nom du
 * fournisseur de la fiche, ou l'un de ses autres noms (regles_numero.alias).
 */
export function fournisseurReconnu(piece, m, fournisseursParId = new Map()) {
  const fiche = piece?.fournisseurId ? fournisseursParId.get(piece.fournisseurId) : null;
  const noms = [...new Set([piece?.fournisseur, ...(fiche ? nomsFournisseur(fiche) : [])].filter((n) => typeof n === "string" && n.trim()))];
  const botte = serre(texteDebit(m));
  return noms.some((nom) => {
    const s = serre(nom);
    if (s.length >= 5 && botte.includes(s)) return true;
    return correspondanceFournisseur(nom, m) >= 0.66;
  });
}

/** Clé « débit|pièce » d'un refus (ligne de banque_propositions_ignorees). */
export const cleRefus = (qontoId, clePiece) => `${qontoId}|${clePiece}`;

/** Refus indexés : Set de « identifiant Qonto|facture:<id> » / « …|commande:<id> ». */
export function indexerRefus(lignes) {
  const s = new Set();
  for (const r of Array.isArray(lignes) ? lignes : []) {
    const p = clePieceDuLien(r);
    if (r?.qonto_transaction_id && p) s.add(cleRefus(r.qonto_transaction_id, p));
  }
  return s;
}

const sommeLiens = (liens) => (liens || []).reduce((s, l) => s + (centimes(l?.montant_affecte) || 0), 0);

function niveauSeul({ ttcConnu, montant, fournisseur, numero, date, echeance }) {
  if (ttcConnu) {
    if (!montant) return null;
    if (fournisseur && numero) return NIVEAUX.SUR;
    if (numero || (fournisseur && date) || echeance) return NIVEAUX.PROBABLE;
    if (date) return NIVEAUX.POSSIBLE;
    return null;
  }
  if (numero && fournisseur) return NIVEAUX.PROBABLE;
  if (numero || (fournisseur && date)) return NIVEAUX.POSSIBLE;
  return null;
}

function texteSignaux(sig, groupe) {
  const t = [];
  if (groupe) t.push(`somme exacte de ${groupe} pièces`);
  else if (sig.montant) t.push("montant");
  if (sig.fournisseur) t.push("fournisseur");
  if (sig.numero) t.push(groupe ? "n° de chaque pièce" : "n°");
  if (sig.echeance) t.push("échéance");
  else if (sig.date) t.push("date");
  return t.join(" + ");
}

const nomAffiche = (p) => p.fournisseur || "Fournisseur ?";

function construireProposition(m, pieces, niveau, signaux, montantCts, ttcInconnu) {
  const groupe = pieces.length > 1 ? pieces.length : 0;
  const numeros = pieces.map((p) => p.numero).filter(Boolean);
  const confiance = `${LIBELLES_NIVEAUX[niveau]} : ${texteSignaux(signaux, groupe)}${ttcInconnu ? " — TTC inconnu" : ""}`;
  const montantTxt = ttcInconnu ? "TTC inconnu" : eurosCts(montantCts);
  const desig = `${nomAffiche(pieces[0])}${numeros.length ? ` n° ${numeros.join(" + ")}` : ""}${groupe ? "" : ` du ${jourLisible(pieces[0].date)}`}`;
  return {
    cle: `${m.qonto_transaction_id}|${pieces.map((p) => p.cle).sort().join("+")}`,
    qontoId: m.qonto_transaction_id,
    niveau, pieces, signaux, montantCts: ttcInconnu ? null : montantCts, ttcInconnu, groupe,
    confiance,
    texte: `Proposition : ${desig} — ${montantTxt} (${LIBELLES_NIVEAUX[niveau]})`,
    autresDebits: 0,
  };
}

/**
 * Évaluation d'UN couple débit ↔ pièce : LA règle de score, partagée par les
 * deux sens (proposerPourDebit : un débit → ses pièces ; proposerPourPiece :
 * une pièce → ses débits). null = pièce déjà payée (jamais proposée).
 * @returns {{ ttcConnu, resteP, sig: { montant, fournisseur, numero, date, echeance }, niveau|null } | null}
 */
function evaluerCouple(m, p, resteM, jourM, liensParPiece, fournisseursParId) {
  const r = resumePiece(p, liensParPiece.get(p.cle) || []);
  if (r.etat === ETATS_PIECE.PAYEE) return null;
  const ttcConnu = p.ttcCts != null;
  const resteP = ttcConnu ? r.resteCts : null;
  if (ttcConnu && !(resteP > 0)) return null;
  const sig = {
    montant: ttcConnu && resteP === resteM,
    fournisseur: fournisseurReconnu(p, m, fournisseursParId),
    numero: numeroReconnu(p.numero, m),
    date: dateCompatible(jourM, p),
    echeance: aEcheance(jourM, p),
  };
  return { ttcConnu, resteP, sig, niveau: niveauSeul({ ttcConnu, ...sig }) };
}

/**
 * Propositions pour UN débit.
 * @param m         débit (transactions_bancaires)
 * @param ctx       { pieces, liensParMouvement (Map), liensParPiece (Map),
 *                    fournisseursParId (Map), refus (Set de cleRefus) }
 * @returns null (aucune proposition) ou
 *   { mouvementId, niveau, unique: boolean, propositions: [proposition], resteCts }
 *   `propositions` = toutes celles du meilleur niveau (jamais une seule choisie
 *   parmi plusieurs aussi probables).
 */
export function proposerPourDebit(m, { pieces = [], liensParMouvement = new Map(), liensParPiece = new Map(), fournisseursParId = new Map(), refus = new Set() } = {}) {
  if (!m?.qonto_transaction_id || m.sens !== "debit") return null;
  const liensM = liensParMouvement.get(m.qonto_transaction_id) || [];
  const resteM = montantMouvementCts(m) - sommeLiens(liensM);
  if (resteM <= 0) return null;
  const jourM = jourMouvement(m);
  const surCeDebit = new Set(liensM.map(clePieceDuLien));
  const candidats = [];
  const pourGroupes = new Map(); // fournisseur → pièces à TTC connu, reconnues et datées

  for (const p of Array.isArray(pieces) ? pieces : []) {
    if (surCeDebit.has(p.cle) || refus.has(cleRefus(m.qonto_transaction_id, p.cle))) continue;
    const ev = evaluerCouple(m, p, resteM, jourM, liensParPiece, fournisseursParId);
    if (!ev) continue;
    const { ttcConnu, resteP, sig, niveau } = ev;
    if (niveau) candidats.push(construireProposition(m, [p], niveau, sig, ttcConnu ? resteP : null, !ttcConnu));
    if (ttcConnu && resteP < resteM && sig.fournisseur && sig.date) {
      const k = p.fournisseurId || normaliser(p.fournisseur);
      if (k) { if (!pourGroupes.has(k)) pourGroupes.set(k, []); pourGroupes.get(k).push({ p, resteP, numero: sig.numero }); }
    }
  }

  // Virement groupé : 2 à 3 pièces du même fournisseur dont la somme = reste du débit.
  for (const liste of pourGroupes.values()) {
    if (liste.length < 2) continue;
    const l = liste
      .sort((a, b) => Math.abs(joursEntre(a.p.date || jourM, jourM) || 0) - Math.abs(joursEntre(b.p.date || jourM, jourM) || 0))
      .slice(0, GROUPE_CANDIDATES_MAX);
    const ajouter = (combo) => {
      const tousN = combo.every((c) => c.numero);
      const sig = { montant: true, fournisseur: true, numero: tousN, date: true };
      candidats.push(construireProposition(m, combo.map((c) => c.p), tousN ? NIVEAUX.SUR : NIVEAUX.PROBABLE, sig, resteM, false));
    };
    for (let i = 0; i < l.length; i++) {
      for (let j = i + 1; j < l.length; j++) {
        const s2 = l[i].resteP + l[j].resteP;
        if (s2 === resteM) ajouter([l[i], l[j]]);
        if (s2 >= resteM) continue; // une 3e pièce (> 0) dépasserait
        for (let k = j + 1; k < l.length; k++) if (s2 + l[k].resteP === resteM) ajouter([l[i], l[j], l[k]]);
      }
    }
  }

  if (!candidats.length) return null;
  const meilleur = Math.max(...candidats.map((c) => RANG[c.niveau]));
  const retenues = candidats.filter((c) => RANG[c.niveau] === meilleur)
    .sort((a, b) => a.groupe - b.groupe || String(b.pieces[0].date || "").localeCompare(String(a.pieces[0].date || "")) || a.cle.localeCompare(b.cle));
  return { mouvementId: m.id, niveau: retenues[0].niveau, unique: retenues.length === 1, propositions: retenues, resteCts: resteM };
}

/**
 * Propositions pour une liste de débits (ceux « à justifier » ou
 * « partiellement justifiés », choisis par la page).
 * Une même pièce proposée pour plusieurs débits est signalée sur chacun
 * (`autresDebits`) : c'est à l'humain de trancher.
 * @returns {{ parId: Map<id, résultat>, compteurs: { total, sur, probable, possible, plusieurs } }}
 */
export function proposerLiaisons(debits, ctx = {}) {
  const parId = new Map();
  for (const m of Array.isArray(debits) ? debits : []) {
    const r = proposerPourDebit(m, ctx);
    if (r) parId.set(m.id, r);
  }
  const usage = new Map();
  for (const r of parId.values()) for (const p of r.propositions) for (const pc of p.pieces) usage.set(pc.cle, (usage.get(pc.cle) || 0) + 1);
  for (const r of parId.values()) {
    for (const p of r.propositions) p.autresDebits = Math.max(0, ...p.pieces.map((pc) => (usage.get(pc.cle) || 1) - 1));
  }
  const compteurs = { total: parId.size, sur: 0, probable: 0, possible: 0, plusieurs: 0 };
  for (const r of parId.values()) { compteurs[r.niveau]++; if (!r.unique) compteurs.plusieurs++; }
  return { parId, compteurs };
}

/** Texte de l'en-tête d'un résultat : la proposition, ou « 2 pièces possibles ». */
export function texteResultat(r) {
  if (!r) return "";
  if (r.unique) return r.propositions[0].texte;
  const n = r.propositions.length;
  const quoi = r.propositions.every((p) => p.pieces.length === 1) ? "pièces possibles" : "propositions possibles";
  return `${n} ${quoi} (${LIBELLES_NIVEAUX[r.niveau]}) : à vous de choisir`;
}

/**
 * Lignes à insérer dans banque_liens_justificatifs pour CONFIRMER une
 * proposition : chaque pièce passe par controlerLien (mêmes contrôles que la
 * liaison manuelle). Montant de chaque lien : montantPropose (reste du débit,
 * plafonné au reste de la pièce ; TTC inconnu → reste du débit).
 * @returns {{ ok: true, lignes } | { ok: false, raison }}
 */
export function lignesPourProposition(prop, m, liensMouvement = [], liensParPiece = new Map()) {
  if (!prop?.pieces?.length) return { ok: false, raison: "Proposition vide." };
  const lignes = [];
  let liensM = [...(liensMouvement || [])];
  for (const piece of prop.pieces) {
    const liensP = liensParPiece.get(piece.cle) || [];
    const cts = montantPropose(m, piece, liensM, liensP);
    const c = controlerLien({ mouvement: m, piece, montant: cts / 100, liensMouvement: liensM, liensPiece: liensP });
    if (!c.ok) return { ok: false, raison: c.raison };
    lignes.push(c.ligne);
    liensM = [...liensM, { ...c.ligne }];
  }
  return { ok: true, lignes };
}

/** Lignes à insérer dans banque_propositions_ignorees pour IGNORER une proposition (une par pièce). */
export function refusPourProposition(prop) {
  if (!prop?.qontoId || !prop?.pieces?.length) return [];
  return prop.pieces.map((p) => ({
    qonto_transaction_id: prop.qontoId,
    facture_id: p.type === TYPES_PIECE.FACTURE ? p.id : null,
    commande_id: p.type === TYPES_PIECE.COMMANDE ? p.id : null,
  }));
}

// ── Sens inverse : une pièce → ses débits (Scanner un document, 05/12/2026) ──
//
// Demande de François du 05/12/2026 : après avoir enregistré une facture ou un
// ticket dans « Scanner un document », proposer de le lier au paiement
// bancaire correspondant. MÊMES RÈGLES que la page Banque : chaque couple
// débit ↔ pièce est noté par evaluerCouple (ci-dessus), les débits candidats
// sont ceux que la page Banque propose (debitsProposables), les refus sont
// ceux de banque_propositions_ignorees, et « Lier » prépare ses lignes par
// lignesPourProposition (controlerLien de la tâche 8). Rien n'est lié sans clic.

/** Débits à qui la page Banque propose des pièces : « à justifier » ou « partiellement justifiés ». */
export const ETATS_PROPOSABLES = Object.freeze(new Set([ETATS.A_JUSTIFIER, ETATS.PARTIEL]));

/** Débits candidats (mêmes que l'onglet « Avec proposition » de la page Banque). */
export function debitsProposables(mouvements, parId) {
  return (Array.isArray(mouvements) ? mouvements : []).filter((m) => m?.sens === "debit" && ETATS_PROPOSABLES.has(parId?.get?.(m.id)?.etat));
}

/**
 * Débits candidats pour UNE pièce, tous niveaux, du plus sûr au moins sûr
 * (puis date la plus proche de la pièce). Mêmes exclusions que
 * proposerPourDebit : débit sans identifiant Qonto ou déjà couvert, pièce déjà
 * liée à ce débit, proposition ignorée pour ce débit, pièce déjà payée.
 * Les virements groupés (plusieurs pièces pour un débit) ne sont pas cherchés
 * ici : ils restent proposés sur la page Banque.
 * @param ctx { liensParMouvement (Map), liensParPiece (Map), fournisseursParId (Map), refus (Set de cleRefus) }
 * @returns [{ mouvement, niveau, signaux, resteMouvementCts, proposition }]
 */
export function proposerPourPiece(piece, debits, { liensParMouvement = new Map(), liensParPiece = new Map(), fournisseursParId = new Map(), refus = new Set() } = {}) {
  if (!piece?.cle) return [];
  const out = [];
  for (const m of Array.isArray(debits) ? debits : []) {
    if (!m?.qonto_transaction_id || m.sens !== "debit") continue;
    const liensM = liensParMouvement.get(m.qonto_transaction_id) || [];
    const resteM = montantMouvementCts(m) - sommeLiens(liensM);
    if (resteM <= 0) continue;
    if (liensM.some((l) => clePieceDuLien(l) === piece.cle) || refus.has(cleRefus(m.qonto_transaction_id, piece.cle))) continue;
    const jourM = jourMouvement(m);
    const ev = evaluerCouple(m, piece, resteM, jourM, liensParPiece, fournisseursParId);
    if (!ev?.niveau) continue;
    out.push({
      mouvement: m, niveau: ev.niveau, signaux: ev.sig, resteMouvementCts: resteM, jour: jourM,
      proposition: construireProposition(m, [piece], ev.niveau, ev.sig, ev.ttcConnu ? ev.resteP : null, !ev.ttcConnu),
    });
  }
  const ecart = (c) => { const j = piece.date && c.jour ? joursEntre(piece.date, c.jour) : null; return j == null ? 9999 : Math.abs(j); };
  return out.sort((a, b) => RANG[b.niveau] - RANG[a.niveau] || ecart(a) - ecart(b) || String(a.mouvement.id).localeCompare(String(b.mouvement.id)));
}

/**
 * Candidat montré dans la petite fenêtre de Scanner un document : montant égal
 * au centime ET date proche (fenêtre de date ou échéance de dateCompatible),
 * quel que soit le niveau. Demande de François du 05/12/2026 : montant + date
 * suffisent pour la fenêtre, même quand le fournisseur n'est pas retrouvé dans
 * le libellé bancaire (niveau « possible »). Le niveau lui-même (evaluerCouple)
 * et ce que montre la page Banque ne changent pas : seule cette sélection
 * s'élargit. Les autres « possibles » (sans montant exact ou sans date proche)
 * restent exclus.
 */
export const pourFenetreScan = (c) => !!c?.niveau && !!c.signaux?.montant && !!(c.signaux.date || c.signaux.echeance);

/** Libellé honnête du niveau dans la fenêtre du scan. */
export const LIBELLES_FENETRE_SCAN = Object.freeze({
  sur: "Correspondance sûre",
  probable: "Correspondance probable",
  possible: "Même montant et date proche — fournisseur non retrouvé dans le libellé bancaire : vérifiez",
});
export const libelleFenetreScan = (c) => LIBELLES_FENETRE_SCAN[c?.niveau] || "";

/** États du résultat de la recherche après un scan. */
export const RECHERCHE_SCAN = Object.freeze({ IMPOSSIBLE: "impossible", SANS_TTC: "sans_ttc", AUCUN: "aucun", TROUVE: "trouve" });

/**
 * Recherche complète après l'enregistrement d'une pièce dans Scanner un
 * document. Données lues par chargerDonneesPaiementScan
 * (banquePropositionsDonnees.js) : mêmes lectures que la page Banque.
 * Une lecture ratée ou une date de début du suivi illisible rend
 * IMPOSSIBLE (avec la raison) — jamais « aucun paiement trouvé ».
 * @param ligne  { type: "facture" | "commande", row } (ligne relue en base)
 * @param d      { erreur, comptes, mouvements, regles, decisions, debutSuivi (valeur brute), liens, refus, fournisseurs }
 * @returns {{ etat, raison?, piece?, candidats: [] }}
 */
export function paiementsPourPieceScannee(ligne, d = {}) {
  const vide = (etat, raison) => ({ etat, raison: raison || null, piece: null, candidats: [] });
  if (d?.erreur) return vide(RECHERCHE_SCAN.IMPOSSIBLE, d.erreur);
  const [piece] = piecesDepuisDonnees(ligne?.type === TYPES_PIECE.COMMANDE ? { commandes: [ligne?.row] } : { factures: [ligne?.row] });
  if (!piece) return vide(RECHERCHE_SCAN.IMPOSSIBLE, "pièce introuvable après l'enregistrement");
  if (piece.ttcCts == null) return { ...vide(RECHERCHE_SCAN.SANS_TTC, "montant TTC non renseigné"), piece };
  const suivi = lireDebutSuivi(d.debutSuivi);
  if (!suivi.date) return { ...vide(RECHERCHE_SCAN.IMPOSSIBLE, suivi.erreur), piece };
  const affiches = comptesEtMouvementsAffiches(d.comptes, d.mouvements);
  const { parId } = classerMouvements({
    mouvements: d.mouvements || [], comptes: d.comptes || [], regles: d.regles || [], decisions: d.decisions || [],
    debutSuivi: suivi.date, liens: d.liens || [],
  });
  const idx = indexerLiens(d.liens || []);
  const candidats = proposerPourPiece(piece, debitsProposables(affiches.mouvements, parId), {
    liensParMouvement: idx.parMouvement, liensParPiece: idx.parPiece,
    fournisseursParId: new Map((d.fournisseurs || []).map((f) => [f.id, f])),
    refus: indexerRefus(d.refus || []),
  }).filter(pourFenetreScan);
  return { etat: candidats.length ? RECHERCHE_SCAN.TROUVE : RECHERCHE_SCAN.AUCUN, raison: null, piece, candidats, debutSuivi: dateSuiviLisible(suivi.date) };
}

/**
 * Message après « Lier » : « Lié au paiement du 03/12 — le mouvement est
 * justifié » (ou « partiellement justifié » s'il reste un montant à justifier).
 */
export function messageLienScan(m, liensMouvementAvant, lignes) {
  const reste = montantMouvementCts(m) - sommeLiens(liensMouvementAvant) - sommeLiens(lignes);
  const jour = jourMouvement(m);
  const j = jour ? jourLisible(jour).slice(0, 5) : "(date inconnue)";
  return `Lié au paiement du ${j} — le mouvement est ${reste === 0 ? "justifié" : "partiellement justifié"}`;
}
