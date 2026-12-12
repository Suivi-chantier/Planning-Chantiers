#!/usr/bin/env node
// Projet « appli mobile bureau » — tâche 6 : Retours du terrain et Notes des
// ouvriers sur téléphone.
//
//   node scripts/verif-mobile-retours-notes.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si les
// adaptations téléphone de ces deux pages disparaissent, si l'affichage
// ordinateur cesse d'être la branche par défaut, ou si l'entrée du Journal
// des MAJ manque. Node pur, aucune dépendance, aucun accès réseau.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

const retours = sansCommentaires(lire("src/Renovation/RetoursTerrain.jsx"));
const notes = sansCommentaires(lire("src/Renovation/PageNotesOuvriers.jsx"));

test("1. les deux pages utilisent le repère téléphone commun (useIsMobile de src/hooks.js)", () => {
  for (const [nom, code] of [["RetoursTerrain", retours], ["PageNotesOuvriers", notes]]) {
    assert.match(code, /import \{ useIsMobile \} from "\.\.\/hooks";/, `${nom} : import useIsMobile`);
    assert.match(code, /const isMobile = useIsMobile\(\);/, `${nom} : isMobile calculé`);
  }
});

test("2. Retours du terrain : la page porte son propre défilement (téléphone compris)", () => {
  const m = retours.match(/<div data-retours-terrain-defile style=\{\{([^}]*)/);
  assert.ok(m, "conteneur défilant présent");
  for (const p of [/flex: 1/, /minHeight: 0/, /minWidth: 0/, /overflowY: "auto"/, /WebkitOverflowScrolling: "touch"/]) {
    assert.match(m[1], p, `conteneur défilant : ${p}`);
  }
});

test("3. Retours du terrain : barre semaine / chantier repensée pour le téléphone, ordinateur inchangé", () => {
  assert.match(retours, /\{isMobile \? \(\s*<div data-retours-terrain-barre-mobile/, "branche téléphone");
  assert.match(retours, /\{boutonPrec\}\{libelleSemaine\}\{boutonSuiv\}\{boutonCetteSemaine\}\{choixChantier\}/, "barre ordinateur : mêmes éléments, même ordre");
  assert.match(retours, /const tactile = isMobile \? \{ minHeight: 40, minWidth: 40/, "flèches de semaine ≥ 40 px");
  assert.match(retours, /isMobile \? \{ marginLeft: 0, flex: 1, minWidth: 0, minHeight: 40, fontSize: 16 \}/, "choix du chantier en pleine largeur, 40 px, 16 px");
  assert.match(retours, /isMobile \? \{ minHeight: 40, flexShrink: 0 \}/, "« Cette semaine » ≥ 40 px");
});

test("4. Retours du terrain : rien de coupé sur téléphone (ouvrage, libellés « signalés plusieurs fois »)", () => {
  assert.match(retours, /\.\.\.\(mobile \? \{ overflowWrap: "anywhere" \}\s*: \{ display: "-webkit-box", WebkitLineClamp: 2/, "ouvrage en entier sur téléphone, 2 lignes sur ordinateur");
  assert.match(retours, /isMobile \? \{ minWidth: 0, overflowWrap: "anywhere" \} : \{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" \}/);
  assert.equal((retours.match(/<Element key=\{it\.cle\} it=\{it\} T=\{T\} mobile=\{isMobile\}>/g) || []).length, 3, "les 3 sections passent le mode téléphone");
});

test("5. Notes des ouvriers : défilement de la page autonome conservé, mode intégré (fiche chantier) intact", () => {
  assert.match(notes, /style=\{integre \? undefined : \{ flex: 1, minHeight: 0, minWidth: 0, overflowY: "auto", WebkitOverflowScrolling: "touch" \}\}/);
  assert.match(notes, /padding: integre \? 0 : \(isMobile \? "12px 12px 32px" : 20\)/, "intégré sans marge, autonome 20 px sur ordinateur");
  assert.match(notes, /const integre = !!chantierId;/);
  assert.match(notes, /\{!integre && \(\s*<select style=\{select\} value=\{chantierFiltre\}/, "filtre chantier seulement en page autonome");
});

test("6. Notes des ouvriers : filtres et boutons au doigt (≥ 40 px), filtres en pleine largeur", () => {
  assert.match(notes, /\.\.\.\(isMobile \? \{ flex: "1 1 100%", minWidth: 0, minHeight: 40, fontSize: 16 \} : null\)/, "selects types / chantiers / ouvriers");
  assert.match(notes, /\.\.\.\(isMobile \? \{ minHeight: 40, flex: "1 1 auto" \} : null\)/, "pastilles À traiter / Traitées / Toutes");
  assert.match(notes, /\.\.\.\(isMobile \? \{ flex: 1, justifyContent: "center", minHeight: 44, fontSize: FONT\.base\.size \} : null\)/, "Marquer traitée / Rouvrir");
  assert.match(notes, /\.\.\.\(isMobile \? \{ minHeight: 40 \} : null\),\s*\}\}><Icon as=\{chargement \? Loader : RefreshCw\}/, "Actualiser");
  assert.match(notes, /isMobile \? \{ minHeight: 40, margin: "-12px 0", textAlign: "left" \}/, "lien vers le chantier");
  assert.match(notes, /minWidth: isMobile \? 0 : 220/, "en-tête de note sans largeur minimale sur téléphone");
});

test("7. Notes des ouvriers : photos en grille, réponse en pleine largeur, textes ≥ 12 px", () => {
  assert.match(notes, /<div data-notes-photos style=\{mobile\s*\? \{ display: "grid", gridTemplateColumns: "repeat\(3, minmax\(0, 1fr\)\)"/);
  assert.match(notes, /mobile \? \{ width: "100%", height: "auto", aspectRatio: "1 \/ 1" \} : \{ width: 110, height: 110 \}/, "photo carrée, 110 px sur ordinateur");
  assert.match(notes, /onClick=\{\(\) => window\.open\(liens\[c\], "_blank"\)\}/, "toucher une photo l'ouvre en grand");
  assert.match(notes, /<div data-notes-reponse style=\{\{ display: "flex", gap: 8, \.\.\.\(mobile \? \{ flexDirection: "column", alignItems: "stretch" \} : \{ alignItems: "flex-end" \}\) \}\}>/);
  assert.match(notes, /\.\.\.\(mobile \? \{ fontSize: 16, width: "100%", boxSizing: "border-box" \} : null\)/, "zone de réponse 16 px (pas de zoom iPhone)");
  assert.match(notes, /\.\.\.\(mobile \? \{ minHeight: 44, justifyContent: "center", fontSize: FONT\.base\.size \} : null\)/, "bouton Répondre");
  assert.match(notes, /<DetailBureau note=\{n\} T=\{T\} acc=\{acc\} onMaj=\{maj\} mobile=\{isMobile\}\/>/);
  assert.match(notes, /\.\.\.\(mobile \? \{ whiteSpace: "normal", maxWidth: "100%", fontSize: FONT\.sm\.size \} : \{ whiteSpace: "nowrap" \}\)/, "pastilles lisibles et qui passent à la ligne");
  assert.equal((notes.match(/<Badge [^>]*mobile=\{isMobile\}>/g) || []).length, (notes.match(/<Badge /g) || []).length, "toutes les pastilles reçoivent le mode téléphone");
});

test("8. Notes des ouvriers : mêmes actions qu'avant (traiter, rouvrir, répondre, ouvrir le chantier)", () => {
  assert.match(notes, /onClick=\{\(\) => statut\(n, "traite"\)\}/);
  assert.match(notes, /onClick=\{\(\) => statut\(n, "lu"\)\}/);
  assert.match(notes, /<button onClick=\{repondre\}/);
  assert.match(notes, /onOuvrirChantier\(n\.chantier_id\)/);
  assert.match(notes, /if \(id && note\.statut_bureau === "nouveau"\) statut\(note, "lu"\);/, "ouvrir une note nouvelle la marque lue");
});

test("9. Journal des MAJ : entrée présente (cherchée par son titre), pages retours-terrain et notes-ouvriers", () => {
  const journal = lire("src/Renovation/journalMaj.js");
  const titre = "Retours du terrain et Notes des ouvriers : pensés pour le téléphone";
  const i = journal.indexOf(`titre: "${titre}"`);
  assert.ok(i >= 0, "entrée du journal présente");
  const bloc = journal.slice(journal.lastIndexOf("{", i), journal.indexOf("\n  },", i));
  assert.match(bloc, /type: "amelioration"/);
  assert.match(bloc, /\{ id: "retours-terrain", label: "Retours du terrain" \}/);
  assert.match(bloc, /\{ id: "notes-ouvriers", label: "Notes des ouvriers" \}/);
});

console.log(`\n${n} contrôles OK — Retours du terrain et Notes des ouvriers sur téléphone.`);
