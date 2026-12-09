// Générateur de la reprise « numero_normalise » (tâche 5) — données fictives.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lignesReprise, genererSql, empreinte } from "../docs/projets/rapprochement-factures-reprises/tache5-numero-normalise.mjs";
import { normaliserNumero } from "../src/Renovation/rapprochementFactures.mjs";

const F_AGENCE = "00000000-0000-4000-8000-00000000000a";
const F_SIMPLE = "00000000-0000-4000-8000-00000000000b";
const exportFictif = {
  fournisseurs: [
    { id: F_AGENCE, regles: { prefixes: ["CL-4900-"], retirerAgence: true } },
    { id: F_SIMPLE, regles: {} },
  ],
  commandes: [
    { id: "00000000-0000-4000-8000-000000000001", f: F_AGENCE, n: "611111111-01 / 4900", nn: null },
    { id: "00000000-0000-4000-8000-000000000002", f: F_AGENCE, n: "CL-4900-622222222-01", nn: null },
    { id: "00000000-0000-4000-8000-000000000003", f: F_SIMPLE, n: "000777", nn: null },
    { id: "00000000-0000-4000-8000-000000000004", f: F_SIMPLE, n: "", nn: null },        // pas de n° : rien
    { id: "00000000-0000-4000-8000-000000000005", f: null, n: "123", nn: null },        // sans fournisseur : rien
    { id: "00000000-0000-4000-8000-000000000006", f: F_SIMPLE, n: "0042", nn: "42" },   // déjà juste : rien
    { id: "00000000-0000-4000-8000-000000000007", f: F_SIMPLE, n: "0043", nn: "X" },    // faux : corrigé
  ],
};

test("lignes à reprendre : même fonction que l'appli, rien d'inutile", () => {
  const L = lignesReprise(exportFictif);
  assert.deepEqual(L.map(l => [l.id.slice(-1), l.ancien, l.nouveau]),
    [["1", null, "611111111-01"], ["2", null, "622222222-01"], ["3", null, "777"], ["7", "X", "43"]]);
  for (const l of L) {
    const r = exportFictif.fournisseurs.find(f => f.id === l.fournisseur_id).regles;
    assert.equal(l.nouveau, normaliserNumero(l.doc_numero, r));
  }
});

test("SQL figé : sauvegarde avec policy, garde-fous sur le nombre de lignes et l'empreinte", () => {
  const sql = genererSql(lignesReprise(exportFictif), "20261201");
  assert.match(sql, /create table public\.sauvegarde_20261201_commandes_numero_normalise as/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.sauvegarde_20261201_commandes_numero_normalise\s+as restrictive/);
  assert.match(sql, /enable row level security/);
  assert.equal((sql.match(/if n <> 4 then raise exception/g) || []).length, 2);
  assert.match(sql, /c\.numero_normalise is not distinct from t\.ancien/);
  // La sauvegarde est créée avant l'écriture.
  assert.ok(sql.indexOf("create table public.sauvegarde_") < sql.indexOf("update public.commandes"));
  assert.ok(sql.includes(`'${empreinte(F_AGENCE, "611111111-01 / 4900")}'`));
  assert.ok(!/delete\s|drop\s|truncate/i.test(sql));
});

test("empreinte = même calcul que le SQL (md5 fournisseur|n°, 12 caractères)", () => {
  const attendu = createHash("md5").update(`${F_AGENCE}|611111111-01 / 4900`).digest("hex").slice(0, 12);
  assert.equal(empreinte(F_AGENCE, "611111111-01 / 4900"), attendu);
  assert.equal(empreinte(F_AGENCE, null), createHash("md5").update(`${F_AGENCE}|`).digest("hex").slice(0, 12));
});

test("apostrophes échappées, date contrôlée, aucune ligne = aucune insertion", () => {
  const sql = genererSql([{ id: "00000000-0000-4000-8000-000000000009", fournisseur_id: F_SIMPLE, doc_numero: "A'B", ancien: null, nouveau: "A'B" }], "20261201");
  assert.ok(sql.includes("'A''B'"));
  assert.throws(() => genererSql([], "2026-12-01"));
  const vide = genererSql([], "20261201");
  assert.ok(!vide.includes("insert into _reprise_t5"));
  assert.match(vide, /if n <> 0 then/);
});
