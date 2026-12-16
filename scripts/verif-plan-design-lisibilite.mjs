#!/usr/bin/env node
// Vérifie la lisibilité de Profero Plan, alignée sur Rénovation (projet
// design-profero-plan, tâche 9, constats D5 et D6 de l'audit : textes de 11 à
// 12,5 px en gris pâle, encadrés imbriqués sur 3 à 4 niveaux).
//
//   node scripts/verif-plan-design-lisibilite.mjs
//
//   1. tailles de texte dans src/Division/ecrans (analyse du code des styles) :
//      aucune taille sous 12 px, seules les tailles de l'échelle (12 secondaire,
//      13 courant, 14, 15, 17, 18, 20) ; styles de base (boutons, tableaux,
//      messages, champs) à 13 px au moins ; plus de FONT.xs (11 px).
//      Exceptions documentées (EXCEPTIONS_TAILLE) : étiquettes dessinées SUR le
//      plan (composant Konva <Text>, dans le dessin, à l'échelle du plan), qui
//      ne sont pas du texte d'interface ;
//   2. graisses : celles de Rénovation (400 à 800) ;
//   3. contraste des textes secondaires ≥ 4,5:1 en clair ET en sombre (THEMES de
//      src/constants.js) : T.textSub sur le fond de page, les cartes et les
//      surlignages ; le gris T.textMuted (trop pâle, mesuré ici) n'est plus
//      utilisé que pour les boutons et options désactivés (EXCEPTIONS_GRIS) ;
//   4. encadrés : au plus 2 niveaux. Le contenu d'un onglet n'est plus encadré
//      (la barre d'onglets le délimite) ; un bâtiment est une section titrée
//      séparée par un trait, pas un encadré dans l'encadré. La profondeur réelle
//      est mesurée au banc (compte rendu de la tâche 9) : 3 → 2 ;
//   5. espacements : multiples de 4 px (SPACING) ; seuls 0 à 2 px restent permis
//      pour les ajustements fins (pastilles, soulignement de l'onglet actif) ;
//   6. composants courts, journal des MAJ, étape du workflow.
//
// Node pur, aucune base, aucun réseau.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };
const f2 = (x) => x.toFixed(2).replace(".", ",");

const DOSSIER = "src/Division/ecrans";
const fichiers = (dir) => readdirSync(join(racine, dir)).flatMap((f) => {
  const rel = `${dir}/${f}`;
  return statSync(join(racine, rel)).isDirectory() ? fichiers(rel) : /\.(jsx|js|mjs)$/.test(f) ? [rel] : [];
});
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;,{}()])\/\/[^\n]*/g, "$1");
const ECRANS = fichiers(DOSSIER);
const SOURCES = Object.fromEntries(ECRANS.map((f) => [f, sansCommentaires(lire(f))]));
ok(ECRANS.filter((f) => f.endsWith(".jsx")).length >= 50, `${ECRANS.length} fichiers lus dans ${DOSSIER}`);
const court = (f) => f.slice(DOSSIER.length + 1);

// ── 1. Tailles de texte ──────────────────────────────────────────────────────
const CONST = lire("src/constants.js");
const FONT = Object.fromEntries([...CONST.slice(CONST.indexOf("export const FONT")).split("};")[0]
  .matchAll(/(\w+):\s*\{ size: (\d+)/g)].map((m) => [m[1], Number(m[2])]));
ok(FONT.xs === 11 && FONT.sm === 12 && FONT.base === 14 && FONT.md === 15, `échelle FONT de Rénovation lue dans src/constants.js (xs 11, sm 12, base 14, md 15)`);
const ECHELLE = [12, 13, 14, 15, 17, 18, 20];
const MIN_SECONDAIRE = 12;
const MIN_COURANT = 13;
// Étiquettes dessinées dans le plan (Konva) : texte du dessin, pas de l'interface.
const EXCEPTIONS_TAILLE = Object.freeze({ konva: /<Text\b[^>]*fontSize=\{/ });
const surEtiquettePlan = (src, i) => src.slice(src.lastIndexOf("<", i), i).startsWith("<Text ");
const tailles = [];
const fautesTaille = [];
for (const [f, src] of Object.entries(SOURCES)) {
  for (const m of src.matchAll(/fontSize: ([^,}\n]+)/g)) {
    const expr = m[1].trim();
    let v = null;
    if (/^\d+(\.\d+)?$/.test(expr)) v = Number(expr);
    else if (/^FONT\.(\w+)\.size$/.test(expr)) v = FONT[/^FONT\.(\w+)\.size$/.exec(expr)[1]];
    else if (/^"inherit"$/.test(expr)) continue;
    else { fautesTaille.push(`${court(f)} : taille non lisible « ${expr} »`); continue; }
    tailles.push(v);
    if (!ECHELLE.includes(v)) fautesTaille.push(`${court(f)} : ${expr} (${v} px)`);
  }
  for (const m of src.matchAll(/fontSize=\{/g)) if (!surEtiquettePlan(src, m.index)) fautesTaille.push(`${court(f)} : fontSize={…} hors étiquette du plan`);
}
ok(tailles.length > 300, `${tailles.length} tailles de texte lues dans les styles des écrans`);
ok(fautesTaille.length === 0, `toutes les tailles sur l'échelle ${ECHELLE.join(" / ")} px, aucune sous ${MIN_SECONDAIRE} px${fautesTaille.length ? ` : ${fautesTaille.join(" ; ")}` : ""}`);
ok(Math.min(...tailles) >= MIN_SECONDAIRE && !Object.values(SOURCES).some((s) => /FONT\.xs\b/.test(s)),
  `plus petite taille d'interface ${Math.min(...tailles)} px (textes secondaires ≥ ${MIN_SECONDAIRE} px) ; FONT.xs (11 px) n'est plus utilisé`);
const etiquettesPlan = Object.entries(SOURCES).filter(([, s]) => EXCEPTIONS_TAILLE.konva.test(s)).map(([f]) => court(f));
ok(etiquettesPlan.length > 0 && etiquettesPlan.every((f) => /Konva|Saisie|Couche|Plan|Equipements|Superposition/.test(f)),
  `exception documentée : étiquettes dessinées sur le plan (Konva) dans ${etiquettesPlan.join(", ")}`);
const STYLES = SOURCES[`${DOSSIER}/stylesPlanV2.js`];
const taille = (nom) => { const m = new RegExp(`${nom}: [^\\n]*?fontSize: (\\d+)`).exec(STYLES); return m ? Number(m[1]) : null; };
ok(/baseBouton = \{[^}]*fontSize: 13/.test(STYLES) && taille("td") >= MIN_COURANT && taille("vide") >= MIN_COURANT && taille("erreur") >= MIN_COURANT
  && taille("input") >= MIN_COURANT && taille("onglet") === null && /fontWeight: actif \? 800 : 600, fontSize: 13/.test(STYLES),
  `texte courant ≥ ${MIN_COURANT} px : boutons 13, cellules de tableau ${taille("td")}, messages ${taille("vide")}, champs ${taille("input")}, onglets 13`);
ok(/label: \{[^}]*fontSize: FONT\.sm\.size/.test(STYLES) && /th: \{[^}]*fontSize: FONT\.sm\.size/.test(STYLES),
  "étiquettes de champ et en-têtes de tableau en capitales : FONT.sm (12 px) au lieu de FONT.xs (11 px)");

// ── 2. Graisses ──────────────────────────────────────────────────────────────
const graisses = Object.values(SOURCES).flatMap((s) => [...s.matchAll(/fontWeight: (\d+)/g)].map((m) => Number(m[1])));
ok(graisses.length > 50 && graisses.every((g) => [400, 500, 600, 700, 800].includes(g)), `graisses de Rénovation seulement (${[...new Set(graisses)].sort().join(", ")})`);

// ── 3. Contraste des textes secondaires ──────────────────────────────────────
const bloc = (nom) => {
  const m = new RegExp(`\\b${nom}:\\s*\\{([\\s\\S]*?)\\n\\s*\\},`).exec(CONST.slice(CONST.indexOf("export const THEMES")));
  assert.ok(m, `THEMES.${nom} introuvable`);
  return Object.fromEntries([...m[1].matchAll(/(\w+):"([^"]+)"/g)].map((x) => [x[1], x[2]]));
};
const THEMES = { clair: bloc("light"), sombre: bloc("dark") };
const rgba = (s) => {
  let m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return [...[0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)), 1];
  m = /^rgba?\(([^)]*)\)$/i.exec(s);
  assert.ok(m, `couleur illisible : ${s}`);
  const p = m[1].split(",").map(Number);
  return [p[0], p[1], p[2], p[3] ?? 1];
};
const surFond = (c, fond) => [0, 1, 2].map((i) => c[i] * c[3] + fond[i] * (1 - c[3])).concat(1);
const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contraste = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const C = await charger(`${DOSSIER}/couleursPlan.mjs`);
for (const theme of ["clair", "sombre"]) {
  const T = THEMES[theme];
  const page = rgba(T.bg); const carte = rgba(T.surface);
  const fonds = { page, carte, "carte surlignée": surFond(rgba(T.card), carte), "ligne surlignée": surFond(rgba(C.accentPlan(T).fond10), carte) };
  const mesures = Object.entries(fonds).map(([k, f]) => [k, contraste(rgba(T.textSub), f)]);
  const min = Math.min(...mesures.map((m) => m[1]));
  ok(min >= 4.5, `${theme} : texte secondaire T.textSub ${T.textSub} lisible, contraste ≥ 4,5:1 (minimum ${f2(min)}:1 — ${mesures.map(([k, v]) => `${k} ${f2(v)}`).join(", ")})`);
  const pale = Math.min(contraste(rgba(T.textMuted), page), contraste(rgba(T.textMuted), carte));
  ok(pale < 4.5, `${theme} : le gris pâle T.textMuted ${T.textMuted} (contraste ${f2(pale)}:1) est bien trop pâle pour du texte : réservé aux boutons désactivés`);
}
const EXCEPTIONS_GRIS = Object.freeze([
  [`${DOSSIER}/stylesPlanV2.js`, /const desactive = \{ \.\.\.baseBouton, border: `1px dashed \$\{T\.border\}`, background: "transparent", color: T\.textMuted, cursor: "not-allowed" \}/],
  [`${DOSSIER}/decoupes/ParametresGeneration.jsx`, /o\.inactif \? T\.textMuted : T\.text/],
]);
const gris = Object.entries(SOURCES).flatMap(([f, s]) => s.split("\n").filter((l) => /textMuted/.test(l))
  .filter((l) => !EXCEPTIONS_GRIS.some(([fe, re]) => fe === f && re.test(l))).map(() => court(f)));
ok(gris.length === 0 && EXCEPTIONS_GRIS.every(([f, re]) => re.test(SOURCES[f])),
  `T.textMuted seulement pour un bouton ou une option désactivés (${EXCEPTIONS_GRIS.length} exceptions)${gris.length ? ` — ailleurs : ${gris.join(", ")}` : ""}`);
ok(!/opacity: e\.archivee_le/.test(SOURCES[`${DOSSIER}/PagePlanV2.jsx`]) && /archivee_le \? "dashed" : "solid"/.test(SOURCES[`${DOSSIER}/PagePlanV2.jsx`]),
  "étude archivée : contour en tirets au lieu d'une ligne entière pâlie (texte secondaire à 0,7 d'opacité illisible)");
const textesPalis = Object.entries(SOURCES).flatMap(([f, s]) => [...s.matchAll(/opacity: (0\.\d+)/g)].filter((m) => Number(m[1]) < 0.7).map(() => court(f)));
ok(textesPalis.length === 0, "aucun texte pâli sous 0,7 d'opacité (le texte normal à 0,7 reste ≥ 4,5:1)");

// ── 4. Encadrés : au plus 2 niveaux ──────────────────────────────────────────
const CO = SOURCES[`${DOSSIER}/etude/ContenuOngletEtude.jsx`];
ok(/<div style=\{s\.contenuOnglet\} data-plan-v2-releve=/.test(CO) && /<div style=\{s\.contenuOnglet\} data-plan-v2-plan-ouvert=/.test(CO)
  && !/style=\{s\.card\} data-plan-v2-(releve|plan-ouvert)/.test(CO),
  "contenu des onglets Plan, Relevé technique, Découpe, Usages, Export : plus encadré (la barre d'onglets le délimite) — un niveau d'encadré de moins");
const contenu = /contenuOnglet: \{([^}]*)\}/.exec(STYLES)?.[1] ?? "x";
const section = /sectionTitre: \{(.*)\},$/m.exec(STYLES)?.[1] ?? "x";
ok(!/border|background|boxShadow|borderRadius/.test(contenu) && /^ borderTop: `1px solid \$\{T\.border\}`, paddingTop: SPACING\.md, marginTop: SPACING\.md $/.test(section),
  "styles : contenu d'onglet sans cadre ni fond ; section = trait au-dessus et titre, sans cadre");
const BB = SOURCES[`${DOSSIER}/BlocBatiments.jsx`];
ok(/<div key=\{b\.id\} style=\{s\.sectionTitre\} data-plan-v2-batiment=\{b\.id\}>/.test(BB) && /<div style=\{s\.card\}>/.test(BB),
  "onglet Niveaux : « Bâtiments et niveaux » (encadré) › bâtiment (section titrée, sans cadre) › carte du niveau = 2 niveaux d'encadrés au lieu de 3");

// ── 5. Espacements ───────────────────────────────────────────────────────────
const PROPS = "padding|paddingTop|paddingBottom|paddingLeft|paddingRight|margin|marginTop|marginBottom|marginLeft|marginRight|gap|rowGap|columnGap";
const valeurs = [];
const fautesEsp = [];
for (const [f, src] of Object.entries(SOURCES)) {
  if (!/\.(jsx|js)$/.test(f)) continue;
  for (const m of src.matchAll(new RegExp(`\\b(${PROPS}): (-?\\d+)(?![\\d.])`, "g"))) valeurs.push([f, Number(m[2])]);
  for (const m of src.matchAll(new RegExp(`\\b(${PROPS}): "([^"]+)"`, "g"))) for (const x of m[2].matchAll(/(-?\d+)px/g)) valeurs.push([f, Number(x[1])]);
  for (const m of src.matchAll(/paddingLeft: b\.sous \? (\d+) : (\d+)/g)) valeurs.push([f, Number(m[1])], [f, Number(m[2])]);
}
for (const [f, v] of valeurs) if (Math.abs(v) > 2 && v % 4 !== 0) fautesEsp.push(`${court(f)} : ${v}`);
ok(valeurs.length > 400 && fautesEsp.length === 0,
  `${valeurs.length} espacements lus : multiples de 4 px (SPACING), 0 à 2 px pour les ajustements fins${fautesEsp.length ? ` — hors grille : ${fautesEsp.join(" ; ")}` : ""}`);

// ── 6. Composants courts, journal, workflow ──────────────────────────────────
const longs = ECRANS.filter((f) => f.endsWith(".jsx")).map((f) => [f, lire(f).split("\n").length]).filter(([, n]) => n > 250);
ok(longs.length === 0, `composants courts : aucun écran .jsx au-delà de 250 lignes${longs.length ? ` (${longs.map(([f, n]) => `${court(f)} ${n}`).join(", ")})` : ""}`);
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-16" && /écrans plus lisibles/i.test(x.titre));
ok(j && j.pages?.some((p) => p.id === "plan_v2") && /13/.test(j.quoi) && /encadr/.test(j.quoi), "journal des mises à jour : entrée du 16/12/2026 (écrans plus lisibles)");
const WF = lire(".github/workflows/verifications.yml");
const rapides2 = WF.slice(WF.indexOf("  rapides-2:"), WF.indexOf("  rapides-3:"));
ok((WF.match(/node scripts\/verif-plan-design-lisibilite\.mjs/g) || []).length === 1 && /run: node scripts\/verif-plan-design-lisibilite\.mjs/.test(rapides2),
  "workflow : une étape du lot rapides-2");

console.log(`verif-plan-design-lisibilite : OK (${nb} contrôles)`);
