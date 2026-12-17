#!/usr/bin/env node
// Profero Énergie, tâche 1 — marquer un chantier « clim ».
//
//   node scripts/verif-energie-chantier-clim.mjs
//
// Contrôles (node pur, aucun accès réseau ; objets de chantier fictifs) :
//   1. migration purement additive : une seule colonne est_clim boolean
//      NOT NULL default false sur public.chantiers, rien d'autre ;
//   2. la colonne est lue (COLONNES_LECTURE_CHANTIERS) et écrite seulement si
//      l'objet porte la clé, toujours en booléen, jamais rangée dans `donnees` ;
//   3. la case « Chantier clim — Profero Énergie » est dans la fiche chantier,
//      avec son aide, et enregistre par le circuit des chantiers ;
//   4. aucun filtrage, aucun droit d'accès : access.js et espacesPortail ne
//      lisent pas est_clim (tâches 2 et 3) ;
//   5. entrée du journal des mises à jour.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  COLONNES_LECTURE_CHANTIERS, COLONNES_CHANTIER, COLONNES_CHANTIER_ENERGIE,
  depuisLigneChantier, versChampsChantier, calculerEcritures,
} from "../src/Renovation/chantiersTables.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (p) => readFileSync(join(RACINE, p), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1").replace(/--.*$/gm, "");

let n = 0;
function test(nom, f) {
  try { f(); n += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// ─── 1. Migration ───────────────────────────────────────────────────────────
const fichiers = readdirSync(join(RACINE, "supabase/migrations")).filter((f) => /^\d{14}_energie_chantier_clim\.sql$/.test(f));
test("1. migration présente, une seule, nommée comme les autres", () => {
  assert.equal(fichiers.length, 1, "un fichier <horodatage>_energie_chantier_clim.sql");
});
const sql = sansCommentaires(lire(`supabase/migrations/${fichiers[0] || "absent"}`)).toLowerCase();
test("1. migration purement additive (une colonne, rien de supprimé ni de réécrit)", () => {
  assert.match(sql, /alter table public\.chantiers add column if not exists est_clim boolean not null default false\s*;/);
  for (const interdit of [/\bdrop\b/, /\bdelete\b/, /\bupdate\b/, /\btruncate\b/, /\brename\b/, /\bpolicy\b/, /security definer/, /\bgrant\b/, /\brevoke\b/, /create (or replace )?function/]) {
    assert.doesNotMatch(sql, interdit, `interdit : ${interdit}`);
  }
  const instructions = sql.split(";").map((s) => s.trim()).filter(Boolean);
  assert.ok(instructions.every((i) => /^alter table public\.chantiers add column|^comment on column public\.chantiers\.est_clim/.test(i)), "seulement l'ajout de colonne et son commentaire");
});

// ─── 2. Lecture / écriture ──────────────────────────────────────────────────
test("2. colonne lue, hors de donnees", () => {
  assert.deepEqual([...COLONNES_CHANTIER_ENERGIE], ["est_clim"]);
  assert.ok(COLONNES_LECTURE_CHANTIERS.split(",").map((s) => s.trim()).includes("est_clim"), "lue par chargerChantiers");
  assert.ok(COLONNES_CHANTIER.includes("est_clim"), "jamais rangée dans donnees");
});
test("2. relecture : la case reflète la base (données fictives)", () => {
  assert.equal(depuisLigneChantier({ id: "c1", nom: "FICTIF", est_clim: true }).est_clim, true);
  assert.equal(depuisLigneChantier({ id: "c1", nom: "FICTIF", est_clim: false }).est_clim, false);
  assert.equal("est_clim" in depuisLigneChantier({ id: "c1", nom: "FICTIF" }), false, "colonne absente : clé absente");
});
test("2. écriture : seulement si l'objet porte la clé, toujours un booléen", () => {
  assert.equal("est_clim" in versChampsChantier({ id: "c1", nom: "FICTIF" }), false, "objet sans la clé : colonne non touchée");
  assert.equal(versChampsChantier({ id: "c1", est_clim: true }).est_clim, true);
  assert.equal(versChampsChantier({ id: "c1", est_clim: "" }).est_clim, false);
  assert.deepEqual(versChampsChantier({ id: "c1", nom: "FICTIF", est_clim: true }).donnees, {});
  const ligne = { id: "c1", nom: "FICTIF", couleur: "#888888", statut: null, operation_id: "op1", ordre: 0, donnees: {}, est_clim: false };
  const connues = new Map([["c1", ligne]]);
  const lu = depuisLigneChantier(ligne);
  assert.deepEqual(calculerEcritures(connues, [lu]), { inserts: [], updates: [] }, "relu tel quel : rien à écrire");
  assert.deepEqual(calculerEcritures(connues, [{ ...lu, est_clim: true }]).updates, [{ id: "c1", patch: { est_clim: true } }], "cocher : une seule colonne écrite");
  const connuesCoche = new Map([["c1", { ...ligne, est_clim: true }]]);
  assert.deepEqual(calculerEcritures(connuesCoche, [{ ...lu, est_clim: false }]).updates, [{ id: "c1", patch: { est_clim: false } }], "décocher");
  const sansColonne = new Map([["c1", { ...ligne, est_clim: undefined }]]);
  assert.deepEqual(calculerEcritures(sansColonne, [{ id: "c1", nom: "FICTIF", couleur: "#888888", operation_id: "op1" }]), { inserts: [], updates: [] }, "objet sans la clé : rien écrit");
});

// ─── 3. Case de la fiche chantier ───────────────────────────────────────────
test("3. case « Chantier clim — Profero Énergie » avec son aide", () => {
  const bloc = lire("src/Renovation/BlocClimChantier.jsx");
  assert.ok(bloc.includes("Chantier clim — Profero Énergie"));
  assert.ok(bloc.includes("Le chantier sera suivi dans l'espace Profero Énergie (pose et mise en service de clim)."));
  assert.match(bloc, /type="checkbox"/);
  assert.match(bloc, /onEnregistrer\(\{ est_clim: valeur \}\)/, "enregistre la colonne");
  assert.match(bloc, /chantier\?\.est_clim === true/, "relit la colonne");
  assert.doesNotMatch(sansCommentaires(bloc), /supabase/, "aucun accès base direct : circuit des chantiers");
});
test("3. case branchée dans la fiche chantier, par le circuit des chantiers", () => {
  const page = lire("src/Renovation/PageChantiers.jsx");
  assert.match(page, /import BlocClimChantier(, \{ FicheHorsEspace \})? from "\.\/BlocClimChantier\.jsx";/);
  assert.match(page, /<BlocClimChantier [^>]*chantier=\{selectedChantier\}[\s\S]{0,300}?enregistrerExecutionChantier\(selectedChantier\.id, champs\)/);
});

// ─── 4. Ni filtrage ni droit d'accès dans cette tâche ──────────────────────
test("4. aucun droit d'accès ni filtrage ne lit est_clim (tâches 2 et 3)", () => {
  assert.doesNotMatch(lire("src/access.js"), /est_clim/);
  assert.doesNotMatch(lire("src/espacesPortail.mjs"), /est_clim/);
  assert.doesNotMatch(lire("src/Renovation/chantiersDonnees.js"), /est_clim/, "chargerChantiers ne filtre pas");
});

// ─── 5. Journal ─────────────────────────────────────────────────────────────
test("5. entrée du journal des mises à jour", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /Chantier clim — Profero Énergie/);
});

if (process.exitCode) process.exit(process.exitCode);
console.log(`\n${n} vérifications OK (Profero Énergie, tâche 1 — exemple issu des tests, données fictives)`);
