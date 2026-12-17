// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — écran d'import du relevé (tâche 6) : règles PURES
// (aucun accès Supabase, aucune horloge, aucun effet de bord).
// Façade navigateur : importPlan.js. Vérifié par
// scripts/verif-division-ecran-import.mjs.
//
// `executerImport` est LA fonction lancée par le worker (importDxf.worker.js)
// et par le test de bout en bout : un seul chemin, le moteur d'import
// (src/Division/import/importDxf.mjs, `importerDxf` puis `etatDepuisImport`).
// Aucun recalcul ici : les surfaces, contours et statuts viennent du moteur.
// ─────────────────────────────────────────────────────────────────────────────
import { importerDxf, etatDepuisImport, lireDxf } from "../../import/importDxf.mjs";
import { profilImapper, estCorrespondanceImapper } from "../../import/profilImapper.mjs";
import { TYPES_PLAN } from "../vocabulaire.mjs";

export const UNITES_PROPOSEES = Object.freeze([
  { valeur: "mm", libelle: "millimètres (mm)" },
  { valeur: "cm", libelle: "centimètres (cm)" },
  { valeur: "m", libelle: "mètres (m)" },
]);

/** Types proposés pour la correspondance des calques (ceux du moteur, classification.mjs). */
export const TYPES_CORRESPONDANCE = Object.freeze([
  { valeur: "WALL", libelle: "Mur" },
  { valeur: "DOOR", libelle: "Porte" },
  { valeur: "WINDOW", libelle: "Fenêtre" },
  { valeur: "ROOM", libelle: "Pièce" },
  { valeur: "OPENING", libelle: "Ouverture" },
]);

/**
 * Correspondance normalisée { calque: type } : entrées vides retirées ;
 * aucune entrée → null (comme l'original : sans correspondance et correspondance
 * vide donnent la même clé d'options).
 */
export function normaliserCorrespondance(c) {
  if (!c || typeof c !== "object") return null;
  const e = Object.entries(c).filter(([k, v]) => String(k).trim() && v);
  return e.length ? Object.fromEntries(e) : null;
}

/** Options d'import normalisées : { unites, correspondance, groupePlan } (null = non précisé). */
export function optionsImport({ unites = null, correspondance = null, groupePlan = null } = {}) {
  return { unites: unites || null, correspondance: normaliserCorrespondance(correspondance), groupePlan: groupePlan || null };
}

/** Options relues depuis la clé enregistrée d'un import (division_imports.cle_options) ; illisible → options vides. */
export function optionsDeCle(cle) {
  try {
    const o = JSON.parse(cle || "{}");
    return optionsImport({ unites: o.unites, correspondance: o.correspondance, groupePlan: o.groupe_plan });
  } catch (e) { return optionsImport(); }
}

/**
 * Calques du fichier d'après le rapport du moteur (rapport.layers) :
 * [{ calque, elements, classements: { IDENTIFIED: n, … } }], par nom.
 */
export function calquesDuRapport(rapport) {
  return (rapport?.layers || []).map((l) => ({
    calque: l.layer,
    elements: l.entities ?? Object.values(l.classifications || {}).reduce((a, b) => a + b, 0),
    classements: l.classifications || {},
  })).sort((a, b) => a.calque.localeCompare(b.calque, "fr", { numeric: true }));
}

const trie = (v) => (v && typeof v === "object" && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, trie(v[k])])) : v);

/**
 * Clé stable des options (colonne division_imports.cle_options) : le même
 * fichier importé avec les mêmes options renvoie la tentative déjà enregistrée.
 */
export function cleOptions(options) {
  const o = optionsImport(options);
  return JSON.stringify(trie({ correspondance: o.correspondance, groupe_plan: o.groupePlan, unites: o.unites }));
}

/**
 * Import d'un DXF par le moteur → { ok, import, etat, erreur }.
 * `octets` : Uint8Array / ArrayBuffer (ou texte). Une erreur du moteur
 * ({ code, message, … }) est renvoyée telle quelle ; une panne imprévue
 * devient IMPORT_INTERNAL_ERROR (jamais un import « vide »).
 */
export function executerImport(octets, options = {}) {
  const o = optionsImport(options);
  // Relevé iMapper reconnu et aucune correspondance saisie : la correspondance
  // iMapper connue est appliquée, par le même chemin qu'une correspondance saisie.
  const profil = options?.profilAuto && !o.correspondance ? profilDuFichier(octets) : null;
  if (profil) o.correspondance = { ...profil.correspondance };
  const avecProfil = (res) => (options?.profilAuto ? { ...res, profil } : res);
  let r;
  try {
    r = importerDxf(octets, o);
  } catch (e) {
    return avecProfil({ ok: false, import: null, etat: null, erreur: { code: "IMPORT_INTERNAL_ERROR", message: `Lecture impossible : ${e?.message || e}`, recoverable: false } });
  }
  if (!r.ok) return avecProfil({ ok: false, import: null, etat: null, erreur: r.erreur });
  return avecProfil({ ok: true, import: r.import, etat: etatDepuisImport(r.import), erreur: null });
}

/**
 * Profil iMapper du fichier (profilImapper.mjs) d'après les calques de ses
 * entités, ou null (fichier non iMapper, ou illisible : l'import dira pourquoi).
 */
export function profilDuFichier(octets) {
  try {
    const d = typeof octets === "string" ? octets : octets instanceof Uint8Array ? octets : new Uint8Array(octets);
    const doc = lireDxf(d);
    return profilImapper(new Set(doc.entites.map((e) => String(e.layer))));
  } catch (e) { return null; }
}

/**
 * Correspondance enregistrée avec un import, séparée en { saisie, auto } :
 * exactement celle du profil iMapper → réglage automatique (rien de saisi).
 */
export function separerCorrespondance(c) {
  const n = normaliserCorrespondance(c);
  return estCorrespondanceImapper(n) ? { saisie: null, auto: n } : { saisie: n, auto: null };
}

/** Annonce du réglage automatique : « Relevé iMapper reconnu : … (pièces : A-AREA-ONE-POLYLINE, murs : A-WALL). » */
export function texteProfilImapper(correspondance) {
  const parType = {};
  for (const [calque, type] of Object.entries(correspondance || {})) (parType[type] ||= []).push(calque);
  const ordre = ["ROOM", "WALL", "DOOR", "WINDOW", "OPENING"];
  const morceaux = ordre.filter((t) => parType[t]).map((t) => `${(TYPES_PLAN[t] || t).toLowerCase()}s : ${parType[t].join(", ")}`);
  return `Relevé iMapper reconnu : calques réglés automatiquement (${morceaux.join(", ")}).`;
}

/** Groupes de plans détectés par l'import (rapport.plan_groups). */
export const groupesPlans = (imp) => (imp?.rapport?.plan_groups || []);

/** Vrai si le fichier contient plusieurs plans et qu'aucun n'a été choisi : il faut demander lequel. */
export const choixPlanNecessaire = (imp) => groupesPlans(imp).length > 1 && !imp?.rapport?.selected_plan_group;

/** Nom iMapper déduit du nom de calque « …Plan_n » (présenté comme une déduction). */
export function nomImapper(groupe) {
  for (const l of groupe?.layers || []) {
    const m = /Plan_(\d+)$/i.exec(l);
    if (m) return `Plan ${m[1]}`;
  }
  return null;
}

/** L'erreur demande-t-elle l'unité du dessin ? */
export const uniteDemandee = (erreur) => erreur?.code === "IMPORT_UNITS_UNKNOWN";

/** Texte d'une erreur d'import pour l'écran : « message (CODE) ». */
export function texteErreur(erreur) {
  if (!erreur) return "Erreur inconnue.";
  const code = erreur.code ? ` (${erreur.code})` : "";
  return `${erreur.message || "Import impossible."}${code}`;
}

/**
 * Niveau au format du moteur (analyserPlan / sortie paramétrique) depuis la
 * ligne division_niveaux. Une valeur vide reste null (inconnue), jamais 0.
 */
export function niveauMoteur(niveau, version = 1) {
  const n = (v) => (v === null || v === undefined || v === "" ? null : Number(v));
  return {
    id: niveau?.id ?? null, label: niveau?.libelle ?? null,
    elevation_m: n(niveau?.altitude_m), floor_thickness_m: n(niveau?.epaisseur_plancher_m), ceiling_height_m: n(niveau?.hsp_m),
    z_order: niveau?.ordre ?? 0, plan_version: version,
  };
}

/** Résumé des changements enregistré avec la version IMPORT. */
export function resumeVersionImport(imp, nomFichier) {
  const r = imp?.rapport || {};
  return {
    fichier: nomFichier || null,
    groupe_plan: r.selected_plan_group ?? null,
    plans_detectes: groupesPlans(imp).length,
    elements: imp?.elements?.length ?? 0,
    par_classification: r.elements_by_classification || {},
  };
}
