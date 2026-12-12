#!/usr/bin/env node
// Vérifie que les adaptations téléphone des pages « Notes & To-do »
// (notes-todo) et « Scanner un document » (capture-cmd) sont toujours là.
//
//   node scripts/verif-mobile-notes-todo-scanner.mjs
//
// Contrôles statiques (lecture des fichiers source), Node pur, sans réseau.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");

const erreurs = [];
const verifier = (ok, message) => { if (!ok) erreurs.push(message); };

// ── Notes & To-do ─────────────────────────────────────────────────────────────
const notes = lire("src/Renovation/NotesEtTodo.jsx");
verifier(/import\s*\{[^}]*\buseIsMobile\b[^}]*\}\s*from\s*"\.\.\/hooks"/.test(notes),
  "NotesEtTodo.jsx : useIsMobile n'est plus importé (détection téléphone perdue).");
verifier(/const isMobile = useIsMobile\(\)/.test(notes),
  "NotesEtTodo.jsx : la page ne calcule plus isMobile.");
verifier(/data-ntd-defilement/.test(notes) && /flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch"/.test(notes),
  "NotesEtTodo.jsx : le conteneur défilant de la page (flex 1, minHeight 0, overflowY auto) a disparu.");
verifier(/\.ntd-page\{padding:14px 12px 96px!important\}/.test(notes),
  "NotesEtTodo.jsx : la marge basse sous la liste (bouton flottant « Mes tâches ») a disparu.");
verifier(/const CIBLE_MOBILE = \{ minHeight: 40, minWidth: 40 \}/.test(notes),
  "NotesEtTodo.jsx : la cible tactile de 40 px (CIBLE_MOBILE) a disparu.");
verifier(/const CHAMP_MOBILE = \{ minHeight: 42, fontSize: 16 \}/.test(notes),
  "NotesEtTodo.jsx : les champs en 16 px (anti-zoom iOS, CHAMP_MOBILE) ont disparu.");
verifier(/width: 44, height: 44, flexShrink: 0, padding: 0, margin: 0/.test(notes),
  "NotesEtTodo.jsx : la case à cocher de 44 px sur téléphone a disparu.");
verifier((notes.match(/mobile=\{isMobile\}/g) || []).length >= 3
  && (notes.match(/mobile=\{mobile\}/g) || []).length >= 2,
  "NotesEtTodo.jsx : la détection téléphone n'est plus transmise aux tâches et aux sélecteurs.");
verifier(/aria-label="Modifier"/.test(notes) && /aria-label="Supprimer"/.test(notes)
  && (notes.match(/width: 44, height: 44, justifyContent: "center", opacity/g) || []).length >= 2,
  "NotesEtTodo.jsx : les boutons Modifier / Supprimer de 44 px sur téléphone ont disparu.");
verifier(/onMouseLeave=\{mobile \? undefined :/.test(notes),
  "NotesEtTodo.jsx : le survol (souris) s'applique de nouveau au doigt et ré-estompe les boutons.");

// ── Scanner un document ──────────────────────────────────────────────────────
const scan = lire("src/Renovation/CaptureCommandeMobile.jsx");
verifier(/flex: 1, minHeight: 0, overflowY: "auto"/.test(scan),
  "CaptureCommandeMobile.jsx : le conteneur défilant de la page a disparu.");
verifier(/data-scan-retirer-page[^>]*width: 40, height: 40/.test(scan),
  "CaptureCommandeMobile.jsx : la zone de 40 px pour retirer une page photographiée a disparu.");
verifier(/width: isMobile \? 44 : 38, height: isMobile \? 44 : 38/.test(scan),
  "CaptureCommandeMobile.jsx : le bouton retour de 44 px sur téléphone a disparu.");
verifier(/const tailleBoutonEntete = isMobile \? 44 : 34/.test(scan)
  && (scan.match(/width: tailleBoutonEntete, height: tailleBoutonEntete/g) || []).length >= 3,
  "CaptureCommandeMobile.jsx : les boutons d'en-tête de 44 px de la fiche d'une saisie ont disparu.");

// ── Journal des mises à jour ─────────────────────────────────────────────────
const journal = lire("src/Renovation/journalMaj.js");
const TITRE = "Notes & To-do et Scanner un document sur téléphone : tout se coche et se modifie au doigt";
const i = journal.indexOf(`titre: "${TITRE}"`);
verifier(i >= 0, `journalMaj.js : l'entrée « ${TITRE} » est introuvable.`);
if (i >= 0) {
  const bloc = journal.slice(journal.lastIndexOf("\n  {", i), journal.indexOf("\n  },", i));
  verifier(/id: "notes-todo"/.test(bloc) && /id: "capture-cmd"/.test(bloc),
    "journalMaj.js : l'entrée du journal ne cite plus les pages notes-todo et capture-cmd.");
  verifier(/type: "amelioration"/.test(bloc), "journalMaj.js : l'entrée du journal n'est plus de type « amelioration ».");
}

if (erreurs.length) {
  console.error(`ÉCHEC — adaptations téléphone Notes & To-do / Scanner un document (${erreurs.length}) :`);
  for (const e of erreurs) console.error(" - " + e);
  process.exit(1);
}
console.log("OK — adaptations téléphone Notes & To-do / Scanner un document présentes.");
