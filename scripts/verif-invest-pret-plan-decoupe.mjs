// Vérifie l'indicateur « Prêt pour Plan et Découpe » de la visite terrain d'un
// bien (projet docs/projets/visite-terrain-plan-decoupe.md, tâche 4) :
//  - mêmes critères que le bilan de préparation de Profero Plan
//    (src/Division/releve/bilan.mjs), appelé tel quel ;
//  - liste des champs A–F indispensables lue dans le catalogue de Profero Plan
//    (aucune copie) ;
//  - une information inconnue n'est jamais « prête » ; « à confirmer » = réserve ;
//    photo de l'entrée = observation, à confirmer dans Profero Plan ;
//  - module pur ; branchement de l'écran ; journal des MAJ ; série de vérifications.
//
// Exemples issus des tests, données fictives : visites, niveaux, chemins de
// photos ci-dessous sont inventés. Aucun réseau, aucune base, aucune dépendance npm.
//   node scripts/verif-invest-pret-plan-decoupe.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as P from "../src/Invest/pretPlanDecoupe.mjs";
import { SECTIONS, FIELDS } from "../src/Division/releve/catalogue.mjs";
import { bilanPreparation, NO_ENTRANCE_MSG } from "../src/Division/releve/bilan.mjs";
import { POINTS_PHOTO_TECHNIQUES } from "../src/Invest/visiteTerrainPhotos.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
let n = 0;
const test = (nom, f) => { f(); n++; console.log("ok -", nom); };

// Exemple issu des tests, données fictives.
const BIEN = "11111111-2222-4333-8444-555555555555";
const H = 1797416571000;
const ESSENTIELS = SECTIONS.flatMap((s) => s.fields).filter((f) => f.essential_for.length);
const valeurFictive = (f) => (f.kind === "enum" ? f.options[0] : f.kind === "bool" ? true : f.kind === "multi" ? [f.options[0]] : f.kind === "number" ? 3 : "x");

/** Relevé technique fictif : tous les champs indispensables avec l'état donné. */
function releveFictif(status = "KNOWN", sauf = {}) {
  const r = { version: 1, catalogue: "1.0.0", batiment: {}, niveaux: { tous: {} } };
  for (const f of ESSENTIELS) {
    const st = sauf[f.key] || status;
    if (st === "UNKNOWN") continue;
    (f.scope === "BUILDING" ? r.batiment : r.niveaux.tous)[f.key] = { value: valeurFictive(f), status: st };
  }
  return r;
}
const niveauFictif = (k, libelle, { hsp = 2.6, pieces = 3, dxf = true } = {}) => ({
  id: `n${H + k}`, libelle, ordre: k, hsp_m: hsp, hsp_statut: hsp == null ? "inconnue" : "mesuree",
  fichiers: { dxf: dxf ? { chemin: `biens/${BIEN}/releve/n${H + k}_${H + 100 + k}.dxf`, nom: `${libelle}.dxf` } : null, pdf: null },
  synthese: dxf ? { pieces: Array.from({ length: pieces }, (_, i) => ({ nom: `Pièce ${i + 1}`, type: "chambre", surface_m2: 10 })), alertes: [] } : null,
});
const photo = (point, k = 0) => ({ chemin: `biens/${BIEN}/photos/visite_${point}_${H + k}.jpg`, point, ajoute_le: null, ajoute_par: "Conseiller fictif" });
const TOUTES_PHOTOS = POINTS_PHOTO_TECHNIQUES.map((p, i) => photo(p.cle, i));
function visiteComplete(patch = {}) {
  return {
    releve_technique: releveFictif("KNOWN"),
    releve_laser: { version: 1, niveaux: [niveauFictif(0, "RDC"), niveauFictif(1, "R+1")] },
    photos: TOUTES_PHOTOS,
    ...patch,
  };
}
const codes = (l) => l.map((m) => m.code);

test("1. ancienne visite vide : « Pas prêt », liste complète, rien d'acquis", () => {
  for (const v of [undefined, null, {}, { photos: "x", releve_laser: 3, releve_technique: [] }]) {
    const r = P.pretPourPlanDecoupe(v);
    assert.equal(r.niveau, "pas_pret", String(v));
    assert.equal(r.libelle, "Pas prêt");
    assert.deepEqual(r.acquis, []);
    const c = codes(r.manques);
    for (const k of ["plan", "ceiling", "photo_entrance", "photo_stacks", "photo_windows"]) assert.ok(c.includes(k), k);
    for (const f of ESSENTIELS) assert.ok(c.includes(`champ_${f.key}`), f.key);
    assert.equal(r.manques.length, 2 + ESSENTIELS.length + 3);
    assert.deepEqual(codes(r.manques.filter((m) => m.bloquant)), ["plan", "photo_entrance"]);
    assert.match(r.phrase, /^Profero Plan ne pourra pas lancer de découpe : Aucun plan iMapper déposé ; Entrée \(accès principal\) : pas de photo\./);
    // Chaque manque dit où le compléter.
    for (const m of r.manques) assert.match(m.ou, /^(Relevé technique → Rubrique [A-F]|Relevé laser → |Photos techniques → )/, m.code);
    assert.equal(r.manques.find((m) => m.code === "champ_stacks_survey_complete").ou, "Relevé technique → Rubrique D");
    assert.equal(r.manques.find((m) => m.code === "photo_entrance").ou, "Photos techniques → Entrée (accès principal)");
  }
});

test("2. visite complète (fictive) : « Prêt côté visite », suites Profero Plan listées, entrée à confirmer en tête", () => {
  const r = P.pretPourPlanDecoupe(visiteComplete());
  assert.equal(r.niveau, "pret");
  assert.equal(r.libelle, "Prêt côté visite");
  assert.deepEqual(r.manques, []);
  assert.deepEqual(r.reserves, []);
  assert.match(r.phrase, /^La visite a tout ce qu'il faut ; restera à valider dans Profero Plan : confirmer l'entrée sur le plan, /);
  const af = r.a_faire_plan;
  assert.equal(af[0].code, "plan_entrance");
  assert.ok(af[0].texte.includes(NO_ENTRANCE_MSG), "jamais « prêt » sans rappeler que l'entrée doit être confirmée");
  for (const k of ["plan_geometry_validated", "plan_doors", "plan_walls", "plan_stacks", "plan_windows", "plan_alignment"]) assert.ok(codes(af).includes(k), k);
  assert.ok(r.acquis.length >= ESSENTIELS.length + 4 + 6);
  for (const m of P.MODES_DECOUPE) assert.deepEqual([r.par_mode[m].manques, r.par_mode[m].reserves], [0, 0]);
  assert.equal(r.par_mode["3A"].libelle, "Découpes (regroupement)");
});

test("3. hauteur sous plafond non mesurée : manque du niveau, jamais la valeur par défaut", () => {
  const v = visiteComplete({ releve_laser: { niveaux: [niveauFictif(0, "RDC"), niveauFictif(1, "R+1", { hsp: null })] } });
  const r = P.pretPourPlanDecoupe(v);
  assert.equal(r.niveau, "partiel");
  assert.deepEqual(r.manques.map((m) => [m.texte, m.ou]), [["Hauteur sous plafond non mesurée", "Relevé laser → niveau R+1"]]);
  assert.deepEqual(r.manques[0].pour, ["3B"], "même usage que le contrôle « ceiling » du bilan");
  // Statut « mesurée » mais valeur absente : toujours inconnue.
  const v2 = visiteComplete({ releve_laser: { niveaux: [{ ...niveauFictif(0, "RDC"), hsp_m: null, hsp_statut: "mesuree" }] } });
  assert.equal(P.pretPourPlanDecoupe(v2).niveau, "partiel");
  assert.match(lire("src/Invest/pretPlanDecoupe.mjs"), /ceiling_height_m: n && n\.hsp_statut === HSP_MESUREE \? n\.hsp_m : null/);
  assert.ok(!/HSP_DEFAUT/.test(sansCommentaires(lire("src/Invest/pretPlanDecoupe.mjs"))), "HSP par défaut jamais utilisée");
});

test("4. « à confirmer » = réserve, jamais « prêt » ; inconnu = manque", () => {
  const v = visiteComplete({ releve_technique: releveFictif("KNOWN", { bearing_walls_identified: "TO_CONFIRM" }) });
  const r = P.pretPourPlanDecoupe(v);
  assert.equal(r.niveau, "pret_avec_reserves");
  assert.notEqual(r.niveau, "pret");
  assert.deepEqual(r.reserves.map((m) => [m.code, m.ou]), [["champ_bearing_walls_identified", "Relevé technique → Rubrique C"]]);
  assert.match(r.reserves[0].texte, /à confirmer$/);
  assert.match(r.phrase, /^La visite a l'essentiel ; 1 point à confirmer\./);
  assert.equal(r.par_mode["3B"].reserves, 1);
  const r2 = P.pretPourPlanDecoupe(visiteComplete({ releve_technique: releveFictif("KNOWN", { target_units: "UNKNOWN" }) }));
  assert.equal(r2.niveau, "partiel");
  assert.deepEqual(codes(r2.manques), ["champ_target_units"]);
  assert.equal(r2.par_mode["3A"].manques, 1);
  // Photo utile mais non indispensable pour Profero Plan (arrivée d'eau) : réserve, pas manque.
  const r3 = P.pretPourPlanDecoupe(visiteComplete({ photos: TOUTES_PHOTOS.filter((p) => p.point !== "tech_arrivee_eau") }));
  assert.equal(r3.niveau, "pret_avec_reserves");
  assert.deepEqual(codes(r3.reserves), ["photo_water_main"]);
});

test("5. entrée : la photo est une observation (à confirmer dans Profero Plan) ; sans photo, « Pas prêt »", () => {
  const avec = P.pretPourPlanDecoupe(visiteComplete());
  assert.ok(!codes(avec.manques).includes("photo_entrance"));
  assert.ok(avec.acquis.some((a) => a.code === "photo_entrance" && /photographié/.test(a.texte)));
  assert.match(avec.a_faire_plan[0].texte, /^Entrée photographiée, à confirmer sur le plan dans Profero Plan/);
  const sans = P.pretPourPlanDecoupe(visiteComplete({ photos: TOUTES_PHOTOS.filter((p) => p.point !== "tech_entree") }));
  assert.equal(sans.niveau, "pas_pret", "même règle que Profero Plan : sans entrée, aucune découpe ne peut aboutir");
  assert.deepEqual(codes(sans.manques), ["photo_entrance"]);
  assert.deepEqual(sans.manques[0].pour, ["3A", "3B"]);
  // Une photo « générale » ne compte pas comme photo de l'entrée.
  const gen = P.pretPourPlanDecoupe(visiteComplete({ photos: [...TOUTES_PHOTOS.filter((p) => p.point !== "tech_entree"), photo("general", 99)] }));
  assert.equal(gen.niveau, "pas_pret");
});

test("6. plan iMapper : niveau sans DXF ou DXF sans pièce = manque ; aucun plan lisible = « Pas prêt »", () => {
  const un = P.pretPourPlanDecoupe(visiteComplete({ releve_laser: { niveaux: [niveauFictif(0, "RDC"), niveauFictif(1, "R+1", { dxf: false })] } }));
  assert.equal(un.niveau, "partiel");
  assert.deepEqual(un.manques.map((m) => [m.texte, m.ou, Boolean(m.bloquant)]), [["Plan DXF non déposé", "Relevé laser → niveau R+1", false]]);
  const vide = P.pretPourPlanDecoupe(visiteComplete({ releve_laser: { niveaux: [niveauFictif(0, "RDC", { pieces: 0 })] } }));
  assert.equal(vide.niveau, "pas_pret");
  assert.equal(vide.manques[0].texte, "Plan DXF sans pièce lisible");
  const aucun = P.pretPourPlanDecoupe(visiteComplete({ releve_laser: { niveaux: [] } }));
  assert.equal(aucun.niveau, "pas_pret");
  assert.deepEqual(codes(aucun.manques), ["plan", "ceiling"]);
});

test("7. champs A–F indispensables lus dans le catalogue de Profero Plan (aucune copie)", () => {
  const r = P.pretPourPlanDecoupe({});
  const champs = r.manques.filter((m) => m.code.startsWith("champ_")).map((m) => m.code.slice(6));
  assert.deepEqual(champs, ESSENTIELS.map((f) => f.key), "même liste, même ordre que le catalogue");
  for (const m of r.manques.filter((x) => x.code.startsWith("champ_"))) {
    assert.deepEqual(m.pour, [...FIELDS[m.code.slice(6)].essential_for]);
  }
  const src = sansCommentaires(lire("src/Invest/pretPlanDecoupe.mjs"));
  for (const f of ESSENTIELS) assert.ok(!src.includes(`"${f.key}"`), `aucune clé de champ indispensable recopiée : ${f.key}`);
  assert.match(src, /bilanPreparation\(\{/, "bilan de Profero Plan appelé tel quel");
  assert.match(src, /plan: null,/, "aucun plan fabriqué");
});

test("8. contrôles « plan » reliés : mêmes clés que le bilan, mêmes types de contrainte que les photos", () => {
  const b = bilanPreparation({ niveau: { id: "x", label: "x", ceiling_height_m: null } });
  const cles = b.sections.flatMap((s) => s.items).filter((i) => i.kind === "plan").map((i) => i.key);
  for (const k of P.CONTROLES_VISITE) assert.ok(cles.includes(k), `contrôle ${k} présent dans bilanPreparation`);
  for (const c of P.CONTROLES_PHOTO) {
    const pt = POINTS_PHOTO_TECHNIQUES.find((p) => p.cle === c.photo);
    assert.ok(pt, c.photo);
    assert.equal(pt.contrainte_plan, c.contrainte, `${c.photo} ↔ ${c.contrainte}`);
  }
  // Bloquants = ceux qui rendent l'aptitude NOT_READY dans Profero Plan (plan importé, entrée).
  assert.deepEqual(P.CONTROLES_PHOTO.filter((c) => c.bloquant).map((c) => c.cle), ["entrance"]);
  // Tout autre contrôle « plan » du bilan finit dans « à faire dans Profero Plan ».
  const af = codes(P.pretPourPlanDecoupe(visiteComplete()).a_faire_plan);
  for (const k of cles.filter((k) => !P.CONTROLES_VISITE.includes(k))) assert.ok(af.includes(`plan_${k}`), k);
});

test("9. module pur : aucun accès Supabase, aucune horloge, aucun React ; façade .js ; entrée non modifiée", () => {
  const src = sansCommentaires(lire("src/Invest/pretPlanDecoupe.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(|fetch\(|Math\.random|window\.|document\.|localStorage|from "react"/.test(src));
  const imports = [...src.matchAll(/from "([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(imports, ["../Division/ecrans/releve/ecranReleve.mjs", "../Division/releve/bilan.mjs",
    "./releveLaserVisite.mjs", "./releveTechniqueVisite.mjs", "./visiteTerrainPhotos.mjs"]);
  assert.match(lire("src/Invest/pretPlanDecoupe.js"), /export \* from "\.\/pretPlanDecoupe\.mjs";/);
  const v = visiteComplete();
  const avant = JSON.stringify(v);
  P.pretPourPlanDecoupe(v);
  assert.equal(JSON.stringify(v), avant);
  assert.deepEqual(P.pretPourPlanDecoupe(visiteComplete()), P.pretPourPlanDecoupe(visiteComplete()), "déterministe");
});

test("10. écran : carte au niveau module, avant le relevé technique, recalculée depuis l'état, rien d'enregistré", () => {
  const src = lire("src/Invest/Biens.jsx");
  assert.match(src, /import \{ pretPourPlanDecoupe \} from "\.\/pretPlanDecoupe\.js";/);
  const i = src.indexOf("function ModeVisiteTerrainOnglet(");
  const corps = src.slice(i, src.indexOf("\nconst STATUTS_BIEN", i));
  assert.match(corps, /const pretPlan = useMemo\(\(\) => pretPourPlanDecoupe\(data\), \[data\]\);/);
  const iCarte = corps.indexOf("<PretPlanDecoupeCard etat={pretPlan} T={T}/>");
  assert.ok(iCarte > 0 && iCarte < corps.indexOf("<ReleveTechniqueVisiteCard "), "carte juste avant le relevé technique");
  assert.ok(!corps.includes("function PretPlanDecoupeCard("), "composant déclaré au niveau module");
  // Aucun retour anticipé avant le useMemo de l'onglet.
  const avantMemo = corps.slice(0, corps.indexOf("const pretPlan = useMemo"));
  assert.ok(!/^ {2}if \([^)]*\) return|^ {2}return /m.test(avantMemo), "aucun retour avant le hook");
  // Rien d'enregistré : l'indicateur n'est pas écrit dans la visite.
  assert.equal((corps.match(/pretPlan\b/g) || []).length, 2, "calculé puis affiché, jamais écrit dans la visite");
  assert.ok(!/pret_plan/.test(corps), "aucune clé enregistrée");
  const carte = src.slice(src.indexOf("function PretPlanDecoupeCard("), i);
  assert.match(carte, /Prêt pour Plan et Découpe/);
  assert.match(carte, /etat\.libelle/);
  assert.match(carte, /etat\.manques\.map/);
  assert.match(carte, /<details/, "réserves et suites Profero Plan repliées");
  assert.match(carte, /"À confirmer", etat\.reserves\.length/);
  assert.match(carte, /"À faire dans Profero Plan", etat\.a_faire_plan\.length/);
  assert.ok(!/useState/.test(carte), "aucun état dans la carte");
  assert.match(src.slice(src.indexOf("function LignePretPlan("), src.indexOf("function PretPlanDecoupeCard(")), /m\.ou/);
});

test("11. journal des MAJ et branchement dans la série de vérifications", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("Visite terrain : indicateur « Prêt pour Plan et Découpe »");
  assert.ok(i > 0, "entrée présente dans le journal");
  const entree = j.slice(j.lastIndexOf("\n  {", i), j.indexOf("\n  },", i));
  assert.match(entree, /date: "2026-12-16"/);
  assert.match(entree, /type: "nouveaute"/);
  assert.match(entree, /\{ id: "biens", label: "Biens" \}/);
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-invest-releve-laser-visite\.mjs\n\s+- name: 'Visite terrain : indicateur « Prêt pour Plan et Découpe », mêmes critères que Profero Plan \(cas fictifs\)'\n\s+if: \$\{\{ !cancelled\(\) \}\}\n\s+run: node scripts\/verif-invest-pret-plan-decoupe\.mjs/);
});

console.log(`\n${n} vérifications OK`);
