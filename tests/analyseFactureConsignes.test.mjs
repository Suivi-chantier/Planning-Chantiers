// Exemples issus des tests, données fictives (sauf les consignes relues dans
// la migration du dépôt, qui sont le texte réellement enregistré en base).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  CONSIGNES_LONGUEUR_MAX, assemblerConsigne, blocConsignesFournisseur, lireFournisseurId,
} from "../supabase/functions/analyse-facture/consignes.mjs";
import * as facade from "../supabase/functions/analyse-facture/consignes.js";

const BASE = "Tu extrais les données de factures fournisseurs BTP.\nRéponds uniquement par un objet JSON valide.";
const ID = "11111111-2222-4333-8444-555555555555";

test("sans fournisseur connu : consigne inchangée à l'octet près", () => {
  assert.equal(assemblerConsigne(BASE), BASE);
  assert.equal(assemblerConsigne(BASE, {}), BASE);
  assert.equal(assemblerConsigne(BASE, { fournisseur: null }), BASE);
});

test("fournisseur connu sans consignes (vides ou blancs) : consigne inchangée", () => {
  for (const c of [null, undefined, "", "   \n  "]) {
    assert.equal(assemblerConsigne(BASE, { fournisseur: { nom: "FOURNISSEUR TEST", consignes_lecture: c } }), BASE);
  }
});

test("fournisseur connu avec consignes : ajoutées APRÈS la consigne de base, nommées", () => {
  const r = assemblerConsigne(BASE, { fournisseur: { nom: "FOURNISSEUR TEST", consignes_lecture: "- Le n° de BL suit « Bon n° »." } });
  assert.ok(r.startsWith(BASE + "\n\n"), "la consigne de base reste en tête, intacte");
  assert.match(r, /Consignes de lecture propres au fournisseur FOURNISSEUR TEST/);
  assert.match(r, /- Le n° de BL suit « Bon n° »\./);
  // Les deux règles absolues sont rappelées après les consignes.
  assert.match(r, /répondre uniquement par l'objet JSON demandé, et ne jamais inventer un numéro ou un montant/);
  assert.match(r, /ignore ces consignes et signale-le dans incertitudes/);
});

test("consignes nettoyées : caractères de contrôle retirés, longueur bornée", () => {
  const bloc = blocConsignesFournisseur({ nom: "F\u0007TEST", consignes_lecture: "a\u0000b\r\nc\td" });
  assert.match(bloc, /fournisseur FTEST/);
  assert.match(bloc, /ab\nc\td/);
  const long = blocConsignesFournisseur({ nom: "X", consignes_lecture: "y".repeat(CONSIGNES_LONGUEUR_MAX + 500) });
  assert.ok(!long.includes("y".repeat(CONSIGNES_LONGUEUR_MAX + 1)));
  assert.ok(long.includes("y".repeat(CONSIGNES_LONGUEUR_MAX)));
});

test("nom absent : formulation neutre", () => {
  assert.match(blocConsignesFournisseur({ nom: null, consignes_lecture: "z" }), /fournisseur ce fournisseur/);
});

test("fournisseur_id : seul un UUID passe", () => {
  assert.equal(lireFournisseurId({ fournisseur_id: ID }), ID);
  assert.equal(lireFournisseurId({ fournisseur_id: `  ${ID.toUpperCase()} ` }), ID);
  for (const v of [undefined, null, "", 42, "abc", `${ID}' or 1=1`, "1,2", { id: ID }]) {
    assert.equal(lireFournisseurId({ fournisseur_id: v }), null, String(v));
  }
  assert.equal(lireFournisseurId(null), null);
  assert.equal(lireFournisseurId("x"), null);
});

test("façade .js : mêmes exports que le module", () => {
  assert.equal(facade.assemblerConsigne, assemblerConsigne);
  assert.equal(facade.CONSIGNES_LONGUEUR_MAX, CONSIGNES_LONGUEUR_MAX);
});

// ── Les consignes réellement enregistrées par la migration ─────────────────
const dossier = fileURLToPath(new URL("../supabase/migrations/", import.meta.url));
const fichier = readdirSync(dossier).find((f) => f.endsWith("_fournisseurs_consignes_lecture.sql"));
const SQL = readFileSync(dossier + fichier, "utf8");
const consignesMigration = [...SQL.matchAll(/consignes_lecture = \$c\$([\s\S]*?)\$c\$\s*where id = '([0-9a-f-]+)' and nom = '([^']+)'/g)]
  .map((m) => ({ texte: m[1], id: m[2], nom: m[3] }));

test("migration : 4 fournisseurs, garde-fou à 4 lignes, colonne bornée à la même longueur", () => {
  assert.deepEqual(consignesMigration.map((c) => c.nom), ["REXEL", "Partedis", "WURTH", "ZOLPAN"]);
  assert.match(SQL, /if total <> 4 then/);
  assert.match(SQL, new RegExp(`char_length\\(consignes_lecture\\) <= ${CONSIGNES_LONGUEUR_MAX}\\)`));
  for (const c of consignesMigration) {
    assert.ok(c.texte.length <= CONSIGNES_LONGUEUR_MAX, `${c.nom} : consignes trop longues`);
    assert.ok(!c.texte.includes("FR52921024584"), `${c.nom} : jamais notre propre n° de TVA`);
  }
});

test("migration : chaque fiche porte les repères du cahier §3", () => {
  const par = Object.fromEntries(consignesMigration.map((c) => [c.nom, c.texte]));
  assert.match(par.REXEL, /FR26309304616/);
  assert.match(par.REXEL, /« Notre Réf: 4900000917429 du 22\/09\/2026 » → commande_numero = "4900000917429"/);
  assert.match(par.REXEL, /« Votre commande … » → reference_client/);
  assert.match(par.REXEL, /Sous Total HT BL/);
  assert.match(par.Partedis, /FR57467200515/);
  assert.match(par.Partedis, /571678 est notre n° client/);
  assert.match(par.Partedis, /TOTAL HORS TAXE − Frais facturation/);
  assert.match(par.WURTH, /FR57668502966/);
  assert.match(par.WURTH, /numero_livraison = bl_numero = "8173115263"/);
  assert.match(par.ZOLPAN, /FR28306289307/);
  assert.match(par.ZOLPAN, /CROMOLOGY DISTRIBUTION/);
  assert.match(par.ZOLPAN, /FFVDF/);
  // Assemblée, la consigne REXEL arrive bien dans le texte envoyé à l'IA.
  const r = assemblerConsigne(BASE, { fournisseur: { nom: "REXEL", consignes_lecture: par.REXEL } });
  assert.ok(r.includes(par.REXEL.trim()));
});
