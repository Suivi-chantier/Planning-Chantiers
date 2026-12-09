// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — redécoupage mode B : passage entre une variante du
// moteur (redecoupage/) et ses lignes en base (division_variantes,
// division_revisions). Module pur, partagé par les écrans (mode B, usages).
//
// L'ordre des clés de l'état compte pour le moteur (ex. correspondances
// pièces → espaces lors de l'actualisation) et une colonne jsonb le perd : il
// est enregistré dans l'état sous `_ordre_cles` et rétabli à la lecture.
// Vérifié par scripts/verif-division-ecran-mode-b.mjs (9 parcours du vrai
// Profero Plan rejoués à travers un client qui range les clés comme jsonb).
// ─────────────────────────────────────────────────────────────────────────────
import { revision, tete } from "./revisions.mjs";

export const CLE_ORDRE = "_ordre_cles";
const CLE_ETAT = "_etat"; // ordre des clés de l'état lui-même
const DICTS = ["spaces", "circulations", "partitions", "doors", "assignments", "uses", "use_status", "use_review"];
export function etatPourBase(st) {
  return { ...st, [CLE_ORDRE]: { [CLE_ETAT]: Object.keys(st), ...Object.fromEntries(DICTS.filter((k) => st[k] && typeof st[k] === "object").map((k) => [k, Object.keys(st[k])])) } };
}
export function etatDepuisBase(etat) {
  if (!etat) return null;
  const { [CLE_ORDRE]: ordre, ...st } = etat;
  const { [CLE_ETAT]: haut = [], ...dicts } = ordre ?? {};
  for (const [k, cles] of Object.entries(dicts)) if (st[k]) st[k] = Object.fromEntries(cles.filter((c) => c in st[k]).map((c) => [c, st[k][c]]));
  return Object.fromEntries([...haut.filter((k) => k in st), ...Object.keys(st).filter((k) => !haut.includes(k))].map((k) => [k, st[k]]));
}

/** Lignes division_variantes + division_revisions → variante du moteur (révisions non courantes sans état si lues « légères »). */
export function varianteDepuisLignes(l, revisions) {
  return {
    id: l.id, level_id: l.niveau_id, source_scenario_id: l.scenario_source_id, plan_version: l.version_plan, state_version: l.version_etat,
    label: l.libelle, origin: l.origine, batch_id: l.lot_generation_id, rank: l.rang, template: l.gabarit, params: l.parametres,
    version: l.version, current_revision: l.revision_courante, redo_stack: l.pile_retablir ?? [], saved_revision: l.revision_enregistree,
    created_at: l.created_at, updated_at: l.updated_at,
    revisions: [...revisions].sort((a, b) => a.revision - b.revision).map((r) => ({ revision: r.revision, parent_revision: r.revision_parent,
      operation: r.operation, state: etatDepuisBase(r.etat ?? null), evaluation: r.evaluation ?? null, issues: r.problemes ?? [], basis: r.base ?? null })),
  };
}

const jsonPur = (x) => JSON.parse(JSON.stringify(x ?? null, (k, v) => (v === Infinity ? "Infinity" : v === -Infinity ? "-Infinity" : v)));
/** Révision → charge utile de division_creer_variante / division_ajouter_revision. */
export const ligneRevision = (r) => ({ operation: jsonPur(r.operation), etat: jsonPur(etatPourBase(r.state)), evaluation: jsonPur(r.evaluation),
  problemes: jsonPur(r.issues ?? []), base: jsonPur(r.basis) });
/** Variante nouvelle (révision 1) → { variante, revision } pour division_creer_variante. */
export function lignesNouvelleVariante(v, etudeId) {
  return {
    variante: { etude_id: etudeId, niveau_id: v.level_id, scenario_source_id: v.source_scenario_id, version_plan: v.plan_version,
      version_etat: v.state_version, libelle: v.label, origine: v.origin, lot_generation_id: v.batch_id, rang: v.rank,
      parametres: jsonPur(v.params), gabarit: jsonPur(v.template) },
    revision: ligneRevision(revision(v, 1)),
  };
}
/** Dernière révision créée (celle qu'une opération ou une actualisation vient d'ajouter). */
export const derniereRevision = (v) => revision(v, tete(v));

/** Champs du pointeur à écrire après annuler / rétablir / enregistrer (la variante d'avant → celle d'après). */
export function champsPointeur(avant, apres) {
  const out = {};
  if (apres.current_revision !== avant.current_revision) out.revision_courante = apres.current_revision;
  if (JSON.stringify(apres.redo_stack) !== JSON.stringify(avant.redo_stack)) out.pile_retablir = apres.redo_stack;
  if (apres.saved_revision !== avant.saved_revision) out.revision_enregistree = apres.saved_revision;
  if (apres.label !== avant.label) out.libelle = apres.label;
  if (apres.plan_version !== avant.plan_version) out.version_plan = apres.plan_version;
  if (apres.state_version !== avant.state_version) out.version_etat = apres.state_version;
  return out;
}
