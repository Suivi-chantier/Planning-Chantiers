// src/Invest/statutBien.mjs — statut d'un bien = l'AVIS du conseiller, et
// AVANCEMENT du dossier calculé à côté (projet statuts-biens-avis, tâche 1).
//
// Module pur : aucun accès base, aucune horloge (le jour arrive en paramètre
// « AAAA-MM-JJ »), aucun effet de bord. Façade front : statutBien.js.
//
//   - avisDuBien(statut)        : un des 4 avis. Un bien pas encore repris
//     (ancien statut d'étape) affiche la traduction de son ancien statut,
//     selon la correspondance validée par Matthieu le 15/12/2026. Un statut
//     vide ou inconnu donne « À qualifier » : jamais un avis inventé.
//   - avancementBien({ bien, propositions, jour }) : l'étape la plus avancée,
//     lue dans ce qui est déjà saisi (carte « Offre d'achat », propositions
//     aux clients, visite terrain, date de visite). Rien n'est saisi en plus ;
//     une information absente se dit (« Pas encore visité »).
//   - offreDepuisAncienStatut(statut) : statut de la carte « Offre d'achat »
//     qui garde l'étape d'offre portée par un ancien statut.
//   - bienTransmissible(bien), abandonBien(bien) : règles de la passerelle
//     Invest → Rénovation, écrites une seule fois ici (actionBien.mjs les
//     ré-exporte).

const norm = (v) => String(v ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
const jourValide = (v) => /^\d{4}-\d{2}-\d{2}/.test(String(v || ""));
const jourDe = (v) => (jourValide(v) ? String(v).slice(0, 10) : null);

// ─── 1. Les 4 avis ───────────────────────────────────────────────────────────
export const AVIS_BIEN = Object.freeze(["À qualifier", "Intéressant", "À négocier", "Pas intéressant"]);
export const AVIS_PAR_DEFAUT = "À qualifier";

/** Couleurs des avis (gris, vert, orange, rouge-gris), dans la palette du Stock de biens. */
export const COULEURS_AVIS = Object.freeze({
  "À qualifier": "#9aa0b0",
  "Intéressant": "#1a7a4a",
  "À négocier": "#d4610a",
  "Pas intéressant": "#8a4f55",
});

/** Sens de chaque avis (décision de Matthieu du 15/12/2026). */
export const SENS_AVIS = Object.freeze({
  "À qualifier": "personne ne s'est encore prononcé",
  "Intéressant": "rentable au prix affiché",
  "À négocier": "rentable seulement si le prix baisse",
  "Pas intéressant": "ne passe pas, même négocié",
});

const AVIS_NORMALISES = new Map(AVIS_BIEN.map((a) => [norm(a), a]));

// Ancien statut (normalisé) → avis. Table « Correspondance proposée pour la
// reprise » du fichier projet. Ce qui n'y est pas donne « À qualifier ».
const ANCIEN_VERS_AVIS = new Map([
  ["a analyser", "À qualifier"],
  ["agent contacte", "À qualifier"],
  ["visite programmee", "À qualifier"],
  ["visite", "À qualifier"],
  ["a relancer", "À qualifier"],
  ["propose a un client", "À qualifier"],
  ["offre refusee", "À qualifier"],
  ["offre a faire", "Intéressant"],
  ["offre envoyee", "Intéressant"],
  ["offre acceptee", "Intéressant"],
  ["en cours d'acquisition", "Intéressant"],
  ["abandonne", "Pas intéressant"],
]);

/** Le statut est-il déjà un des 4 avis ? */
export function estAvis(statut) {
  return AVIS_NORMALISES.has(norm(statut));
}

/** Avis du bien : un des 4 avis ; ancien statut traduit ; vide / inconnu → « À qualifier ». */
export function avisDuBien(statut) {
  const s = norm(statut);
  return AVIS_NORMALISES.get(s) || ANCIEN_VERS_AVIS.get(s) || AVIS_PAR_DEFAUT;
}

export const couleurAvis = (avis) => COULEURS_AVIS[avisDuBien(avis)];

// ─── 2. Avancement ───────────────────────────────────────────────────────────
export const ETAPES_AVANCEMENT = Object.freeze([
  Object.freeze({ cle: "pas_visite", libelle: "Pas encore visité" }),
  Object.freeze({ cle: "visite_prevue", libelle: "Visite prévue" }),
  Object.freeze({ cle: "visite", libelle: "Visité" }),
  Object.freeze({ cle: "propose_client", libelle: "Proposé à un client" }),
  Object.freeze({ cle: "offre_preparation", libelle: "Offre en préparation" }),
  Object.freeze({ cle: "offre_envoyee", libelle: "Offre envoyée" }),
  Object.freeze({ cle: "offre_acceptee", libelle: "Offre acceptée" }),
  Object.freeze({ cle: "offre_refusee", libelle: "Offre refusée" }),
  Object.freeze({ cle: "offre_abandonnee", libelle: "Offre abandonnée" }),
]);
/** Libellés de l'avancement, dans l'ordre (pour le filtre). */
export const AVANCEMENTS_BIEN = Object.freeze(ETAPES_AVANCEMENT.map((e) => e.libelle));
const ETAPE = Object.fromEntries(ETAPES_AVANCEMENT.map((e) => [e.cle, e]));
const etape = (cle) => ({ cle, libelle: ETAPE[cle].libelle });

// Statut de la carte « Offre d'achat » (OFFRE_STATUTS_INVEST) → étape.
const OFFRE_CARTE_VERS_ETAPE = new Map([
  ["a preparer", "offre_preparation"],
  ["a envoyer", "offre_preparation"],
  ["envoyee", "offre_envoyee"],
  ["relance a faire", "offre_envoyee"],
  ["acceptee", "offre_acceptee"],
  ["refusee", "offre_refusee"],
  ["abandonnee", "offre_abandonnee"],
]);
// Ancien statut du bien (non repris) → étape d'offre.
const ANCIEN_VERS_ETAPE_OFFRE = new Map([
  ["offre a faire", "offre_preparation"],
  ["offre envoyee", "offre_envoyee"],
  ["offre acceptee", "offre_acceptee"],
  ["en cours d'acquisition", "offre_acceptee"],
  ["offre refusee", "offre_refusee"],
]);
// Ancien statut → statut de la carte « Offre d'achat » (reprise et formulaire).
const ANCIEN_VERS_OFFRE_CARTE = new Map([
  ["offre a faire", "À préparer"],
  ["offre envoyee", "Envoyée"],
  ["offre acceptee", "Acceptée"],
  ["en cours d'acquisition", "Acceptée"],
  ["offre refusee", "Refusée"],
]);

/**
 * Statut de la carte « Offre d'achat » qui garde l'étape d'offre d'un ancien
 * statut (Offre à faire → À préparer, Offre envoyée → Envoyée, Offre acceptée
 * et En cours d'acquisition → Acceptée, Offre refusée → Refusée). null sinon.
 */
export function offreDepuisAncienStatut(statut) {
  return ANCIEN_VERS_OFFRE_CARTE.get(norm(statut)) || null;
}

/**
 * Statut de la carte « Offre d'achat » du bien : `visite_data.offre_achat.statut`,
 * ou le champ aplati `offre_statut` quand la liste n'a chargé que lui. "" = vide.
 */
export function statutOffreDuBien(bien) {
  const v = bien?.visite_data?.offre_achat?.statut ?? bien?.offre_statut ?? "";
  return String(v ?? "").trim();
}

function dateVisiteTerrain(bien) {
  return jourDe(bien?.visite_data?.mode_visite_terrain?.date_visite) || jourDe(bien?.visite_terrain_date);
}

function propositionsDuBien(bien, propositions) {
  const liste = Array.isArray(propositions) ? propositions.filter(Boolean) : [];
  const id = bien?.id == null ? "" : String(bien.id);
  return liste.filter((p) => p.bien_id == null || id === "" || String(p.bien_id) === id);
}

/**
 * Avancement du bien → { cle, libelle } : l'étape la plus avancée, dans cet
 * ordre de priorité :
 *   1. carte « Offre d'achat » renseignée ;
 *   2. sinon, étape d'offre portée par l'ancien statut (bien non repris) ;
 *   3. au moins une proposition à un client ;
 *   4. visite faite (visite terrain ou date de visite ≤ jour, ancien « Visité ») ;
 *   5. visite prévue (date de visite > jour, ancien « Visite programmée ») ;
 *   6. sinon « Pas encore visité » (information absente : on ne devine pas).
 * `propositions` : propositions du bien (ou de tous les biens : filtrées sur bien_id).
 */
export function avancementBien({ bien = null, propositions = [], jour = null } = {}) {
  const ancien = norm(bien?.statut);
  const offre = OFFRE_CARTE_VERS_ETAPE.get(norm(statutOffreDuBien(bien)));
  if (offre) return etape(offre);
  const offreAncienne = ANCIEN_VERS_ETAPE_OFFRE.get(ancien);
  if (offreAncienne) return etape(offreAncienne);
  if (propositionsDuBien(bien, propositions).length > 0) return etape("propose_client");

  const j = jourDe(jour);
  const terrain = dateVisiteTerrain(bien);
  const dateVisite = jourDe(bien?.date_visite);
  if (j && ((terrain && terrain <= j) || (dateVisite && dateVisite <= j))) return etape("visite");
  if (ancien === "visite") return etape("visite");
  if (j && ((dateVisite && dateVisite > j) || (terrain && terrain > j))) return etape("visite_prevue");
  if (ancien === "visite programmee") return etape("visite_prevue");
  return etape("pas_visite");
}

/** « Intéressant · Offre envoyée ». */
export function libelleStatutBien({ bien = null, propositions = [], jour = null } = {}) {
  return `${avisDuBien(bien?.statut)} · ${avancementBien({ bien, propositions, jour }).libelle}`;
}

// ─── 3. Passerelle Invest → Rénovation ──────────────────────────────────────
/** Anciens statuts (normalisés) qui permettaient la transmission (biens non repris). */
export const STATUTS_TRANSMISSIBLES = Object.freeze(["offre acceptee", "en cours d'acquisition"]);

/**
 * Le bien peut-il être transmis à la Rénovation ? Oui si l'offre est
 * « Acceptée » dans la carte « Offre d'achat », ou si l'ancien statut est
 * « Offre acceptée » / « En cours d'acquisition » (bien non repris).
 */
export function bienTransmissible(bien) {
  if (!bien || typeof bien !== "object") return false;
  if (norm(statutOffreDuBien(bien)) === "acceptee") return true;
  return STATUTS_TRANSMISSIBLES.includes(norm(bien.statut));
}

/**
 * Le bien est-il abandonné côté Invest ? (décision Q3 de François, adaptée aux avis)
 *  - avis « Pas intéressant » (y compris l'ancien « Abandonné ») → motif « abandonne » ;
 *  - offre « Refusée » ou « Abandonnée » (carte « Offre d'achat »), ou ancien
 *    statut « Offre refusée » → motif « offre_refusee » ;
 *  - bien archivé (archive_le, ou statut « Archivé » écrit par le tableau de
 *    bord) → motif « archive ».
 * → { abandonne, motif, libelle }
 */
export function abandonBien(bien) {
  const s = norm(bien?.statut);
  const offre = norm(statutOffreDuBien(bien));
  if (s === "pas interessant") return { abandonne: true, motif: "abandonne", libelle: "bien jugé « Pas intéressant »" };
  if (s === "abandonne") return { abandonne: true, motif: "abandonne", libelle: "statut « Abandonné »" };
  if (offre === "refusee") return { abandonne: true, motif: "offre_refusee", libelle: "offre refusée" };
  if (offre === "abandonnee") return { abandonne: true, motif: "offre_refusee", libelle: "offre abandonnée" };
  if (!offre && s === "offre refusee") return { abandonne: true, motif: "offre_refusee", libelle: "offre refusée" };
  if (s === "archive" || (bien?.archive_le != null && String(bien.archive_le).trim() !== "")) {
    return { abandonne: true, motif: "archive", libelle: "bien archivé dans le Stock de biens" };
  }
  return { abandonne: false, motif: null, libelle: "" };
}

// ─── 4. Suivi des offres (tableau de bord Invest, suivi financier) ──────────
// Projet statuts-biens-avis, tâche 2 : le tableau de bord et le suivi
// financier lisent l'avis et l'avancement ICI, une seule fois, au lieu de
// chercher des mots dans le texte du statut.
const ETAPES_OFFRE_EN_COURS = new Set(["offre_preparation", "offre_envoyee"]);
const ETAPES_OFFRE_ARRETEE = new Set(["offre_refusee", "offre_abandonnee"]);

/**
 * Propositions rattachées à CE bien (bien_id renseigné et égal). Une
 * proposition sans bien_id n'est rattachée à aucun bien : appliquée à une
 * liste de TOUTES les propositions, elle ne doit pas marquer tous les biens
 * « Proposé à un client ».
 */
export function propositionsRattachees(bien, propositions) {
  const id = bien?.id == null ? "" : String(bien.id);
  if (!id) return [];
  return (Array.isArray(propositions) ? propositions : []).filter((p) => p && p.bien_id != null && String(p.bien_id) === id);
}

/**
 * Lecture unique d'un bien pour les écrans de suivi :
 *  - avis (un des 4) et `sansAvis` (statut vide en base : personne n'a donné
 *    d'avis ; l'écran doit le signaler, pas l'afficher comme un avis) ;
 *  - avancement { cle, libelle } ;
 *  - offreEnCours (en préparation / envoyée), offreEnvoyee, offreAcceptee,
 *    offreArretee (refusée / abandonnée) ;
 *  - ecarte : avis « Pas intéressant » ou offre refusée / abandonnée ;
 *  - offreActive : montant d'offre > 0 et bien non écarté.
 * `propositions` : propositions du bien ou de tous les biens (filtrées ici).
 */
export function suiviOffreBien({ bien = null, propositions = [], jour = null } = {}) {
  const avis = avisDuBien(bien?.statut);
  const avancement = avancementBien({ bien, propositions: propositionsRattachees(bien, propositions), jour });
  const offreArretee = ETAPES_OFFRE_ARRETEE.has(avancement.cle);
  const ecarte = avis === "Pas intéressant" || offreArretee;
  return {
    avis,
    sansAvis: norm(bien?.statut) === "",
    avancement,
    offreEnCours: ETAPES_OFFRE_EN_COURS.has(avancement.cle),
    offreEnvoyee: avancement.cle === "offre_envoyee",
    offreAcceptee: avancement.cle === "offre_acceptee",
    offreArretee,
    ecarte,
    offreActive: Number(bien?.montant_offre) > 0 && !ecarte,
  };
}

/**
 * Comptes du suivi financier Invest : biens à l'offre envoyée, à l'offre
 * acceptée, biens avec une offre active (montant > 0, non écartés) et biens
 * écartés (« Pas intéressant » ou offre refusée / abandonnée).
 * → { envoyees, acceptees, actives, ecartes } : listes de { bien, suivi }.
 */
export function compterOffresBiens(biens = [], { propositions = [], jour = null } = {}) {
  const r = { envoyees: [], acceptees: [], actives: [], ecartes: [] };
  for (const bien of Array.isArray(biens) ? biens : []) {
    if (!bien) continue;
    const suivi = suiviOffreBien({ bien, propositions, jour });
    const ligne = { bien, suivi };
    if (suivi.offreEnvoyee) r.envoyees.push(ligne);
    if (suivi.offreAcceptee) r.acceptees.push(ligne);
    if (suivi.offreActive) r.actives.push(ligne);
    if (suivi.ecarte) r.ecartes.push(ligne);
  }
  return r;
}
