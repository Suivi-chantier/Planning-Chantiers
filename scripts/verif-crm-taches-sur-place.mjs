#!/usr/bin/env node
// Vérifie la tâche 2 du projet completion-avancement : tâches de l'étape cochables sur place.
//
//   node scripts/verif-crm-taches-sur-place.mjs
//
// Sans base ni réseau : module pur exécuté (src/Invest/crm/tacheEtat.mjs) sur des tâches fictives
// (exemple issu des tests, données fictives) + lecture statique des écrans.
//   - patch « faite », « non concerné », « rouvrir » identiques à l'écriture de la mission complète (CRM.jsx, updateAction) ;
//   - aucune suppression dans invest_mission_actions dans les fichiers touchés ;
//   - cases à cocher et bouton « Non concerné » dans le panneau d'étape ; dossier clos = aucune case ;
//   - « Faire le point » : tâches cochées passées « faites » APRÈS l'écriture de l'étape ; échec partiel dit clairement ;
//   - les appelants lisent bien l'id et le statut des tâches.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as TE from "../src/Invest/crm/tacheEtat.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const CARTE = sansCommentaires(lire("src/Invest/dossiers/DossierInvestCard.jsx"));
const CRM = sansCommentaires(lire("src/Invest/CRM.jsx"));
const MODULE_BRUT = lire("src/Invest/crm/tacheEtat.mjs");
const MODULE = sansCommentaires(MODULE_BRUT);

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};

const MAINTENANT = "2026-12-16T10:30:00.000Z";
const tache = (status, extra = {}) => ({ id: `t-${status}`, action_title: `Tâche fictive ${status}`, status, ...extra });

// Copie exacte de la règle historique de la mission complète (CRM.jsx, updateAction, avant factorisation) :
//   if ("status" in patch) { if (status === "fait") completed_at = now; else if (action.status === "fait") completed_at = null; }
//   update({ ...cleanPatch, updated_at: now })
const ecritureMissionComplete = (action, patch, nowIso) => {
  const clean = { ...patch };
  if (Object.prototype.hasOwnProperty.call(clean, "status")) {
    if (clean.status === "fait") clean.completed_at = nowIso;
    else if (action.status === "fait") clean.completed_at = null;
  }
  return { ...clean, updated_at: nowIso };
};

test("1. « faite » : même patch que la mission complète (status fait, completed_at, updated_at)", () => {
  for (const s of ["a_faire", "en_cours", "bloque"]) {
    const t = tache(s);
    const r = TE.preparerGesteTache(t, "faite", MAINTENANT);
    assert.equal(r.erreur, "");
    assert.deepEqual(r.patch, ecritureMissionComplete(t, { status: "fait" }, MAINTENANT), s);
    assert.deepEqual(r.patch, { status: "fait", completed_at: MAINTENANT, updated_at: MAINTENANT });
  }
});

test("2. « non concerné » : même patch que la mission complète (completed_at non touché)", () => {
  for (const s of ["a_faire", "en_cours", "bloque"]) {
    const t = tache(s);
    const r = TE.preparerGesteTache(t, "non_concerne", MAINTENANT);
    assert.equal(r.erreur, "");
    assert.deepEqual(r.patch, ecritureMissionComplete(t, { status: "non_concerne" }, MAINTENANT), s);
    assert.ok(!("completed_at" in r.patch));
  }
});

test("3. « rouvrir » : retour « a_faire » comme la case de la mission complète ; completed_at vidé si elle était faite", () => {
  const f = tache("fait", { completed_at: "2026-12-01T08:00:00Z" });
  const rf = TE.preparerGesteTache(f, "rouvrir", MAINTENANT);
  assert.deepEqual(rf.patch, ecritureMissionComplete(f, { status: "a_faire" }, MAINTENANT));
  assert.deepEqual(rf.patch, { status: "a_faire", completed_at: null, updated_at: MAINTENANT });
  const nc = tache("non_concerne");
  const rn = TE.preparerGesteTache(nc, "rouvrir", MAINTENANT);
  assert.deepEqual(rn.patch, ecritureMissionComplete(nc, { status: "a_faire" }, MAINTENANT));
  assert.ok(!("completed_at" in rn.patch));
});

test("4. gestes proposés selon le statut ; gestes impossibles refusés sans patch", () => {
  const cles = (s) => TE.gestesTache(tache(s)).map((g) => g.cle);
  for (const s of ["a_faire", "en_cours", "bloque"]) assert.deepEqual(cles(s), ["faite", "non_concerne"]);
  assert.deepEqual(cles("fait"), ["rouvrir"]);
  assert.deepEqual(cles("non_concerne"), ["rouvrir"]);
  assert.deepEqual(cles("inconnu"), []);
  for (const [s, g] of [["fait", "faite"], ["fait", "non_concerne"], ["non_concerne", "faite"], ["a_faire", "rouvrir"]]) {
    const r = TE.preparerGesteTache(tache(s), g, MAINTENANT);
    assert.equal(r.patch, null, `${s} / ${g}`); assert.ok(r.erreur);
  }
  assert.equal(TE.preparerGesteTache(tache("a_faire"), "supprimer", MAINTENANT).patch, null);
  assert.equal(TE.preparerGesteTache({ status: "a_faire" }, "faite", MAINTENANT).patch, null, "sans id");
  // Aucune horloge : sans instant fourni, rien n'est préparé.
  assert.equal(TE.preparerGesteTache(tache("a_faire"), "faite", undefined).patch, null);
  assert.equal(TE.preparerGesteTache(tache("a_faire"), "faite", "").patch, null);
  // Statuts écrits = statuts permis par la base.
  for (const g of Object.values(TE.GESTES_TACHE)) assert.ok(TE.STATUTS_TACHE.includes(g.statut), g.statut);
  assert.deepEqual([...TE.STATUTS_TACHE], ["a_faire", "en_cours", "fait", "bloque", "non_concerne"]);
});

test("5. « Faire le point » : seules les tâches ouvertes cochées passent « faites », même patch ; non cochées à part", () => {
  const ouvertes = [tache("a_faire", { id: "a" }), tache("en_cours", { id: "b" }), tache("bloque", { id: "c" })];
  const r = TE.preparerTachesFaites(ouvertes, ["a", "c", "zzz"], MAINTENANT);
  assert.deepEqual(r.ids, ["a", "c"]);
  assert.deepEqual(r.patch, ecritureMissionComplete(ouvertes[0], { status: "fait" }, MAINTENANT));
  assert.deepEqual(TE.preparerTachesFaites(ouvertes, [], MAINTENANT), { ids: [], patch: null, erreur: "" });
  assert.ok(TE.preparerTachesFaites(ouvertes, ["a"], null).erreur);
  assert.deepEqual(TE.tachesNonCochees(ouvertes, ["a", "c"]).map((t) => t.id), ["b"]);
});

test("6. module pur : ni Supabase, ni horloge, ni effet de bord ; façade .js ; mission complète branchée dessus", () => {
  assert.ok(!/supabase/i.test(MODULE), "aucun accès Supabase");
  assert.ok(!/new Date\(|Date\.now\(|performance\.now/.test(MODULE), "aucune horloge");
  assert.ok(!/\bimport\b/.test(MODULE), "aucune dépendance");
  assert.equal(lire("src/Invest/crm/tacheEtat.js").trim(), 'export * from "./tacheEtat.mjs";');
  assert.ok(MODULE_BRUT.length > 0);
  // La mission complète utilise la même règle de dates : les deux écritures sont identiques par construction.
  assert.match(CRM, /import \{ horodatageStatut \} from "\.\/crm\/tacheEtat";/);
  assert.match(CRM, /Object\.assign\(cleanPatch, horodatageStatut\(action\.status, cleanPatch\.status, nowIso\)\);/);
  assert.match(CRM, /\.update\(\{ \.\.\.cleanPatch, updated_at:nowIso \}\)/);
});

test("7. aucune suppression dans invest_mission_actions dans les fichiers touchés", () => {
  for (const [nom, src] of [["DossierInvestCard", CARTE], ["tacheEtat", MODULE], ["CrmEtapePanneau", sansCommentaires(lire("src/Invest/crm/CrmEtapePanneau.jsx"))]]) {
    assert.ok(!/\.delete\(/.test(src), `${nom} : aucune suppression`);
  }
  assert.ok(!/from\("invest_mission_actions"\)[^;]*\.delete\(/.test(CRM), "CRM.jsx : aucune suppression de tâche de mission");
});

test("8. panneau : case « faite », bouton « Non concerné », « Rouvrir » ; refus affiché près de la tâche ; rechargement", () => {
  assert.match(CARTE, /import \{[^}]*gestesTache[^}]*preparerGesteTache[^}]*\} from "\.\.\/crm\/tacheEtat";/);
  assert.match(CARTE, /const gestes = clos \? \[\] : gestesTache\(t\);/, "dossier clos : aucun geste");
  assert.match(CARTE, /\{caseFaite \? \(\s*<label[\s\S]{0,120}<input type="checkbox" checked=\{t\.status === "fait"\}/, "case cochable seulement s'il y a un geste");
  assert.match(CARTE, /onChange=\{\(\) => ecrireTache\(t, caseFaite\.cle\)\}/);
  assert.match(CARTE, /onClick=\{\(\) => ecrireTache\(t, "non_concerne"\)\}>Non concerné<\/button>/);
  assert.match(CARTE, /onClick=\{\(\) => ecrireTache\(t, "rouvrir"\)\}>Rouvrir<\/button>/);
  // Une écriture par tâche, patch du module pur, refus (erreur ou 0 ligne) affiché tel quel près de la tâche.
  const ecrire = CARTE.slice(CARTE.indexOf("const ecrireTache = async"), CARTE.indexOf("const basculerCochee"));
  assert.ok(ecrire.length > 0);
  assert.match(ecrire, /preparerGesteTache\(t, cleGeste, new Date\(\)\.toISOString\(\)\)/);
  assert.match(ecrire, /from\("invest_mission_actions"\)\.update\(patch\)\.eq\("id", t\.id\)\.select\("id"\)/);
  assert.match(ecrire, /if \(error \|\| !data\?\.length\) \{[\s\S]{0,40}setErreursTache\(\(p\) => \(\{ \.\.\.p, \[t\.id\]: error \? error\.message : "Modification refusée \(droits insuffisants ou tâche introuvable\)\." \}\)\);/);
  assert.match(ecrire, /onEnregistre\(/, "rechargement par l'appelant après écriture");
  assert.ok(!/setTaches|\.status = /.test(ecrire), "pas d'interface optimiste");
  assert.match(CARTE, /\{erreursTache\[t\.id\] && <div[^>]*>\{erreursTache\[t\.id\]\}<\/div>\}/);
});

test("9. « Faire le point » : « Ce qui a été fait » en cases ; tâches écrites APRÈS l'étape ; échec partiel dit", () => {
  assert.match(CARTE, /etiquette\("Ce qui a été fait"\)/);
  assert.match(CARTE, /checked=\{cochees\.includes\(t\.id\)\} onChange=\{\(\) => basculerCochee\(t\.id\)\}/);
  const valider = CARTE.slice(CARTE.indexOf("const valider = async"), CARTE.indexOf("const ecrireTache = async"));
  const iEtape = valider.indexOf('from("invest_dossier_etapes").update(patch)');
  const iRefus = valider.indexOf("if (error || !data?.length)");
  const iFaites = valider.indexOf("preparerTachesFaites(taches.ouvertes, cochees,");
  const iEcritFaites = valider.indexOf('from("invest_mission_actions").update(faites.patch).in("id", faites.ids).select("id")');
  const iNC = valider.indexOf('if (cleStatut === "terminer" && tachesAFermer === "non_concerne" && taches.ouvertes.length)');
  for (const [n, i] of Object.entries({ iEtape, iRefus, iFaites, iEcritFaites, iNC })) assert.ok(i > 0, `${n} introuvable`);
  assert.ok(iEtape < iRefus && iRefus < iFaites && iFaites < iEcritFaites, "tâches cochées écrites après l'étape, et seulement si l'étape est acceptée");
  assert.ok(iEcritFaites < iNC, "puis les non cochées éventuellement « non concerné »");
  // Échec partiel : dit clairement, l'étape restant enregistrée ; affiché aussi dans le panneau.
  assert.match(valider, /if \(eF \|\| nF < faites\.ids\.length\)/);
  assert.match(valider, /Étape enregistrée, mais les \$\{faites\.ids\.length\} tâche\(s\) cochée\(s\) n'ont pas pu être passées « faites »/);
  assert.match(valider, /if \(alerte\) complement \+= ` Attention : \$\{alerte\}`;/);
  assert.match(CARTE, /\{alerteTaches && <div data-alerte-taches="oui"/);
  // « Terminée » : choix « laisser / non concerné » gardé, appliqué aux seules tâches non cochées.
  assert.match(valider, /const ids = tachesNonCochees\(taches\.ouvertes, estPoint \? cochees : \[\]\)\.map\(\(t\) => t\.id\);/);
  assert.match(CARTE, /Les laisser ouvertes/); assert.match(CARTE, /Les passer « non concerné » \(aucune suppression\)/);
  assert.match(CARTE, /\{gesteCible === "terminer" && choixTaches\}/);
});

test("10. dossier clos : aucune case ni bouton de tâche ; « Faire le point » absent", () => {
  assert.match(CARTE, /const choixStatut = clos \? \[\] : statutsPoint\(etape\);/);
  // Les seules cases « faite » du bloc tâches dépendent de `gestes`, vide quand le dossier est clos.
  const bloc = CARTE.slice(CARTE.indexOf("Tâches de l'étape ("), CARTE.indexOf("<Journal T={T} lignes={lignes}"));
  assert.ok(bloc.length > 0);
  assert.match(bloc, /const gestes = clos \? \[\] : gestesTache\(t\);/);
  assert.match(bloc, /const caseFaite = gestes\.find/);
  assert.equal((bloc.match(/type="checkbox"/g) || []).length, 1, "une seule case, conditionnée par caseFaite");
  assert.equal((bloc.match(/gestes\.some\(/g) || []).length, 2, "boutons Non concerné / Rouvrir conditionnés par les gestes");
});

test("11. appelants : id et statut des tâches lus partout où le panneau est affiché", () => {
  const selections = [
    ["src/Invest/dossiers/DossierInvestCard.jsx", /from\("invest_mission_actions"\)\.select\("id,action_title,status,/],
    ["src/Invest/dossiers/FicheDossier.jsx", /from\("invest_mission_actions"\)\.select\("id,action_title,status,/],
    ["src/Invest/crm/CrmV2.jsx", /from\("invest_mission_actions"\)\.select\("id,client_id,dossier_id,etape,action_title,status,/],
    ["src/Invest/crm/FicheClientV2.jsx", /from\("invest_mission_actions"\)\.select\("id,client_id,dossier_id,etape,action_title,status,/],
  ];
  for (const [f, re] of selections) assert.match(lire(f), re, f);
  // CrmEtapePanneau recharge l'étape et prévient l'appelant (qui relit les tâches).
  assert.match(lire("src/Invest/crm/CrmEtapePanneau.jsx"), /const apres = \(message\) => \{ charger\(\); onChange\?\.\(message\); \};/);
  assert.match(lire("src/Invest/crm/CrmEtapePanneau.jsx"), /onEnregistre=\{apres\}/);
});

console.log(echecs ? `\n${echecs} vérification(s) en échec` : "\nToutes les vérifications réussies (exemple issu des tests, données fictives)");
process.exit(echecs ? 1 : 0);
