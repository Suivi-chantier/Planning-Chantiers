#!/usr/bin/env node
// Vérifie le formulaire de niveau de Profero Plan et l'étage (décision de
// François du 17/12/2026).
//
//   node scripts/verif-plan-niveau-etage.mjs
//
//   1. formulaire : Nom du niveau*, Étage (liste), Hauteur sous plafond ;
//      altitude et épaisseur de plancher dans « Détails (facultatif) », replié à
//      la création ; HSP vide = « non mesurée » (null, jamais une valeur par
//      défaut) ; hauteur MESURÉE à la visite proposée par un lien, jamais écrite
//      d'office ; libellés de l'étage (sous-sol, rez-de-chaussée, 1er…, combles) ;
//   2. code tolérant à l'absence de la colonne `etage` (base pas encore à jour) :
//      niveaux relus sans elle (étage inconnu), création et modification sans
//      étage toujours possibles, champ Étage désactivé « en attente de mise à
//      jour de la base » ;
//   3. moteur : l'étage n'est utilisé QUE si l'altitude est inconnue, pour
//      ordonner les niveaux (règle « Mutualisation verticale », PRO-008) ; avec
//      des altitudes, sorties identiques aux réponses de référence de Profero
//      Plan (tests/division/references/communs/regles-pro-cas.json), étage
//      fourni ou non ; l'étage n'apparaît jamais comme une altitude ;
//   4. bilan : l'altitude n'est plus exigée pour la mutualisation verticale si
//      l'étage est connu (elle reste demandée pour la 3D) ;
//   5. migration additive seule, journal des MAJ, étape du workflow.
//
// Données fictives écrites ici + réponses de référence. Node pur, aucune base, aucun réseau.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };
const jsonPur = (x) => JSON.parse(JSON.stringify(x));

const S = await charger("src/Division/ecrans/saisieNiveau.mjs");
const DOS = "src/Division/ecrans";

// ── 1. Formulaire ────────────────────────────────────────────────────────────
ok(S.libelleEtage(-2) === "Sous-sol −2" && S.libelleEtage(0) === "Rez-de-chaussée" && S.libelleEtage(1) === "1er étage"
  && S.libelleEtage(3) === "3e étage" && S.libelleEtage(null) === "étage inconnu" && S.libelleEtage(undefined) === "étage inconnu",
  "étage : Sous-sol −2, Rez-de-chaussée, 1er étage, 3e étage ; vide → « étage inconnu » (jamais rez-de-chaussée par défaut)");
const opts = S.optionsEtage([]);
ok(opts[0].valeur === "" && opts[0].libelle === "Étage inconnu" && opts.some((o) => o.libelle === "Sous-sol −1")
  && opts.some((o) => o.valeur === "0") && !opts.some((o) => /Combles/.test(o.libelle)),
  "liste des étages : « Étage inconnu » en premier, sous-sols, rez-de-chaussée, étages ; pas de « Combles » deviné sans étage connu");
const combles = S.optionsEtage([0, 1, null]).find((o) => /Combles/.test(o.libelle));
ok(combles && combles.libelle === "Combles (2e étage)" && S.lireEtage(combles.valeur).valeur === 2,
  "« Combles » : raccourci vers l'étage au-dessus du plus haut étage connu (stocké comme un étage numéroté)");
ok(S.lireEtage("").valeur === null && S.lireEtage("-1").valeur === -1 && !!S.lireEtage("99").erreur && !!S.lireEtage("1,5").erreur,
  "lireEtage : vide = inconnu, entier dans la liste, valeur hors liste refusée");
const v = S.validerNiveau({ libelle: "R+1", etage: "1", hsp: "", altitude: "", epaisseur: "" });
ok(v.ok && v.valeurs.etage === 1 && v.valeurs.hspM === null && v.valeurs.altitudeM === null && v.valeurs.epaisseurPlancherM === null,
  "validerNiveau : étage 1, HSP vide = null (non mesurée), altitude et plancher vides = null");
ok(!("etage" in S.validerNiveau({ libelle: "RDC", altitude: "0", hsp: "2,5" }).valeurs),
  "validerNiveau sans champ Étage (fiche du niveau de l'onglet Plan, reprise de la visite) : l'étage enregistré n'est jamais effacé");
ok(!S.validerNiveau({ libelle: "RDC", etage: "x" }).ok, "validerNiveau : étage illisible refusé");
const visite = [{ libelle: "Rez-de-chaussée", hspM: 2.62 }, { libelle: "Combles", hspM: null }];
const prop = S.hspVisitePourNiveau(visite, "  rez-de-chaussee ");
ok(prop && prop.texte === "Reprendre 2,62 m mesurés à la visite" && prop.saisie === "2,62",
  "HSP mesurée à la visite pour un niveau du même nom : « Reprendre 2,62 m mesurés à la visite »");
ok(S.hspVisitePourNiveau(visite, "Combles") === null && S.hspVisitePourNiveau(visite, "R+5") === null && S.hspVisitePourNiveau(visite, "") === null,
  "HSP non mesurée à la visite, ou niveau absent de la visite : rien n'est proposé");
const tri = (n) => S.niveauxDuBatiment(n, "B").map((x) => x.id).join(",");
ok(tri([{ id: "r1", batiment_id: "B", ordre: 0, etage: 1 }, { id: "rdc", batiment_id: "B", ordre: 1, etage: 0 }, { id: "ss", batiment_id: "B", ordre: 2, etage: -1 }]) === "ss,rdc,r1",
  "ordre d'affichage : par étage quand tous les étages sont connus");
ok(tri([{ id: "a", batiment_id: "B", ordre: 0, etage: 1 }, { id: "b", batiment_id: "B", ordre: 1, etage: null }]) === "a,b",
  "ordre d'affichage : ordre de saisie dès qu'un étage est inconnu (rien n'est deviné)");

const FN = lire(`${DOS}/etude/FormNiveau.jsx`);
const pos = ["Nom du niveau *", ">Étage</label>", "Hauteur sous plafond (m)", "{DETAILS_NIVEAU}", "Altitude Z (m)", "Épaisseur plancher (m)"].map((t) => FN.indexOf(t));
ok(pos.every((p) => p > 0) && pos.every((p, i) => i === 0 || p > pos[i - 1]),
  "formulaire : Nom du niveau*, Étage, Hauteur sous plafond, puis « Détails (facultatif) » avec altitude et épaisseur");
ok(/export const DETAILS_NIVEAU = "Détails \(facultatif\)"/.test(FN) && /<details open=\{Boolean\(initial\.altitude \|\| initial\.epaisseur\)\}/.test(FN),
  "« Détails (facultatif) » replié tant qu'aucune altitude ni épaisseur n'est saisie (création : replié)");
ok(/"vide = non mesurée"/.test(FN) && /<select value=\{etageDisponible \? f\.etage : ""\} disabled=\{enCours \|\| !etageDisponible\}/.test(FN)
  && /MSG_ETAGE_EN_ATTENTE/.test(FN) && S.MSG_ETAGE_EN_ATTENTE === "en attente de mise à jour de la base",
  "HSP vide = « non mesurée » ; champ Étage désactivé « en attente de mise à jour de la base » tant que la colonne manque");
ok(/onClick=\{\(\) => setF\(\(x\) => \(\{ \.\.\.x, hsp: reprise\.saisie \}\)\)\}/.test(FN) && !/supabase|modifierNiveau|creerNiveau/.test(FN),
  "reprise de la HSP mesurée : remplit seulement le champ (rien n'est écrit tant que l'utilisateur n'enregistre pas)");
ok((FN.match(/minHeight: 44/g) || []).length >= 1 && /\.\.\.CIBLE/.test(FN), "cibles tactiles de 44 px (champs, lien, boutons, titre des détails)");
const BB = lire(`${DOS}/BlocBatiments.jsx`);
ok(/const NIVEAU_VIDE = \{ libelle: "", etage: "", hsp: "", altitude: "", epaisseur: "" \}/.test(BB)
  && /const valeurs = donnees\.etageDisponible \? \{ \.\.\.hauteurs, etage \} : hauteurs;/.test(BB),
  "BlocBatiments : nouveau niveau vide (étage inconnu, HSP non mesurée) ; étage écrit seulement si la base a la colonne");
ok(/onNiveauxVisite=\{setNiveauxVisite\}/.test(lire(`${DOS}/etude/ContenuOngletEtude.jsx`)) && /niveauxVisite=\{niveauxVisite\}/.test(lire(`${DOS}/etude/ContenuOngletEtude.jsx`)),
  "hauteurs mesurées à la visite transmises de la carte « Visite terrain du bien » au formulaire de niveau");
const CN = await charger(`${DOS}/etude/carteNiveau.mjs`);
ok(CN.etageCarte({ etage: 1 }).valeur === "1er étage" && CN.etageCarte({ etage: null }).valeur === "étage inconnu" && CN.etageCarte({}).inconnu,
  "carte du niveau : « 1er étage » ; inconnu → « étage inconnu »");
ok(CN.hauteursNiveau({ hsp_m: null }).find((h) => h.cle === "hsp_m").valeur === "non mesurée", "carte du niveau : HSP vide → « non mesurée »");
for (const f of ["BlocBatiments.jsx", "etude/FormNiveau.jsx", "etude/CarteNiveau.jsx"]) {
  const n = lire(`${DOS}/${f}`).split("\n").length;
  ok(n < 200, `${f} : composant court (${n} lignes)`);
}

// ── 2. Colonne `etage` absente : code tolérant ───────────────────────────────
const E = await charger("src/Division/donnees/etudesDonnees.js");
function clientFictif(avecColonne) {
  const appels = [];
  return {
    appels,
    from(table) {
      const req = { table, op: "select", cols: "", ligne: null };
      const q = {
        select(c) { req.cols = c; return q; }, insert(l) { req.op = "insert"; req.ligne = l; return q; },
        update(l) { req.op = "update"; req.ligne = l; return q; }, eq() { return q; }, order() { return q; }, single() { return q; },
        then(res, rej) {
          appels.push({ ...req });
          const touche = /\betage\b/.test(req.cols) || (req.ligne && "etage" in req.ligne);
          const r = !avecColonne && touche
            ? { data: null, error: { code: "42703", message: "column division_niveaux.etage does not exist" } }
            : { data: req.op === "select" ? [{ id: "n1", libelle: "RDC", ...(avecColonne ? { etage: 0 } : {}) }] : { id: "n1", ...(req.ligne || {}) }, error: null };
          return Promise.resolve(r).then(res, rej);
        },
      };
      return q;
    },
  };
}
const sans = clientFictif(false);
const l1 = await E.listerNiveaux(sans, "et");
ok(!l1.erreur && l1.etageDisponible === false && l1.niveaux.length === 1 && l1.niveaux[0].etage === null,
  "colonne absente : niveaux relus sans elle, étage inconnu (null), champ Étage désactivé");
const c1 = await E.creerNiveau(sans, { etudeId: "et", batimentId: "b", libelle: "R+1", hspM: null });
const m1 = await E.modifierNiveau(sans, "n1", { libelle: "RDC", hspM: 2.5 });
ok(!c1.erreur && !m1.erreur && c1.niveau.etage === null && m1.niveau.etage === null
  && sans.appels.filter((a) => a.op !== "select").every((a) => !("etage" in a.ligne)),
  "colonne absente : création et modification sans étage possibles (l'étage n'est jamais envoyé)");
const m2 = await E.modifierNiveau(sans, "n1", { etage: 1 });
ok(!!m2.erreur, "colonne absente : écrire un étage échoue et le dit (aucune reprise silencieuse)");
const avec = clientFictif(true);
const l2 = await E.listerNiveaux(avec, "et");
const c2 = await E.creerNiveau(avec, { etudeId: "et", batimentId: "b", libelle: "R+1", etage: 1 });
const c3 = await E.creerNiveau(avec, { etudeId: "et", batimentId: "b", libelle: "R+2", etage: null });
const m3 = await E.modifierNiveau(avec, "n1", { etage: null });
ok(l2.etageDisponible === true && l2.niveaux[0].etage === 0 && c2.niveau.etage === 1 && !("etage" in avec.appels[2].ligne)
  && avec.appels[3].ligne.etage === null && m3.erreur === null,
  "colonne présente : étage lu et écrit ; étage inconnu à la création non envoyé (null en base) ; « Étage inconnu » en modification efface l'étage");
ok(c3.erreur === null, "colonne présente : création sans étage");

// ── 3. Moteur : l'étage ordonne seulement quand l'altitude est inconnue ──────
const { construireContexte } = await charger("src/Division/regles/proContexte.mjs");
const { evaluate: evaluerPro } = await charger("src/Division/regles/proEvaluation.mjs");
const { effective } = await charger("src/Division/regles/proReferentiel.mjs");
const { defaultConfig, TIER_KEYS } = await charger("src/Division/regles/gammes.mjs");
const GAMMES = defaultConfig();
const gamme = (lib) => GAMMES[TIER_KEYS.find((k) => GAMMES[k].label === lib)];
const REF = JSON.parse(lire("tests/division/references/communs/regles-pro-cas.json"));
const part = (k) => REF.entrees_partagees[k];
const pro008 = (e, niveau, autres) => {
  const env = construireContexte({ plan: part(e.plan), level: niveau, status: e.statut, params: e.parametres, tier: gamme(e.gamme), survey: e.survey });
  return jsonPur(evaluerPro({ state: part(e.etat), evaluation: part(e.evaluation_3b), env, others: autres }, effective(e.reglages)))
    .find((r) => r.rule_id === "PRO-008");
};
const TOL = 1e-6;
const egal = (a, b) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) <= TOL
  : Array.isArray(b) ? Array.isArray(a) && a.length === b.length && b.every((x, i) => egal(a[i], x))
    : b && typeof b === "object" ? a && typeof a === "object" && Object.keys(b).length === Object.keys(a).length && Object.keys(b).every((k) => egal(a[k], b[k]))
      : a === b);
const casPro = REF.cas.filter((c) => c.entree.autres_niveaux.length);
ok(casPro.length === 3, `${casPro.length} cas de référence de la règle « Mutualisation verticale » avec un autre niveau`);
for (const c of casPro) {
  const e = c.entree;
  const attendu = c.resultats.find((r) => r.rule_id === "PRO-008");
  const autres = e.autres_niveaux.map((o) => ({ elevation_m: o.elevation_m, state: part(o.etat) }));
  const brut = pro008(e, e.niveau, autres);
  // étages contraires aux altitudes : s'ils étaient lus, le résultat changerait
  const avecEtage = pro008(e, { ...e.niveau, floor_index: 5 }, autres.map((o) => ({ ...o, floor_index: 5 })));
  ok(egal(brut, attendu) && egal(avecEtage, attendu),
    `« ${c.nom} » : altitudes saisies → résultat identique à la référence (${attendu.status}), étage fourni ou non`);
  if (c.nom === "PRO-008 alignement confirmé") {
    const sansAlt = pro008(e, { ...e.niveau, elevation_m: null }, autres.map((o) => ({ ...o, elevation_m: null })));
    ok(sansAlt.status === "NOT_EVALUABLE" && sansAlt.missing_data.includes("altitude du niveau"),
      "ni altitude ni étage : « altitude du niveau » manquante, comme Profero Plan");
    const parEtage = pro008(e, { ...e.niveau, elevation_m: null, floor_index: 0 },
      [{ elevation_m: null, floor_index: 3, state: autres[0].state, level_id: "L3" }, { elevation_m: null, floor_index: 1, state: autres[0].state, level_id: "L1" }]);
    ok(parEtage.status === attendu.status && parEtage.evaluated[0].other_floor_index === 1 && parEtage.evaluated[0].other_elevation_m === null,
      "altitude inconnue, étages connus : règle évaluée, niveau voisin = le plus proche par l'étage (1er étage), aucune altitude inventée (null)");
    const etageSeul = pro008(e, { ...e.niveau, elevation_m: null, floor_index: 0 }, autres.map((o) => ({ ...o, elevation_m: null })));
    ok(etageSeul.status === "NOT_EVALUABLE" && etageSeul.missing_data.includes("variante d'un autre niveau, d'étage connu et distinct")
      && !etageSeul.missing_data.includes("altitude du niveau"), "étage connu mais aucun autre niveau d'étage connu : la donnée manquante est dite");
    const memeEtage = pro008(e, { ...e.niveau, elevation_m: null, floor_index: 2 }, [{ elevation_m: null, floor_index: 2, state: autres[0].state }]);
    ok(memeEtage.status === "NOT_EVALUABLE", "autre niveau au même étage : jamais pris comme niveau voisin");
  }
}
const R = await charger(`${DOS}/releve/ecranReleve.mjs`);
const g0 = R.niveauGenerateur({ id: "n", libelle: "RDC", altitude_m: null, hsp_m: null, etage: null }, { version: 1 });
const g1 = R.niveauGenerateur({ id: "n", libelle: "RDC", altitude_m: 3, hsp_m: null, etage: 1 }, { version: 1 });
ok(!("floor_index" in g0) && g1.floor_index === 1 && g1.elevation_m === 3,
  "entrée des moteurs (préparation des données) : étage inconnu → aucune clé (entrées identiques à avant) ; étage connu → floor_index, altitude intacte");
const SRC_R = lire(`${DOS}/releve/ecranReleve.mjs`);
ok(/level_id: a\.niveauId, \.\.\.etage\(a\.niveauId\)/.test(SRC_R) && /floor_thickness_m: n\(niveau\.epaisseur_plancher_m\), \.\.\.etageMoteur\(niveau\)/.test(SRC_R),
  "bilan du relevé : l'étage du niveau et des autres niveaux arrive aux moteurs avec les altitudes");

// ── 4. Bilan : altitude non exigée pour la mutualisation verticale si l'étage est connu ──
const { bilanPreparation } = await charger("src/Division/releve/bilan.mjs");
const item = (niveau) => bilanPreparation({ niveau, nbNiveaux: 2 }).sections.flatMap((s) => s.items).find((i) => i.key === "elevation");
const base = { id: "n1", label: "RDC", elevation_m: null, ceiling_height_m: null, floor_thickness_m: null };
ok(item(base).essential_for.join() === "PRO-008,3D", "bilan, ni altitude ni étage : altitude demandée pour la mutualisation verticale et la 3D (comme avant)");
ok(item({ ...base, floor_index: 1 }).essential_for.join() === "3D" && item({ ...base, floor_index: 1 }).status === "UNKNOWN",
  "bilan, étage connu : altitude toujours inconnue, demandée pour la 3D seulement");
ok(egal(jsonPur(bilanPreparation({ niveau: { ...base, elevation_m: 3 }, nbNiveaux: 2 })), jsonPur(bilanPreparation({ niveau: { ...base, elevation_m: 3, floor_index: 1 }, nbNiveaux: 2 }))),
  "bilan, altitude saisie : identique avec ou sans étage");

// ── 5. Migration, journal, workflow ──────────────────────────────────────────
const MIG = readdirSync(join(racine, "supabase/migrations")).filter((f) => /_division_niveaux_etage\.sql$/.test(f));
const sql = MIG.length === 1 ? lire(`supabase/migrations/${MIG[0]}`).replace(/--[^\n]*/g, "").trim() : "";
const instr = sql.split(/;\s*(?:\n|$)/).map((x) => x.trim()).filter(Boolean);
ok(instr.length === 2 && /^alter table public\.division_niveaux add column if not exists etage integer$/.test(instr[0]) && /^comment on column public\.division_niveaux\.etage is/.test(instr[1]),
  "migration purement additive : une colonne facultative `etage` + son commentaire, aucune ligne remplie");
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
ok(JOURNAL_MAJ.some((x) => x.date === "2026-12-17" && /étage/i.test(x.titre) && x.pages?.some((p) => p.id === "plan_v2")), "journal des mises à jour : entrée du 17/12/2026");
const WF = lire(".github/workflows/verifications.yml");
const rapides2 = WF.slice(WF.indexOf("  rapides-2:"), WF.indexOf("  rapides-3:"));
ok((WF.match(/node scripts\/verif-plan-niveau-etage\.mjs/g) || []).length === 1 && /run: node scripts\/verif-plan-niveau-etage\.mjs/.test(rapides2),
  "workflow : une étape du lot rapides-2");

console.log(`verif-plan-niveau-etage : OK (${nb} contrôles)`);
