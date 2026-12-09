// Vocabulaire des usages et lecture de la saisie (catalogue /catalog/usages de Profero Plan, et ce que
// l'écran des usages affiche pour chaque pièce). Module pur.
//
// Règle d'affichage : une pièce sans usage enregistré est « Inconnu » — jamais un usage par défaut.

import { aire } from "../geometrie/geometrie.mjs";
import { USE_LABELS, USE_STATUSES } from "../regles/proReferentiel.mjs";
import { poly } from "../redecoupage/etat.mjs";

export { USE_LABELS, USE_STATUSES };
export const LIBELLE_INCONNU = "Inconnu";
export const USE_STATUS_LABELS = {
  EXISTING_CONFIRMED: "Usage existant confirmé", PROPOSED: "Usage proposé", PROJECTED_CONFIRMED: "Usage projeté confirmé",
};

/** Catalogue des usages (même contenu que GET /api/catalog/usages). */
export function catalogueUsages() {
  return { usages: Object.entries(USE_LABELS).map(([code, label]) => ({ code, label })),
    statuses: USE_STATUSES.map((code) => ({ code, label: USE_STATUS_LABELS[code] })) };
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Usage de chaque espace d'un état de variante, pour l'écran : lot, surface, usage (null = inconnu),
 * statut ENREGISTRÉ (null si inconnu ou si aucun statut n'est enregistré, par exemple la circulation
 * commune posée par la copie de travail : « Confirmer » ne la toucherait pas, elle n'est donc pas
 * présentée comme « proposée »),
 * verrou, usage à revoir (actualisation sur un relevé modifié). Ordre : lot, puis identifiant.
 */
export function usagesDesEspaces(state) {
  const verrous = new Set(state.use_locked ?? []);
  return Object.keys(state.spaces).map((id) => {
    const usage = state.uses?.[id] ?? null;
    return {
      id, lot: state.assignments?.[id] ?? null, surface_m2: aire(poly(state.spaces[id].polygon)), usage,
      libelle: usage ? USE_LABELS[usage] ?? usage : LIBELLE_INCONNU,
      statut: usage ? state.use_status?.[id] ?? null : null,
      verrouille: verrous.has(id), a_revoir: state.use_review?.[id] ?? null,
    };
  }).sort((a, b) => cmp(a.lot ?? "￿", b.lot ?? "￿") || cmp(a.id, b.id));
}

/** Compteurs de la saisie : { total, inconnus, proposes, confirmes, existants, sans_statut, verrouilles, a_revoir }. */
export function bilanSaisie(state) {
  const l = usagesDesEspaces(state);
  return {
    total: l.length, inconnus: l.filter((x) => !x.usage).length, proposes: l.filter((x) => x.statut === "PROPOSED").length,
    confirmes: l.filter((x) => x.statut === "PROJECTED_CONFIRMED").length, existants: l.filter((x) => x.statut === "EXISTING_CONFIRMED").length,
    sans_statut: l.filter((x) => x.usage && !x.statut).length,
    verrouilles: l.filter((x) => x.verrouille).length, a_revoir: l.filter((x) => x.a_revoir).length,
  };
}

// Opérations de saisie (exécutées par redecoupage/operations.mjs, mêmes refus que l'original). Écrites comme
// l'API de Profero Plan les enregistre : sans champ vide (« Inconnu » = pas de champ use).
export const opUsage = (spaceId, usage, statut = "PROJECTED_CONFIRMED") => (usage
  ? { op: "set_use", space_id: spaceId, use: usage, status: statut } : { op: "set_use", space_id: spaceId, status: statut });
export const opVerrou = (spaceId, verrouille) => ({ op: "lock_use", space_id: spaceId, locked: verrouille });
export const opConfirmerProposes = (ids = null) => (ids?.length ? { op: "confirm_uses", space_ids: ids } : { op: "confirm_uses" });
export const opRevus = () => ({ op: "review_uses" });
