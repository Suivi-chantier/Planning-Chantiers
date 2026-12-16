// src/Invest/crm/tacheEtat.mjs — Préparation des écritures d'état d'une tâche de mission (invest_mission_actions).
//
// Projet completion-avancement, tâche 2 : cocher une tâche sur place (faite / non concerné / rouvrir).
// Module PUR : aucun accès Supabase, aucune horloge (l'instant est passé en paramètre), aucun effet de bord.
//
// Référence : la mission complète (src/Invest/CRM.jsx, updateAction) — c'est elle qui fixe la règle des dates :
//   - passage à « fait » : completed_at = maintenant ;
//   - sortie de « fait » (rouvrir) : completed_at = null ;
//   - autre changement de statut : completed_at inchangé ;
//   - toujours : updated_at = maintenant.
// updateAction utilise horodatageStatut() ci-dessous : les deux écritures sont identiques par construction.
// Jamais de suppression : une tâche se ferme (« fait », « non_concerne ») ou se rouvre (« a_faire »).

/** Statuts permis par la base (contrainte invest_mission_actions_status_check). */
export const STATUTS_TACHE = Object.freeze(["a_faire", "en_cours", "fait", "bloque", "non_concerne"]);
/** Statuts d'une tâche encore ouverte (mêmes que dossierVue.tachesParEtape). */
export const STATUTS_TACHE_OUVERTE = Object.freeze(["a_faire", "en_cours", "bloque"]);

/** Gestes possibles sur une tâche, depuis le panneau d'étape. */
export const GESTES_TACHE = Object.freeze({
  faite: Object.freeze({ cle: "faite", statut: "fait", libelle: "Faite", message: "passée « faite »" }),
  non_concerne: Object.freeze({ cle: "non_concerne", statut: "non_concerne", libelle: "Non concerné", message: "passée « non concerné »" }),
  rouvrir: Object.freeze({ cle: "rouvrir", statut: "a_faire", libelle: "Rouvrir", message: "rouverte" }),
});

/** Dates posées avec un changement de statut (règle de la mission complète). */
export function horodatageStatut(ancienStatut, nouveauStatut, maintenantIso) {
  if (nouveauStatut === "fait") return { completed_at: maintenantIso };
  if (ancienStatut === "fait") return { completed_at: null };
  return {};
}

/** Patch complet d'un changement de statut : { status, [completed_at], updated_at }. */
export function patchStatutTache(ancienStatut, nouveauStatut, maintenantIso) {
  return { status: nouveauStatut, ...horodatageStatut(ancienStatut, nouveauStatut, maintenantIso), updated_at: maintenantIso };
}

/** Gestes proposés pour une tâche : ouverte → faite / non concerné ; faite ou non concernée → rouvrir. */
export function gestesTache(tache) {
  const s = tache?.status;
  if (STATUTS_TACHE_OUVERTE.includes(s)) return [GESTES_TACHE.faite, GESTES_TACHE.non_concerne];
  if (s === "fait" || s === "non_concerne") return [GESTES_TACHE.rouvrir];
  return [];
}

const instantValide = (v) => typeof v === "string" && v.trim() !== "" && !Number.isNaN(Date.parse(v));

/**
 * Prépare l'écriture d'un geste sur une tâche.
 * @returns {{ patch: object|null, erreur: string }}  erreur non vide = rien à écrire.
 */
export function preparerGesteTache(tache, cleGeste, maintenantIso) {
  if (!tache?.id) return { patch: null, erreur: "Tâche introuvable." };
  if (!instantValide(maintenantIso)) return { patch: null, erreur: "Heure de l'enregistrement manquante." };
  const g = GESTES_TACHE[cleGeste];
  if (!g) return { patch: null, erreur: `Geste inconnu : ${cleGeste}.` };
  if (!gestesTache(tache).some((x) => x.cle === g.cle)) {
    return { patch: null, erreur: `« ${g.libelle} » n'est pas possible pour une tâche au statut « ${tache.status ?? "inconnu"} ».` };
  }
  return { patch: patchStatutTache(tache.status, g.statut, maintenantIso), erreur: "" };
}

/**
 * « Faire le point » : tâches cochées dans « Ce qui a été fait ».
 * Ne garde que les identifiants de tâches réellement ouvertes ; toutes reçoivent le même patch « fait »
 * (aucune n'était « fait », donc même règle de dates pour toutes).
 * @returns {{ ids: string[], patch: object|null, erreur: string }}
 */
export function preparerTachesFaites(ouvertes = [], idsCoches = [], maintenantIso) {
  const coches = new Set(idsCoches);
  const ids = ouvertes.filter((t) => t?.id && coches.has(t.id) && STATUTS_TACHE_OUVERTE.includes(t.status)).map((t) => t.id);
  if (!ids.length) return { ids: [], patch: null, erreur: "" };
  if (!instantValide(maintenantIso)) return { ids: [], patch: null, erreur: "Heure de l'enregistrement manquante." };
  return { ids, patch: patchStatutTache("a_faire", "fait", maintenantIso), erreur: "" };
}

/** Tâches ouvertes restantes (non cochées) : celles que « Terminée » peut passer « non concerné ». */
export function tachesNonCochees(ouvertes = [], idsCoches = []) {
  const coches = new Set(idsCoches);
  return ouvertes.filter((t) => t?.id && !coches.has(t.id));
}
