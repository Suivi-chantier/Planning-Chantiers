// src/Renovation/banqueLiaison.mjs — liaison PURE d'un mouvement bancaire à
// ses pièces (factures et tickets de caisse) — projet « Banque connectée et
// toutes les factures », tâche 8 (liaison manuelle).
//
// Aucun accès Supabase, aucune horloge, aucun effet de bord : la page fournit
// les mouvements, les pièces et les liens (table banque_liens_justificatifs) ;
// ce module calcule les sommes, les états, contrôle un lien avant écriture et
// trie les pièces du panneau de recherche. Façade navigateur : banqueLiaison.js.
// Vérifié par scripts/verif-banque-liaison.mjs (données fictives).
//
// Pièces possibles :
//   - `factures` : facture de chantier, facture de frais généraux, ticket de
//     frais généraux (type_document « ticket ») — jamais un avoir ;
//   - `commandes` de type « ticket » (ticket de chantier, saisi par
//     « Saisie commande » ou l'onglet Tickets de caisse), non remplacé.
//
// Montant de référence d'une pièce : son TTC (ce que la banque débite). Une
// pièce sans TTC n'est JAMAIS comptée à 0 : elle est « TTC inconnu », le
// montant affecté est saisi par l'utilisateur et son solde n'est pas calculé.
//
// Un lien porte le montant affecté (en euros, 2 décimales). Cas couverts :
//   - plusieurs pièces payées par un seul mouvement (plusieurs liens) ;
//   - une pièce payée en plusieurs fois (liens depuis plusieurs mouvements) ;
//   - écart (escompte, frais) : le reste est ACCEPTÉ explicitement, avec un
//     motif, sur le lien qui le laisse ; sinon il reste affiché.
//
// États d'un mouvement lié :
//   justifie : somme liée = montant du mouvement au centime, ou écart accepté
//              avec motif ;
//   partiel  : somme liée inférieure (reste affiché), ou supérieure
//              (dépassement affiché : jamais présenté comme justifié).
//
// La liaison ne modifie AUCUNE pièce ni AUCUN mouvement : aucun chiffre
// financier existant (coûts chantier, encours fournisseurs, États financiers)
// ne la lit.

import { documentDePiece } from "./documentPiece.mjs";

export const TYPES_PIECE = Object.freeze({ FACTURE: "facture", COMMANDE: "commande" });

export const SORTES_PIECE = Object.freeze({
  FACTURE_CHANTIER: "facture_chantier",
  FACTURE_FG: "facture_fg",
  TICKET_FG: "ticket_fg",
  TICKET_CHANTIER: "ticket_chantier",
});

export const LIBELLES_SORTES = Object.freeze({
  facture_chantier: "Facture de chantier",
  facture_fg: "Facture de frais généraux",
  ticket_fg: "Ticket (frais généraux)",
  ticket_chantier: "Ticket de chantier",
});

export const ETATS_LIAISON = Object.freeze({ JUSTIFIE: "justifie", PARTIEL: "partiel" });

export const ETATS_PIECE = Object.freeze({
  NON_LIEE: "non_liee",
  PAYEE: "payee",
  PARTIELLE: "partielle",
  TTC_INCONNU: "ttc_inconnu",
});

/** Longueurs du motif d'un écart accepté (mêmes bornes que la contrainte SQL). */
export const MOTIF_ECART_MIN = 3;
export const MOTIF_ECART_MAX = 300;

/** Nombre de pièces proposées par défaut dans le panneau de recherche. */
export const NB_RESULTATS = 30;

const JOUR_MS = 86_400_000;
const FORMAT_JOUR_PARIS = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

/** Montant (nombre ou texte « 1 234,56 ») → centimes entiers, ou null si illisible / vide. */
export function centimes(v) {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[\s €]/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** « 1 234,56 € » à partir de centimes. */
export function eurosCts(cts) {
  const n = (Number(cts) || 0) / 100;
  return `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

const dateIso = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v || "")) ? String(v).slice(0, 10) : null);

/** « 03/12/2026 » à partir de « 2026-12-03 », ou « date inconnue ». */
export function jourLisible(jour) {
  const j = dateIso(jour);
  return j ? `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}` : "date inconnue";
}

/** Jour (AAAA-MM-JJ, heure de Paris) d'un mouvement : passage en banque, sinon émission. */
export function jourMouvement(m) {
  const t = Date.parse(String(m?.settled_at || m?.emitted_at || ""));
  return Number.isFinite(t) ? FORMAT_JOUR_PARIS.format(new Date(t)) : null;
}

/** Montant d'un mouvement en centimes, valeur absolue (un débit est négatif en base). */
export function montantMouvementCts(m) {
  const c = centimes(m?.montant);
  return c == null ? 0 : Math.abs(c);
}

const ecartJours = (a, b) => {
  const ta = Date.parse(`${a}T00:00:00Z`), tb = Date.parse(`${b}T00:00:00Z`);
  return Number.isFinite(ta) && Number.isFinite(tb) ? Math.round(Math.abs(ta - tb) / JOUR_MS) : null;
};

/** Clé unique d'une pièce : « facture:<id> » ou « commande:<id> ». */
export const clePiece = (type, id) => `${type}:${id}`;

/** Clé de la pièce d'un lien (ligne de banque_liens_justificatifs). */
export function clePieceDuLien(l) {
  if (l?.facture_id) return clePiece(TYPES_PIECE.FACTURE, l.facture_id);
  if (l?.commande_id) return clePiece(TYPES_PIECE.COMMANDE, l.commande_id);
  return null;
}

/**
 * Pièces liables, à partir des lignes lues.
 * @param {{ factures: Array, commandes: Array }} p
 *   factures  : { id, nature, type_document, fournisseur_id, fournisseur_nom, numero, date_facture, date_echeance, montant_ht, montant_ttc, categorie_fg, fichiers, photo_url }
 *   commandes : { id, doc_type, remplace_par_id, fournisseur_id, fournisseur_nom, doc_numero, date_doc, montant_ht, montant_ttc, photo_url }
 * @returns [{ cle, type, id, sorte, fournisseur, fournisseurId, numero, date, echeance, ttcCts|null, htCts|null, categorie, document }]
 *   (fournisseurId et echeance : propositions automatiques, tâche 9 ;
 *   document : PDF / photo à ouvrir, même règle que Scanner un document — documentPiece.mjs)
 */
export function piecesDepuisDonnees({ factures = [], commandes = [] } = {}) {
  const out = [];
  for (const f of Array.isArray(factures) ? factures : []) {
    if (!f?.id || f.type_document === "avoir") continue;
    const ttc = centimes(f.montant_ttc);
    if (ttc != null && ttc < 0) continue; // montant négatif : un avoir, jamais un paiement
    const fg = f.nature === "frais_generaux";
    out.push({
      cle: clePiece(TYPES_PIECE.FACTURE, f.id), type: TYPES_PIECE.FACTURE, id: f.id,
      sorte: f.type_document === "ticket" ? SORTES_PIECE.TICKET_FG : fg ? SORTES_PIECE.FACTURE_FG : SORTES_PIECE.FACTURE_CHANTIER,
      fournisseur: f.fournisseur_nom || "", fournisseurId: f.fournisseur_id || null, numero: f.numero || "",
      date: dateIso(f.date_facture), echeance: dateIso(f.date_echeance),
      ttcCts: ttc != null && ttc > 0 ? ttc : null, htCts: centimes(f.montant_ht), categorie: f.categorie_fg || null,
      document: documentDePiece(f),
    });
  }
  for (const c of Array.isArray(commandes) ? commandes : []) {
    if (!c?.id || c.doc_type !== "ticket" || c.remplace_par_id) continue;
    const ttc = centimes(c.montant_ttc);
    out.push({
      cle: clePiece(TYPES_PIECE.COMMANDE, c.id), type: TYPES_PIECE.COMMANDE, id: c.id,
      sorte: SORTES_PIECE.TICKET_CHANTIER,
      fournisseur: c.fournisseur_nom || "", fournisseurId: c.fournisseur_id || null, numero: c.doc_numero || "",
      date: dateIso(c.date_doc), echeance: null,
      ttcCts: ttc != null && ttc > 0 ? ttc : null, htCts: centimes(c.montant_ht), categorie: null,
      document: documentDePiece(c),
    });
  }
  return out;
}

/** Liens indexés par mouvement (identifiant Qonto) et par pièce. */
export function indexerLiens(liens) {
  const parMouvement = new Map(), parPiece = new Map();
  for (const l of Array.isArray(liens) ? liens : []) {
    const k = l?.qonto_transaction_id;
    const p = clePieceDuLien(l);
    if (!k || !p) continue;
    if (!parMouvement.has(k)) parMouvement.set(k, []);
    parMouvement.get(k).push(l);
    if (!parPiece.has(p)) parPiece.set(p, []);
    parPiece.get(p).push(l);
  }
  return { parMouvement, parPiece };
}

const sommeCts = (liens) => (liens || []).reduce((s, l) => s + (centimes(l?.montant_affecte) || 0), 0);
const ecartDe = (liens) => (liens || []).find((l) => l?.ecart_accepte) || null;

/**
 * Résumé de la liaison d'un mouvement (null s'il n'a aucun lien).
 * @returns {{ etat, montantCts, lieCts, resteCts, depasseCts, ecartAccepte, motifEcart, nbPieces, texte }}
 */
export function resumeMouvement(m, liensDuMouvement) {
  const liens = Array.isArray(liensDuMouvement) ? liensDuMouvement.filter((l) => clePieceDuLien(l)) : [];
  if (!liens.length) return null;
  const montantCts = montantMouvementCts(m);
  const lieCts = sommeCts(liens);
  const reste = montantCts - lieCts;
  const e = ecartDe(liens);
  const nbPieces = new Set(liens.map(clePieceDuLien)).size;
  const base = { montantCts, lieCts, resteCts: Math.max(0, reste), depasseCts: Math.max(0, -reste), nbPieces, ecartAccepte: false, motifEcart: null };
  const pieces = `${nbPieces} pièce${nbPieces > 1 ? "s" : ""}`;
  if (reste === 0) {
    return { ...base, etat: ETATS_LIAISON.JUSTIFIE, texte: `Justifié par ${pieces} (${eurosCts(lieCts)})` };
  }
  if (reste < 0) {
    // Plus lié que débité : incohérent, jamais présenté comme justifié.
    return { ...base, etat: ETATS_LIAISON.PARTIEL, texte: `Pièces liées supérieures au débit de ${eurosCts(-reste)} : à corriger` };
  }
  if (e) {
    return {
      ...base, etat: ETATS_LIAISON.JUSTIFIE, ecartAccepte: true, motifEcart: String(e.motif_ecart || ""),
      texte: `Justifié par ${pieces} — écart de ${eurosCts(reste)} accepté : ${e.motif_ecart || "motif non précisé"}`,
    };
  }
  return { ...base, etat: ETATS_LIAISON.PARTIEL, texte: `${eurosCts(lieCts)} justifiés par ${pieces}, reste ${eurosCts(reste)} à justifier` };
}

/**
 * Résumé des paiements d'une pièce.
 * @returns {{ etat, payeCts, resteCts|null, ecartAccepte, motifEcart, nbPaiements, texte }}
 *   resteCts null quand le TTC est inconnu (jamais calculé sur 0).
 */
export function resumePiece(piece, liensDeLaPiece) {
  const liens = Array.isArray(liensDeLaPiece) ? liensDeLaPiece : [];
  const payeCts = sommeCts(liens);
  const nb = liens.length;
  const e = ecartDe(liens);
  const ttc = piece?.ttcCts ?? null;
  const base = { payeCts, nbPaiements: nb, ecartAccepte: false, motifEcart: null };
  if (!nb) return { ...base, etat: ETATS_PIECE.NON_LIEE, resteCts: ttc, texte: "non liée à un paiement" };
  if (ttc == null) {
    return { ...base, etat: ETATS_PIECE.TTC_INCONNU, resteCts: null, texte: `${eurosCts(payeCts)} payés (TTC inconnu : solde impossible à vérifier)` };
  }
  const reste = ttc - payeCts;
  if (reste === 0) return { ...base, etat: ETATS_PIECE.PAYEE, resteCts: 0, texte: "payée" };
  if (reste > 0 && e) {
    return { ...base, etat: ETATS_PIECE.PAYEE, resteCts: 0, ecartAccepte: true, motifEcart: String(e.motif_ecart || ""),
      texte: `payée — écart de ${eurosCts(reste)} accepté : ${e.motif_ecart || "motif non précisé"}` };
  }
  if (reste < 0) return { ...base, etat: ETATS_PIECE.PARTIELLE, resteCts: 0, texte: `payée ${eurosCts(-reste)} de plus que son TTC : à vérifier` };
  return { ...base, etat: ETATS_PIECE.PARTIELLE, resteCts: reste, texte: `${eurosCts(payeCts)} payés sur ${eurosCts(ttc)}, reste ${eurosCts(reste)}` };
}

/**
 * Paiements d'une pièce, prêts à afficher dans les onglets Factures / Frais
 * généraux / Tickets : « payée le 03/12/2026 (Compte courant) ».
 * @param liensDeLaPiece  liens de la pièce
 * @param mouvementsParQid Map identifiant Qonto → mouvement (compte_id, dates)
 * @param nomsComptes      { compte_id: nom }
 * @returns {{ etat, texte, paiements: [{ jour, compte, montantCts, texte }] }}
 */
export function mentionPaiements(piece, liensDeLaPiece, mouvementsParQid, nomsComptes = {}) {
  const r = resumePiece(piece, liensDeLaPiece);
  const paiements = (liensDeLaPiece || []).map((l) => {
    const m = mouvementsParQid?.get?.(l.qonto_transaction_id) || null;
    const jour = m ? jourMouvement(m) : null;
    const compte = m ? (nomsComptes[m.compte_id] || "compte inconnu") : "mouvement introuvable";
    const montantCts = centimes(l.montant_affecte) || 0;
    return { jour, compte, montantCts, texte: `${eurosCts(montantCts)} le ${jourLisible(jour)} (${compte})` };
  }).sort((a, b) => String(a.jour || "").localeCompare(String(b.jour || "")));
  if (r.etat === ETATS_PIECE.NON_LIEE) return { etat: r.etat, texte: "Non liée à un paiement bancaire", paiements };
  if (paiements.length === 1 && r.etat === ETATS_PIECE.PAYEE && !r.ecartAccepte) {
    const p = paiements[0];
    return { etat: r.etat, texte: `Payée le ${jourLisible(p.jour)} (${p.compte})`, paiements };
  }
  const prefixe = r.etat === ETATS_PIECE.PAYEE ? "Payée" : r.etat === ETATS_PIECE.TTC_INCONNU ? "Paiements" : "Payée en partie";
  return { etat: r.etat, texte: `${prefixe} : ${paiements.map((p) => p.texte).join(" ; ")}${r.etat === ETATS_PIECE.PAYEE ? (r.ecartAccepte ? ` — écart accepté : ${r.motifEcart}` : "") : ` — ${r.texte}`}`, paiements };
}

/** Montant proposé pour un nouveau lien : le reste du mouvement, plafonné au reste de la pièce si son TTC est connu. */
export function montantPropose(m, piece, liensMouvement, liensPiece) {
  const resteM = Math.max(0, montantMouvementCts(m) - sommeCts(liensMouvement));
  if (piece?.ttcCts == null) return resteM;
  const resteP = Math.max(0, piece.ttcCts - sommeCts(liensPiece));
  return Math.min(resteM, resteP);
}

/**
 * Contrôle un lien avant écriture et prépare la ligne à insérer.
 * @param {{ mouvement, piece, montant, liensMouvement, liensPiece, accepterEcart, motifEcart }} p
 *   montant : saisie libre (« 120,50 ») ou nombre, en euros.
 * @returns {{ ok: true, ligne, resteMouvementCts, restePieceCts } | { ok: false, raison }}
 */
export function controlerLien({ mouvement: m, piece, montant, liensMouvement = [], liensPiece = [], accepterEcart = false, motifEcart = "" } = {}) {
  if (!m?.qonto_transaction_id) return { ok: false, raison: "Mouvement sans identifiant Qonto : liaison impossible à enregistrer." };
  if (m.sens !== "debit") return { ok: false, raison: "Seuls les débits se lient à une facture ou à un ticket (encaissements clients : plus tard)." };
  if (!piece?.id || (piece.type !== TYPES_PIECE.FACTURE && piece.type !== TYPES_PIECE.COMMANDE)) return { ok: false, raison: "Choisissez une facture ou un ticket." };
  if ((liensMouvement || []).some((l) => clePieceDuLien(l) === piece.cle)) {
    return { ok: false, raison: "Cette pièce est déjà liée à ce mouvement : supprimez le lien pour changer le montant." };
  }
  const cts = centimes(montant);
  if (cts == null) return { ok: false, raison: "Indiquez le montant payé pour cette pièce." };
  if (cts <= 0) return { ok: false, raison: "Le montant affecté doit être supérieur à 0." };
  if (typeof montant !== "number" && !/^\d+([.,]\d{1,2})?$/.test(String(montant).replace(/[\s €]/g, ""))) {
    return { ok: false, raison: "Montant au centime près (2 décimales au plus), sans signe." };
  }
  const resteM = montantMouvementCts(m) - sommeCts(liensMouvement);
  if (cts > resteM) return { ok: false, raison: `Le montant dépasse ce qui reste à justifier sur ce mouvement (${eurosCts(Math.max(0, resteM))}).` };
  let resteP = null;
  if (piece.ttcCts != null) {
    resteP = piece.ttcCts - sommeCts(liensPiece);
    if (cts > resteP) {
      return { ok: false, raison: `Le montant dépasse ce qui reste à payer sur cette pièce (${eurosCts(Math.max(0, resteP))} sur ${eurosCts(piece.ttcCts)} TTC). Si le TTC de la pièce est faux, corrigez-le d'abord.` };
    }
  }
  const resteMApres = resteM - cts;
  const restePApres = resteP == null ? null : resteP - cts;
  let ecart = false, motif = null;
  if (accepterEcart) {
    if (resteMApres <= 0 && (restePApres == null || restePApres <= 0)) {
      return { ok: false, raison: "Aucun écart à accepter : le montant couvre exactement le mouvement et la pièce." };
    }
    motif = String(motifEcart ?? "").trim();
    if (motif.length < MOTIF_ECART_MIN) return { ok: false, raison: "Indiquez le motif de l'écart (escompte, frais bancaires…), 3 caractères au moins." };
    if (motif.length > MOTIF_ECART_MAX) return { ok: false, raison: "Motif de l'écart trop long (300 caractères au plus)." };
    ecart = true;
  }
  return {
    ok: true,
    resteMouvementCts: resteMApres,
    restePieceCts: restePApres,
    ligne: {
      qonto_transaction_id: m.qonto_transaction_id,
      facture_id: piece.type === TYPES_PIECE.FACTURE ? piece.id : null,
      commande_id: piece.type === TYPES_PIECE.COMMANDE ? piece.id : null,
      montant_affecte: cts / 100,
      ecart_accepte: ecart,
      motif_ecart: ecart ? motif : null,
    },
  };
}

/**
 * Contrôle l'acceptation d'un écart APRÈS coup, sur un lien existant d'un
 * mouvement partiellement justifié.
 * @returns {{ ok: true, champs } | { ok: false, raison }}
 */
export function controlerEcartApresCoup(m, liensMouvement, motifEcart) {
  const r = resumeMouvement(m, liensMouvement);
  if (!r) return { ok: false, raison: "Aucune pièce liée : rien à accepter." };
  if (r.etat !== ETATS_LIAISON.PARTIEL || r.resteCts <= 0) return { ok: false, raison: "Aucun reste à accepter sur ce mouvement." };
  const motif = String(motifEcart ?? "").trim();
  if (motif.length < MOTIF_ECART_MIN) return { ok: false, raison: "Indiquez le motif de l'écart (escompte, frais bancaires…), 3 caractères au moins." };
  if (motif.length > MOTIF_ECART_MAX) return { ok: false, raison: "Motif de l'écart trop long (300 caractères au plus)." };
  return { ok: true, champs: { ecart_accepte: true, motif_ecart: motif } };
}

// ── Recherche des pièces (panneau « Lier une facture / un ticket ») ─────────

/** Texte normalisé : sans accents, minuscules, ponctuation → espaces. */
export function normaliser(s) {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Mots trop courants pour reconnaître un fournisseur dans un libellé bancaire.
const MOTS_VIDES = new Set(["sas", "sarl", "sa", "eurl", "ets", "etablissements", "societe", "ste", "france", "groupe", "the", "les", "des", "and", "cie", "sasu", "snc", "magasin", "paiement", "carte", "prlv", "vir", "sepa"]);

/** Part (0 à 1) des mots du fournisseur retrouvés dans la contrepartie ou le libellé du mouvement. */
export function correspondanceFournisseur(fournisseur, m) {
  const mots = normaliser(fournisseur).split(" ").filter((w) => w.length >= 3 && !MOTS_VIDES.has(w));
  if (!mots.length) return 0;
  const botte = ` ${normaliser([m?.contrepartie, m?.libelle, m?.reference].filter(Boolean).join(" "))} `;
  const trouves = mots.filter((w) => botte.includes(` ${w} `) || (w.length >= 5 && botte.includes(w)));
  return trouves.length / mots.length;
}

/**
 * Pièces triées par pertinence simple pour un mouvement (aucune proposition
 * automatique : l'humain choisit — tâche 9 pour les propositions).
 * Pertinence : montant proche du reste du mouvement, date proche, fournisseur
 * reconnu dans le libellé ; les pièces déjà entièrement payées sont exclues
 * (sauf `inclurePayees`), celles déjà liées à ce mouvement aussi.
 *
 * @param pieces   résultat de piecesDepuisDonnees
 * @param filtres  { texte, montant (euros, saisie libre), sorte, inclurePayees }
 * @param ctx      { mouvement, liensMouvement, liensParPiece (Map clé → liens) }
 * @returns [{ piece, score, raisons: string[], resume (resumePiece), dejaLiee }]
 */
export function rechercherPieces(pieces, filtres = {}, { mouvement = null, liensMouvement = [], liensParPiece = new Map() } = {}) {
  const mots = normaliser(filtres.texte).split(" ").filter(Boolean);
  const montantVise = centimes(filtres.montant);
  const resteM = mouvement ? Math.max(0, montantMouvementCts(mouvement) - sommeCts(liensMouvement)) : null;
  const cible = montantVise != null && montantVise > 0 ? montantVise : resteM;
  const jourM = mouvement ? jourMouvement(mouvement) : null;
  const dejaSurMouvement = new Set((liensMouvement || []).map(clePieceDuLien));
  const out = [];
  for (const p of Array.isArray(pieces) ? pieces : []) {
    if (dejaSurMouvement.has(p.cle)) continue;
    if (filtres.sorte && p.sorte !== filtres.sorte) continue;
    const liensP = liensParPiece?.get?.(p.cle) || [];
    const resume = resumePiece(p, liensP);
    if (resume.etat === ETATS_PIECE.PAYEE && !filtres.inclurePayees) continue;
    if (mots.length) {
      const botte = normaliser([p.fournisseur, p.numero, LIBELLES_SORTES[p.sorte], p.ttcCts != null ? (p.ttcCts / 100).toFixed(2) : "", p.htCts != null ? (p.htCts / 100).toFixed(2) : "", jourLisible(p.date)].join(" "));
      if (!mots.every((w) => botte.includes(w))) continue;
    }
    let score = 0;
    const raisons = [];
    // Montant : TTC encore dû (ou TTC) comparé au montant visé.
    const reference = p.ttcCts == null ? null : (resume.resteCts ?? p.ttcCts);
    if (cible != null && cible > 0 && reference != null) {
      const d = Math.abs(reference - cible);
      if (d === 0) { score += 50; raisons.push("même montant"); }
      else if (d <= Math.max(100, Math.round(cible * 0.01))) { score += 30; raisons.push("montant très proche"); }
      else if (d <= Math.round(cible * 0.1)) { score += 10; raisons.push("montant proche"); }
    }
    // Date de la pièce comparée à celle du débit.
    if (jourM && p.date) {
      const j = ecartJours(jourM, p.date);
      if (j != null && j <= 3) { score += 20; raisons.push("date proche"); }
      else if (j != null && j <= 15) { score += 10; raisons.push("même quinzaine"); }
      else if (j != null && j <= 45) score += 5;
    }
    if (mouvement) {
      const f = correspondanceFournisseur(p.fournisseur, mouvement);
      if (f > 0) { score += Math.round(25 * f); raisons.push("fournisseur reconnu dans le libellé"); }
    }
    out.push({ piece: p, score, raisons, resume, dejaLiee: liensP.length > 0 });
  }
  out.sort((a, b) => b.score - a.score
    || String(b.piece.date || "").localeCompare(String(a.piece.date || ""))
    || String(a.piece.cle).localeCompare(String(b.piece.cle)));
  return out;
}
