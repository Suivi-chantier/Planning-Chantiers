// scripts/verif-invest-prospection-sources.mjs — Prospection : Fluidify plus
// proposé comme source d'un nouveau prospect (mais conservé sur les fiches qui
// l'ont), conseiller et source obligatoires à la création. Même règle pour
// la fiche client du CRM Clients (tâche 1c).
// Exemples issus des tests, données fictives ; aucun accès base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const S = await import("../src/Invest/prospectionSources.mjs");
const jsx = lire("src/Invest/Prospection.jsx");

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };

ok("nouveau prospect : Fluidify absent de la liste des sources ; les autres sources toujours là", () => {
  const liste = S.sourcesPourFiche("");
  assert.ok(!liste.some((s) => /fluidify/i.test(s)));
  for (const s of ["", "Site internet", "Recommandation", "Client Rénovation", "Autre"]) assert.ok(liste.includes(s), s);
  assert.deepEqual(S.sourcesPourFiche(null), S.sourcesPourFiche(undefined));
  assert.deepEqual(S.sourcesPourFiche("Site internet"), S.SOURCES_PROPOSEES);
});

ok("fiche existante Fluidify : la source reste dans la liste (affichée et sélectionnable), jamais effacée", () => {
  const liste = S.sourcesPourFiche("Fluidify");
  assert.equal(liste[liste.length - 1], "Fluidify");
  assert.equal(liste.filter((s) => s === "Fluidify").length, 1);
  // variante d'écriture importée : gardée telle quelle
  assert.ok(S.sourcesPourFiche("fluidify (lead mars)").includes("fluidify (lead mars)"));
  // source hors liste venue d'un import : gardée aussi
  assert.ok(S.sourcesPourFiche("Salon de l'immobilier").includes("Salon de l'immobilier"));
  // la liste de référence n'est pas modifiée au passage
  assert.ok(!S.SOURCES_PROPOSEES.includes("Fluidify"));
});

ok("sources arrêtées reconnues (casse et espaces ignorés)", () => {
  assert.equal(S.estSourceArretee("Fluidify"), true);
  assert.equal(S.estSourceArretee("  FLUIDIFY "), true);
  assert.equal(S.estSourceArretee("LinkedIn"), false);
  assert.equal(S.estSourceArretee(""), false);
});

ok("création : conseiller et source exigés, message qui dit quoi remplir et où", () => {
  assert.deepEqual(S.validerCreation({ responsable: "Conseiller Test", source: "Partenaire" }), { ok: true, erreur: null });
  const sansRien = S.validerCreation({});
  assert.equal(sansRien.ok, false);
  assert.match(sansRien.erreur, /conseiller \/ responsable et la source/);
  assert.match(sansRien.erreur, /bloc « Identité & contact »/);
  const sansSource = S.validerCreation({ responsable: "Conseiller Test", source: "  " });
  assert.equal(sansSource.ok, false);
  assert.match(sansSource.erreur, /indique la source/);
  assert.ok(!/conseiller/.test(sansSource.erreur));
  const sansConseiller = S.validerCreation({ responsable: "", source: "Instagram" });
  assert.match(sansConseiller.erreur, /indique le conseiller \/ responsable \(/);
});

ok("module pur : ni base, ni horloge ; façade .js", () => {
  const src = lire("src/Invest/prospectionSources.mjs");
  assert.ok(!/supabase|new Date\(|Date\.now/.test(src));
  assert.match(lire("src/Invest/prospectionSources.js"), /export \* from "\.\/prospectionSources\.mjs"/);
});

ok("page : la liste de la fiche vient du module, plus de liste locale contenant Fluidify", () => {
  assert.match(jsx, /import \{ sourcesPourFiche \} from "\.\/prospectionSources\.mjs";/);
  // validerCreation est appelé par le module des enregistrements (projet invest-mobile, tâche 5a).
  assert.match(lire("src/Invest/prospectionSaisie.mjs"), /import \{ validerCreation \} from "\.\/prospectionSources\.mjs";/);
  assert.match(jsx, /<Select value=\{form\.source\} onChange=\{\(v\) => setField\("source", v\)\} options=\{sourcesPourFiche\(form\.source\)\} \/>/);
  assert.ok(!/const SOURCES = \[/.test(jsx));
  assert.ok(!/"Fluidify",/.test(jsx));
});

ok("page : contrôle seulement à la création manuelle (pas à la modification, pas à l'import)", () => {
  // Depuis la tâche 5a du projet invest-mobile, l'enregistrement de la fiche est
  // dans prospectionEnregistrements.js (écritures) et prospectionSaisie.mjs
  // (contrôles) : le même contrôle, au même moment (avant la lecture des
  // doublons et avant toute écriture), vérifié à ce nouvel endroit.
  const saisie = lire("src/Invest/prospectionSaisie.mjs");
  const enreg = lire("src/Invest/prospectionEnregistrements.js");
  const debutControle = saisie.indexOf("export function controlerFiche(");
  const controle = saisie.slice(debutControle, saisie.indexOf("\n}\n", debutControle));
  assert.match(controle, /if \(isNew\) \{\s*const c = validerCreation\(payload\);\s*if \(!c\.ok\) return \{ ok: false, erreur: c\.erreur \};/);
  assert.equal((saisie.match(/validerCreation\(/g) || []).length, 1, "un seul appel, dans le contrôle de la fiche");
  assert.equal((jsx.match(/validerCreation/g) || []).length, 0, "la page ne refait pas le contrôle à part");
  assert.equal((enreg.match(/validerCreation/g) || []).length, 0, "ni le module des écritures");
  const debutFiche = enreg.indexOf("export async function enregistrerFicheProspect(");
  const fiche = enreg.slice(debutFiche, enreg.indexOf("\n}\n", debutFiche));
  const iControle = fiche.indexOf("const controle = controlerFiche({ form, payload, isNew, jour: jourDe(ctx) });");
  assert.ok(iControle > 0 && iControle < fiche.indexOf("lireConnusProspection(") && iControle < fiche.indexOf(".insert(payload)"), "contrôle avant les doublons et avant l'écriture");
  assert.match(fiche, /if \(!controle\.ok\) return \{ erreur: controle\.erreur \};/);
  // La page affiche l'erreur renvoyée, comme avant.
  const debut = jsx.indexOf("const saveProspect = async () => {");
  const corps = jsx.slice(debut, jsx.indexOf("const updateProspectStatus", debut));
  assert.match(corps, /const r = await enregistrerFicheProspect\(\{ supabase, profil \}, \{ form, fiche: selected \}, \{/);
  assert.match(corps, /if \(r\.erreur\) \{\s*setError\(r\.erreur\);\s*setSaving\(false\);\s*return;/);
  const imp = jsx.slice(jsx.indexOf("const importParsedProspects"), jsx.indexOf("  // Enregistrement de la fiche (création ou modification)"));
  assert.ok(imp.length > 500 && !/validerCreation|enregistrerFicheProspect|controlerFiche/.test(imp), "l'import en masse n'est pas bloqué");
});

ok("analyse Fluidify existante conservée", () => {
  assert.match(jsx, /function isFluidifySource\(source\)/);
  assert.match(jsx, /FluidifyFocusCard/);
});

ok("entrée dans le journal des mises à jour, en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("Prospection : Fluidify n'est plus proposé comme source");
  assert.ok(i > 0);
  const e = j.slice(i, j.indexOf("\n  },", i));
  assert.ok(!/\.mjs|\.jsx|supabase|policy|responsable:|source:/i.test(e), "langage métier");
});

// ── CRM Clients (tâche 1c) — exemples issus des tests, données fictives ──
const crm = lire("src/Invest/CRM.jsx");

ok("CRM Clients, nouveau client : Fluidify absent des sources proposées ; les autres toujours là", () => {
  const liste = S.sourcesClientPourFiche("");
  assert.ok(!liste.some((s) => /fluidify/i.test(s)));
  assert.deepEqual(liste, ["Réseau personnel", "Cold calling", "Autre"]);
  assert.deepEqual(S.sourcesClientPourFiche(null), liste);
  assert.deepEqual(S.sourcesClientPourFiche("Cold calling"), liste);
});

ok("CRM Clients, client existant Fluidify ou hors liste : la source reste affichée et sélectionnée", () => {
  const liste = S.sourcesClientPourFiche("Fluidify");
  assert.equal(liste[liste.length - 1], "Fluidify");
  assert.equal(liste.filter((s) => s === "Fluidify").length, 1);
  assert.ok(S.sourcesClientPourFiche("Salon de l'immobilier").includes("Salon de l'immobilier"));
  assert.ok(!S.SOURCES_CLIENT_PROPOSEES.includes("Fluidify"), "liste de référence non modifiée");
});

ok("CRM Clients, filtre par source : on retrouve toujours les clients Fluidify et toute source existante", () => {
  const f = S.sourcesClientPourFiltre(["Cold calling", "Fluidify", "", null, "Salon de l'immobilier", "Salon de l'immobilier"]);
  assert.ok(f.includes("Fluidify"));
  assert.ok(f.includes("Salon de l'immobilier"));
  assert.equal(f.filter((s) => s === "Fluidify").length, 1);
  assert.equal(f.filter((s) => s === "Salon de l'immobilier").length, 1);
  assert.ok(!f.includes(""));
  assert.ok(S.sourcesClientPourFiltre().includes("Fluidify"), "Fluidify reste filtrable même sans client chargé");
});

ok("CRM Clients, page : les listes viennent du module, plus de liste locale contenant Fluidify", () => {
  assert.match(crm, /import \{ sourcesClientPourFiche, sourcesClientPourFiltre \} from "\.\/prospectionSources\.mjs";/);
  assert.ok(!/SOURCES_CLIENT\b/.test(crm), "plus de liste SOURCES_CLIENT locale");
  assert.ok(!/"Fluidify"/.test(crm));
  assert.match(crm, /sourcesClientPourFiche\(form\.source\)\.map\(s=><option key=\{s\} value=\{s\}>/, "formulaire contact");
  assert.match(crm, /const clientSourceOptions = sourcesClientPourFiche\(client\.source\);/, "fiche client");
  assert.match(crm, /const sources = sourcesClientPourFiltre\(clients\.map\(c => c\.source\)\);/, "filtre");
});

ok("CRM Clients : entrée dans le journal des mises à jour, en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("CRM Clients : Fluidify n'est plus proposé comme source d'un nouveau client");
  assert.ok(i > 0);
  const e = j.slice(i, j.indexOf("\n  },", i));
  assert.ok(!/\.mjs|\.jsx|supabase|policy|source:/i.test(e), "langage métier");
});

console.log(`\n${n} vérifications OK`);
