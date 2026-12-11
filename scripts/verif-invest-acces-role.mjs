#!/usr/bin/env node
// Vérifie le refus par défaut des pages Invest pour un rôle absent ou inconnu.
// Données : exemple issu des tests, données fictives (aucun profil réel).
//   node scripts/verif-invest-acces-role.mjs
import assert from "node:assert/strict";
import { pagesInvestAutorisees } from "../src/Invest/accesRole.mjs";

let ok = 0;
const test = (nom, f) => { f(); ok++; console.log(`  ok  ${nom}`); };

const TOUTES = ["dashboard", "prospection", "crm", "sourcing", "biens", "opportunites", "simulateur", "etat_des_lieux", "urbanisme", "finance", "suivi_financier", "admin"];
// Matrice de test, données fictives (src/access.js importe Supabase, non chargeable ici).
const ADMIN = [...TOUTES], DIRECTION = TOUTES.filter((p) => p !== "admin"), COMMERCIAL = ["dashboard", "prospection", "crm", "biens", "opportunites"];
const ROLE_PAGES_DEFAULT_INVEST = {
  admin: ADMIN, Admin: ADMIN, "Super Admin": ADMIN,
  direction: DIRECTION, Direction: DIRECTION,
  commercial: COMMERCIAL, Commercial: COMMERCIAL,
  conseiller: COMMERCIAL, Conseiller: COMMERCIAL,
};
const pages = (role, rolePages = ROLE_PAGES_DEFAULT_INVEST) => pagesInvestAutorisees({ rolePages, defauts: ROLE_PAGES_DEFAULT_INVEST, toutesLesPages: TOUTES, role });

test("rôle absent, vide ou espaces : aucune page (plus de navigation administrateur par défaut)", () => {
  for (const r of [undefined, null, "", "   "]) assert.deepEqual(pages(r), [], JSON.stringify(r));
});
test("rôle inconnu ou mal orthographié : aucune page", () => {
  for (const r of ["stagiaire", "admn", "Directeur", "root", "agent_edl_inconnu"]) assert.deepEqual(pages(r), [], r);
});
test("admin et ses alias : toutes les pages de référence", () => {
  for (const r of ["admin", "Admin", "Super Admin", "super_admin", "administrateur"]) {
    const p = pages(r);
    for (const page of TOUTES) assert.ok(p.includes(page), `${r} → ${page}`);
  }
});
test("admin : une page absente de la config enregistrée est ajoutée (auto-grant), dans l'ordre de référence", () => {
  const p = pages("admin", { admin: ["dashboard", "crm"] });
  assert.deepEqual(p, TOUTES);
});
test("direction, commercial, conseiller et leurs variantes : pages par défaut, jamais « admin »", () => {
  for (const r of ["direction", "Direction", "commercial", "Commercial", "conseiller", "Conseiller"]) {
    const p = pages(r);
    assert.ok(p.length > 0, r);
    assert.ok(!p.includes("admin"), r);
  }
  assert.ok(pages("direction").includes("finance"));
  assert.ok(!pages("commercial").includes("finance"));
});
test("la configuration enregistrée en base prime sur la matrice par défaut", () => {
  assert.deepEqual(pages("conseiller", { conseiller: ["dashboard"] }), ["dashboard"]);
  assert.deepEqual(pages("conseiller", { conseiller: [] }), []);
});
test("rôle personnalisé créé en base : seulement les pages qui lui sont données", () => {
  assert.deepEqual(pages("agent_edl", { agent_edl: ["etat_des_lieux"] }), ["etat_des_lieux"]);
  assert.deepEqual(pages("agent_edl", {}), []);
});

console.log(`\n${ok} vérifications passées.`);
