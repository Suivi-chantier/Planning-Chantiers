// ─────────────────────────────────────────────────────────────────────────────
// accueilScanDocument — écran d'accueil de « Scanner un document »
// (CaptureCommandeMobile.jsx, projet docs/projets/scanner-un-document.md,
// tâche 4 : nouvelle présentation).
//
// Rôle : fabriquer la liste de l'historique (documents scannés : BL, tickets,
// bons de commande, accusés de réception ; pour l'administrateur, les
// factures et les tickets / factures de frais généraux), leur état affiché,
// les filtres rapides et les chiffres du bandeau.
//
// Aucun recalcul de montant : chaque montant est la colonne déjà écrite
// (commandes.montant_ht, factures.montant_ht ; ticket de frais généraux :
// montant TTC lu par ticketsDepuisDonnees, comme l'onglet Tickets de caisse).
// États : ceux qui existaient déjà (badge des cartes de la page ;
// statutHistorique de Rapprochement factures ; libelleStatutFg des frais
// généraux). Un état ou un type inconnu reste affiché « inconnu », jamais
// rangé ailleurs. Un chiffre du bandeau = le nombre de lignes du filtre du
// même nom (même prédicat, correspondFiltre).
//
// Module PUR : aucun accès Supabase, aucune horloge (le mois courant arrive
// en paramètre), aucun effet de bord. Façade front : accueilScanDocument.js.
// Vérifié par scripts/verif-scanner-document.mjs (données fictives).
// ─────────────────────────────────────────────────────────────────────────────
import { LIBELLES_TYPE_DOCUMENT, LIBELLE_BL_A_VENIR, estAccuseReception } from "./documentAchatScanne.mjs";
import { statutHistorique } from "./historiqueRapprochementV1.mjs";
import { libelleStatutFg, libelleCategorieFg, NATURE_FRAIS_GENERAUX, STATUT_FG, CATEGORIES_FG } from "./facturesFraisGeneraux.mjs";
import { ticketsDepuisDonnees, TYPE_TICKET } from "./ticketsCaisse.mjs";

// ── États d'un document ─────────────────────────────────────────────────────
export const ETAT = Object.freeze({
  BL_A_VENIR: "bl_a_venir",
  NUMERO_MANQUANT: "numero_manquant",
  COMPLETE: "complete",
  A_COMPLETER: "a_completer",
  // Factures de chantier (Rapprochement factures)
  A_RAPPROCHER: "a_rapprocher",
  RAPPROCHEE: "rapprochee",
  ARCHIVEE: "archivee",
  // Frais généraux (factures et tickets)
  FG_ENREGISTREE: "fg_enregistree",
  FG_VALIDEE: "fg_validee",
  FG_ARCHIVEE: "fg_archivee",
  INCONNU: "inconnu",
});

/**
 * État d'un document scanné (table commandes) — règle du badge des cartes de
 * la page, inchangée : accusé de réception → « BL à venir » ; sans n° ni
 * « n° en attente » → « N° manquant » ; complète → « Complète » ; sinon
 * « À compléter ». `ton` = clé de SEMANTIC (constants.js).
 */
export function etatCommande(c = {}) {
  if (estAccuseReception(c)) return { code: ETAT.BL_A_VENIR, label: LIBELLE_BL_A_VENIR, ton: "info" };
  if (!c.doc_numero && !c.numero_en_attente) return { code: ETAT.NUMERO_MANQUANT, label: "N° manquant", ton: "danger" };
  if (c.statut_completude === "complete") return { code: ETAT.COMPLETE, label: "Complète", ton: "success" };
  return { code: ETAT.A_COMPLETER, label: "À compléter", ton: "warning" };
}

const STATUTS_FACTURE_CONNUS = ["a_rapprocher", "rapprochee", "archivee"];

/** État d'une facture de chantier : badge de Rapprochement factures ; statut inconnu → « Statut inconnu ». */
export function etatFactureChantier(f = {}) {
  if (!STATUTS_FACTURE_CONNUS.includes(f.statut)) {
    return { code: ETAT.INCONNU, label: `Statut inconnu (${f.statut ?? "vide"})`, ton: "neutre" };
  }
  const s = statutHistorique({ kind: "facture", statut: f.statut });
  return { code: f.statut, label: s.label, ton: s.ton };
}

/** État d'une facture ou d'un ticket de frais généraux : libellé de l'onglet Frais généraux. */
export function etatFraisGeneraux(f = {}) {
  const label = libelleStatutFg(f.statut);
  if (f.statut === STATUT_FG.validee) return { code: ETAT.FG_VALIDEE, label, ton: "success" };
  if (f.statut === STATUT_FG.enregistree) return { code: ETAT.FG_ENREGISTREE, label, ton: "info" };
  if (f.statut === "archivee") return { code: ETAT.FG_ARCHIVEE, label, ton: "info" };
  return { code: ETAT.INCONNU, label, ton: "neutre" };
}

// ── Types de document ───────────────────────────────────────────────────────
export const TYPE_FACTURE = "facture";
export const TYPE_AVOIR = "avoir";
export const TYPE_FACTURE_FG = "facture_fg";
export const TYPE_TICKET_FG = "ticket_fg";

export const LIBELLES_TYPES_HISTORIQUE = Object.freeze({
  ...LIBELLES_TYPE_DOCUMENT,
  [TYPE_FACTURE]: "Facture",
  [TYPE_AVOIR]: "Avoir",
  [TYPE_FACTURE_FG]: "Facture frais généraux",
  [TYPE_TICKET_FG]: "Ticket frais généraux",
});
// Libellé court (pastille de type sur téléphone et dans le tableau).
export const LIBELLES_TYPES_COURTS = Object.freeze({
  bl: "BL", ticket: "Ticket", bon_commande: "Bon de cde", accuse_reception: "Accusé",
  [TYPE_FACTURE]: "Facture", [TYPE_AVOIR]: "Avoir", [TYPE_FACTURE_FG]: "Facture FG", [TYPE_TICKET_FG]: "Ticket FG",
});
// Ordre d'affichage du filtre « Type ».
export const ORDRE_TYPES = Object.freeze(["bl", "ticket", "bon_commande", "accuse_reception", TYPE_FACTURE, TYPE_AVOIR, TYPE_FACTURE_FG, TYPE_TICKET_FG]);

/** Libellé d'un type ; un type inconnu reste VISIBLE. */
export function libelleType(type, { court = false } = {}) {
  const t = (court ? LIBELLES_TYPES_COURTS : LIBELLES_TYPES_HISTORIQUE)[type];
  return t || (type ? `Type inconnu (${type})` : "Type inconnu");
}

// ── Éléments de l'historique ────────────────────────────────────────────────
const nombre = (v) => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const dateIso = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** Élément d'historique d'un document de la table commandes (montant HT écrit, jamais recalculé). */
export function elementDepuisCommande(c = {}) {
  const accuse = estAccuseReception(c);
  return {
    cle: `c-${c.id}`, source: "commande", id: c.id,
    type: c.doc_type || "",
    fournisseur: c.fournisseur_nom || "",
    numero: c.doc_numero || "",
    numeroTexte: accuse
      ? `Cde n° ${c.numero_commande_fournisseur || "?"}`
      : c.doc_numero ? `N° ${c.doc_numero}` : c.numero_en_attente ? "N° en attente" : "Sans n°",
    date: dateIso(c.date_doc),
    creeLe: c.created_at || null,
    chantiers: [...new Set((c.lignes || []).map((l) => l?.chantier_id).filter(Boolean).map(String))],
    montant: { valeur: nombre(c.montant_ht), base: "HT" },
    etat: etatCommande(c),
    categorie: null,
    raw: c,
  };
}

/** Élément d'historique d'une facture de chantier (lecture de Rapprochement factures). */
export function elementDepuisFactureChantier(f = {}) {
  const type = f.type_document === TYPE_AVOIR ? TYPE_AVOIR
    : f.type_document === TYPE_TICKET ? "ticket"
    : f.type_document == null || f.type_document === "" || f.type_document === TYPE_FACTURE ? TYPE_FACTURE
    : f.type_document;
  return {
    cle: `f-${f.id}`, source: "facture", id: f.id,
    type,
    fournisseur: f.fournisseur_nom || "",
    numero: f.numero || "",
    numeroTexte: f.numero ? `N° ${f.numero}` : "Sans n°",
    date: dateIso(f.date_facture),
    creeLe: f.created_at || null,
    chantiers: [],
    montant: { valeur: nombre(f.montant_ht), base: "HT" },
    etat: etatFactureChantier(f),
    categorie: null,
    raw: f,
  };
}

/**
 * Élément d'historique d'une facture ou d'un ticket de frais généraux. Ticket :
 * mêmes valeurs que l'onglet Tickets de caisse (ticketsDepuisDonnees), montant
 * TTC (le ticket n'a souvent pas de HT).
 */
export function elementDepuisFraisGeneraux(f = {}) {
  const ticket = f.type_document === TYPE_TICKET;
  const t = ticket ? ticketsDepuisDonnees({ factures: [f] })[0] : null;
  const numero = (t ? t.numero : f.numero) || "";
  return {
    cle: `f-${f.id}`, source: "facture", id: f.id,
    type: ticket ? TYPE_TICKET_FG : TYPE_FACTURE_FG,
    fournisseur: (t ? t.commercant : f.fournisseur_nom) || "",
    numero,
    numeroTexte: numero ? `N° ${numero}` : "Sans n°",
    date: t ? t.date : dateIso(f.date_facture),
    creeLe: f.created_at || null,
    chantiers: [],
    montant: ticket ? { valeur: t.montantTtc, base: "TTC" } : { valeur: nombre(f.montant_ht), base: "HT" },
    etat: etatFraisGeneraux(f),
    categorie: libelleCategorieFg(f.categorie_fg),
    raw: f,
  };
}

/**
 * Historique complet, du dernier saisi au plus ancien (date de saisie ; à
 * défaut en fin de liste). Les factures de chantier qui seraient de frais
 * généraux (et l'inverse) ne sont jamais rangées dans la mauvaise famille ;
 * une même facture n'apparaît qu'une fois.
 */
export function fusionnerHistorique({ commandes = [], facturesChantier = [], facturesFg = [] } = {}) {
  const vus = new Set();
  const out = [];
  for (const c of commandes || []) if (c) out.push(elementDepuisCommande(c));
  for (const f of facturesFg || []) {
    if (!f || f.nature !== NATURE_FRAIS_GENERAUX || vus.has(f.id)) continue;
    vus.add(f.id); out.push(elementDepuisFraisGeneraux(f));
  }
  for (const f of facturesChantier || []) {
    if (!f || f.nature === NATURE_FRAIS_GENERAUX || vus.has(f.id)) continue;
    vus.add(f.id); out.push(elementDepuisFactureChantier(f));
  }
  return trierHistorique(out);
}

/**
 * Tri : sans recherche, ordre de saisie (dernier saisi en haut). Avec
 * recherche (`parDateDocument`), date du document (à défaut date de saisie),
 * la plus récente en haut ; à date égale, le dernier saisi d'abord.
 */
export function trierHistorique(items = [], { parDateDocument = false } = {}) {
  const saisie = (x) => String(x.creeLe || "");
  const dateTri = (x) => x.date || saisie(x).slice(0, 10);
  return (items || []).slice().sort((a, b) => (parDateDocument ? dateTri(b).localeCompare(dateTri(a)) : 0)
    || saisie(b).localeCompare(saisie(a)));
}

/** Recherche (fournisseur, n° avec ou sans espaces, n° de commande fournisseur, article, catégorie). */
export function correspondRecherche(item, texte = "") {
  const q = String(texte || "").trim().toLowerCase();
  if (!q) return true;
  const qn = q.replace(/\s+/g, "");
  const raw = item.raw || {};
  return (item.fournisseur || "").toLowerCase().includes(q)
    || (item.numero || "").toLowerCase().includes(q)
    || (item.numero || "").toLowerCase().replace(/\s+/g, "").includes(qn)
    || String(raw.numero_commande_fournisseur || "").toLowerCase().replace(/\s+/g, "").includes(qn)
    || (raw.lignes || []).some((l) => String(l?.libelle || "").toLowerCase().includes(q))
    || (item.categorie || "").toLowerCase().includes(q);
}

// ── Filtres rapides et chiffres du bandeau ──────────────────────────────────
export const FILTRES = Object.freeze({
  TOUS: "tous",
  A_COMPLETER: "a_completer",
  NUMERO_MANQUANT: "numero_manquant",
  CE_MOIS: "ce_mois",
  A_RAPPROCHER: "a_rapprocher",
  // Onglet « Frais généraux » (administrateurs)
  FG_ENREGISTREE: "fg_enregistree",
  FG_VALIDEE: "fg_validee",
});

/** Mois de saisie "AAAA-MM" (null si la date de saisie est absente). */
export const moisSaisie = (item) => (dateIso(item?.creeLe) ? item.creeLe.slice(0, 7) : null);

/** Un élément passe-t-il le filtre rapide ? `mois` = mois courant "AAAA-MM" (fourni par l'écran). */
export function correspondFiltre(item, filtre = FILTRES.TOUS, { mois = "" } = {}) {
  switch (filtre) {
    case FILTRES.A_COMPLETER: return item.etat?.code === ETAT.A_COMPLETER;
    case FILTRES.NUMERO_MANQUANT: return item.etat?.code === ETAT.NUMERO_MANQUANT;
    case FILTRES.CE_MOIS: return !!mois && moisSaisie(item) === mois;
    case FILTRES.A_RAPPROCHER: return item.source === "facture" && item.etat?.code === ETAT.A_RAPPROCHER;
    case FILTRES.FG_ENREGISTREE: return item.etat?.code === ETAT.FG_ENREGISTREE;
    case FILTRES.FG_VALIDEE: return item.etat?.code === ETAT.FG_VALIDEE;
    default: return true;
  }
}

/** Filtre rapide + type + recherche, puis tri (par date du document dès qu'il y a une recherche). */
export function filtrerHistorique(items = [], { filtre = FILTRES.TOUS, type = "", texte = "", mois = "" } = {}) {
  const res = (items || []).filter((x) => correspondFiltre(x, filtre, { mois })
    && (!type || x.type === type)
    && correspondRecherche(x, texte));
  return String(texte || "").trim() ? trierHistorique(res, { parDateDocument: true }) : res;
}

/** Chiffres du bandeau : chacun = nombre de lignes du filtre du même nom. */
export function compterHistorique(items = [], { mois = "" } = {}) {
  const n = (f) => (items || []).filter((x) => correspondFiltre(x, f, { mois })).length;
  return {
    total: (items || []).length,
    aCompleter: n(FILTRES.A_COMPLETER),
    numeroManquant: n(FILTRES.NUMERO_MANQUANT),
    saisisCeMois: n(FILTRES.CE_MOIS),
    facturesARapprocher: n(FILTRES.A_RAPPROCHER),
    fgEnregistrees: n(FILTRES.FG_ENREGISTREE),
    fgValidees: n(FILTRES.FG_VALIDEE),
    etatsInconnus: (items || []).filter((x) => x.etat?.code === ETAT.INCONNU).length,
  };
}

/** Types présents dans l'historique, dans l'ordre d'affichage (types inconnus à la fin). */
export function typesPresents(items = []) {
  const presents = new Set((items || []).map((x) => x.type));
  return [...ORDRE_TYPES.filter((t) => presents.has(t)), ...[...presents].filter((t) => !ORDRE_TYPES.includes(t)).sort()];
}

/**
 * Vue « Par chantier » (documents de la table commandes seulement : une
 * facture ne porte pas de chantier). Un document réparti apparaît sous chaque
 * chantier concerné ; sans chantier → « _sans », en dernier. Total = somme
 * des prix de ligne DÉJÀ écrits sur ce chantier (règle de la page, inchangée).
 */
export function regrouperParChantier(items = [], nomChantier = (id) => String(id)) {
  const map = new Map();
  for (const it of items || []) {
    if (it.source !== "commande") continue;
    const lignes = it.raw?.lignes || [];
    const keys = it.chantiers.length ? it.chantiers : ["_sans"];
    for (const k of keys) {
      if (!map.has(k)) map.set(k, { key: k, docs: [], total: 0 });
      const g = map.get(k);
      g.docs.push(it);
      g.total += lignes
        .filter((l) => (k === "_sans" ? !l.chantier_id : String(l.chantier_id) === k))
        .reduce((s, l) => s + (Number(l.prix_total) || 0), 0);
    }
  }
  return [...map.values()].sort((a, b) => {
    if (a.key === "_sans") return 1;
    if (b.key === "_sans") return -1;
    return String(nomChantier(a.key)).localeCompare(String(nomChantier(b.key)));
  });
}

// ── Onglets « Chantiers » / « Frais généraux » (demande du 05/12/2026) ──────
// Chantiers : BL, tickets de chantier, bons de commande, accusés, factures et
// avoirs de chantier (et tout type inconnu : jamais caché). Frais généraux :
// factures et tickets de frais généraux, onglet réservé à l'administrateur
// (seul à les voir, comme avant). Chaque chiffre, filtre et la vue « Par
// chantier » portent sur les lignes de l'onglet choisi.
export const ONGLETS = Object.freeze({ CHANTIERS: "chantiers", FRAIS_GENERAUX: "frais_generaux" });
export const LIBELLES_ONGLETS = Object.freeze({ [ONGLETS.CHANTIERS]: "Chantiers", [ONGLETS.FRAIS_GENERAUX]: "Frais généraux" });

/** L'élément est-il un document de frais généraux ? */
export const estFraisGeneraux = (item) => item?.type === TYPE_FACTURE_FG || item?.type === TYPE_TICKET_FG;

/** Onglets proposés : « Frais généraux » pour l'administrateur seulement. */
export const ongletsDisponibles = ({ estAdmin = false } = {}) => (estAdmin ? [ONGLETS.CHANTIERS, ONGLETS.FRAIS_GENERAUX] : [ONGLETS.CHANTIERS]);

/** Onglet réellement affiché (onglet mémorisé inconnu ou non autorisé → « Chantiers »). */
export function ongletEffectif(onglet, { estAdmin = false } = {}) {
  return ongletsDisponibles({ estAdmin }).includes(onglet) ? onglet : ONGLETS.CHANTIERS;
}

/** Lignes d'un onglet. */
export function elementsDeLOnglet(items = [], onglet = ONGLETS.CHANTIERS) {
  const fg = onglet === ONGLETS.FRAIS_GENERAUX;
  return (items || []).filter((x) => estFraisGeneraux(x) === fg);
}

/** Nombre de lignes de chaque onglet. */
export function compterOnglets(items = []) {
  const fg = (items || []).filter(estFraisGeneraux).length;
  return { [ONGLETS.CHANTIERS]: (items || []).length - fg, [ONGLETS.FRAIS_GENERAUX]: fg };
}

/** Filtres rapides (pastilles et cases du bandeau) de chaque onglet. */
export function filtresDeLOnglet(onglet = ONGLETS.CHANTIERS, { estAdmin = false } = {}) {
  if (onglet === ONGLETS.FRAIS_GENERAUX) return [FILTRES.TOUS, FILTRES.FG_ENREGISTREE, FILTRES.FG_VALIDEE, FILTRES.CE_MOIS];
  return [FILTRES.TOUS, FILTRES.A_COMPLETER, FILTRES.NUMERO_MANQUANT, FILTRES.CE_MOIS, ...(estAdmin ? [FILTRES.A_RAPPROCHER] : [])];
}

/** Mois du document "AAAA-MM" d'un frais général (date de la facture / du ticket), null sans date. */
export const moisDocument = (item) => (item?.date ? item.date.slice(0, 7) : null);

/** Mois présents dans l'onglet Frais généraux, plus récent d'abord ; « sans_date » en dernier s'il y en a. */
export function moisDisponiblesOnglet(items = []) {
  const mois = [...new Set((items || []).map(moisDocument).filter(Boolean))].sort().reverse();
  return (items || []).some((x) => moisDocument(x) == null) ? [...mois, "sans_date"] : mois;
}

/** Catégories présentes, dans l'ordre de la liste des catégories ; « sans catégorie » / inconnue à la fin. */
export function categoriesDisponiblesOnglet(items = []) {
  const presentes = new Set((items || []).map((x) => x.raw?.categorie_fg || ""));
  const connues = CATEGORIES_FG.map((c) => c.id).filter((id) => presentes.has(id));
  const autres = [...presentes].filter((id) => id && !connues.includes(id)).sort();
  return [...connues, ...autres, ...(presentes.has("") ? ["sans_categorie"] : [])];
}

/** Filtres propres à l'onglet Frais généraux : mois du document et catégorie. */
export function filtrerFraisGeneraux(items = [], { mois = "", categorie = "" } = {}) {
  return (items || []).filter((x) => {
    if (mois) {
      const m = moisDocument(x);
      if (mois === "sans_date" ? m != null : m !== mois) return false;
    }
    if (categorie) {
      const c = x.raw?.categorie_fg || "";
      if (categorie === "sans_categorie" ? c !== "" : c !== categorie) return false;
    }
    return true;
  });
}
