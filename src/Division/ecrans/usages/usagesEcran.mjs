// Écran « Usages » de la page Plan v2 — fonctions pures (aucune base, aucune horloge) :
// passage entre les lignes division_variantes / division_revisions et les variantes du module
// redecoupage/, contexte de calcul (ce que Profero Plan lit en base dans _env et basis), copie de
// travail d'un scénario retenu, superposition des usages sur le plan.

import { baseDeCalcul, etatInitial, evaluer, normaliserParametresB, nouvelleVariante, parametresBEnregistres } from "../../redecoupage/redecoupage.mjs";
import { contexteNiveau } from "../../releve/rattachement.mjs";
import { CLASS, USE_LABELS, USE_STATUS_LABELS, usagesDesEspaces } from "../../usages/usages.mjs";
import { gammeEtPoids, niveauGenerateur, statutNiveauGenerateur } from "../decoupes/decoupes.mjs";

export const ORIGINE = { MANUAL: "copie de travail", GENERATED: "redécoupage", USAGES: "affectation proposée" };
export const fmt = (x, d = 1) => (x === null || x === undefined || !Number.isFinite(x) ? "inconnue" : x.toFixed(d).replace(".", ","));

/** Variante JS (module redecoupage) depuis sa ligne et sa révision courante. */
export function varianteDepuisLignes(l, rev) {
  return {
    id: l.id, level_id: l.niveau_id, source_scenario_id: l.scenario_source_id ?? null, plan_version: l.version_plan,
    state_version: l.version_etat, label: l.libelle, origin: l.origine, batch_id: l.lot_generation_id ?? null, rank: l.rang ?? null,
    template: l.gabarit ?? null, params: l.parametres ?? {}, version: l.version, current_revision: l.revision_courante,
    redo_stack: l.pile_retablir ?? [], saved_revision: l.revision_enregistree ?? null,
    revisions: rev ? [{ revision: rev.revision, parent_revision: rev.revision_parent ?? null, operation: rev.operation ?? null,
      state: rev.etat, evaluation: rev.evaluation, issues: rev.problemes ?? [], basis: rev.base ?? null }] : [],
  };
}

/** Révision → colonnes de division_revisions (division_ajouter_revision / division_creer_variante). */
export const ligneRevision = (r) => ({ operation: r.operation ?? null, etat: r.state, evaluation: r.evaluation, problemes: r.issues ?? [], base: r.basis ?? null });

/** Nouvelle variante (révision 1) → arguments de division_creer_variante. */
export function lignesNouvelleVariante(v, etudeId) {
  return {
    variante: { etude_id: etudeId, niveau_id: v.level_id, scenario_source_id: v.source_scenario_id, version_plan: v.plan_version,
      version_etat: v.state_version, libelle: v.label, origine: v.origin, lot_generation_id: v.batch_id, rang: v.rank,
      parametres: v.params, gabarit: v.template },
    revision: ligneRevision(v.revisions[0]),
  };
}

/**
 * Contexte de calcul d'une variante (_env et basis de Profero Plan) à partir de ce que l'écran a lu :
 * plan de la version de la variante, niveau, validations, réglages des gammes et des règles PRO, fiches du
 * relevé. → { argsEnv: [plan, niveau, statut, generation, gamme, survey], poids, reglagesPro, base }.
 * Autres niveaux du bâtiment : non lus ici (la base de calcul les note vides).
 */
export function contexteCalcul({ versionPlan, niveau, validations, reglagesGammes, reglagesPro, ficheNiveau, ficheBatiment, params }) {
  const rp = normaliserParametresB(params ?? {});
  const generation = rp.generation;
  const { gamme, poids } = gammeEtPoids(reglagesGammes?.config ?? null, generation);
  const n = niveauGenerateur(niveau, versionPlan);
  const survey = contexteNiveau({ levelId: niveau.id, ficheNiveau: ficheNiveau ? { data: ficheNiveau.donnees } : null,
    ficheBatiment: ficheBatiment ? { data: ficheBatiment.donnees } : null,
    niveaux: [{ id: niveau.id, elevation_m: n.elevation_m, alignment: ficheNiveau?.rattachement ?? null }] });
  const base = baseDeCalcul({ plan_version: versionPlan.version,
    niveau: { elevation_m: n.elevation_m, ceiling_height_m: n.ceiling_height_m, floor_thickness_m: niveau.epaisseur_plancher_m ?? null },
    fiche_niveau: ficheNiveau?.version ?? 0, fiche_batiment: ficheBatiment?.version ?? 0,
    version_gammes: reglagesGammes?.version ?? 0, version_regles_pro: reglagesPro?.version ?? 0 });
  return { argsEnv: [versionPlan.etat, n, statutNiveauGenerateur(versionPlan, validations), generation, gamme, survey], poids,
    reglagesPro: reglagesPro?.reglages ?? {}, base, rp };
}

/**
 * Copie de travail d'un scénario retenu (create_from_scenario) : pièces du plan, lots du scénario.
 * scenario : ligne division_scenarios avec ses lots ; generation : sa ligne division_generations.
 */
export function copieDeTravail({ env, poids, base, scenario, generation, niveauId }) {
  const rp = normaliserParametresB({ generation: generation.parametres });
  const units = (scenario.lots ?? []).map((l) => ({ label: l.libelle, rooms: l.pieces }));
  const st = etatInitial(env, units, scenario.circulations ?? [], rp.partition_thickness_m);
  return nouvelleVariante({ id: null, level_id: niveauId, source_scenario_id: scenario.id, plan_version: env.level.plan_version,
    state_version: env.level.state_version, label: `Variante de ${scenario.libelle}`, origin: "MANUAL",
    params: parametresBEnregistres(rp), state: st, evaluation: evaluer(st, env, poids),
    operation: { op: "copy_scenario", scenario_id: scenario.id }, base });
}

const COULEUR_CLASSE = { L: "#2563eb", LK: "#2563eb", B: "#16a34a", K: "#d97706", W: "#0891b2", T: "#0891b2", U: "#0891b2",
  E: "#9333ea", D: "#9333ea", S: "#64748b" };
const centre = (anneau) => {
  const xs = anneau.map((p) => p[0]);
  const ys = anneau.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};

/** Espaces de la variante sur le plan : couleur par usage, « Inconnu » en blanc pointillé, pièce choisie en rouge. */
export function superpositionUsages(state, choisie = null) {
  return usagesDesEspaces(state).map((x) => {
    const anneau = state.spaces[x.id].polygon.coordinates[0];
    const c = x.usage ? COULEUR_CLASSE[CLASS[x.usage]] ?? "#64748b" : "#ffffff";
    return { cle: x.id, genre: x.usage ? "unit" : "unassigned", polygones: [anneau], remplissage: c,
      trait: x.id === choisie ? "#dc2626" : x.usage ? c : "#9ca3af", tirets: x.usage ? null : [1, 3],
      libelle: `${x.lot ? `${x.lot} · ` : ""}${x.libelle}${x.statut === "PROPOSED" ? " (proposé)" : ""}`, point: centre(anneau) };
  });
}

/** Libellé court du statut d'une pièce : « — » sans usage ; « statut non enregistré » pour un usage sans statut. */
export const libelleStatut = (x) => (x.statut ? USE_STATUS_LABELS[x.statut] : x.usage ? "statut non enregistré" : "—");
export const OPTIONS_USAGE = Object.entries(USE_LABELS);

/** Résumé d'une proposition (carte) : usages listés, typologies par lot. */
export function resumeProposition(v) {
  const st = v.revisions[0].state;
  const t = v.template ?? {};
  return { typologies: Object.entries(t.typologies ?? {}).map(([l, ty]) => `${l} ${ty}`).join(", "),
    usages: Object.values(st.uses).filter((u) => u && u !== "CIRCULATION").map((u) => USE_LABELS[u] ?? u), architecture: t.architecture ?? null,
    why: t.why ?? [], score: v.revisions[0].evaluation?.score?.total ?? null };
}
