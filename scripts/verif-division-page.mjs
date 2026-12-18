#!/usr/bin/env node
// Vérifie l'espace « Profero Plan » (projet division de bâtiments ; page livrée
// d'abord sous le nom « Plan v2 » dans le menu de Rénovation, tâche 4, devenue
// un espace du portail le 10/12/2026, décision de François).
//
// Contrôles (lecture des fichiers + import des modules purs, aucun réseau,
// aucune base) :
//   1. src/access.js : plus de page plan_v2 dans Rénovation (ni pages, ni
//      matrices par défaut) ; une page inconnue enregistrée en base
//      (planning_config.access_pages_renovation) est ignorée (estPageRenovation,
//      utilisé par le canAccess de MainApp) ;
//   2. navigation : plus d'entrée « Plan v2 » dans les menus de Rénovation ;
//   3. routage : App.jsx n'a plus de route plan_v2 dans MainApp ; l'espace est
//      rendu par authState « plan » : coquille EspaceProferoPlan chargée à la
//      demande, ErrorBoundary « Profero Plan n'a pas pu s'ouvrir », rôle
//      contrôlé ; carte « Profero Plan » au portail ; coquille avec logo,
//      retour au portail, déconnexion, thème et chantiers ;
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
//   8. journal des MAJ : entrée « Nouvelle page Plan v2 » (historique) et
//      entrée du 10/12/2026 « Profero Plan devient un espace du portail » ;
//   9. accès par rôle (module pur src/espacesPortail.mjs) : admin, conducteur,
//      commercial, comptable, chargé d'affaires oui ; ouvrier et super_admin
//      non ; branche « plan » ajoutée en code, sans rien écrire en base ;
//      connexion : portail dès qu'il y a plusieurs espaces.
// Données : fictives (valeurs de saisie écrites ici).
//
//   node scripts/verif-division-page.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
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
ok(!pages.some((p) => p.id === "plan_v2") && !pages.some((p) => /Plan v2|Profero Plan/.test(p.label)),
  "access.js : plus de page plan_v2 (« Plan v2 ») dans les pages de Rénovation");
const matrice = evaluer(litteral(ACCESS, "export const ROLE_PAGES_DEFAULT_RENOVATION ="));
ok(Object.values(matrice).every((l) => !l.includes("plan_v2")), `access.js : plan_v2 absente de toutes les listes par défaut (${Object.keys(matrice).join(", ")})`);
ok(!/["']plan_v2["']/.test(ACCESS), "access.js : l'identifiant plan_v2 n'apparaît plus entre guillemets");
ok(/Auto-grant admin/.test(ACCESS) && /adminDefault\.filter\(\(p\) => !adminSaved\.includes\(p\)\)/.test(ACCESS),
  "access.js : l'ajout automatique des nouvelles pages à admin est toujours en place (et ne peut plus redonner plan_v2)");
// Page inconnue encore enregistrée en base (planning_config.access_pages_renovation
// contient plan_v2 pour les conducteurs) : ignorée.
ok(/export function estPageRenovation\(page\) \{\s*return PAGES_RENOVATION\.some\(\(p\) => p\.id === page\);\s*\}/.test(ACCESS),
  "access.js : estPageRenovation(page) = page présente dans PAGES_RENOVATION");
{
  const connue = (id) => pages.some((p) => p.id === id);
  const enBase = { conducteur: ["dashboard", "operations", "plan_v2"] }; // forme de la configuration en base (données fictives)
  const canAccessMainApp = (r, p) => connue(p) && Array.isArray(enBase[r]) && enBase[r].includes(p);
  ok(canAccessMainApp("conducteur", "operations") && !canAccessMainApp("conducteur", "plan_v2"),
    "configuration en base avec plan_v2 (fictive) : Opérations reste ouverte, plan_v2 ignorée");
}
const APP = lire("src/App.jsx");
// Pôle Énergie, tâche 1.1 : les pages propres à l'espace Énergie passent par
// peutOuvrirPageEnergie (src/Energie/pagesEnergie.mjs) ; toute autre page doit
// toujours être une page connue de Rénovation (contrôlé par
// scripts/verif-energie-parc.mjs pour la partie Énergie).
ok(/const canAccess = \(r, p\) => (?:estPageEnergie\(p\)\s*\?\s*peutOuvrirPageEnergie\(r, p, espace\)\s*:\s*)?estPageRenovation\(p\) && _canAccess\(rolePages, r, p\);/.test(APP)
  && /import \{[^}]*\bestPageRenovation\b[^}]*\} from "\.\/access"/.test(APP),
  "App.jsx : le canAccess de Rénovation ignore une page inconnue (journal, liens, page d'arrivée)");

// ── 2. Navigation ────────────────────────────────────────────────────────────
const NAV = lire("src/Renovation/Navigation.jsx");
const ids = (marqueur) => [...litteral(NAV, marqueur).matchAll(/id:"([^"]+)"/g)].map((m) => m[1]);
ok(!ids("const ALL_NAV_ITEMS =").includes("plan_v2"), "Navigation.jsx : plus de plan_v2 dans le menu mobile (ALL_NAV_ITEMS)");
ok(!ids("const allNav =").includes("plan_v2"), "Navigation.jsx : plus de plan_v2 dans le menu latéral (allNav)");
ok(!/plan_v2|Plan v2/.test(NAV), "Navigation.jsx : ni plan_v2 ni libellé « Plan v2 » (repli ROLE_PAGES compris)");

// ── 3. Routage, portail, coquille ────────────────────────────────────────────
ok(!/PagePlanV2/.test(APP) && !/p==="plan_v2"/.test(APP), "App.jsx : plus de page Plan v2 dans MainApp (Rénovation)");
ok(/const EspaceProferoPlan\s*=\s*lazyAvecReprise\(\(\) => import\("\.\/Division\/EspaceProferoPlan"\), "plan"\)/.test(APP),
  "App.jsx : coquille EspaceProferoPlan chargée à la demande (avec tout le code de src/Division/)");
ok(!/from "\.\/Division\//.test(APP), "App.jsx : aucun import statique de src/Division/ (le code reste hors du chargement initial)");
ok(/if \(authState === BRANCHE_PLAN\) return aAccesProferoPlan\(profil\) \? \(\s*<ErrorBoundary titre="Profero Plan n'a pas pu s'ouvrir">\s*<Suspense fallback=\{<PageLoader\/>\}>\s*<EspaceProferoPlan user=\{user\} profil=\{profil\} onRetourPortail=\{handleRetourPortail\} onLogout=\{handleLogout\} \/>/.test(APP),
  "App.jsx : authState « plan » → ErrorBoundary « Profero Plan n'a pas pu s'ouvrir », chargement, coquille avec retour portail et déconnexion ; rôle vérifié");
ok(/const handleSelectBranche = \(b\) => \{ if \(branchesEffectives\(profil\)\.includes\(b\)\) setAuthState\(b\); \};/.test(APP),
  "App.jsx : le portail n'ouvre qu'un espace autorisé au profil");
const portail = APP.slice(APP.indexOf("function PagePortail("), APP.indexOf("// ─── MAIN APP"));
ok(/const branches\s*=\s*branchesEffectives\(profil\);/.test(portail) && /const hasPlan\s*=\s*branches\.includes\(BRANCHE_PLAN\);/.test(portail),
  "portail : espaces calculés par branchesEffectives (branche « plan » d'après le rôle)");
const carte = portail.slice(portail.indexOf('data-portail-carte="plan"'));
ok(carte.length > 0 && /src=\{LOGO_PLAN_H\} alt="Profero Plan"/.test(carte) && /onSelectBranche\(BRANCHE_PLAN\)/.test(carte)
  && ["Relevé iMapper", "Contraintes", "Découpes", "Usages", "Exports"].every((t) => carte.includes(`"${t}"`))
  && /Accéder <span/.test(carte) && /Accès non autorisé/.test(carte) && /#5F6670/.test(carte) && !/#059669|#6ED3AA|110,211,170/.test(APP),
  "portail : 3e carte « Profero Plan » (logo, étiquettes Relevé iMapper / Contraintes / Découpes / Usages / Exports, « Accéder → » ou « Accès non autorisé », barre grise, plus aucun vert)");
ok((portail.match(/className=\{`portal-card/g) || []).length === 4 && /maxWidth:920/.test(portail) && /minmax\(min\(400px,100%\),1fr\)/.test(portail),
  "portail : quatre cartes d'espace (Énergie comprise), grille 2 × 2 (920 px) qui passe en une colonne sur téléphone");
const carteEnergie = portail.slice(portail.indexOf('data-portail-carte="energie"'));
// Profero Énergie (projet profero-energie, tâche 2) : la carte ne s'ouvre que
// si branchesEffectives donne « energie » (admin et conducteur depuis le
// 17/12/2026, Pôle Énergie tâche A.1) ; sinon grisée,
// « Bientôt disponible », aucun clic. Détail : scripts/verif-energie-acces.mjs.
ok(portail.includes('data-portail-carte="energie"') && /className=\{`portal-card portal-card-energie\$\{!hasEnergie\?" disabled":""\}`\}/.test(carteEnergie)
  && /const hasEnergie\s*=\s*branches\.includes\(BRANCHE_ENERGIE\);/.test(portail)
  && /onClick=\{\(\)=>hasEnergie&&onSelectBranche\(BRANCHE_ENERGIE\)\}/.test(carteEnergie)
  && (carteEnergie.match(/onClick/g) || []).length === 1
  && /src=\{LOGO_ENERGIE_H\} alt="Profero Énergie"/.test(carteEnergie) && /\{hasEnergie\s*\?[\s\S]*?Accéder <span[\s\S]*?:[\s\S]*?Bientôt disponible/.test(carteEnergie)
  && existsSync(join(racine, "public/logos/profero-energie-h.png")),
  "portail : 4e carte « Profero Énergie » (logo orange ; « Accéder → » si le rôle y donne droit, sinon grisée, « Bientôt disponible », aucun clic)");
ok(/const peutChangerBranche=branchesEffectives\(profil\)\.length>1;/.test(APP), "Rénovation : bouton « Portail » dès qu'il y a plusieurs espaces (branchesEffectives)");
const CONST = lire("src/constants.js");
ok(/export const LOGO_PLAN_H\s*=\s*"\/logos\/profero-plan-h\.png";/.test(CONST) && /export const LOGO_PLAN_V\s*=\s*"\/logos\/profero-plan-v\.png";/.test(CONST)
  && existsSync(join(racine, "public/logos/profero-plan-h.png")) && existsSync(join(racine, "public/logos/profero-plan-v.png")),
  "logos Profero Plan : constantes LOGO_PLAN_H / LOGO_PLAN_V et fichiers dans public/logos/");
const accents = evaluer(litteral(CONST, "export const BRANCH_ACCENTS ="));
ok(accents.plan && accents.plan.name === "Profero Plan" && accents.plan.accent === "#5F6670" && accents.plan.accentLight === "#C4C9D0",
  "getBranchAccent(\"plan\") : gris #5F6670, clair #C4C9D0");
const COQ = lire("src/Division/EspaceProferoPlan.jsx");
ok(!/#059669|#6ED3AA/.test(COQ + CONST) && /LOGO_PLAN_H/.test(COQ) && /onClick=\{onRetourPortail\}/.test(COQ) && />Portail</.test(COQ) && /onClick=\{onLogout\}/.test(COQ) && />Déconnexion</.test(COQ)
  && /profil\?\.nom \|\| user\?\.email/.test(COQ),
  "coquille : logo Profero Plan, nom de l'utilisateur, boutons « Portail » et « Déconnexion »");
ok(/localStorage\.getItem\("theme"\)/.test(COQ) && /THEMES\[theme\]/.test(COQ) && /accentProferoPlan\(theme\)/.test(COQ),
  "coquille : thème clair / sombre (même réglage que Rénovation), accent adapté au thème");
ok(/import \{ chargerOperations \} from "\.\.\/Renovation\/chantiersDonnees";/.test(COQ) && /chargerOperations\(\)/.test(COQ) && !/chargerChantiers/.test(COQ)
  && /<PagePlanV2 T=\{T\} branch=\{BRANCHE_PLAN\} acc=\{acc\} operations=\{operations\.liste\} role=\{profil\?\.role \|\| null\}\/>/.test(COQ),
  "coquille : la page reçoit le thème, l'accent, les opérations non archivées (fonction de chargement de Rénovation) et le rôle");
ok(!/\.insert\(|\.update\(|\.upsert\(|\.delete\(|\.rpc\(|\.from\(/.test(COQ), "coquille : aucune écriture ni accès direct à la base (opérations lues par chargerOperations)");
const PAGE = lire("src/Division/ecrans/PagePlanV2.jsx");
ok(/title="Profero Plan"/.test(PAGE) && !/prochaines mises à jour/.test(PAGE) && /Tout est en ligne : import du relevé iMapper/.test(PAGE)
  && ["contraintes", "relevé technique", "découpes", "usages", "assistant IA", "exports"].every((m) => PAGE.includes(m)),
  "bandeau de la page : titre « Profero Plan », tout est en ligne (plus de « prochaines mises à jour »)");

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
  // Un module sans .from( délègue à d'autres modules de données (vérifiés pour eux-mêmes), ex. repriseDonnees.js.
  const delegue = tables.length === 0 && !/\.from\(/.test(src);
  ok((delegue || tables.length > 0) && tables.every((t) => t.startsWith("division_")),
    `${m} : tables adressées toutes division_* (${[...new Set(tables)].join(", ") || "aucune : délègue à d'autres modules de données"})`);
  ok(dynamiques.length === 0, `${m} : aucune table choisie dynamiquement`);
  ok(!/\.rpc\(|\.storage\b/.test(src), `${m} : aucune fonction en base ni stockage`);
}
// Étude d'un bien avant l'achat (projet visite-terrain-plan-decoupe, tâche 5) :
// le SEUL module qui lit hors division_* est src/Division/visite/lectureVisiteBien.js,
// en LECTURE SEULE (invest_biens, operations, téléchargement dans invest-documents).
{
  const autres = new Set();
  for (const f of ecrans) for (const m of lire(`${DOSSIER_ECRANS}/${f}`).matchAll(/from\s+"\.\.\/visite\/([^"]+)"/g)) autres.add(m[1]);
  ok([...autres].every((m) => ["lectureVisiteBien.js", "repriseVisite.js", "repriseVisite.mjs"].includes(m)), `écrans : modules visite/ utilisés (${[...autres].join(", ")})`);
  const L = lire("src/Division/visite/lectureVisiteBien.js");
  const tablesL = [...L.matchAll(/\.from\("([^"]+)"\)/g)].map((x) => x[1]);
  ok(tablesL.length > 0 && tablesL.every((t) => ["invest_biens", "operations", "invest-documents"].includes(t)),
    `lectureVisiteBien.js : invest_biens, operations, invest-documents seulement (${[...new Set(tablesL)].join(", ")})`);
  ok(!/\.(insert|update|upsert|delete|remove|upload|rpc)\(/.test(L) && /\.download\(/.test(L), "lectureVisiteBien.js : lecture seule (aucune écriture, aucun dépôt, aucune fonction en base)");
  const RV = lire("src/Division/visite/repriseVisite.mjs");
  ok(!/supabase|\.from\(|fetch\(|Date\.now|new Date/.test(RV), "repriseVisite.mjs : module pur");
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
await etudes.listerEtudesOperation(faux, "op-fictive");
await etudes.listerEtudesBien(faux, "bien-fictif");
await etudes.creerEtudeOperation(faux, { operationId: "op-fictive", nom: "Étude fictive" });
await etudes.creerEtudeBien(faux, { bienId: "bien-fictif", nom: "Étude fictive" });
await etudes.archiverEtude(faux, "et-fictive", true);
await etudes.listerBatiments(faux, "et-fictive");
await etudes.creerBatiment(faux, { etudeId: "et-fictive", libelle: "Bâtiment A" });
await etudes.listerNiveaux(faux, "et-fictive");
await etudes.creerNiveau(faux, { etudeId: "et-fictive", batimentId: "b", libelle: "RDC" });
await etudes.modifierNiveau(faux, "n", { libelle: "R+1", hspM: null });
const ecritures = appels.filter((a) => ["insert", "update", "upsert", "delete"].includes(a.op));
ok(ecritures.length === 6 && ecritures.every((a) => a.table.startsWith("division_")),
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
  "journalMaj.js : entrée « Nouvelle page Plan v2 : … » (historique)");
const espace = JOURNAL_MAJ.find((e) => /^Profero Plan devient un espace du portail/.test(e.titre));
ok(espace && espace.date === "2026-12-10" && espace.type === "nouveaute" && /^Profero Plan devient un espace du portail/.test(espace.titre)
  && espace.pages.length === 1 && espace.pages[0].id === "plan_v2" && espace.pages[0].label === "Profero Plan" && espace.quoi && espace.comment,
  "journalMaj.js : entrée du 10/12/2026, « Profero Plan devient un espace du portail… »");
ok(JOURNAL_MAJ.filter((e) => e.pages?.some((p) => p.id === "plan_v2")).every((e) => e.pages.find((p) => p.id === "plan_v2").label === "Profero Plan"),
  "journalMaj.js : les étiquettes de page des entrées Profero Plan s'affichent « Profero Plan »");

// ── 9. Accès par rôle (module pur), branche « plan » ajoutée en code ─────────
const EP = await import(pathToFileURL(join(racine, "src/espacesPortail.mjs")).href);
const SRC_EP = lire("src/espacesPortail.mjs");
ok(!/supabase|fetch\(|import |Date\.now|new Date|Math\.random/.test(SRC_EP), "espacesPortail.mjs : module pur (ni base, ni réseau, ni horloge, aucun import)");
ok(/export \{ normalizeBranches, BRANCHE_PLAN, ROLES_PROFERO_PLAN, aAccesProferoPlan, branchesEffectives \} from "\.\/espacesPortail\.mjs";/.test(CONST)
  && !/export function normalizeBranches/.test(CONST), "constants.js : réexporte le module pur, sans copie");
for (const role of ["admin", "conducteur", "commercial", "comptable", "charge_affaires"]) {
  const profil = Object.freeze({ role, branches: Object.freeze(["renovation"]) });
  const b = EP.branchesEffectives(profil);
  // energie : admin (tâche 2 profero-energie) et conducteur (décision de François du 17/12/2026, Pôle Énergie A.1)
  const attendu = role === "admin" || role === "conducteur" ? "renovation,plan,energie" : "renovation,plan";
  ok(EP.aAccesProferoPlan(profil) && b.join(",") === attendu && profil.branches.join(",") === "renovation",
    `${role} : accès à Profero Plan ; espaces ${attendu.replace(/,/g, " + ")} (le profil reçu n'est pas modifié)`);
}
for (const role of ["ouvrier", "super_admin", "Super Admin", "", null, "inconnu"]) {
  const profil = { role, branches: ["renovation", "plan"] }; // « plan » saisie à la main en base (fictif) : ignorée
  ok(!EP.aAccesProferoPlan(profil) && !EP.branchesEffectives(profil).includes("plan"), `rôle ${JSON.stringify(role)} : pas d'accès à Profero Plan`);
}
ok(/\/\/ "super_admin",/.test(SRC_EP) && !EP.ROLES_PROFERO_PLAN.includes("super_admin"),
  "super_admin exclu (décision antérieure « pas besoin »), ligne commentée prête à être réactivée");
ok(EP.branchesEffectives({ role: "admin", branches: ["renovation", "invest"] }).join(",") === "renovation,invest,plan,energie"
  && EP.branchesEffectives({ role: "admin", branches: '{renovation}' }).join(",") === "renovation,plan,energie"
  && EP.branchesEffectives({ role: "comptable", branches: null }).join(",") === "renovation,plan"
  && EP.branchesEffectives({ role: "conducteur", branches: ["renovation", "energie"] }).join(",") === "renovation,plan,energie"
  && EP.branchesEffectives({ role: "commercial", branches: ["renovation", "energie"] }).join(",") === "renovation,plan"
  && EP.branchesEffectives({ role: "ouvrier", branches: ["plan"] }).join(",") === "renovation",
  "branchesEffectives : formats tolérés comme normalizeBranches, jamais de doublon, repli Rénovation");
// Connexion : « Toujours le portail » pour le bureau, espace dédié pour l'ouvrier.
ok(/if \(p\?\.role === "ouvrier"\) return "ouvrier";\s*(\/\/[^\n]*\n\s*)*const branches = branchesEffectives\(p\);\s*return branches\.length === 1 \? branches\[0\] : "portail";/.test(APP),
  "connexion : l'ouvrier va sur son espace ; les autres ont au moins 2 espaces → portail");
const dest = (p) => (p.role === "ouvrier" ? "ouvrier" : (EP.branchesEffectives(p).length === 1 ? EP.branchesEffectives(p)[0] : "portail"));
ok(["admin", "conducteur", "commercial", "comptable", "charge_affaires"].every((role) => dest({ role, branches: ["renovation"] }) === "portail")
  && dest({ role: "ouvrier", branches: ["renovation"] }) === "ouvrier",
  "connexion (profils fictifs) : portail pour les 5 rôles du bureau, espace ouvrier pour l'ouvrier");
// Rien n'est écrit dans utilisateurs.branches.
for (const f of ["src/App.jsx", "src/Division/EspaceProferoPlan.jsx", "src/espacesPortail.mjs"]) {
  ok(!/from\("utilisateurs"\)\s*\.(update|upsert|insert)/.test(lire(f)), `${f} : aucune écriture dans utilisateurs (la branche « plan » n'est jamais enregistrée)`);
}

console.log(`\n${nb} contrôles réussis — espace Profero Plan.`);
