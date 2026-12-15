// scripts/verif-invest-prospection-sources.mjs — Prospection : Fluidify plus
// proposé comme source d'un nouveau prospect (mais conservé sur les fiches qui
// l'ont), conseiller et source obligatoires à la création.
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
  assert.match(jsx, /import \{ sourcesPourFiche, validerCreation \} from "\.\/prospectionSources\.mjs";/);
  assert.match(jsx, /<Select value=\{form\.source\} onChange=\{\(v\) => setField\("source", v\)\} options=\{sourcesPourFiche\(form\.source\)\} \/>/);
  assert.ok(!/const SOURCES = \[/.test(jsx));
  assert.ok(!/"Fluidify",/.test(jsx));
});

ok("page : contrôle seulement à la création manuelle (pas à la modification, pas à l'import)", () => {
  const debut = jsx.indexOf("const saveProspect = async () => {");
  const corps = jsx.slice(debut, jsx.indexOf("if (isNew) {\n      // Jamais deux lignes", debut));
  assert.match(corps, /if \(isNew\) \{\s*const c = validerCreation\(payload\);\s*if \(!c\.ok\) \{\s*setError\(c\.erreur\);/);
  assert.equal((jsx.match(/validerCreation\(/g) || []).length, 1, "un seul appel, dans saveProspect");
  const imp = jsx.slice(jsx.indexOf("const importParsedProspects"), jsx.indexOf("const saveProspect"));
  assert.ok(!/validerCreation/.test(imp), "l'import en masse n'est pas bloqué");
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

console.log(`\n${n} vérifications OK`);
