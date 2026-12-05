#!/usr/bin/env node
// Vérifie la nouvelle présentation de « Justificatifs entreprise »
// (PageJustificatifsEntreprise.jsx), demande de François du 05/12/2026 :
//  - module pur accueilJustificatifs.mjs : cases du bandeau = mêmes comptes et
//    mêmes mots qu'avant (comptesParEtat) ; « … » en chargement, « — » si la
//    liste est illisible, jamais 0 ;
//  - écran : bandeau MobileHero, une seule entrée « Ajouter un justificatif » ;
//  - RIEN NE CHANGE fonctionnellement : mêmes filtres, ajout, ouverture,
//    retrait par archivage, aptitudes médicales réservées aux administrateurs.
// Module pur et fichiers source (données fictives) : aucun réseau, aucune base.
//   node scripts/verif-justificatifs-accueil.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

const A = await import("../src/Renovation/accueilJustificatifs.mjs");
const { comptesParEtat } = await import("../src/Renovation/securiteEntreprise.mjs");
const T = A.TONS_JUSTIFICATIFS;

// Ancienne ligne de comptes (avant le 05/12/2026), recopiée : nombre + mots.
function ancienneLigne(c) {
  const out = [
    [c.expire, `expiré${c.expire > 1 ? "s" : ""}`],
    [c.expire_bientot, `expire${c.expire_bientot > 1 ? "nt" : ""} sous 30 jours`],
    [c.valide, `valide${c.valide > 1 ? "s" : ""}`],
    [c.sans_expiration, "sans date d'expiration"],
  ];
  if (c.inconnu > 0) out.push([c.inconnu, `statut${c.inconnu > 1 ? "s" : ""} illisible${c.inconnu > 1 ? "s" : ""}`]);
  return out.map(([n, m]) => [String(n), m]);
}

// Exemples issus des tests, données fictives.
const lignes = (etats) => etats.map((etat, i) => ({ etat, justificatif: { id: i } }));
const JEUX = [
  lignes(["valide", "valide", "expire", "expire_bientot", "sans_expiration"]),
  lignes(["expire", "expire", "expire_bientot", "expire_bientot", "inconnu"]),
  lignes(["valide"]),
  lignes(["inconnu", "inconnu", "sans_expiration", "sans_expiration"]),
  [],
];

test("1. Cases du bandeau = ancienne ligne de comptes (mêmes nombres, mêmes mots)", () => {
  for (const l of JEUX) {
    const comptes = comptesParEtat(l);
    const t = A.tuilesJustificatifsEntreprise({ charge: true, erreur: null, comptes });
    assert.deepEqual(t.map((x) => [x.valeur, x.sous]), ancienneLigne(comptes));
  }
});

test("2. Chargement « … », liste illisible « — », jamais 0", () => {
  for (const t of A.tuilesJustificatifsEntreprise({ charge: false, comptes: comptesParEtat(null) })) assert.equal(t.valeur, "…", t.cle);
  for (const t of A.tuilesJustificatifsEntreprise({ charge: true, erreur: "lecture refusée", comptes: comptesParEtat(null) })) {
    assert.equal(t.valeur, "—", t.cle);
    assert.equal(t.ton, T.NEUTRE, t.cle);
  }
});

test("3. Tons : expirés en rouge, bientôt expirés en orange", () => {
  const t = Object.fromEntries(A.tuilesJustificatifsEntreprise({ charge: true, comptes: comptesParEtat(JEUX[1]) }).map((x) => [x.cle, x.ton]));
  assert.equal(t.expire, T.ALERTE); assert.equal(t.expire_bientot, T.ATTENTION); assert.equal(t.inconnu, T.ALERTE);
  const t2 = Object.fromEntries(A.tuilesJustificatifsEntreprise({ charge: true, comptes: comptesParEtat(JEUX[2]) }).map((x) => [x.cle, x.ton]));
  assert.equal(t2.expire, T.NEUTRE); assert.equal(t2.valide, T.OK);
});

test("4. Module pur : aucun accès Supabase, aucune horloge ; façade .js", () => {
  const src = sansCommentaires(lire("src/Renovation/accueilJustificatifs.mjs"));
  assert.ok(!/supabase|new Date|Date\.now|fetch\(/.test(src));
  assert.match(lire("src/Renovation/accueilJustificatifs.js"), /export \* from "\.\/accueilJustificatifs\.mjs";/);
});

const P = sansCommentaires(lire("src/Renovation/PageJustificatifsEntreprise.jsx"));
test("5. Écran : bandeau, comptes dans le bandeau, un seul bouton d'ajout", () => {
  assert.match(P, /<MobileHero /);
  assert.match(P, /title="Justificatifs entreprise"/);
  assert.match(P, /tuilesJustificatifsEntreprise\(\{ charge: donnees\.charge, erreur: donnees\.erreur, comptes \}\)/);
  assert.equal((P.match(/onClick=\{ouvrirAjout\}/g) || []).length, 1, "une seule entrée d'ajout");
});

test("6. Rien ne change : filtres, ajout, ouverture, retrait par archivage", () => {
  assert.match(P, /filtrerLignes\(lignes, filtres\)/);
  assert.match(P, /onClick=\{envoyer\}/);
  assert.match(P, /onClick=\{\(\) => ouvrir\(j\)\}/);
  assert.match(P, /onClick=\{\(\) => archiver\(j\)\}/);
  assert.match(P, /const estAdmin = profil\?\.role === "admin"/);
  assert.ok(!/\.delete\(|\.remove\(/.test(P), "retrait = archivage");
});

let echecs = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`ok   ${nom}`); } catch (e) { echecs++; console.error(`ÉCHEC ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} cas réussis`);
if (echecs) process.exit(1);
