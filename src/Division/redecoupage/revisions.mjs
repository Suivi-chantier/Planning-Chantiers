// Variantes 3B versionnées en AJOUT SEUL — réécriture pure de la logique de
// app/persistence/redistribution.py de Profero Plan (révisions, aperçu, annuler / rétablir, sauvegarde,
// vue, base de calcul, comparaison au relevé courant, plan de rebasage, rebasage).
//
// Profero Plan lit et écrit sa base ; ici, la base est remplacée par des valeurs :
// - une variante est un objet { id, level_id, …, version, current_revision, redo_stack, saved_revision,
//   revisions: [{ revision, parent_revision, operation, state, evaluation, issues, basis }] } ;
// - chaque fonction qui « écrit » renvoie une NOUVELLE variante (l'entrée n'est jamais modifiée, les
//   révisions existantes ne changent jamais) ; un refus lève ErreurRevision et ne renvoie rien ;
// - ce que Profero Plan lit en base (environnement du niveau, base de calcul courante, états du plan,
//   fiches du relevé, réglages des règles PRO) est passé en argument par l'appelant.
// Les horodatages (created_at, updated_at) ne sont pas gérés ici : c'est l'affaire de la couche données.

import { archNote, evaluate as evaluerPro } from "../regles/proEvaluation.mjs";
import { effective } from "../regles/proReferentiel.mjs";
import { pyFloatRepr } from "../regles/pyCompat.mjs";
import { sha256Hex } from "../generateur/hachage.mjs";
import { ErreurOperation } from "./operations.mjs";
import { evaluer } from "./evaluation.mjs";
import { appliquer } from "./generateurB.mjs";
import {
  GROUP_LABEL, SURVEY_ENGINE_FIELDS, appliquerMisesAJour, changementsPlan, conflits, egal, references, usagesAReexaminer,
} from "./rebasage.mjs";

/** Refus d'une action sur une variante (code et message de Profero Plan). */
export class ErreurRevision extends Error {
  constructor(code, message, refs = null) {
    super(message);
    this.name = "ErreurRevision";
    this.code = code;
    this.refs = refs;
  }
}
const refus = (code, message, refs = null) => { throw new ErreurRevision(code, message, refs); };

const cloner = (x) => structuredClone(x);
const tronquer = (s, n) => Array.from(s).slice(0, n).join(""); // label[:100] de Python (points de code)
const tri = (l) => [...l].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

// ------------------------------------------------------------------------------ variantes et révisions

/**
 * Nouvelle variante (révision 1). `base` : base de calcul (voir baseDeCalcul). Les cloisons sans numéro
 * de révision reçoivent 1. Renvoie la variante (version 1, rien de sauvegardé).
 */
export function nouvelleVariante({
  id, level_id, source_scenario_id = null, plan_version, state_version = null, label, origin, batch_id = null,
  rank = null, template = null, params, state, evaluation, operation = null, base,
}) {
  const st = cloner(state);
  for (const p of Object.values(st.partitions)) if (!("revision" in p)) p.revision = 1;
  return {
    id, level_id, source_scenario_id, plan_version, state_version: state_version || plan_version, label: tronquer(label, 100),
    origin, batch_id, rank, template: template ?? null, params: cloner(params), version: 1, current_revision: 1,
    redo_stack: [], saved_revision: null,
    revisions: [{ revision: 1, parent_revision: null, operation: operation ?? null, state: st, evaluation: cloner(evaluation),
      issues: [], basis: cloner(base) }],
  };
}

/** Révision demandée (par défaut la révision courante) ; NOT_FOUND sinon. */
export function revision(v, rev = null) {
  const n = rev || v.current_revision;
  return v.revisions.find((r) => r.revision === n) ?? refus("NOT_FOUND", "Révision introuvable.");
}

/** Numéro de la dernière révision créée (_head). */
export const tete = (v) => v.revisions.reduce((m, r) => Math.max(m, r.revision), 0);

/** Verrou optimiste (_check) : la version annoncée doit être la version courante. */
export function verifierVersion(v, base) {
  if (v.version !== base) {
    refus("VERSION_CONFLICT", `La variante a changé (version ${v.version}, action basée sur ${base}). Rechargez : rien n'a été écrasé.`);
  }
}

/** Aperçu avant validation (preview) : opération appliquée en mémoire, rien n'est écrit. */
export function apercu(v, op, env, poids) {
  const cur = revision(v);
  let r;
  try {
    r = appliquer(cur.state, op, env);
  } catch (e) {
    if (!(e instanceof ErreurOperation)) throw e;
    return { accepted: false, error: { code: e.code, message: e.message, refs: e.refs } };
  }
  return { accepted: true, state: r.state, evaluation: evaluer(r.state, env, poids), issues: r.issues, created: r.created,
    removed: r.removed };
}

/**
 * Applique une opération (apply) : nouvelle révision n = tête + 1, pile de rétablissement vidée, version + 1.
 * Une opération refusée lève ErreurOperation (code, message, refs) et n'écrit rien.
 * `base` : base de calcul au moment de l'opération (baseDeCalcul de la version de plan de la variante).
 */
export function appliquerRevision(v, op, baseVersion, env, poids, base) {
  verifierVersion(v, baseVersion);
  const cur = revision(v);
  const r = appliquer(cur.state, op, env);
  const n = tete(v) + 1;
  for (const p of Object.values(r.state.partitions)) if (p.revision === null || p.revision === undefined) p.revision = n;
  const nv = cloner(v);
  nv.revisions.push({ revision: n, parent_revision: v.current_revision, operation: cloner(op), state: r.state,
    evaluation: evaluer(r.state, env, poids), issues: r.issues, basis: cloner(base) });
  nv.current_revision = n;
  nv.redo_stack = [];
  nv.version = v.version + 1;
  return nv;
}

/** La version de plan suit la révision courante (_sync_plan_version). `versionsPlan(n)` → { version, state_version }. */
function synchroniserVersionPlan(v, versionsPlan) {
  const b = revision(v).basis;
  let cible = b ? b.plan_version ?? null : null;
  if (cible === null) { // révision antérieure à RT.2 : version d'origine, notée par le premier rebasage
    const premier = [...v.revisions].sort((a, c) => a.revision - c.revision).find((r) => r.operation?.op === "rebase");
    cible = premier ? premier.operation.from_plan_version : null;
  }
  if (cible !== null) {
    const pv = versionsPlan(cible);
    v.plan_version = pv.version;
    v.state_version = pv.state_version || pv.version;
  }
}

const parDefautVersions = (n) => ({ version: n, state_version: n });

export function annuler(v, baseVersion, versionsPlan = parDefautVersions) {
  verifierVersion(v, baseVersion);
  const cur = revision(v);
  if (cur.parent_revision === null) refus("NOTHING_TO_UNDO", "Rien à annuler.");
  const nv = cloner(v);
  nv.redo_stack = [...v.redo_stack, v.current_revision];
  nv.current_revision = cur.parent_revision;
  nv.version = v.version + 1;
  synchroniserVersionPlan(nv, versionsPlan);
  return nv;
}

export function retablir(v, baseVersion, versionsPlan = parDefautVersions) {
  verifierVersion(v, baseVersion);
  if (!v.redo_stack.length) refus("NOTHING_TO_REDO", "Rien à rétablir.");
  const nv = cloner(v);
  const suivante = nv.redo_stack.pop();
  nv.current_revision = suivante;
  nv.version = v.version + 1;
  synchroniserVersionPlan(nv, versionsPlan);
  return nv;
}

export function sauvegarder(v, baseVersion, label = null) {
  verifierVersion(v, baseVersion);
  const nv = cloner(v);
  nv.saved_revision = v.current_revision;
  nv.version = v.version + 1;
  if (label) nv.label = tronquer(label, 100);
  return nv;
}

// ------------------------------------------------------------------------------ base de calcul et vue

/**
 * Base de calcul d'une révision (basis) : version du plan + données lues au moment du calcul.
 * niveau : { elevation_m, ceiling_height_m, floor_thickness_m } ; fiches : versions des fiches du niveau et du
 * bâtiment (0 si aucune) ; autresNiveaux : { id: { sheet_version, elevation_m } } ; versions des gammes et réglages.
 */
export function baseDeCalcul({ plan_version, niveau, fiche_niveau = 0, fiche_batiment = 0, autres_niveaux = {},
  version_gammes = 0, version_regles_pro = 0 }) {
  return {
    plan_version,
    level: { elevation_m: niveau.elevation_m ?? null, ceiling_height_m: niveau.ceiling_height_m ?? null,
      floor_thickness_m: niveau.floor_thickness_m ?? null },
    survey: { level_sheet: fiche_niveau, building_sheet: fiche_batiment, other_levels: cloner(autres_niveaux) },
    params: { tier_config: version_gammes, pro_rules: version_regles_pro },
  };
}

const baseCourante = (v, cur) => cur.basis || { plan_version: v.plan_version, legacy: true };

/** La base de la révision courante diffère-t-elle du relevé courant (basis_outdated) ? */
export function baseObsolete(v, baseActuelle, cur = revision(v)) {
  const ancienne = baseCourante(v, cur);
  if (ancienne.legacy) return ancienne.plan_version !== baseActuelle.plan_version;
  return !egal(baseActuelle, ancienne);
}

/** Résumé d'évaluation (_summary) pour les listes. */
export function resume(ev) {
  return {
    ...Object.fromEntries(["fingerprint", "status", "n_units", "surfaces", "counts", "score"].map((k) => [k, ev[k]])),
    n_blocking: ev.blocking.length, n_reserves: ev.reserves.length, n_optimizable: ev.optimizable.length,
    units: ev.units.map((u) => Object.fromEntries(["lot", "label", "area_m2", "typology", "validation_state"].map((k) => [k, u[k]]))),
  };
}

/**
 * Vue d'une variante (view), sans horodatages. `baseActuelle` : base de calcul sur la dernière version du plan
 * (baseActuelle.plan_version = dernière version).
 */
export function vue(v, baseActuelle, avecEtat = true) {
  const cur = revision(v);
  const out = {
    id: v.id, level_id: v.level_id, source_scenario_id: v.source_scenario_id, plan_version: v.plan_version,
    state_version: v.state_version, label: v.label, origin: v.origin, batch_id: v.batch_id, rank: v.rank,
    template: v.template, params: v.params, version: v.version, current_revision: v.current_revision,
    head_revision: tete(v), saved_revision: v.saved_revision, dirty: v.saved_revision !== v.current_revision,
    can_undo: cur.parent_revision !== null, can_redo: v.redo_stack.length > 0,
    source_outdated: baseActuelle.plan_version !== v.plan_version, basis: cur.basis,
    survey_outdated: baseObsolete(v, baseActuelle, cur),
    evaluation: avecEtat ? cur.evaluation : resume(cur.evaluation), last_issues: cur.issues, last_operation: cur.operation,
  };
  if (avecEtat) out.state = cur.state;
  return out;
}

// ------------------------------------------------------------------------------ comparaison au relevé courant

const LIBELLE_NIVEAU = { elevation_m: "Altitude du niveau", ceiling_height_m: "Hauteur sous plafond du niveau",
  floor_thickness_m: "Épaisseur de plancher" };
const texte = (v) => {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : pyFloatRepr(v);
  return String(v);
};
const flottant = (v) => (typeof v === "number" ? pyFloatRepr(v) : texte(v));

/**
 * Changements entre la base de la révision courante et le relevé courant (compare), classés par impact.
 * - planAncien / planNouveau : états du plan ({ objects, constraints }) aux deux versions ;
 * - baseActuelle : base de calcul sur la dernière version du plan ;
 * - fiches(scope, version) → { data, alignment } : fiches du relevé (scope LEVEL ou BUILDING), version > 0.
 */
export function comparer(v, { planAncien, planNouveau, baseActuelle, fiches = () => ({ data: {}, alignment: null }) },
  cur = revision(v)) {
  const ancienne = baseCourante(v, cur);
  const nouvelle = baseActuelle;
  const changes = ancienne.plan_version !== nouvelle.plan_version ? changementsPlan(planAncien, planNouveau) : [];
  const unknown = [];
  if (ancienne.legacy) {
    unknown.push("Variante antérieure à RT.2 : hauteurs du niveau, fiche de relevé et paramètres de référence non "
      + "enregistrés ; seuls les changements du plan sont comparés.");
  } else {
    for (const [k, a] of Object.entries(ancienne.level)) {
      const b = nouvelle.level[k] ?? null;
      if (!egal(a, b)) {
        changes.push({ id: `level:${k}`, object: "LEVEL", type: k, group: "LEVEL", change: "MODIFIED", fields: [k],
          impact: k === "floor_thickness_m" ? "INFO" : "VALIDITY", before: a, after: b,
          label: `${LIBELLE_NIVEAU[k]} : ${flottant(a)} → ${flottant(b)}` });
      }
    }
    const lire = (scope, ver) => {
      if (!ver) return [{}, null];
      const f = fiches(scope, ver);
      return [f.data || {}, f.alignment ?? null];
    };
    for (const [scope, cle] of [["LEVEL", "level_sheet"], ["BUILDING", "building_sheet"]]) {
      const va = ancienne.survey[cle], vb = nouvelle.survey[cle];
      if (va === vb) continue;
      const [da, aa] = lire(scope, va), [db, ab] = lire(scope, vb);
      for (const f of tri(new Set([...Object.keys(da), ...Object.keys(db)]))) {
        if (!egal(da[f], db[f])) {
          const val = (x) => texte(x && typeof x === "object" && Object.keys(x).length ? x.value : null);
          changes.push({ id: `survey:${scope}:${f}`, object: "SURVEY", type: f, group: "SURVEY", change: "MODIFIED",
            fields: [f], impact: SURVEY_ENGINE_FIELDS.has(f) ? "VALIDITY" : "INFO", before: da[f] ?? null, after: db[f] ?? null,
            label: `Fiche ${scope === "LEVEL" ? "du niveau" : "du bâtiment"} : ${f} ${val(da[f])} → ${val(db[f])}` });
        }
      }
      if (scope === "LEVEL" && !egal(aa, ab)) {
        changes.push({ id: "survey:alignment", object: "SURVEY", type: "alignment", group: "SURVEY", change: "MODIFIED",
          fields: ["alignment"], impact: "VALIDITY", before: aa, after: ab, label: "Rattachement du niveau modifié (PRO-008)" });
      }
    }
    const ao = ancienne.survey.other_levels, no = nouvelle.survey.other_levels;
    for (const oid of tri(new Set([...Object.keys(ao), ...Object.keys(no)]))) {
      if (!egal(ao[oid], no[oid])) {
        changes.push({ id: `survey:other:${oid}`, object: "SURVEY", type: "other_level", group: "SURVEY", change: "MODIFIED",
          fields: ["alignment"], impact: "VALIDITY", label: "Autre niveau : rattachement ou altitude modifiés (PRO-008)" });
      }
    }
    for (const [k, lab] of [["tier_config", "Gammes de travaux"], ["pro_rules", "Réglages des règles Profero"]]) {
      if (!egal(ancienne.params[k], nouvelle.params[k])) {
        changes.push({ id: `params:${k}`, object: "PARAMS", type: k, group: "PARAMS", change: "MODIFIED", fields: [k],
          impact: "VALIDITY", before: ancienne.params[k], after: nouvelle.params[k],
          label: `${lab} : version ${texte(ancienne.params[k])} → ${texte(nouvelle.params[k])}` });
      }
    }
  }
  for (const c of changes) c.group_label = GROUP_LABEL[c.group] ?? c.group;
  const counts = Object.fromEntries(["INFO", "VALIDITY", "GEOMETRY"].map((k) => [k, changes.filter((c) => c.impact === k).length]));
  return { from: ancienne, to: nouvelle, changes, counts, unknown,
    outdated: changes.length > 0 || (ancienne.legacy === true && ancienne.plan_version !== nouvelle.plan_version),
    old_state: planAncien, new_state: planNouveau };
}

// ------------------------------------------------------------------------------ jeton de l'aperçu

/** json.dumps(x, sort_keys=True) de Python ; les nombres sous une clé « *_m » sont des flottants (float). */
export function jsonPython(x, cle = "") {
  if (x === null || x === undefined) return "null";
  if (x === true) return "true";
  if (x === false) return "false";
  if (typeof x === "number") {
    if (!Number.isFinite(x)) return Number.isNaN(x) ? "NaN" : x > 0 ? "Infinity" : "-Infinity";
    return Number.isInteger(x) && !cle.endsWith("_m") ? String(x) : pyFloatRepr(x);
  }
  if (typeof x === "string") {
    let s = "\"";
    for (const ch of x) {
      const c = ch.codePointAt(0);
      if (ch === "\"") s += "\\\"";
      else if (ch === "\\") s += "\\\\";
      else if (ch === "\n") s += "\\n";
      else if (ch === "\r") s += "\\r";
      else if (ch === "\t") s += "\\t";
      else if (ch === "\b") s += "\\b";
      else if (ch === "\f") s += "\\f";
      else if (c < 0x20 || c > 0x7e) {
        for (let i = 0; i < ch.length; i++) s += `\\u${ch.charCodeAt(i).toString(16).padStart(4, "0")}`;
      } else s += ch;
    }
    return `${s}"`;
  }
  if (Array.isArray(x)) return `[${x.map((e) => jsonPython(e, cle)).join(", ")}]`;
  const cles = tri(Object.keys(x).filter((k) => x[k] !== undefined));
  return `{${cles.map((k) => `${jsonPython(k)}: ${jsonPython(x[k], k)}`).join(", ")}}`;
}

/** Jeton d'aperçu du rebasage (_token) : 16 premiers caractères du sha256 de la base visée. */
export const jeton = (base) => sha256Hex(jsonPython(base)).slice(0, 16);

// ------------------------------------------------------------------------------ rebasage

function reglesParId(state, evaluation, env, reglagesPro) {
  return Object.fromEntries(evaluerPro({ state, evaluation, env, others: [] }, effective(reglagesPro ?? {}))
    .map((r) => [r.rule_id, r]));
}

/**
 * Plan de rebasage (_rebase_plan). comparaison : résultat de comparer() ; envAncien / envNouveau :
 * environnements sur la version de plan de la variante et sur la dernière ; poidsNouveau : poids du score ;
 * reglagesPro : réglages enregistrés des règles PRO ({} si aucun). Renvoie le plan complet (avec state,
 * evaluation et env_new si aucun conflit n'est en suspens) ; planPublic() en retire ces trois clés.
 */
export function planRebasage(v, { comparaison, envAncien, envNouveau, poidsNouveau, reglagesPro = {}, resolutions = {} }) {
  const cur = revision(v);
  const cmp = comparaison;
  const confl = conflits(cur.state, cmp.changes, cmp.new_state);
  const res = resolutions ?? {};
  const enSuspens = confl.filter((c) => !(c.resolvable && c.resolutions.includes(res[c.id])));
  const out = {
    variant_id: v.id, variant_version: v.version, revision: cur.revision, from: cmp.from, to: cmp.to, token: jeton(cmp.to),
    outdated: cmp.outdated, changes: cmp.changes, counts: cmp.counts, unknown: cmp.unknown, references: references(cur.state),
    conflicts: confl, unresolved: enSuspens.map((c) => c.id), can_apply: cmp.outdated && !enSuspens.length,
  };
  if (enSuspens.length) return out;
  const st = appliquerMisesAJour(cur.state, cmp.new_state, res, confl);
  const evApres = evaluer(st, envNouveau, poidsNouveau);
  const avant = reglesParId(cur.state, cur.evaluation, envAncien, reglagesPro);
  const apres = reglesParId(st, evApres, envNouveau, reglagesPro);
  const review = usagesAReexaminer(st, cur.evaluation, evApres, avant, apres, envNouveau.room_status);
  const verrous = new Set(st.use_locked ?? []);
  if (Object.keys(review).length) {
    st.use_review = { ...(st.use_review ?? {}), ...review };
    for (const sid of Object.keys(review)) { // soumis à validation ; un usage verrouillé reste tel quel
      const statut = st.use_status?.[sid] ?? null;
      if (!verrous.has(sid) && statut !== null && statut !== "PROPOSED") st.use_status[sid] = "PROPOSED";
    }
  }
  const sb = cur.evaluation, sa = evApres;
  const codes = (e, k) => new Set((e[k] ?? []).map((i) => i.code));
  const moins = (a, b) => tri([...a].filter((x) => !b.has(x)));
  const total = (e) => e.score?.total ?? null;
  out.state = st;
  out.evaluation = evApres;
  out.env_new = envNouveau;
  out.diff = {
    status: [sb.status ?? null, sa.status ?? null], n_units: [sb.n_units ?? null, sa.n_units ?? null],
    score_total: [total(sb), total(sa)], surfaces: [sb.surfaces ?? null, sa.surfaces ?? null],
    blocking_added: moins(codes(sa, "blocking"), codes(sb, "blocking")),
    blocking_removed: moins(codes(sb, "blocking"), codes(sa, "blocking")),
    reserves_added: moins(codes(sa, "reserves"), codes(sb, "reserves")),
    reserves_removed: moins(codes(sb, "reserves"), codes(sa, "reserves")),
  };
  out.rules = Object.fromEntries(tri(Object.keys(apres)).map((k) => [k, {
    before: [avant[k].status, avant[k].score, avant[k].coverage],
    after: [apres[k].status, apres[k].score, apres[k].coverage], missing_after: apres[k].missing_data }]));
  out.architecture = [archNote(Object.values(avant)), archNote(Object.values(apres))];
  out.uses_to_review = tri(Object.keys(review)).map((k) => ({ space_id: k, use: st.uses[k] ?? null, locked: verrous.has(k),
    reasons: review[k] }));
  return out;
}

/** Plan de rebasage tel que l'aperçu le renvoie (rebase_preview) : sans état, évaluation ni environnement. */
export function planPublic(p) {
  return Object.fromEntries(Object.entries(p).filter(([k]) => !["state", "evaluation", "env_new"].includes(k)));
}

/**
 * Applique le rebasage (rebase_apply) : NOUVELLE révision (annulable). Refus sans écriture : version
 * (VERSION_CONFLICT), confirmation absente, relevé modifié depuis l'aperçu (SURVEY_CHANGED), conflit non
 * résolu (REBASE_CONFLICT), rien à faire (NOTHING_TO_REBASE). `options` : celles de planRebasage.
 */
export function appliquerRebasage(v, baseVersion, token, confirm, options) {
  verifierVersion(v, baseVersion);
  if (!confirm) refus("CONFIRMATION_REQUIRED", "Le rebasage exige une confirmation explicite.");
  const p = planRebasage(v, options);
  if (p.token !== token) {
    refus("SURVEY_CHANGED", "Le relevé a changé depuis la comparaison : comparez à nouveau avant d'actualiser. Rien n'a été écrit.");
  }
  if (p.unresolved.length) {
    refus("REBASE_CONFLICT", `${p.unresolved.length} conflit(s) non résolu(s) : rebasage non appliqué.`, p.unresolved);
  }
  if (!p.outdated) refus("NOTHING_TO_REBASE", "La variante repose déjà sur le dernier relevé.");
  const n = tete(v) + 1;
  const op = { op: "rebase", from_plan_version: p.from.plan_version, to_plan_version: p.to.plan_version, counts: p.counts,
    resolutions: options.resolutions ?? {}, uses_to_review: p.uses_to_review, diff: p.diff, rules: p.rules,
    architecture: p.architecture,
    changes: p.changes.map((c) => Object.fromEntries(["id", "group", "change", "impact", "label"].map((k) => [k, c[k] ?? null]))) };
  const issues = [{ code: "REBASED", severity: "INFO", message: `Variante actualisée sur le relevé (plan v${p.to.plan_version}`
    + `) : ${p.counts.VALIDITY} changement(s) réévalué(s), ${p.counts.INFO} informatif(s).` },
  ...p.uses_to_review.map((u) => ({ code: "USE_TO_REVIEW", severity: "UNKNOWN",
    message: `Affectation à valider (${u.use}) : ${u.reasons.join("; ")}`, refs: [u.space_id] }))];
  const nv = cloner(v);
  nv.revisions.push({ revision: n, parent_revision: v.current_revision, operation: cloner(op), state: p.state,
    evaluation: p.evaluation, issues, basis: cloner(p.to) });
  nv.current_revision = n;
  nv.redo_stack = [];
  nv.version = v.version + 1;
  const lv = p.env_new.level;
  nv.plan_version = lv.plan_version;
  nv.state_version = lv.state_version;
  return nv;
}

// ------------------------------------------------------------------------------ formes renvoyées par l'API

const garder = (o, champs) => Object.fromEntries(champs.map(([k, defaut]) => [k, o[k] === undefined ? defaut : o[k]]));

/**
 * État tel que l'API de Profero Plan le renvoie (modèle RedistributionState) : champs connus seulement,
 * valeurs par défaut des champs facultatifs (use_status, use_locked, use_review, revision des cloisons).
 */
export function etatPublic(st) {
  const map = (o, f) => Object.fromEntries(Object.entries(o ?? {}).map(([k, x]) => [k, f(x)]));
  return {
    spaces: map(st.spaces, (x) => garder(x, [["polygon"], ["origin"], ["source_ids"], ["confirmed"]])),
    circulations: map(st.circulations, (x) => garder(x, [["polygon"], ["origin"], ["source_ids"], ["width_m"]])),
    partitions: map(st.partitions, (x) => garder(x, [["axis"], ["footprint"], ["area_m2"], ["thickness_m"], ["height_m"],
      ["status"], ["kind"], ["adjacent"], ["locked"], ["revision", null]])),
    doors: map(st.doors, (x) => garder(x, [["line"], ["kind"], ["wall_ref"], ["width_m"]])),
    removed_walls: st.removed_walls, assignments: st.assignments, uses: st.uses, use_status: st.use_status ?? {},
    use_locked: st.use_locked ?? [], use_review: st.use_review ?? {}, params: st.params,
  };
}

/** Vue au format de l'API (VariantOut, sans horodatages). */
export function vuePublique(v, baseActuelle, avecEtat = true) {
  const out = vue(v, baseActuelle, avecEtat);
  out.state = avecEtat ? etatPublic(out.state) : null;
  return out;
}

/** Aperçu au format de l'API (PreviewOut). */
export function apercuPublic(r) {
  return { accepted: r.accepted, error: r.error ?? null, state: r.state ? etatPublic(r.state) : null,
    evaluation: r.evaluation ?? null, issues: r.issues ?? [], created: r.created ?? [], removed: r.removed ?? [] };
}
