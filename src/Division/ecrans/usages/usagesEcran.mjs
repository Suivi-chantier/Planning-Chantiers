// Écran « Usages » de la page Plan v2 — fonctions pures (aucune base, aucune horloge) :
// passage entre les lignes division_variantes / division_revisions et les variantes du module
// redecoupage/, contexte de calcul (ce que Profero Plan lit en base dans _env et basis), copie de
// travail d'un scénario retenu, superposition des usages sur le plan.

import { baseDeCalcul, normaliserParametresB } from "../../redecoupage/redecoupage.mjs";
import { contexteNiveau } from "../../releve/rattachement.mjs";
import { CLASS, USE_LABELS, USE_STATUS_LABELS, usagesDesEspaces } from "../../usages/usages.mjs";
import { gammeEtPoids, niveauGenerateur, statutNiveauGenerateur } from "../decoupes/decoupes.mjs";
import { DESSIN } from "../couleursPlan.mjs";

export const ORIGINE = { MANUAL: "copie de travail", GENERATED: "redécoupage", USAGES: "affectation proposée" };
export const fmt = (x, d = 1) => (x === null || x === undefined || !Number.isFinite(x) ? "inconnue" : x.toFixed(d).replace(".", ","));

// Passage variante ↔ lignes en base (ordre des clés conservé malgré jsonb, sous `_ordre_cles`) : module commun.
export { etatDepuisBase, etatPourBase, ligneRevision, lignesNouvelleVariante, varianteDepuisLignes } from "../../redecoupage/etatBase.mjs";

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

// Copie de travail d'un scénario retenu (create_from_scenario) : module commun (écrans Usages et Découpes mode B).
export { copieDeTravail } from "../../redecoupage/copieDeTravail.mjs";

const COULEUR_CLASSE = DESSIN.usage; // couleurs de dessin : ../couleursPlan.mjs
const centre = (anneau) => {
  const xs = anneau.map((p) => p[0]);
  const ys = anneau.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};

/** Espaces de la variante sur le plan : couleur par usage, « Inconnu » en blanc pointillé, pièce choisie en rouge. */
export function superpositionUsages(state, choisie = null) {
  return usagesDesEspaces(state).map((x) => {
    const anneau = state.spaces[x.id].polygon.coordinates[0];
    const c = x.usage ? COULEUR_CLASSE[CLASS[x.usage]] ?? DESSIN.usageDefaut : DESSIN.usageVide;
    return { cle: x.id, genre: x.usage ? "unit" : "unassigned", polygones: [anneau], remplissage: c,
      trait: x.id === choisie ? DESSIN.usageChoisi : x.usage ? c : DESSIN.usageSansUsage, tirets: x.usage ? null : [1, 3],
      libelle: `${x.lot ? `${x.lot} · ` : ""}${x.libelle}${x.statut === "PROPOSED" ? " (proposé)" : ""}`, point: centre(anneau) };
  });
}

/**
 * Libellés des découpes du sélecteur « Découpe » (id → libellé) : nom, origine, version du plan. Deux découpes au
 * même libellé (ex. deux « Variante de Scénario 1 · copie de travail ») sont distinguées par un numéro d'ordre de
 * création et leur date de création (heure de Paris), lue dans la ligne : aucune horloge.
 */
export function libellesVariantes(variantes) {
  const base = (l) => `${l.libelle} · ${ORIGINE[l.origine] ?? l.origine} · plan version ${l.version_plan}`;
  const groupes = new Map();
  for (const l of variantes || []) groupes.set(base(l), [...(groupes.get(base(l)) || []), l]);
  const out = {};
  for (const [texte, liste] of groupes) {
    if (liste.length === 1) { out[liste[0].id] = texte; continue; }
    const tries = [...liste].sort((x, y) => String(x.created_at ?? "").localeCompare(String(y.created_at ?? "")) || String(x.id).localeCompare(String(y.id)));
    tries.forEach((l, i) => { out[l.id] = `${texte} · n° ${i + 1}${dateCourte(l.created_at)}`; });
  }
  return out;
}
const dateCourte = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return ` · ${p.day}/${p.month} ${p.hour}:${p.minute}`;
};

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
