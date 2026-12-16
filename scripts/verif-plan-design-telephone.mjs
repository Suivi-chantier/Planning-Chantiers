#!/usr/bin/env node
// Vérifie Profero Plan sur téléphone (projet design-profero-plan, tâche 10a,
// constats F3 et F4 de l'audit) : un conseiller consulte une étude et remplit
// les fiches A–F du relevé technique sur un écran de 390 px.
//
//   node scripts/verif-plan-design-telephone.mjs
//
//   1. écran étroit : une seule média-requête (≤ 600 px) pour la feuille de
//      style et le hook useEcranEtroit, jamais de détection d'appareil par
//      l'agent utilisateur ; module telephone.mjs pur, façade .js ;
//   2. cibles tactiles ≥ 44 px : la feuille de style de l'écran étroit, posée
//      par la coquille de l'espace, relève boutons, listes, champs, blocs
//      repliables et libellés des cases (règles « !important » : elles
//      l'emportent sur les tailles posées en ligne par les composants) ;
//   3. onglets de l'étude sur deux lignes de 4 cases et étapes de l'avancement
//      en grille 3 × 2 (aucun onglet ni étape hors de l'écran) ;
//   4. fiches A–F : une question par ligne en pleine largeur, case « à
//      confirmer » et état écrit (Connu / À confirmer / Inconnu, jamais
//      « Connu » sans valeur), bouton « Enregistrer la rubrique » collé en bas ;
//   5. outils de tracé (zones, lignes) remplacés sur téléphone par l'indication
//      « Le tracé des zones et des lignes se fait sur ordinateur » : contraintes
//      (« Que voulez-vous placer ? »), linéaires et surfaces des équipements,
//      cloisons / portes / circulations du redécoupage ; sur les contraintes,
//      seuls les éléments ponctuels (pose au viseur « Placer ici », tâche 10b,
//      verif-plan-design-viseur) et le mur porteur restent ;
//   6. plan : pincement et glisser au doigt sans défilement de la page
//      (touch-action: none sur les trois plans) ;
//   7. aucune largeur fixe de plus de 390 px dans src/Division/ecrans (sauf
//      tableaux larges dans leur propre cadre à défilement horizontal) ;
//   8. ordinateur inchangé : tout passe par l'écran étroit ;
//   9. composants courts, journal des MAJ, étape du workflow.
//
// Mesures au banc (390 × 844 tactile, captures, 1 440 px identique au pixel
// près) : compte rendu de la tâche 10a. Node pur, aucune base, aucun réseau.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const E = "src/Division/ecrans";
const fichiers = (dir) => readdirSync(join(racine, dir)).flatMap((f) => {
  const rel = `${dir}/${f}`;
  return statSync(join(racine, rel)).isDirectory() ? fichiers(rel) : /\.(jsx|js|mjs)$/.test(f) ? [rel] : [];
});

// ── 1. Écran étroit : une média-requête, pas d'agent utilisateur ─────────────
const TEL = await charger(`${E}/telephone.mjs`);
const telSrc = lire(`${E}/telephone.mjs`);
ok(TEL.ECRAN_ETROIT_PX === 600 && TEL.REQUETE_ECRAN_ETROIT === "(max-width: 600px)" && TEL.CIBLE_TACTILE_PX === 44,
  "écran étroit = largeur ≤ 600 px (média-requête), cible tactile de 44 px");
ok(!/supabase|Date\.now|new Date|Math\.random|window|document/.test(telSrc.replace(/\/\/[^\n]*/g, "")) && lire(`${E}/telephone.js`).trim() === 'export * from "./telephone.mjs";',
  "telephone.mjs : module pur (ni base, ni horloge, ni navigateur), façade telephone.js");
const HOOK = lire(`${E}/useEcranEtroit.js`);
ok(/matchMedia\?\.\(REQUETE_ECRAN_ETROIT\)/.test(HOOK) && /addEventListener\("change"/.test(HOOK) && /removeEventListener\("change"/.test(HOOK),
  "useEcranEtroit : même média-requête que la feuille de style, mis à jour au passage du seuil");
const DIVISION = fichiers("src/Division");
const agents = DIVISION.filter((f) => /userAgent|navigator\.platform|maxTouchPoints|ontouchstart/.test(lire(f)));
ok(agents.length === 0, `aucune détection d'appareil par l'agent utilisateur dans src/Division${agents.length ? ` (${agents.join(", ")})` : ""}`);

// ── 2. Cibles tactiles ≥ 44 px ───────────────────────────────────────────────
const css = TEL.cssTelephone();
ok(css.includes(`@media ${TEL.REQUETE_ECRAN_ETROIT}`) && /\[data-espace-profero-plan\] :is\(button, select, textarea, summary, input:not\(\[type=checkbox\]\)/.test(css)
  && /\{ min-height: 44px !important; \}/.test(css),
  "écran étroit : boutons, listes, champs et blocs repliables d'au moins 44 px (règle importante, plus forte que les tailles en ligne)");
ok(/label:has\(input:is\(\[type=checkbox\], \[type=radio\]\)\) \{ min-height: 44px !important;/.test(css) && /input:is\(\[type=checkbox\], \[type=radio\]\) \{ width: 22px !important; height: 22px !important;/.test(css),
  "écran étroit : cases à cocher agrandies (22 px) et leur libellé, cible de 44 px");
ok(!/max-height|height: (?!22px)\d/.test(css.replace(/min-height/g, "")), "la feuille de style n'impose aucune hauteur maximale (rien n'est rétréci)");
const ESP = lire("src/Division/EspaceProferoPlan.jsx");
ok(/import \{ cssTelephone \} from "\.\/ecrans\/telephone\.js";/.test(ESP) && /\$\{cssTelephone\(\)\}/.test(ESP) && /<div data-espace-profero-plan /.test(ESP),
  "feuille de style de l'écran étroit posée par la coquille de l'espace Profero Plan (toutes les pages de l'espace)");

// ── 3. Onglets et avancement visibles en entier ──────────────────────────────
const BO = lire(`${E}/etude/BarreOngletsEtude.jsx`);
ok(/const etroit = useEcranEtroit\(\);/.test(BO) && /gridTemplateColumns: "repeat\(4, minmax\(0, 1fr\)\)"/.test(BO) && /display: "contents"/.test(BO)
  && /gridColumn: "span 2"/.test(BO) && /position: "sticky", top: 0/.test(BO),
  "téléphone : 6 onglets + « Assistant » sur deux lignes de 4 cases, barre toujours visible en haut (chaque onglet en un toucher)");
const BA = lire(`${E}/etude/BarreAvancement.jsx`);
ok(/const grille = useEcranEtroit\(\);/.test(BA) && /gridTemplateColumns: "repeat\(3, minmax\(0, 1fr\)\)", overflowX: "visible"/.test(BA) && /whiteSpace: "normal"/.test(BA),
  "téléphone : les 6 étapes de l'avancement en grille 3 × 2, sans défilement de côté");

// ── 4. Fiches A–F ────────────────────────────────────────────────────────────
const FR = lire(`${E}/releve/FicheRubriques.jsx`);
ok(/const etroit = useEcranEtroit\(\);/.test(FR) && /flexDirection: etroit \? "column" : "row"/.test(FR) && /etroit=\{etroit\}/.test(FR),
  "fiches A–F : une question par ligne, valeur en pleine largeur sur téléphone");
ok(/basculerAConfirmer\(d, e\.target\.checked\)/.test(FR) && /data-releve-etat-ecrit=\{d\.status\}/.test(FR) && /État : <b/.test(FR),
  "fiches A–F : case « à confirmer » et état écrit en toutes lettres sous la valeur");
ok(/d\.status === "KNOWN" && sansValeur \? libelleValeurVide\(d\.status\) : etat/.test(FR),
  "état écrit : jamais « Connu » sans valeur (« Inconnu (marqué « connu » sans valeur) »)");
const R = await charger(`${E}/releve/ecranReleve.mjs`);
ok(R.STATUT_LIBELLE.KNOWN === "Connu" && R.STATUT_LIBELLE.TO_CONFIRM === "À confirmer" && R.STATUT_LIBELLE.UNKNOWN === "Inconnu" && R.libelleValeurVide("KNOWN") !== "Connu",
  "libellés d'état inchangés : Connu / À confirmer / Inconnu");
ok(/data-releve-enregistrer=\{etroit \? "colle" : ""\}/.test(FR) && /position: "sticky", bottom: -\(s\.page\?\.paddingBottom \?\? 0\)/.test(FR) && /Enregistrer la rubrique \$\{sec\.key\}/.test(FR),
  "« Enregistrer la rubrique » collé en bas de l'écran sur téléphone, tant que la rubrique est ouverte");

// ── 5. Outils de tracé : « sur ordinateur » ──────────────────────────────────
ok(TEL.INDICATION_TRACE_ORDINATEUR === "Le tracé des zones et des lignes se fait sur ordinateur.", "indication : « Le tracé des zones et des lignes se fait sur ordinateur. »");
const AO = lire(`${E}/AvisOrdinateur.jsx`);
ok(/role="note"/.test(AO) && /\{INDICATION_TRACE_ORDINATEUR\}/.test(AO), "AvisOrdinateur : l'indication, écrite (pas seulement une icône)");
const EC = lire(`${E}/contraintes/EcranContraintes.jsx`);
ok(/etroit && <AvisOrdinateur /.test(EC) && /<QuePlacer [\s\S]*?etroit=\{etroit\}\/>/.test(EC) && /if \(etroit && choix\) choisir\(null\)/.test(EC)
  && /const directs = etroit \? CHOIX_TELEPHONE : CHOIX_PLACER;/.test(lire(`${E}/contraintes/QuePlacer.jsx`)),
  "contraintes : sur téléphone, indication « sur ordinateur » ; « Que voulez-vous placer ? » limité aux éléments ponctuels et au mur porteur (aucun outil de tracé), Sélection et Mesure restent");
const EQ = lire(`${E}/releve/EquipementsPlan.jsx`);
ok(/const TRACE = new Set\(\["line", "polygon"\]\)/.test(EQ) && /!\(etroit && TRACE\.has\(i\.placement\)\)/.test(EQ) && /\{etroit && <AvisOrdinateur /.test(EQ),
  "équipements : linéaires et surfaces masqués sur téléphone, indication à la place ; ponctuels et éléments de paroi restent (choisir, puis toucher)");
ok(/etroit \? \{ flex: "1 1 100%", minWidth: 0 \} : \{ flex: "0 0 200px", maxHeight: 640, overflowY: "auto" \}/.test(EQ),
  "équipements : pas de liste qui défile dans la page sur téléphone");
const M = await charger(`${E}/modeB/modeB.mjs`);
const EV = lire(`${E}/modeB/EditeurVariante.jsx`);
const tracesB = M.outilsDuMode("expert").filter((o) => ["ligne2", "polygone"].includes(M.natureSaisie(o)));
ok(tracesB.join(",") === "rd_partition,rd_circulation,rd_door" && /const TRACES = \["ligne2", "polygone"\]/.test(EV)
  && /!\(etroit && TRACES\.includes\(natureSaisie\(o\)\)\)/.test(EV) && /etroit && mode === "expert" && !lectureSeule && <AvisOrdinateur /.test(EV),
  `redécoupage : outils de tracé (${tracesB.join(", ")}) retirés sur téléphone, indication à la place`);
const avecViseur = DIVISION.filter((f) => /data-plan-v2-placer-ici=/.test(lire(f)));
ok(avecViseur.length === 1 && avecViseur[0] === `${E}/contraintes/ViseurPlan.jsx`, "bouton « Placer ici » : un seul composant, ViseurPlan.jsx (tâche 10b, verif-plan-design-viseur)");

// ── 6. Plan au doigt ─────────────────────────────────────────────────────────
for (const f of ["plan/PlanKonva.jsx", "contraintes/PlanSaisie.jsx", "modeB/PlanVariante.jsx"]) {
  const src = lire(`${E}/${f}`);
  ok(/touchAction: "none"/.test(src) && /onTouchMove=\{surGlisserDoigt\}/.test(src), `${f} : glisser au doigt sur le plan sans faire défiler la page`);
}
const PK = lire(`${E}/plan/PlanKonva.jsx`);
ok(/pincer\(g\.vue, g\.depart, \[pts\[0\], pts\[1\]\]\)/.test(PK) && /Pincer : zoom · glisser un doigt : déplacer · toucher : /.test(PK),
  "plan : zoom au pincement, aide au doigt sur téléphone");

// ── 7. Aucune largeur fixe > 390 px ──────────────────────────────────────────
const EXCEPTIONS_LARGEUR = Object.freeze({
  // Tableaux techniques de l'import : ils défilent dans leur propre cadre (overflowX: "auto"), la page ne déborde pas.
  [`${E}/plan/CorrespondanceCalques.jsx`]: /<div style=\{\{ overflowX: "auto"[^}]*\}\}>\s*<table style=\{\{ width: "100%", borderCollapse: "collapse", minWidth: 520 \}\}>/,
  [`${E}/plan/RapportImport.jsx`]: /<div style=\{\{ overflowX: "auto" \}\}>\s*<table data-plan-v2-plans=\{groupes\.length\} style=\{\{ width: "100%", borderCollapse: "collapse", minWidth: 620 \}\}>/,
});
const fautes = [];
for (const f of fichiers(E)) {
  const src = lire(f);
  const larges = [...src.matchAll(/\b(width|minWidth|flexBasis): "?(\d+)(px)?"?/g)].filter((m) => Number(m[2]) > 390)
    .concat([...src.matchAll(/flex: "0 0 (\d+)px"/g)].filter((m) => Number(m[1]) > 390));
  if (!larges.length) continue;
  if (EXCEPTIONS_LARGEUR[f] && EXCEPTIONS_LARGEUR[f].test(src) && larges.length === 1) continue;
  fautes.push(`${f.slice(E.length + 1)} : ${larges.map((m) => m[0]).join(", ")}`);
}
ok(fautes.length === 0 && Object.entries(EXCEPTIONS_LARGEUR).every(([f, re]) => re.test(lire(f))),
  `aucune largeur fixe de plus de 390 px dans ${E} (2 tableaux larges dans leur propre cadre défilant)${fautes.length ? ` — ${fautes.join(" ; ")}` : ""}`);

// ── 8. Ordinateur inchangé ───────────────────────────────────────────────────
ok(/etroit \? \{[^}]*\} : \{ whiteSpace: "nowrap", flexShrink: 0 \}/.test(BO) && /flex: 1, minWidth: 0, overflowX: "auto"/.test(BO),
  "ordinateur : barre d'onglets inchangée (une ligne)");
ok(/\{!etroit && <div style=\{\{ color: T\.textSub, fontSize: 12 \}\}>Ponctuels et éléments de paroi/.test(EQ) && /gap: etroit \? 0 : 8, alignItems: etroit \? "stretch" : "center"/.test(FR),
  "ordinateur : bibliothèque d'équipements et fiches A–F inchangées");

// ── 9. Composants courts, journal, workflow ──────────────────────────────────
for (const f of ["AvisOrdinateur.jsx", "etude/BarreOngletsEtude.jsx", "etude/BarreAvancement.jsx", "releve/FicheRubriques.jsx", "releve/EquipementsPlan.jsx",
  "contraintes/EcranContraintes.jsx", "modeB/EditeurVariante.jsx", "plan/PlanKonva.jsx"]) {
  const n = lire(`${E}/${f}`).split("\n").length;
  ok(n <= 250, `${f} : ${n} lignes (composant court, ≤ 250)`);
}
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-16" && /sur téléphone/i.test(x.titre));
ok(j && j.pages?.some((p) => p.id === "plan_v2") && /44 px/.test(j.quoi) && /pinçant/.test(j.quoi) && /sur ordinateur/.test(j.comment),
  "journal des mises à jour : entrée du 16/12/2026 (Profero Plan sur téléphone)");
const WF = lire(".github/workflows/verifications.yml");
const rapides2 = WF.slice(WF.indexOf("  rapides-2:"), WF.indexOf("  rapides-3:"));
ok((WF.match(/node scripts\/verif-plan-design-telephone\.mjs/g) || []).length === 1 && /run: node scripts\/verif-plan-design-telephone\.mjs/.test(rapides2),
  "workflow : une étape du lot rapides-2");

console.log(`verif-plan-design-telephone : OK (${nb} contrôles)`);
