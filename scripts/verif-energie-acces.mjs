#!/usr/bin/env node
// Profero Énergie, tâche 2 — ouvrir l'espace Énergie à l'admin ;
// Pôle Énergie, tâche A.1 — l'ouvrir aussi au conducteur.
//
//   node scripts/verif-energie-acces.mjs
//
// Décision de François du 16/12/2026 : l'administrateur entre dans Profero
// Énergie. Décision du 17/12/2026 : « Les conducteurs aussi ». Commercial,
// comptable, chargé d'affaires et ouvrier voient la carte « Bientôt
// disponible », non cliquable.
//
// Contrôles (node pur, aucun accès réseau ; profils fictifs) :
//   1. règle d'accès (src/espacesPortail.mjs, module pur) : admin et
//      conducteur → « energie » ; tous les autres rôles → rien, même avec
//      « energie » saisi en base ;
//   2. réexport par src/constants.js, couleur orange BRANCH_ACCENTS.energie ;
//   3. portail : carte cliquable seulement si le rôle y donne droit, sinon
//      grisée, « Bientôt disponible », aucun clic ;
//   4. routage : authState « energie » protégé par aAccesProferoEnergie,
//      sinon retour au portail ; le portail n'ouvre qu'un espace autorisé ;
//   5. coquille : même MainApp que Rénovation (pages et droits des pages de
//      Rénovation), logo et couleur d'Énergie, bouton « Portail » ; le bandeau
//      « en construction » de la tâche 2 est retiré (tâche 3 : les chantiers
//      clim sont séparés, contrôlé par scripts/verif-energie-espaces.mjs) ;
//   6. aucun droit de la base ni de access.js touché ; entrée du journal.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (p) => readFileSync(join(RACINE, p), "utf8");
const EP = await import(pathToFileURL(join(RACINE, "src/espacesPortail.mjs")).href);

let n = 0;
function test(nom, f) {
  try { f(); n += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// ─── 1. Règle d'accès (module pur) ──────────────────────────────────────────
test("1. module pur : ni base, ni réseau, ni horloge, aucun import", () => {
  assert.doesNotMatch(lire("src/espacesPortail.mjs"), /supabase|fetch\(|import |Date\.now|new Date|Math\.random/);
});
test("1. BRANCHE_ENERGIE = « energie », ROLES_PROFERO_ENERGIE = [admin, conducteur] avec les décisions datées", () => {
  assert.equal(EP.BRANCHE_ENERGIE, "energie");
  assert.deepEqual([...EP.ROLES_PROFERO_ENERGIE], ["admin", "conducteur"]);
  const src = lire("src/espacesPortail.mjs");
  assert.match(src, /Décision de François du 16\/12\/2026 : seul\s*\n?\/\/\s*l'administrateur/);
  assert.match(src, /Décision de François du 17\/12\/2026 : « Les\s*\n?\/\/\s*conducteurs aussi »/);
  assert.match(src, /"conducteur",\s*\/\/ décision de François du 17\/12\/2026/);
});
for (const role of ["admin", "conducteur"]) {
  test(`1. ${role} → espace Énergie ouvert (profil fictif, non modifié)`, () => {
    const profil = Object.freeze({ role, branches: Object.freeze(["renovation"]) });
    assert.equal(EP.aAccesProferoEnergie(profil), true);
    assert.ok(EP.branchesEffectives(profil).includes("energie"));
    assert.deepEqual([...profil.branches], ["renovation"]);
  });
}
test("1. rôle normalisé (« Admin », « Conducteur »)", () => {
  assert.equal(EP.aAccesProferoEnergie({ role: " Admin " }), true);
  assert.equal(EP.aAccesProferoEnergie({ role: "Conducteur" }), true);
});
for (const role of ["commercial", "comptable", "charge_affaires", "Chargé affaires", "ouvrier", "super_admin", "Super Admin", "agent_edl", "", null, undefined, "inconnu"]) {
  test(`1. rôle ${JSON.stringify(role)} → pas d'espace Énergie`, () => {
    const profil = { role, branches: ["renovation"] };
    assert.equal(EP.aAccesProferoEnergie(profil), false);
    assert.ok(!EP.branchesEffectives(profil).includes("energie"));
  });
}
test("1. « energie » saisi en base pour un rôle non autorisé : ignoré (le rôle décide)", () => {
  for (const role of ["commercial", "comptable", "charge_affaires", "ouvrier"]) {
    for (const branches of [["renovation", "energie"], "{renovation,energie}", '["energie"]', ["energie"]]) {
      assert.ok(!EP.branchesEffectives({ role, branches }).includes("energie"), `${role} / ${JSON.stringify(branches)}`);
    }
  }
  assert.deepEqual(EP.branchesEffectives({ role: "ouvrier", branches: ["energie"] }), ["renovation"], "repli Rénovation");
  assert.deepEqual(EP.branchesEffectives({ role: "commercial", branches: ["renovation", "energie"] }), ["renovation", "plan"]);
});
test("1. conducteur : jamais de doublon, même avec « energie » déjà en base", () => {
  assert.deepEqual(EP.branchesEffectives({ role: "conducteur", branches: ["renovation", "energie"] }), ["renovation", "plan", "energie"]);
  assert.deepEqual(EP.branchesEffectives({ role: "conducteur", branches: null }), ["renovation", "plan", "energie"]);
});
test("1. admin : jamais de doublon, même avec « energie » déjà en base", () => {
  assert.deepEqual(EP.branchesEffectives({ role: "admin", branches: ["renovation", "energie", "invest"] }), ["renovation", "invest", "plan", "energie"]);
  assert.deepEqual(EP.branchesEffectives({ role: "admin", branches: null }), ["renovation", "plan", "energie"]);
});
test("1. bouton « Portail » et page d'arrivée inchangés pour chaque rôle (déjà plusieurs espaces)", () => {
  for (const role of ["admin", "conducteur", "commercial", "comptable", "charge_affaires"]) {
    assert.ok(EP.branchesEffectives({ role, branches: ["renovation"] }).length > 1, role);
  }
});

// ─── 2. Réexport et couleur ─────────────────────────────────────────────────
const CONST = lire("src/constants.js");
test("2. constants.js réexporte la règle sans la recopier", () => {
  assert.match(CONST, /export \{ BRANCHE_ENERGIE, ROLES_PROFERO_ENERGIE, aAccesProferoEnergie \} from "\.\/espacesPortail\.mjs";/);
  assert.doesNotMatch(CONST, /function aAccesProferoEnergie/);
});
test("2. BRANCH_ACCENTS.energie : « Profero Énergie », orange #EA6C14 / #FDBA74", () => {
  const bloc = CONST.slice(CONST.indexOf("  energie: {"), CONST.indexOf("  groupe: {"));
  assert.match(bloc, /name: "Profero Énergie"/);
  assert.match(bloc, /accent:\s+"#EA6C14"/);
  assert.match(bloc, /accentLight:\s+"#FDBA74"/);
  for (const cle of ["accentDark", "bg10", "bg20", "border", "onAccent"]) assert.match(bloc, new RegExp(`${cle}:`), cle);
});

// ─── 3. Portail ─────────────────────────────────────────────────────────────
const APP = lire("src/App.jsx");
const portail = APP.slice(APP.indexOf("function PagePortail("), APP.indexOf("// ─── MAIN APP"));
const carte = portail.slice(portail.indexOf('data-portail-carte="energie"'), portail.indexOf("<SloganGroupe"));
test("3. carte Énergie : droit lu dans branchesEffectives", () => {
  assert.match(portail, /const hasEnergie\s*=\s*branches\.includes\(BRANCHE_ENERGIE\);/);
});
test("3. carte Énergie : grisée sans droit, un seul clic, protégé par le droit", () => {
  assert.match(carte, /className=\{`portal-card portal-card-energie\$\{!hasEnergie\?" disabled":""\}`\}/);
  assert.equal((carte.match(/onClick/g) || []).length, 1);
  assert.match(carte, /onClick=\{\(\)=>hasEnergie&&onSelectBranche\(BRANCHE_ENERGIE\)\}/);
});
test("3. carte Énergie : « Accéder → » orange avec droit, « Bientôt disponible » sans", () => {
  assert.match(carte, /\{hasEnergie\s*\?\s*<div[^>]*color:"#EA6C14"[^>]*>Accéder <span/);
  assert.match(carte, /:\s*<div[\s\S]*Bientôt disponible/);
  assert.ok(carte.indexOf("Accéder") < carte.indexOf("Bientôt disponible"), "« Bientôt disponible » dans la branche « sans droit »");
});
test("3. survol orange .portal-card-energie, sur le modèle de .portal-card-plan", () => {
  assert.match(APP, /\.portal-card-energie:hover:not\(\.disabled\) \{\s*border-color: rgba\(234,108,20,0\.6\) !important;/);
});

// ─── 4. Routage ─────────────────────────────────────────────────────────────
test("4. authState « energie » protégé par aAccesProferoEnergie, sinon portail", () => {
  assert.match(APP, /if \(authState === BRANCHE_ENERGIE\) return aAccesProferoEnergie\(profil\) \? \(\s*<ErrorBoundary titre="Profero Énergie n'a pas pu s'ouvrir">\s*<MainApp user=\{user\} profil=\{profil\} onLogout=\{handleLogout\} onRetourPortail=\{handleRetourPortail\} espace=\{BRANCHE_ENERGIE\}\/>\s*<\/ErrorBoundary>\s*\) : <PagePortail /);
  assert.equal((APP.match(/espace=\{BRANCHE_ENERGIE\}/g) || []).length, 1, "un seul chemin vers l'espace Énergie");
});
test("4. le portail n'ouvre qu'un espace présent dans branchesEffectives", () => {
  assert.match(APP, /const handleSelectBranche = \(b\) => \{ if \(branchesEffectives\(profil\)\.includes\(b\)\) setAuthState\(b\); \};/);
  const branches = (p) => EP.branchesEffectives(p);
  assert.ok(branches({ role: "conducteur", branches: ["renovation"] }).includes("energie"), "un conducteur peut ouvrir l'espace");
  for (const role of ["commercial", "comptable", "charge_affaires"]) {
    assert.ok(!branches({ role, branches: ["renovation", "energie"] }).includes("energie"), `${role} ne peut pas ouvrir l'espace`);
  }
});
test("4. connexion : portail pour le bureau (Énergie au choix pour admin et conducteur), espace ouvrier pour l'ouvrier", () => {
  assert.match(APP, /if \(p\?\.role === "ouvrier"\) return "ouvrier";\s*(\/\/[^\n]*\n\s*)*const branches = branchesEffectives\(p\);\s*return branches\.length === 1 \? branches\[0\] : "portail";/);
  const dest = (p) => (p.role === "ouvrier" ? "ouvrier" : (EP.branchesEffectives(p).length === 1 ? EP.branchesEffectives(p)[0] : "portail"));
  for (const role of ["admin", "conducteur", "commercial", "comptable", "charge_affaires"]) assert.equal(dest({ role, branches: ["renovation"] }), "portail", role);
  assert.equal(dest({ role: "ouvrier", branches: ["renovation", "energie"] }), "ouvrier");
});
test("4. Rénovation inchangée : authState « renovation » sans habillage Énergie", () => {
  assert.match(APP, /if \(authState === "renovation"\) return \(\s*<ErrorBoundary>\s*<MainApp user=\{user\} profil=\{profil\} onLogout=\{handleLogout\} onRetourPortail=\{handleRetourPortail\}\/>/);
  assert.match(APP, /function MainApp\(\{ user, profil, onLogout, onRetourPortail, espace = "renovation" \}\)/);
});

// ─── 5. Coquille ────────────────────────────────────────────────────────────
const main = APP.slice(APP.indexOf("function MainApp("), APP.indexOf("export default function App"));
test("5. pages et droits des pages : ceux de Rénovation (branch reste « renovation »)", () => {
  assert.match(main, /const branch="renovation";/);
  assert.match(main, /loadAccessConfig\("renovation"\)/);
  assert.match(main, /<BulleTodo T=\{T\} profil=\{profil\} branch="renovation"/);
});
test("5. logo et couleur d'Énergie dans le menu, la barre du haut et la barre du bas", () => {
  assert.match(APP, /energie: \{ h: LOGO_ENERGIE_H, alt: "Profero Énergie", texte: "Profero · Énergie" \}/);
  assert.match(main, /<Sidebar[\s\S]{0,200}branch=\{espaceEnergie\?BRANCHE_ENERGIE:"renovation"\}/);
  assert.match(main, /<BottomNav [^>]*branch=\{espaceEnergie\?BRANCHE_ENERGIE:"renovation"\}/);
  assert.match(main, /borderBottom:`2px solid \$\{accEspace\.accent\}`/);
  const nav = lire("src/Renovation/Navigation.jsx");
  assert.match(nav, /energie:\s+\{ h: LOGO_ENERGIE_H, v: LOGO_ENERGIE_V, alt: "Profero Énergie" \}/);
  assert.match(nav, /const logo = LOGOS_MENU\[branch\] \|\| LOGOS_MENU\.renovation;/);
});
test("5. bandeau « Espace Énergie en construction » retiré (tâche 3 : il serait faux)", () => {
  assert.ok(!APP.includes("Espace Énergie en construction"), "plus de bandeau « en construction »");
  assert.match(main, /\{bandeauEspace && \(\s*<div data-energie-bandeau role="status"/, "bandeau de l'espace (tâche 3)");
});
test("5. bouton « Portail » : présent dès plusieurs espaces (cas de l'admin et du conducteur)", () => {
  assert.match(main, /const peutChangerBranche=branchesEffectives\(profil\)\.length>1;/);
  assert.ok(EP.branchesEffectives({ role: "admin", branches: ["renovation"] }).length > 1);
  assert.ok(EP.branchesEffectives({ role: "conducteur", branches: ["renovation"] }).length > 1);
});
test("5. le tri des chantiers clim vit dans son module, pas dans la règle d'accès (tâche 3)", () => {
  assert.doesNotMatch(lire("src/espacesPortail.mjs"), /est_clim/);
  assert.match(main, /chantiersDeLEspace\(chantiers,espace\)/);
});

// ─── 6. Droits de la base et journal ────────────────────────────────────────
test("6. access.js ne connaît pas l'espace Énergie (aucun droit de page modifié)", () => {
  assert.doesNotMatch(lire("src/access.js"), /energie|Énergie/i);
});
test("6. aucune écriture dans utilisateurs (la branche « energie » n'est jamais enregistrée)", () => {
  for (const f of ["src/App.jsx", "src/espacesPortail.mjs"]) assert.doesNotMatch(lire(f), /from\("utilisateurs"\)\s*\.(update|upsert|insert)/, f);
});
test("6. entrée du journal des mises à jour", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /date: "2026-12-16",\s*type: "nouveaute",\s*titre: "Portail : l'administrateur peut ouvrir l'espace Profero Énergie \(espace en construction\)"/);
});
test("6. entrée du journal des mises à jour (tâche A.1 : conducteurs)", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /date: "2026-12-17",\s*type: "nouveaute",\s*titre: "Portail : les conducteurs de travaux peuvent ouvrir l'espace Profero Énergie"/);
});

if (process.exitCode) process.exit(process.exitCode);
console.log(`\n${n} vérifications OK (Profero Énergie, tâche 2, et Pôle Énergie, tâche A.1 — exemple issu des tests, données fictives)`);
