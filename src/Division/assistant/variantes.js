// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — assistant IA : variantes (mode B, tâche 15) et
// usages (tâche 16), UNIQUEMENT par les services existants de ces écrans :
//   - lecture d'une variante : variantesDonnees.lireVariante puis
//     varianteDepuisLignes (état relu par etatDepuisBase) ;
//   - verdicts des règles PRO : service de l'écran mode B (reglesPro, dans son
//     Web Worker) avec le contexte du niveau lu comme cet écran
//     (lireContexteModeB) ;
//   - usages : contexte de calcul de l'écran Usages (contexteCalcul), essai à
//     blanc et application par le moteur de redécoupage (appliquerRevision),
//     générateur d'affectations dans son Web Worker (lancerUsages) ;
//   - redécoupage : service du mode B (genererLot) puis creerVariantesLot.
// Écritures SEULEMENT après « Confirmer » (deciderActionAssistant), par la
// couche donnees/ : ajouterRevision, creerVariante, creerVariantesLot.
// Dépendances injectées : { client, lancerModeB, lancerUsages }.
// ─────────────────────────────────────────────────────────────────────────────
import { lireContexteModeB, lireEtatPlan, lireVariante, creerVariantesLot } from "../donnees/variantesDonnees.js";
import { ajouterRevision, creerVariante, listerGenerations, lireScenarios } from "../donnees/scenariosDonnees.js";
import { listerValidations, lireVersion, lireVersionCourante } from "../donnees/planDonnees.js";
import { baseEtude, niveauPourVersion, releveDuNiveau } from "../ecrans/modeB/modeB.mjs";
import { contexteCalcul, ligneRevision, lignesNouvelleVariante, varianteDepuisLignes } from "../ecrans/usages/usagesEcran.mjs";
import { depuisEnregistrement, statutNiveauGenerateur } from "../ecrans/decoupes/decoupes.mjs";
import { construireEnvironnement, appliquerRevision } from "../redecoupage/redecoupage.mjs";
import { derniereRevision } from "../redecoupage/etatBase.mjs";
import { ErreurOutil } from "./outils.mjs";

const echec = (m) => { throw new ErreurOutil(m); };
const lu = (r, quoi) => (r.erreur ? echec(`${quoi} illisible(s) : ${r.erreur}`) : r);
const nouvelId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : null);

/** Variante de l'étude (révision courante complète, état relu par etatDepuisBase) → { ligne, variante, niveau }. */
export async function varianteEtude(client, { etudeId, niveaux, id }) {
  const r = await lireVariante(client, id);
  if (r.erreur === "Variante introuvable.") echec("Variante introuvable dans cette étude.");
  lu(r, "Variante");
  const niveau = r.ligne.etude_id === etudeId ? niveaux.find((n) => n.id === r.ligne.niveau_id) : null;
  if (!niveau) echec("Variante introuvable dans cette étude.");
  return { ligne: r.ligne, variante: varianteDepuisLignes(r.ligne, r.revisions), niveau };
}

/** Contexte du moteur mode B pour la version de plan de la variante (comme useContexteModeB.ctxPour). */
async function contexteModeB(client, { etudeId, niveau, numero }) {
  const [d, vc, pv] = await Promise.all([lireContexteModeB(client, { etudeId, niveau }), lireVersionCourante(client, niveau.id), lireEtatPlan(client, niveau.id, numero)]);
  if (d.erreur) echec(`Contexte du niveau illisible : ${d.erreur}`);
  const courante = lu(vc, "Plan du niveau").version || echec("Aucun plan pour ce niveau.");
  lu(pv, `Plan (version ${numero})`);
  const survey = releveDuNiveau({ niveau, ficheNiveau: d.ficheNiveau, ficheBatiment: d.ficheBatiment, niveaux: d.niveaux });
  return {
    ctx: { plan: pv.etat, level: niveauPourVersion(niveau, pv.version), statut: statutNiveauGenerateur(courante, d.validations),
      configGammes: d.reglagesGammes?.config || null, survey },
    reglagesPro: d.reglagesPro?.reglages || {}, d, courante,
    baseDe: (n) => baseEtude({ versionPlan: n, niveau, ficheNiveau: d.ficheNiveau, ficheBatiment: d.ficheBatiment, niveaux: d.niveaux,
      reglagesGammes: d.reglagesGammes, reglagesPro: d.reglagesPro }),
  };
}

const resultatService = (r) => {
  if (!r.ok) echec(`Calcul impossible : ${r.erreur}`);
  if (!r.resultat.ok) echec(`${r.resultat.erreur.message} [${r.resultat.erreur.code}]`);
  return r.resultat;
};

/** Verdicts des règles PRO d'une variante (service reglesPro de l'écran mode B) → { variante, evaluation }. */
export async function reglesVariante(deps, { etudeId, niveaux, id }) {
  const { variante, niveau } = await varianteEtude(deps.client, { etudeId, niveaux, id });
  const c = await contexteModeB(deps.client, { etudeId, niveau, numero: variante.plan_version });
  const r = resultatService(await deps.lancerModeB("regles_pro", { ctx: c.ctx, variante, reglagesPro: c.reglagesPro }));
  return { variante, niveau, evaluation: r.evaluation };
}

/** Contexte de calcul de l'écran Usages pour une variante → { variante, calc (avec env), versionPlan }. */
export async function calculUsages(client, { etudeId, niveaux, id }) {
  const { variante, niveau } = await varianteEtude(client, { etudeId, niveaux, id });
  const [vl, ctx, pv] = await Promise.all([listerValidations(client, niveau.id), lireContexteModeB(client, { etudeId, niveau }),
    lireVersion(client, niveau.id, variante.plan_version)]);
  if (ctx.erreur) echec(`Contexte du niveau illisible : ${ctx.erreur}`);
  const versionPlan = lu(pv, "Plan de la variante").version || echec(`version ${variante.plan_version} du plan introuvable`);
  const c = contexteCalcul({ versionPlan, niveau, validations: lu(vl, "Validations").validations, reglagesGammes: ctx.reglagesGammes,
    reglagesPro: ctx.reglagesPro, ficheNiveau: ctx.ficheNiveau, ficheBatiment: ctx.ficheBatiment, params: variante.params });
  return { variante, niveau, versionPlan, calc: { ...c, env: construireEnvironnement(...c.argsEnv) } };
}

const perimee = (m) => ({ perimee: true, message: `${m} Rien n'a été modifié ; demandez une nouvelle proposition.` });

/** usage_changes confirmé : une révision par opération (appliquerRevision + ajouterRevision), verrou optimiste. */
export async function executerUsages(deps, { etudeId, niveaux, contenu, base }) {
  let { variante, calc } = await calculUsages(deps.client, { etudeId, niveaux, id: contenu.variant_id });
  if (variante.version !== base.variant_version) return perimee("La variante a changé depuis la proposition.");
  for (const op of contenu.operations) {
    const nv = appliquerRevision(variante, op, variante.version, calc.env, calc.poids, calc.base);
    const r = await ajouterRevision(deps.client, { varianteId: variante.id, versionAttendue: variante.version, revision: ligneRevision(derniereRevision(nv)) });
    if (r.conflit) return perimee("La variante a changé depuis la proposition.");
    lu(r, "Révision");
    ({ variante, calc } = await calculUsages(deps.client, { etudeId, niveaux, id: variante.id }));
  }
  return { resultat: { variant_id: variante.id, revision: variante.current_revision } };
}

/** generate_usages confirmé : générateur d'affectations (lancerUsages) puis une variante neuve par proposition. */
export async function executerGenerationUsages(deps, { etudeId, niveaux, contenu, base }) {
  const { variante, versionPlan, calc } = await calculUsages(deps.client, { etudeId, niveaux, id: contenu.variant_id });
  if (variante.version !== base.variant_version) return perimee("La variante a changé depuis la proposition.");
  const batchId = nouvelId();
  const options = { poids: calc.poids, reglagesPro: calc.reglagesPro, parametres: contenu.params, base: calc.base,
    versionPlan: { version: versionPlan.version, state_version: versionPlan.version_etat ?? versionPlan.version }, batchId, ids: [] };
  const r = await deps.lancerUsages([...calc.argsEnv, variante, options]);
  if (!r.ok) echec(`Génération impossible : ${r.erreur}`);
  const ids = [];
  for (const p of r.resultat.variants) {
    const { variante: lv, revision } = lignesNouvelleVariante(p, etudeId);
    ids.push(lu(await creerVariante(deps.client, lv, revision), "Variante").varianteId);
  }
  return { resultat: { status: r.resultat.status, batch_id: r.resultat.batch_id, variant_ids: ids } };
}

/** Scénario 3A (format de l'écran Découpes) et sa recherche → { sc, run }. */
async function scenario3A(client, niveauId, scenarioId) {
  for (const g of lu(await listerGenerations(client, niveauId), "Recherches").generations) {
    const l = lu(await lireScenarios(client, g.id), "Scénarios").scenarios;
    if (l.some((x) => x.id === scenarioId)) {
      const run = depuisEnregistrement(g, l);
      return { run, sc: run.scenarios.find((x) => x.id === scenarioId) };
    }
  }
  return echec("Scénario de départ introuvable sur ce niveau.");
}

/** generate_redistribution confirmé : service genererLot du mode B, puis creerVariantesLot (comme l'écran). */
export async function executerRedecoupage(deps, { etudeId, niveaux, contenu }) {
  const niveau = niveaux.find((n) => n.id === contenu.level_id) || echec("Niveau introuvable dans cette étude.");
  const depart = contenu.scenario_id ? await scenario3A(deps.client, niveau.id, contenu.scenario_id) : null;
  const numero = depart ? depart.run.plan_version : lu(await lireVersionCourante(deps.client, niveau.id), "Plan du niveau").version?.version;
  if (!numero) echec("Aucun plan pour ce niveau.");
  const c = await contexteModeB(deps.client, { etudeId, niveau, numero });
  const lotId = nouvelId();
  const r = await deps.lancerModeB("generer", { ctx: c.ctx, scenario: depart?.sc ?? null, params: contenu.params, base: c.baseDe(numero), lotId });
  if (!r.ok) echec(`Calcul impossible : ${r.erreur}`);
  if (!r.resultat.ok) echec(`${r.resultat.erreur.message} [${r.resultat.erreur.code}]`);
  const w = await creerVariantesLot(deps.client, r.resultat.variantes.map((v) => lignesNouvelleVariante(v, etudeId)));
  if (w.erreur) echec(`${w.ids.length} variante(s) sur ${r.resultat.variantes.length} enregistrée(s) : ${w.erreur}`);
  return { resultat: { status: r.resultat.status, batch_id: lotId, variant_ids: w.ids } };
}
