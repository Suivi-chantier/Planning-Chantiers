// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — rattachement d'une étude de découpe (projet
// visite-terrain-plan-decoupe, tâche 5a, décision de François du 16/12/2026).
//
// Une étude est rattachée à un BIEN (Profero Invest, avant l'achat) OU à une
// OPÉRATION (Rénovation, l'immeuble) — exactement l'un des deux, plus jamais à
// un chantier (un chantier = un logement, il n'existe qu'après la découpe).
// Quand un bien est devenu une opération (operations.invest_bien_id), l'étude
// reste sur le bien et s'affiche aussi depuis l'opération : rien n'est recopié.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade navigateur : rattachementEtude.js. Couvert par
// scripts/verif-plan-etude-operation-base.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { libelleBien, adresseBien } from "../visite/repriseVisite.mjs";

export const GROUPE_BIENS = "Biens Invest";
export const GROUPE_OPERATIONS = "Opérations Réno";
export const TYPES_RATTACHEMENT = Object.freeze(["bien", "operation"]);

const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());

/** Libellé d'une opération : « Nom — adresse » (adresse seulement si connue). */
export function libelleOperation(op) {
  const nom = texte(op?.nom) || "Opération sans nom";
  const adr = texte(op?.adresse);
  return adr && adr.toLowerCase() !== nom.toLowerCase() ? `${nom} — ${adr}` : nom;
}

/** Libellé d'un bien dans la liste : « Référence — adresse ». */
export function libelleBienListe(bien) {
  const lib = libelleBien(bien);
  const adr = adresseBien(bien);
  return adr && adr !== lib ? `${lib} — ${adr}` : lib;
}

/** Valeur d'une option de la liste (« bien:<id> » / « operation:<id> »). */
export function valeurRattachement(type, id) {
  return TYPES_RATTACHEMENT.includes(type) && texte(id) ? `${type}:${texte(id)}` : "";
}

/** Valeur de la liste → { type, id } ou null. */
export function lireRattachement(valeur) {
  const v = texte(valeur);
  const i = v.indexOf(":");
  if (i <= 0) return null;
  const type = v.slice(0, i), id = v.slice(i + 1);
  return TYPES_RATTACHEMENT.includes(type) && id ? { type, id } : null;
}

const trier = (a, b) => a.libelle.localeCompare(b.libelle, "fr");

/**
 * Liste du sélecteur, en deux groupes : biens Invest non archivés, opérations
 * non archivées. → [{ groupe, type, options: [{ valeur, libelle }] }] (un
 * groupe vide garde sa place : l'écran dit pourquoi il est vide).
 */
export function groupesRattachement({ biens = [], operations = [] } = {}) {
  const b = (Array.isArray(biens) ? biens : []).filter((x) => x && x.id && !x.archive_le)
    .map((x) => ({ valeur: valeurRattachement("bien", x.id), libelle: libelleBienListe(x) })).sort(trier);
  const o = (Array.isArray(operations) ? operations : []).filter((x) => x && x.id && !x.archive_le)
    .map((x) => ({ valeur: valeurRattachement("operation", x.id), libelle: libelleOperation(x) })).sort(trier);
  return [
    { groupe: GROUPE_BIENS, type: "bien", options: b },
    { groupe: GROUPE_OPERATIONS, type: "operation", options: o },
  ];
}

/** Colonnes à écrire pour créer une étude sur ce rattachement (exactement une) ; null si invalide. */
export function champsRattachement(r) {
  if (!r || !texte(r.id)) return null;
  if (r.type === "bien") return { invest_bien_id: texte(r.id) };
  if (r.type === "operation") return { operation_id: texte(r.id) };
  return null;
}

/** Rattachement d'une étude (ligne division_etudes) → { type, id } ou null (étude d'avant le 16/12/2026 sans bien ni opération). */
export function rattachementDeLEtude(etude) {
  if (texte(etude?.invest_bien_id)) return { type: "bien", id: texte(etude.invest_bien_id) };
  if (texte(etude?.operation_id)) return { type: "operation", id: texte(etude.operation_id) };
  return null;
}

/**
 * Libellé d'un rattachement : « bien « X » (avant achat) » / « opération « Y » ».
 * Un bien ou une opération absent des listes (archivé, ou non visible) le dit.
 */
export function libelleRattachement(r, { biens = [], operations = [] } = {}) {
  if (!r) return "sans bien ni opération";
  if (r.type === "bien") {
    const b = (biens || []).find((x) => x && String(x.id) === String(r.id));
    return b ? `bien « ${libelleBien(b)} » (avant achat)` : "bien Invest archivé ou non visible";
  }
  const o = (operations || []).find((x) => x && String(x.id) === String(r.id));
  return o ? `opération « ${texte(o.nom) || "sans nom"} »` : "opération archivée ou non visible";
}

/** Deux rattachements identiques ? */
export function memeRattachement(a, b) {
  return !!a && !!b && a.type === b.type && String(a.id) === String(b.id);
}

/**
 * Où chercher les études d'une cible, l'étude suivant le passage bien → opération :
 *  - opération : ses études + celles du bien dont elle est issue (bienDeLOperation) ;
 *  - bien : ses études + celles des opérations qui en sont issues (operationsDuBien).
 * → { bienIds: [], operationIds: [] } sans doublon.
 */
export function ciblesEtudes(r, { bienDeLOperation = null, operationsDuBien = [] } = {}) {
  const bienIds = new Set(), operationIds = new Set();
  if (r?.type === "operation") {
    operationIds.add(String(r.id));
    if (texte(bienDeLOperation)) bienIds.add(texte(bienDeLOperation));
  } else if (r?.type === "bien") {
    bienIds.add(String(r.id));
    for (const id of Array.isArray(operationsDuBien) ? operationsDuBien : []) if (texte(id)) operationIds.add(texte(id));
  }
  return { bienIds: [...bienIds], operationIds: [...operationIds] };
}
