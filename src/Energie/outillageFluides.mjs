// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/outillageFluides.mjs — outillage fluides et étalonnage
// (projet Pôle Énergie, tâche 3.2).
//
// L'outillage fluides n'est pas une nouvelle liste : ce sont des outils du
// module Matériel existant (table `materiel`, page « Inventaire des équipes »)
// qui portent en plus un type d'outillage fluides, un n° de série, la date du
// dernier étalonnage, sa périodicité et la référence du certificat
// (migration 20261217231500_materiel_outillage_fluides_etalonnage).
//
// Règles du plan de lancement de François :
//   - « Étalonnage du détecteur : 11 mois après le dernier » → relance un mois
//     avant l'échéance (périodicité 12 mois par défaut pour le détecteur) ;
//   - « détecteur non étalonné […] : mise en service bloquée » →
//     peutMettreEnService(outillage, date) : faux s'il n'y a aucun détecteur
//     de fuites étalonné à jour, avec la raison en clair.
//
// Une impossibilité reste visible : un outil sans date d'étalonnage est
// « date d'étalonnage non renseignée », jamais « à jour » ; un outil autre que
// le détecteur sans périodicité est « périodicité non renseignée ».
//
// Module pur : aucun accès Supabase, aucune horloge (la date du jour est
// passée en paramètre), aucun effet de bord. Seul import : les fonctions de
// dates du module pur du parc. Façade : outillageFluides.js.
// Contrôlé par scripts/verif-energie-outillage.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { ajouterMois, dateFr, lireDate } from "./parcEquipements.mjs";

export const DETECTEUR = "detecteur_fuites";

/** Types d'outillage fluides (valeurs de materiel.outillage_fluides). */
export const TYPES_OUTILLAGE_FLUIDES = Object.freeze([
  Object.freeze({ id: DETECTEUR,              label: "Détecteur de fuites",      periodiciteDefaut: 12 }),
  Object.freeze({ id: "station_recuperation", label: "Station de récupération", periodiciteDefaut: null }),
  Object.freeze({ id: "pompe_vide",           label: "Pompe à vide",            periodiciteDefaut: null }),
  Object.freeze({ id: "vacuometre",           label: "Vacuomètre",              periodiciteDefaut: null }),
  Object.freeze({ id: "balance_charge",       label: "Balance de charge",       periodiciteDefaut: null }),
  Object.freeze({ id: "manifold",             label: "Manifold",                periodiciteDefaut: null }),
]);

export const PERIODICITE_MIN = 1;
export const PERIODICITE_MAX = 120;

/** États d'étalonnage, du meilleur au pire pour l'affichage. */
export const ETATS_ETALONNAGE = Object.freeze({
  a_jour:            { label: "À jour",                                color: "#22c55e" },
  bientot:           { label: "À refaire bientôt",                     color: "#f59e0b" },
  expire:            { label: "Expiré",                                color: "#e05c5c" },
  date_inconnue:     { label: "Date d'étalonnage non renseignée",      color: "#e05c5c" },
  periodicite_inconnue: { label: "Périodicité non renseignée",         color: "#f59e0b" },
  date_a_verifier:   { label: "Date d'étalonnage à vérifier",          color: "#e05c5c" },
});

const texte = (v) => (v == null ? "" : String(v).trim());
const typeDe = (id) => TYPES_OUTILLAGE_FLUIDES.find((t) => t.id === id) || null;
const comparer = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const dateIso = (v) => (lireDate(v) ? texte(v).slice(0, 10) : null);

/** Libellé du type d'outillage fluides ("" si l'outil n'en est pas). */
export function libelleTypeOutillage(id) {
  return typeDe(texte(id))?.label || "";
}

/** Vrai si l'outil du module Matériel est de l'outillage fluides. */
export function estOutillageFluides(outil) {
  return !!typeDe(texte(outil?.outillage_fluides));
}

/** Vrai si l'outil est un détecteur de fuites. */
export function estDetecteur(outil) {
  return texte(outil?.outillage_fluides) === DETECTEUR;
}

/**
 * Périodicité d'étalonnage en mois : la valeur saisie, sinon la valeur par
 * défaut du type (12 mois pour le détecteur), sinon null (inconnue).
 */
export function periodiciteEtalonnage(outil) {
  const saisie = Number(outil?.periodicite_etalonnage_mois);
  if (Number.isInteger(saisie) && saisie >= PERIODICITE_MIN && saisie <= PERIODICITE_MAX) {
    return { mois: saisie, parDefaut: false };
  }
  const defaut = typeDe(texte(outil?.outillage_fluides))?.periodiciteDefaut;
  return defaut ? { mois: defaut, parDefaut: true } : null;
}

/**
 * État d'étalonnage d'un outil à la date `aujourdhui` (« AAAA-MM-JJ », fournie
 * par l'appelant). Échéance = dernier étalonnage + périodicité ; relance un
 * mois avant (11 mois pour un détecteur à 12 mois). Le jour de l'échéance,
 * l'étalonnage est expiré.
 * Retour : { etat, libelle, echeance, relance, periodicite }.
 */
export function etatEtalonnage(outil, aujourdhui) {
  const periodicite = periodiciteEtalonnage(outil);
  const dernier = dateIso(outil?.date_dernier_etalonnage);
  const jour = dateIso(aujourdhui);
  const base = { echeance: null, relance: null, periodicite };
  if (!dernier) {
    return { ...base, etat: "date_inconnue", libelle: "date d'étalonnage non renseignée" };
  }
  if (!jour) {
    return { ...base, etat: "date_a_verifier", libelle: "date du jour inconnue : état d'étalonnage non calculable" };
  }
  if (dernier > jour) {
    return { ...base, etat: "date_a_verifier", libelle: `date d'étalonnage dans le futur (${dateFr(dernier)}) : à vérifier` };
  }
  if (!periodicite) {
    return { ...base, etat: "periodicite_inconnue", libelle: `étalonné le ${dateFr(dernier)}, périodicité non renseignée : échéance inconnue` };
  }
  const echeance = ajouterMois(dernier, periodicite.mois);
  const relance = ajouterMois(dernier, periodicite.mois - 1);
  const r = { ...base, echeance, relance };
  if (jour >= echeance) return { ...r, etat: "expire", libelle: `étalonnage expiré depuis le ${dateFr(echeance)}` };
  if (jour >= relance) return { ...r, etat: "bientot", libelle: `étalonnage à refaire avant le ${dateFr(echeance)}` };
  return { ...r, etat: "a_jour", libelle: `étalonnage à jour, prochain avant le ${dateFr(echeance)}` };
}

/** Vrai si l'étalonnage est valable à cette date (à jour ou à refaire bientôt). */
export function etalonnageValable(outil, aujourdhui) {
  const e = etatEtalonnage(outil, aujourdhui).etat;
  return e === "a_jour" || e === "bientot";
}

const nomOutil = (o) => [texte(o?.code), texte(o?.nom)].filter(Boolean).join(" ") || "détecteur sans code";

/** Raison pour laquelle un détecteur ne compte pas ("" s'il compte). */
function raisonDetecteur(o, aujourdhui) {
  if (texte(o?.etat) === "hs") return "hors service";
  if (o?.manquant === true) return "manquant au dernier audit";
  if (!etalonnageValable(o, aujourdhui)) return etatEtalonnage(o, aujourdhui).libelle;
  return "";
}

/**
 * Une mise en service peut-elle être validée à cette date, côté outillage ?
 * Faux s'il n'y a aucun détecteur de fuites étalonné à jour (ni hors service,
 * ni manquant au dernier audit). `outillage` = lignes de la table materiel.
 * Retour : { possible, raison, detecteursValables }.
 *   raison : "" si possible, sinon la phrase à afficher et à envoyer au
 *            responsable.
 */
export function peutMettreEnService(outillage, aujourdhui) {
  const detecteurs = (Array.isArray(outillage) ? outillage : []).filter(estDetecteur);
  if (detecteurs.length === 0) {
    return {
      possible: false,
      raison: "Mise en service bloquée : aucun détecteur de fuites n'est enregistré dans l'outillage fluides (module Matériel).",
      detecteursValables: [],
    };
  }
  const valables = detecteurs.filter((o) => !raisonDetecteur(o, aujourdhui));
  if (valables.length > 0) return { possible: true, raison: "", detecteursValables: valables };
  const details = detecteurs.map((o) => `${nomOutil(o)} (${raisonDetecteur(o, aujourdhui)})`).join(", ");
  return {
    possible: false,
    raison: `Mise en service bloquée : aucun détecteur de fuites étalonné à jour — ${details}.`,
    detecteursValables: [],
  };
}

/**
 * Outils dont l'étalonnage est à relancer à cette date : à refaire bientôt,
 * expiré ou date non renseignée (pour les relances de la tâche 4.3).
 */
export function etalonnagesARelancer(outillage, aujourdhui) {
  return (Array.isArray(outillage) ? outillage : [])
    .filter(estOutillageFluides)
    .map((o) => ({ outil: o, ...etatEtalonnage(o, aujourdhui) }))
    .filter((x) => x.etat === "bientot" || x.etat === "expire" || x.etat === "date_inconnue");
}

const ORDRE_ETATS = ["expire", "date_inconnue", "date_a_verifier", "bientot", "periodicite_inconnue", "a_jour"];

/**
 * Liste de l'outillage fluides pour l'affichage : chaque outil avec son état
 * d'étalonnage, les plus urgents d'abord (détecteurs en tête à égalité).
 */
export function syntheseOutillage(outillage, aujourdhui) {
  return (Array.isArray(outillage) ? outillage : [])
    .filter(estOutillageFluides)
    .map((o) => ({ outil: o, type: libelleTypeOutillage(o.outillage_fluides), ...etatEtalonnage(o, aujourdhui) }))
    .sort((a, b) =>
      comparer(ORDRE_ETATS.indexOf(a.etat), ORDRE_ETATS.indexOf(b.etat))
      || comparer(estDetecteur(a.outil) ? 0 : 1, estDetecteur(b.outil) ? 0 : 1)
      || comparer(texte(a.outil.code), texte(b.outil.code)));
}

// ─── Saisie (formulaire de l'outil) ↔ colonnes de la table materiel ────────

/** Champs de saisie à partir d'une ligne materiel. */
export function saisieOutillageDepuisLigne(ligne) {
  const p = Number(ligne?.periodicite_etalonnage_mois);
  return {
    outillage_fluides: typeDe(texte(ligne?.outillage_fluides)) ? texte(ligne.outillage_fluides) : "",
    numero_serie: texte(ligne?.numero_serie),
    date_dernier_etalonnage: dateIso(ligne?.date_dernier_etalonnage) || "",
    periodicite_etalonnage_mois: Number.isInteger(p) && p > 0 ? String(p) : "",
    certificat_etalonnage: texte(ligne?.certificat_etalonnage),
  };
}

/** Erreurs de saisie (tableau de phrases, vide si tout va bien). */
export function erreursSaisieOutillage(saisie, aujourdhui) {
  const e = [];
  const type = texte(saisie?.outillage_fluides);
  if (type && !typeDe(type)) e.push("Type d'outillage fluides inconnu.");
  const d = texte(saisie?.date_dernier_etalonnage);
  if (d && !lireDate(d)) e.push("Date du dernier étalonnage illisible.");
  else if (d && dateIso(aujourdhui) && d.slice(0, 10) > dateIso(aujourdhui)) e.push("La date du dernier étalonnage ne peut pas être dans le futur.");
  const p = texte(saisie?.periodicite_etalonnage_mois);
  if (p && !(/^\d+$/.test(p) && Number(p) >= PERIODICITE_MIN && Number(p) <= PERIODICITE_MAX)) {
    e.push(`La périodicité d'étalonnage doit être un nombre entier de mois entre ${PERIODICITE_MIN} et ${PERIODICITE_MAX}.`);
  }
  return e;
}

/**
 * Colonnes à écrire dans materiel. Un outil qui n'est pas de l'outillage
 * fluides garde son n° de série, mais ses données d'étalonnage sont vidées.
 */
export function colonnesOutillage(saisie) {
  const type = typeDe(texte(saisie?.outillage_fluides)) ? texte(saisie.outillage_fluides) : null;
  const p = texte(saisie?.periodicite_etalonnage_mois);
  return {
    outillage_fluides: type,
    numero_serie: texte(saisie?.numero_serie) || null,
    date_dernier_etalonnage: type ? dateIso(saisie?.date_dernier_etalonnage) : null,
    periodicite_etalonnage_mois: type && /^\d+$/.test(p) ? Number(p) : null,
    certificat_etalonnage: type ? texte(saisie?.certificat_etalonnage) || null : null,
  };
}
