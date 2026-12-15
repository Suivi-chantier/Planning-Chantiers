// src/Portail/nouveautesVue.mjs — pastille « Nouveau » de l'espace client Profero Invest (/espace-client).
// Lancement du portail, tâche 4h (C5 de l'audit).
//
// Une rubrique (et l'élément précis) porte une pastille or « Nouveau » quand son contenu est arrivé depuis la
// visite précédente du client SUR CE TÉLÉPHONE. Rien en base, aucun e-mail, aucune notification.
//
// Règle choisie (et pourquoi) :
//   - « Dernière visite » = moment de la dernière ouverture de l'espace sur ce téléphone, mémorisé dans le
//     stockage local du navigateur (clé versionnée, propre au compte, comme la présentation de la tâche 4f).
//   - La date est écrite DÈS L'OUVERTURE (pas « à la fin de la visite » : sur iPhone, la fermeture d'un onglet
//     n'est pas fiable à détecter). La pastille de la visite en cours est calculée une fois, avec la date
//     PRÉCÉDENTE, et reste affichée toute la visite.
//   - Une visite dure DUREE_VISITE_MS à partir de son ouverture : une page rechargée, ou l'iPhone qui recharge
//     l'onglet après un passage dans une autre application, garde les mêmes pastilles (même date de référence).
//     Au-delà, c'est une nouvelle visite : la référence devient la dernière ouverture de la visite précédente
//     (tout ce qui est arrivé après ce dernier chargement n'a jamais été montré au client).
//   - Première visite (rien de mémorisé), mémoire illisible, horloge du téléphone revenue en arrière ou stockage
//     indisponible : AUCUNE pastille (tout serait « nouveau » : du bruit). La présentation 4f couvre ce cas.
//   - Seules les dates DÉJÀ reçues par l'écran servent (aucune colonne ni vue ajoutée) :
//       date avec heure (partage d'un document, nouvelle du dossier, message, proposition, actualité publiée) :
//         nouveau si strictement postérieure à la référence ;
//       date sans heure (bien sélectionné, début ou fin d'une étape) : nouveau si le JOUR est strictement après
//         le jour (heure de Paris) de la référence. Ce qui arrive le jour même d'une visite n'est donc pas marqué :
//         mieux vaut rater une pastille qu'en afficher une fausse.
//   - Une rubrique sans date fiable n'a jamais de pastille (on ne devine pas) : RUBRIQUES_SANS_DATE.
//   - Jamais de pastille sur ce que le client a fait lui-même : ses messages, ses dépôts, ses réponses, ses
//     informations.
//   - Aperçu « Voir comme le client » : aucune référence (l'écran passe null), donc aucune pastille ; rien écrit.
//
// Module PUR : aucun accès réseau, aucun stockage, aucune horloge (« maintenant » arrive en paramètre), aucun
// effet de bord. Lecture / écriture du téléphone : memoireVisite.js (partie chargement). Façade : nouveautesVue.js.
import { biensSelectionnes } from "./biensVue.mjs";
import { propositionsRecues } from "./propositionsVue.mjs";

/** Version de la mémoire de visite (l'augmenter repart d'une « première visite » : aucune pastille une fois). */
export const VERSION_VISITE = 1;
/** Durée d'une visite : une réouverture dans ce délai garde les mêmes pastilles. */
export const DUREE_VISITE_MS = 30 * 60 * 1000;
/** Tolérance avant de considérer que l'horloge du téléphone est revenue en arrière. */
const TOLERANCE_HORLOGE_MS = 5 * 60 * 1000;

export const TEXTE_NOUVEAU = "Nouveau";

/** Rubriques qui peuvent porter la pastille, avec la date utilisée (ce que dira le compte rendu). */
export const RUBRIQUES_DATEES = Object.freeze({
  projet: "début ou fin d'une étape (jour)",
  biens: "date de sélection du bien (jour)",
  propositions: "date d'envoi de la proposition",
  messages: "date d'envoi d'un message du conseiller",
  documents: "date de partage du document",
  evenements: "date de la nouvelle",
  actualites: "date de publication de l'article",
});

/** Rubriques sans pastille : aucune date fiable reçue, ou contenu venu du client lui-même. */
export const RUBRIQUES_SANS_DATE = Object.freeze({
  conseiller: "aucune date de mise à jour de la carte",
  recherche: "aucune date de mise à jour des critères",
  taches: "aucune date de création d'une action (seulement l'échéance et la date où elle est faite)",
  infos: "ce sont les réponses du client lui-même",
  pieces: "aucune date de demande d'une pièce ; les dépôts sont ceux du client lui-même",
});

// ── Mémoire de la visite (sur le téléphone) ─────────────────────────────────

/** Clé du stockage local, versionnée et propre au compte ; null si le compte est inconnu (rien n'est mémorisé). */
export function cleVisite(idCompte, version = VERSION_VISITE) {
  const id = typeof idCompte === "string" ? idCompte.trim() : "";
  if (!id || !/^[A-Za-z0-9-]{1,64}$/.test(id)) return null;
  return `profero-invest.visite.v${version}.${id}`;
}

// Instant ISO lu par la base (« 2026-12-15T08:40:56.125289+00:00 ») : fractions ramenées à la milliseconde,
// que tous les navigateurs lisent (Safari compris). Une date sans heure n'est pas un instant.
const instant = (v) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(v)) return NaN;
  const t = Date.parse(v.replace(/(\.\d{3})\d+/, "$1"));
  return Number.isFinite(t) ? t : NaN;
};

function lireValeur(valeur) {
  if (typeof valeur !== "string" || valeur.length > 300) return null;
  let o;
  try { o = JSON.parse(valeur); } catch { return null; }
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const debut = instant(o.debut);
  const derniere = instant(o.derniere);
  if (!Number.isFinite(debut) || !Number.isFinite(derniere) || derniere < debut) return null;
  const reference = o.reference === null || o.reference === undefined ? null : (Number.isFinite(instant(o.reference)) ? o.reference : undefined);
  if (reference === undefined) return null;
  return { debut: o.debut, derniere: o.derniere, reference, tDebut: debut, tDerniere: derniere };
}

const valeur = (debut, derniere, reference) => JSON.stringify({ debut, derniere, reference });

/**
 * Décide, à l'ouverture de l'espace, depuis quand on cherche des nouveautés et ce qu'il faut mémoriser.
 * @param lecture     { ok: true, valeur } (valeur null si rien d'écrit) ou { ok: false } (stockage indisponible)
 * @param maintenant  instant de l'ouverture, ISO « AAAA-MM-JJTHH:MM:SS…Z » (fourni par l'écran)
 * @returns {{ reference: string|null, ecrire: string|null,
 *             motif: "indisponible"|"premiere"|"illisible"|"horloge"|"suite"|"nouvelle" }}
 *   reference : null = aucune pastille ; ecrire : valeur à mémoriser (null = ne rien écrire).
 */
export function visiteAOuverture(lecture, maintenant) {
  const t = instant(maintenant);
  if (!lecture || lecture.ok !== true || !Number.isFinite(t)) return { reference: null, ecrire: null, motif: "indisponible" };
  const neuve = (motif) => ({ reference: null, ecrire: valeur(maintenant, maintenant, null), motif });
  if (lecture.valeur === null || lecture.valeur === undefined) return neuve("premiere");
  const v = lireValeur(lecture.valeur);
  if (!v) return neuve("illisible");
  if (v.tDerniere > t + TOLERANCE_HORLOGE_MS) return neuve("horloge");
  if (t - v.tDebut < DUREE_VISITE_MS) return { reference: v.reference, ecrire: valeur(v.debut, maintenant, v.reference), motif: "suite" };
  return { reference: v.derniere, ecrire: valeur(maintenant, maintenant, v.derniere), motif: "nouvelle" };
}

// ── Comparaison des dates ───────────────────────────────────────────────────

const RE_JOUR = /^\d{4}-\d{2}-\d{2}$/;
const JOUR_PARIS = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

/** Jour (AAAA-MM-JJ, heure de Paris) d'un instant ISO ; "" si illisible. */
export function jourParis(iso) {
  const t = instant(iso);
  return Number.isFinite(t) ? JOUR_PARIS.format(new Date(t)) : "";
}

/**
 * Vrai si `date` (reçue de la base) est postérieure à la référence.
 * Date sans heure : jour strictement après le jour de la référence. Date avec heure : instant strictement après.
 * Date absente ou illisible : jamais nouveau.
 */
export function estNouveau(date, reference) {
  const tRef = instant(reference);
  if (!Number.isFinite(tRef) || typeof date !== "string") return false;
  if (RE_JOUR.test(date)) return date > jourParis(reference);
  const t = instant(date);
  return Number.isFinite(t) && t > tRef;
}

// ── Nouveautés de l'espace ──────────────────────────────────────────────────

const lignesOk = (s) => (s && s.etat === "ok" && Array.isArray(s.lignes) ? s.lignes.filter((l) => l && l.id !== undefined && l.id !== null) : []);
const ids = (lignes, nouveau) => lignes.filter(nouveau).map((l) => String(l.id));

/**
 * Rubriques et éléments arrivés depuis la référence.
 * @param espace  sections de l'écran (etatSection) : dossiers, etapes, documents, evenements, biens, propositions,
 *                messages ; actualites = sectionActualites() (articles avec publieLe)
 * @param depuis  référence (visiteAOuverture().reference) ; null = aucune pastille (première visite, aperçu…)
 * @returns {{ rubriques: Record<string, true>, elements: Record<string, string[]>, nombre: number }}
 *   elements[cle] : identifiants (en texte) des éléments nouveaux ; rubriques[cle] présent si au moins un.
 */
export function nouveautesEspace({ espace = {}, depuis = null } = {}) {
  const vide = { rubriques: {}, elements: {}, nombre: 0 };
  if (!espace || !Number.isFinite(instant(depuis))) return vide;
  const n = (d) => estNouveau(d, depuis);
  const elements = {};

  // Votre projet : une étape a commencé ou s'est terminée (seulement si un dossier est affiché).
  if (lignesOk(espace.dossiers).length) elements.projet = ids(lignesOk(espace.etapes), (e) => n(e.date_debut) || n(e.date_fin));
  // Biens et propositions : seulement ceux que la carte affiche (mêmes fonctions que la carte).
  const biens = biensSelectionnes(espace.biens);
  if (biens.etat === "pret") {
    const montres = new Set(biens.biens.map((b) => String(b.id)));
    elements.biens = ids(lignesOk(espace.biens), (b) => montres.has(String(b.id)) && n(b.propose_le));
  }
  const props = propositionsRecues(espace.propositions);
  if (props.etat === "pret") elements.propositions = ids(lignesOk(espace.propositions), (p) => n(p.envoye_le));
  // Messages : seulement ceux du conseiller (jamais le message du client lui-même).
  elements.messages = ids(lignesOk(espace.messages), (m) => m.auteur === "profero" && n(m.envoye_le));
  elements.documents = ids(lignesOk(espace.documents), (d) => n(d.partage_le));
  elements.evenements = ids(lignesOk(espace.evenements), (e) => n(e.survenu_le));
  const a = espace.actualites;
  if (a && a.etat === "pret" && Array.isArray(a.articles)) elements.actualites = a.articles.filter((x) => x && n(x.publieLe)).map((x) => String(x.id));

  const rubriques = {};
  let nombre = 0;
  for (const [cle, liste] of Object.entries(elements)) {
    if (!liste.length) { delete elements[cle]; continue; }
    rubriques[cle] = true;
    nombre += liste.length;
  }
  return { rubriques, elements, nombre };
}

/** Raccourci d'affichage : l'élément `id` de la rubrique `cle` est-il nouveau ? */
export const elementNouveau = (nouveautes, cle, id) => !!nouveautes && Array.isArray(nouveautes.elements?.[cle]) && nouveautes.elements[cle].includes(String(id));
