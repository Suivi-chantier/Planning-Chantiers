#!/usr/bin/env node
// Vérifie les « réponses de référence » de Profero Plan (projet Division de bâtiments, tâche 1).
//
// Ces fichiers sont produits une fois par tests/division/generer_references.py (moteur Python
// d'origine) ; les tâches suivantes compareront les modules JavaScript réécrits à ces réponses.
// Ce script contrôle seulement qu'elles sont complètes et intactes :
//   1. chaque DXF de tests/division/fixtures a sa réponse references/<nom>.json, et inversement ;
//   2. chaque JSON se lit et a la structure attendue ;
//   3. le contenu de chaque DXF correspond à l'empreinte sha256 enregistrée dans son JSON
//      (un DXF modifié sans régénérer les références est refusé) ;
//   4. les fichiers communs (référentiels, cas des tests) sont tous présents et cohérents ;
//   5. aucun nombre n'a plus de 9 décimales (règle d'arrondi du générateur).
//
// Aucun réseau, aucune base, aucune dépendance.
//   node scripts/verif-division-references.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const racine = fileURLToPath(new URL("../tests/division/", import.meta.url));
const FX = `${racine}fixtures/`;
const REF = `${racine}references/`;
const COM = `${REF}communs/`;
const FORMAT = "division-references/1";
const COMMUNS = [
  "catalogue-contraintes", "environnement", "gammes", "generateur-3a", "geometrie-import",
  "redecoupage-3b", "regles-pro-cas", "regles-pro-referentiel", "releve-technique-catalogue", "usages",
];
const AVEC_CAS = ["generateur-3a", "redecoupage-3b", "regles-pro-cas", "usages"];

const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const lister = (dir, ext) => readdirSync(dir).filter((f) => f.endsWith(ext)).sort();
const base = (f) => f.replace(/\.[^.]+$/, "");
const lireJson = (chemin) => {
  const texte = readFileSync(chemin, "utf8");
  let obj;
  try {
    obj = JSON.parse(texte);
  } catch (e) {
    throw new Error(`${chemin} : JSON illisible (${e.message})`);
  }
  return { texte, obj };
};
const estObjet = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const CHAMPS_PARTAGES = new Set(["plan", "etat", "evaluation_3b"]);
function* clesCitees(x) {
  if (Array.isArray(x)) for (const v of x) yield* clesCitees(v);
  else if (estObjet(x)) {
    for (const [k, v] of Object.entries(x)) {
      if (CHAMPS_PARTAGES.has(k) && typeof v === "string") {
        assert.match(v, /^[0-9a-f]{12}$/, `clé d'entrée partagée invalide : ${v}`);
        yield v;
      } else yield* clesCitees(v);
    }
  }
}

const dxfs = existsSync(FX) ? lister(FX, ".dxf") : [];
const jsons = existsSync(REF) ? lister(REF, ".json") : [];

function verifEntete(obj, nom) {
  assert.equal(obj.format, FORMAT, `${nom} : format`);
  assert.ok(typeof obj.nature === "string" && obj.nature.includes("données fictives"),
    `${nom} : la mention « données fictives » manque`);
  assert.ok(estObjet(obj.profero_plan), `${nom} : profero_plan manquant`);
  assert.match(String(obj.profero_plan.commit), /^[0-9a-f]{40}$/, `${nom} : commit Profero Plan`);
  assert.ok(estObjet(obj.profero_plan.versions_moteur), `${nom} : versions du moteur`);
}

function verifDecimales(texte, nom) {
  const trop = texte.match(/-?\d+\.\d{10,}(?:[eE][-+]?\d+)?/);
  assert.equal(trop, null, `${nom} : nombre non arrondi à 9 décimales (${trop?.[0]})`);
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. Correspondance DXF ↔ JSON
// ═══════════════════════════════════════════════════════════════════════════

test("1. les dossiers existent et contiennent des fichiers", () => {
  assert.ok(dxfs.length > 0, "aucun DXF dans tests/division/fixtures");
  assert.ok(jsons.length > 0, "aucun JSON dans tests/division/references");
});

test("1. chaque DXF a sa réponse de référence", () => {
  const manquants = dxfs.filter((f) => !jsons.includes(`${base(f)}.json`));
  assert.deepEqual(manquants, [], `DXF sans JSON : ${manquants.join(", ")}`);
});

test("1. chaque réponse de référence a son DXF", () => {
  const orphelins = jsons.filter((f) => !dxfs.includes(`${base(f)}.dxf`));
  assert.deepEqual(orphelins, [], `JSON sans DXF : ${orphelins.join(", ")}`);
});

// ═══════════════════════════════════════════════════════════════════════════
// 2–3. Structure et empreinte de chaque réponse par DXF
// ═══════════════════════════════════════════════════════════════════════════

for (const f of dxfs) {
  const nomJson = `${base(f)}.json`;
  test(`2-3. ${nomJson} : structure et empreinte du DXF`, () => {
    if (!jsons.includes(nomJson)) throw new Error(`${nomJson} absent`);
    const { texte, obj } = lireJson(`${REF}${nomJson}`);
    verifEntete(obj, nomJson);
    const data = readFileSync(`${FX}${f}`);
    assert.equal(obj.source?.fichier, f, `${nomJson} : source.fichier`);
    assert.equal(obj.source?.octets, data.length, `${nomJson} : taille du DXF différente de celle enregistrée`);
    assert.equal(obj.source?.sha256, sha256(data),
      `${nomJson} : le DXF ne correspond plus à l'empreinte enregistrée (régénérer les références)`);
    assert.ok(estObjet(obj.import), `${nomJson} : import manquant`);
    if (!obj.import.erreur) {
      assert.ok(Array.isArray(obj.import.elements) && obj.import.elements.length > 0, `${nomJson} : éléments importés`);
      for (const [i, el] of obj.import.elements.entries()) {
        assert.equal(el.id, `obj-${String(i + 1).padStart(4, "0")}`, `${nomJson} : identifiant de l'élément ${i + 1}`);
        assert.ok(typeof el.kind === "string" && estObjet(el.geometry), `${nomJson} : élément ${el.id}`);
      }
      for (const k of ["unites_origine", "facteur_vers_m", "calques", "rapport", "transformation"]) {
        assert.ok(k in obj.import, `${nomJson} : import.${k} manquant`);
      }
      assert.ok(Array.isArray(obj.plans_detectes), `${nomJson} : plans_detectes`);
      const pc = obj.plan_complet;
      assert.ok(estObjet(pc), `${nomJson} : plan_complet manquant`);
      for (const k of ["geometrie", "validation_geometrie", "revue", "parametrique", "generateur_3a_par_defaut"]) {
        assert.ok(k in pc, `${nomJson} : plan_complet.${k} manquant`);
      }
      assert.ok(["COMPLETED", "NO_SOLUTION", "REFUSED"].includes(pc.generateur_3a_par_defaut.resultat?.status),
        `${nomJson} : statut du générateur 3A`);
      if (obj.plans_detectes.length > 1) {
        assert.deepEqual(Object.keys(obj.import_par_plan ?? {}).sort(), [...obj.plans_detectes].sort(),
          `${nomJson} : un import par plan détecté`);
      }
      if (obj.parcours_application) {
        const p = obj.parcours_application;
        assert.ok(Array.isArray(p.operations) && Array.isArray(p.generateur_3a) && p.generateur_3a.length > 0,
          `${nomJson} : parcours_application incomplet`);
        assert.ok(Array.isArray(p.redecoupage_3b), `${nomJson} : redecoupage_3b`);
      }
    }
    verifDecimales(texte, nomJson);
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. Fichiers communs
// ═══════════════════════════════════════════════════════════════════════════

const presents = existsSync(COM) ? lister(COM, ".json").map(base) : [];

test("4. tous les fichiers communs sont présents, aucun en trop", () => {
  assert.deepEqual(presents, [...COMMUNS].sort());
});

for (const nom of COMMUNS) {
  test(`4. communs/${nom}.json : lisible et complet`, () => {
    const { texte, obj } = lireJson(`${COM}${nom}.json`);
    verifEntete(obj, nom);
    verifDecimales(texte, nom);
    if (AVEC_CAS.includes(nom)) {
      assert.ok(Array.isArray(obj.cas) && obj.cas.length > 0, `${nom} : aucun cas`);
      assert.ok(estObjet(obj.entrees_partagees), `${nom} : entrees_partagees`);
      const noms = new Set();
      for (const c of obj.cas) {
        assert.ok(typeof c.nom === "string" && c.nom, `${nom} : cas sans nom`);
        assert.ok(!noms.has(c.nom), `${nom} : cas en double « ${c.nom} »`);
        noms.add(c.nom);
        // les entrées volumineuses (plan, état, évaluation 3B) sont stockées une fois et citées par clé
        for (const k of clesCitees(c)) {
          assert.ok(k in obj.entrees_partagees, `${nom} / ${c.nom} : entrée partagée ${k} introuvable`);
        }
      }
    }
    if (nom === "environnement") {
      assert.ok(Array.isArray(obj.fixtures), "environnement : liste des fixtures");
      assert.deepEqual(obj.fixtures.map((x) => x.fichier), dxfs, "environnement : fixtures différentes des DXF copiés");
      for (const x of obj.fixtures) {
        assert.equal(x.sha256, sha256(readFileSync(`${FX}${x.fichier}`)), `environnement : empreinte de ${x.fichier}`);
      }
      assert.equal(obj.decimales, 9);
    }
    if (nom === "regles-pro-referentiel") {
      assert.deepEqual(obj.regles_par_defaut.map((r) => r.id),
        Array.from({ length: 10 }, (_, i) => `PRO-${String(i + 1).padStart(3, "0")}`));
    }
    if (nom === "gammes") {
      assert.deepEqual(["AMBITIEUSE", "ECONOMIQUE", "EQUILIBREE"],
        Object.keys(obj.par_defaut).filter((k) => k === k.toUpperCase() && k.length > 5).sort());
    }
    if (nom === "catalogue-contraintes") {
      assert.ok(obj.catalogue.types.length > 0 && obj.catalogue.categories.length === 5);
    }
  });
}

// ═══════════════════════════════════════════════════════════════════════════

let echecs = 0;
for (const [nom, fn] of cas) {
  try {
    fn();
    console.log(`  ok  ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`  ÉCHEC  ${nom}\n        ${e.message.split("\n")[0]}`);
  }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles réussis`);
process.exit(echecs ? 1 : 0);
