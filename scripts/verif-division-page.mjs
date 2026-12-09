#!/usr/bin/env node
// Vérifie la page « Plan v2 » (projet division de bâtiments, tâche 4).
//
// Contrôles (lecture des fichiers + import des modules purs, aucun réseau,
// aucune base) :
//   1. src/access.js : page plan_v2 « Plan v2 » déclarée ; dans la matrice par
//      défaut, admin ET conducteur l'ont, aucun autre rôle (décision de
//      François du 09/12/2026) ;
//   2. navigation : présente dans les deux menus et dans ROLE_PAGES de
//      Navigation.jsx (admin + conducteur seulement) ;
//   3. routage : App.jsx charge src/Division/ecrans/PagePlanV2 et le protège
//      par canAccess(role,"plan_v2") avec repli « Accès refusé » ;
//   4. écritures : les écrans ne parlent jamais directement à la base (ni
//      .from, ni .rpc, ni storage) et n'importent que la couche de données
//      division ; cette couche n'adresse que des tables division_* — aucune
//      écriture dans chantiers, plans… ;
//   5. taille : chaque fichier d'écran < 600 lignes ;
//   6. saisie des niveaux (module pur saisieNiveau.mjs) : vide = inconnu
//      (null, jamais 0), virgule acceptée, HSP > 0, épaisseur >= 0 ; aucun
//      « || 0 » / « ?? 0 » sur une hauteur dans les écrans ;
//   7. étapes suivantes affichées « à venir » (contraintes livrées en tâche 10, découpes en tâches 13 et 15 : plus aucune), sans
//      bouton ; l'import DXF n'y est plus (disponible depuis la tâche 6) ;
//   8. entrée « Nouvelle page Plan v2 » dans le journal des MAJ.
// Données : fictives (valeurs de saisie écrites ici).
//
//   node scripts/verif-division-page.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");

let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; console.log("ok -", msg); };

// Extrait un littéral (objet ou tableau) qui suit `marqueur` et l'évalue
// (les matrices d'accès ne contiennent que des chaînes et des commentaires).
function litteral(texte, marqueur) {
  const i = texte.indexOf(marqueur);
  assert.ok(i >= 0, `marqueur introuvable : ${marqueur}`);
  let j = i + marqueur.length;
  while (texte[j] !== "{" && texte[j] !== "[") j++;
  const ouvrant = texte[j], fermant = ouvrant === "{" ? "}" : "]";
  let prof = 0, k = j, chaine = null;
  for (; k < texte.length; k++) {
    const c = texte[k];
    if (chaine) { if (c === "\\") k++; else if (c === chaine) chaine = null; continue; }
    if (c === '"' || c === "'" || c === "`") { chaine = c; continue; }
    if (c === "/" && texte[k + 1] === "/") { k = texte.indexOf("\n", k); continue; }
    if (c === ouvrant) prof++;
    else if (c === fermant && --prof === 0) break;
  }
  return texte.slice(j, k + 1);
}
const evaluer = (src, contexte = {}) => new Function(...Object.keys(contexte), `return (${src});`)(...Object.values(contexte));

// ── 1. access.js ─────────────────────────────────────────────────────────────
const ACCESS = lire("src/access.js");
const pages = evaluer(litteral(ACCESS, "export const PAGES_RENOVATION ="));
const pagePlan = pages.find((p) => p.id === "plan_v2");
ok(pagePlan && pagePlan.label === "Plan v2", "access.js : page plan_v2 déclarée avec le libellé « Plan v2 »");
ok(pages.filter((p) => p.id === "plan_v2").length === 1, "access.js : plan_v2 déclarée une seule fois");
const matrice = evaluer(litteral(ACCESS, "export const ROLE_PAGES_DEFAULT_RENOVATION ="));
ok(matrice.admin.includes("plan_v2"), "access.js : admin a plan_v2 par défaut (reçue par l'auto-grant de loadAccessConfig)");
ok(matrice.conducteur.includes("plan_v2"), "access.js : conducteur a plan_v2 par défaut");
const autres = Object.keys(matrice).filter((r) => r !== "admin" && r !== "conducteur" && matrice[r].includes("plan_v2"));
ok(autres.length === 0, `access.js : aucun autre rôle n'a plan_v2 par défaut (${Object.keys(matrice).join(", ")})`);
ok(/Auto-grant admin/.test(ACCESS) && /adminDefault\.filter\(\(p\) => !adminSaved\.includes\(p\)\)/.test(ACCESS),
  "access.js : l'ajout automatique des nouvelles pages à admin est toujours en place");

// ── 2. Navigation ────────────────────────────────────────────────────────────
const NAV = lire("src/Renovation/Navigation.jsx");
const libelles = (marqueur) => {
  const bloc = litteral(NAV, marqueur);
  return [...bloc.matchAll(/id:"([^"]+)"/g)].map((m) => m[1]);
};
ok(libelles("const ALL_NAV_ITEMS =").includes("plan_v2"), "Navigation.jsx : plan_v2 dans le menu mobile (ALL_NAV_ITEMS)");
ok(libelles("const allNav =").includes("plan_v2"), "Navigation.jsx : plan_v2 dans le menu latéral (allNav)");
ok(/id:"plan_v2",\s*icon:\w+,\s*label:"Plan v2"/.test(NAV), "Navigation.jsx : libellé « Plan v2 » dans le menu");
const rolesNav = evaluer(litteral(NAV, "const ROLE_PAGES ="));
ok(rolesNav.admin.includes("plan_v2") && rolesNav.conducteur.includes("plan_v2"), "Navigation.jsx : repli ROLE_PAGES admin + conducteur");
ok(Object.keys(rolesNav).filter((r) => r !== "admin" && r !== "conducteur" && rolesNav[r].includes("plan_v2")).length === 0,
  "Navigation.jsx : repli ROLE_PAGES, aucun autre rôle");

// ── 3. Routage ───────────────────────────────────────────────────────────────
const APP = lire("src/App.jsx");
ok(/const PagePlanV2\s*=\s*lazy\(\(\) => import\("\.\/Division\/ecrans\/PagePlanV2"\)\)/.test(APP), "App.jsx : PagePlanV2 chargée à la demande");
ok(/p==="plan_v2"\s*&&\s*\(canAccess\(role,"plan_v2"\)\s*\?\s*<PagePlanV2 [^>]*\/>\s*:\s*<AccesRefuse T=\{T\} page="plan_v2"\/>\)/.test(APP),
  "App.jsx : route plan_v2 protégée par canAccess, repli « Accès refusé »");

// ── 4. Écritures : division_* seulement ──────────────────────────────────────
const DOSSIER_ECRANS = "src/Division/ecrans";
const ecrans = readdirSync(join(racine, DOSSIER_ECRANS)).filter((f) => /\.(jsx?|mjs)$/.test(f));
ok(ecrans.includes("PagePlanV2.jsx"), "écran PagePlanV2.jsx présent");
for (const f of ecrans) {
  const src = lire(`${DOSSIER_ECRANS}/${f}`);
  ok(!/\.from\(|\.rpc\(|\.storage\b|\.insert\(|\.update\(|\.upsert\(|\.delete\(/.test(src),
    `${f} : aucun accès direct à la base (tout passe par src/Division/donnees/)`);
  const imports = [...src.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
  const interdits = imports.filter((m) => /donnees|Donnees/.test(m) && !/^\.\.\/donnees\//.test(m));
  ok(interdits.length === 0, `${f} : n'importe que la couche de données division (${imports.filter((m) => /donnees/.test(m)).join(", ") || "aucune"})`);
}
// Modules de données réellement utilisés par les écrans : toutes leurs tables sont division_*.
const modulesDonnees = new Set();
for (const f of ecrans) for (const m of lire(`${DOSSIER_ECRANS}/${f}`).matchAll(/from\s+"\.\.\/donnees\/([^"]+)"/g)) modulesDonnees.add(m[1]);
ok(modulesDonnees.size > 0, `écrans branchés sur : ${[...modulesDonnees].join(", ")}`);
for (const m of modulesDonnees) {
  const src = lire(`src/Division/donnees/${m}`);
  const tables = [...src.matchAll(/\.from\("([^"]+)"\)/g)].map((x) => x[1]);
  const dynamiques = [...src.matchAll(/\.from\(([^")][^)]*)\)/g)].map((x) => x[1]);
  ok(tables.length > 0 && tables.every((t) => t.startsWith("division_")), `${m} : tables adressées toutes division_* (${[...new Set(tables)].join(", ")})`);
  ok(dynamiques.length === 0, `${m} : aucune table choisie dynamiquement`);
  ok(!/\.rpc\(|\.storage\b/.test(src), `${m} : aucune fonction en base ni stockage`);
}
// Les fonctions effectivement appelées par les écrans (simulation d'un client
// Supabase fictif) n'écrivent que dans division_*.
const appels = [];
const faux = {
  from(table) {
    const q = new Proxy({}, {
      get(_, op) {
        if (op === "then") return (res) => res({ data: op === "then" ? { id: "fictif" } : null, error: null });
        return (...args) => { appels.push({ table, op }); return q; };
      },
    });
    return q;
  },
};
const etudes = await import(pathToFileURL(join(racine, "src/Division/donnees/etudesDonnees.js")).href);
await etudes.listerEtudesChantier(faux, "ch-fictif");
await etudes.creerEtude(faux, { chantierId: "ch-fictif", nom: "Étude fictive" });
await etudes.archiverEtude(faux, "et-fictive", true);
await etudes.listerBatiments(faux, "et-fictive");
await etudes.creerBatiment(faux, { etudeId: "et-fictive", libelle: "Bâtiment A" });
await etudes.listerNiveaux(faux, "et-fictive");
await etudes.creerNiveau(faux, { etudeId: "et-fictive", batimentId: "b", libelle: "RDC" });
await etudes.modifierNiveau(faux, "n", { libelle: "R+1", hspM: null });
const ecritures = appels.filter((a) => ["insert", "update", "upsert", "delete"].includes(a.op));
ok(ecritures.length === 5 && ecritures.every((a) => a.table.startsWith("division_")),
  `appels simulés : ${ecritures.length} écritures, toutes dans division_* (${[...new Set(ecritures.map((a) => a.table))].join(", ")})`);
ok(!appels.some((a) => /^(chantiers|plans|planning_config)$/.test(a.table)), "appels simulés : chantiers, plans et planning_config jamais touchés");

// ── 5. Taille des écrans ─────────────────────────────────────────────────────
for (const f of ecrans) {
  const n = lire(`${DOSSIER_ECRANS}/${f}`).split("\n").length;
  ok(n < 600, `${f} : ${n} lignes (< 600)`);
}

// ── 6. Saisie des niveaux : vide = inconnu, jamais 0 ─────────────────────────
const S = await import(pathToFileURL(join(racine, "src/Division/ecrans/saisieNiveau.mjs")).href);
ok(S.lireMetres("").valeur === null && S.lireMetres("  ").valeur === null && !S.lireMetres("").erreur, "lireMetres : vide = inconnu (null), pas 0");
ok(S.lireMetres("2,50").valeur === 2.5 && S.lireMetres("3.05").valeur === 3.05, "lireMetres : virgule et point acceptés");
ok(S.lireMetres("0").valeur === 0, "lireMetres : un 0 saisi reste 0");
ok(!!S.lireMetres("2m50").erreur && !!S.lireMetres("abc").erreur, "lireMetres : texte illisible refusé");
const vVide = S.validerNiveau({ libelle: "RDC", altitude: "", epaisseur: "", hsp: "" });
ok(vVide.ok && vVide.valeurs.altitudeM === null && vVide.valeurs.epaisseurPlancherM === null && vVide.valeurs.hspM === null,
  "validerNiveau : hauteurs vides envoyées null (inconnues)");
ok(!S.validerNiveau({ libelle: "RDC", hsp: "0" }).ok, "validerNiveau : HSP 0 refusée (vide si inconnue)");
ok(!S.validerNiveau({ libelle: "RDC", epaisseur: "-0,1" }).ok && S.validerNiveau({ libelle: "RDC", epaisseur: "0" }).ok,
  "validerNiveau : épaisseur négative refusée, 0 accepté");
ok(!S.validerNiveau({ libelle: "  " }).ok, "validerNiveau : nom du niveau obligatoire");
ok(S.validerNiveau({ libelle: "R+1", altitude: "-2,8" }).valeurs.altitudeM === -2.8, "validerNiveau : altitude négative (sous-sol) acceptée");
ok(S.afficherMetres(null) === null && S.afficherMetres(undefined) === null, "afficherMetres : inconnu → rien (l'écran écrit « inconnue »)");
ok(S.afficherMetres(0) === "0 m" && S.afficherMetres(2.5) === "2,5 m", "afficherMetres : valeurs connues en mètres");
ok(S.metresVersSaisie(null) === "" && S.metresVersSaisie(2.5) === "2,5", "metresVersSaisie : null → champ vide");
const tri = S.niveauxDuBatiment([
  { id: "b", batiment_id: "B1", ordre: 1 }, { id: "a", batiment_id: "B1", ordre: 0 }, { id: "x", batiment_id: "B2", ordre: 0 },
], "B1").map((n) => n.id);
ok(tri.join(",") === "a,b", "niveauxDuBatiment : niveaux du bâtiment, par ordre");
for (const f of ecrans) {
  const src = lire(`${DOSSIER_ECRANS}/${f}`);
  ok(!/_m\s*(\|\||\?\?)\s*0\b/.test(src), `${f} : aucune hauteur inconnue remplacée par 0`);
}
ok(/inconnue/.test(lire(`${DOSSIER_ECRANS}/BlocBatiments.jsx`)), "BlocBatiments.jsx : une hauteur vide s'affiche « inconnue »");

// ── 7. Étapes à venir ────────────────────────────────────────────────────────
const cles = S.ETAPES_A_VENIR.map((e) => e.cle);
ok(!cles.includes("contraintes") && !cles.includes("decoupes"), `étapes à venir : ${cles.join(", ")} (les contraintes et les découpes n'y sont plus)`);
// L'import du relevé (tâche 6) est disponible : il n'est plus « à venir » (vérifié en détail par verif-division-ecran-import).
ok(!cles.includes("import"), "l'import du relevé n'est plus affiché « à venir »");
const ECRAN = lire(`${DOSSIER_ECRANS}/EcranEtude.jsx`);
const blocEtapes = ECRAN.slice(ECRAN.indexOf("ETAPES_A_VENIR.map"));
ok(/à venir/.test(blocEtapes) && !/onClick/.test(blocEtapes.slice(0, blocEtapes.indexOf("))}"))),
  "EcranEtude.jsx : étapes affichées « à venir », sans bouton actif");

// ── 8. Journal des MAJ ───────────────────────────────────────────────────────
const { JOURNAL_MAJ } = await import(pathToFileURL(join(racine, "src/Renovation/journalMaj.js")).href);
const entree = JOURNAL_MAJ.find((e) => e.pages?.some((p) => p.id === "plan_v2") && /^Nouvelle page Plan v2/.test(e.titre));
ok(entree && /^Nouvelle page Plan v2/.test(entree.titre) && entree.type === "nouveaute" && entree.quoi && entree.comment,
  "journalMaj.js : entrée « Nouvelle page Plan v2 : … »");

console.log(`\n${nb} contrôles réussis — page Plan v2.`);
