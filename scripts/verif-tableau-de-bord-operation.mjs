// Vérifie le Tableau de bord de la page Opération, partie Photo et avancement,
// Localisation et notes, Check-list / to-do (projet refonte-page-operation-
// fiche-chantier, tâche 3).
// Aucun réseau, aucune base : exemples issus des tests, données fictives.
//   node scripts/verif-tableau-de-bord-operation.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  choisirPhotoOperation, htmlNoteVersTexte, notesParLogement, todosOperation, estEnRetard,
  nouvelleTodo, patchCoche,
} from "../src/Renovation/tableauDeBordOperation.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

const logs = [
  { id: "a", nom: "LOGEMENT A", couleur: "#111111" },
  { id: "b", nom: "LOGEMENT B", couleur: "#222222" },
  { id: "c", nom: "LOGEMENT C" },
];

test("1. module pur : ni Supabase, ni horloge ; façade .js présente", () => {
  const s = sansCommentaires(lire("src/Renovation/tableauDeBordOperation.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun import Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(|Math\.random/.test(s), "aucune horloge, aucun hasard");
  assert.ok(!/\.from\s*\(\s*["']|\.rpc\s*\(/.test(s), "aucun accès base");
  assert.match(lire("src/Renovation/tableauDeBordOperation.js"), /export \* from "\.\/tableauDeBordOperation\.mjs"/);
});

test("2. photo : celle de l'opération d'abord, sinon le premier logement qui en a une, nommé", () => {
  assert.equal(choisirPhotoOperation({ chantiersOp: logs, photoParChantier: {} }), null, "aucune photo → null (cadre « Pas encore de photo »)");
  const p = choisirPhotoOperation({ chantiersOp: logs, photoParChantier: { b: "https://x/b.jpg", c: "https://x/c.jpg" } });
  assert.deepEqual(p, { url: "https://x/b.jpg", source: "logement", chantierId: "b", chantierNom: "LOGEMENT B" });
  const o = choisirPhotoOperation({ photoOperation: "https://x/op.jpg", chantiersOp: logs, photoParChantier: { a: "https://x/a.jpg" } });
  assert.equal(o.source, "operation");
  assert.equal(choisirPhotoOperation({ chantiersOp: logs, photoParChantier: { a: "  " } }), null, "URL vide ignorée");
});

test("3. notes : HTML de la fiche lu en texte, regroupé par logement, vides comptés à part", () => {
  assert.equal(htmlNoteVersTexte("<b>Clés</b> chez le gardien<br>Code&nbsp;: 12&amp;34<div>Ligne 2</div>"),
    "Clés chez le gardien\nCode : 12&34\nLigne 2");
  assert.equal(htmlNoteVersTexte("<div><br></div>"), "", "note réduite à des balises = vide");
  assert.equal(htmlNoteVersTexte(null), "");
  const r = notesParLogement(logs, [
    { chantier_id: "b", contenu: "<i>Accès</i> par la cour", updated_at: "2026-12-01T10:00:00Z" },
    { chantier_id: "c", contenu: "<br>" },
    { chantier_id: "z", contenu: "Autre opération" },
  ]);
  assert.deepEqual(r.avecNote.map((x) => [x.chantierId, x.texte]), [["b", "Accès par la cour"]]);
  assert.deepEqual(r.sansNote.map((x) => x.chantierId), ["a", "c"]);
});

test("4. to-do : seulement celles des logements, non faites d'abord (retard, priorité, échéance), faites ensuite", () => {
  const todos = [
    { id: "1", texte: "sans chantier", fait: false },
    { id: "2", texte: "autre opération", chantier_id: "z", fait: false },
    { id: "3", texte: "normale sans échéance", chantier_id: "a", fait: false, priorite: "normale", created_at: "2026-12-01" },
    { id: "4", texte: "haute", chantier_id: "b", fait: false, priorite: "haute" },
    { id: "5", texte: "en retard basse", chantier_id: "a", fait: false, priorite: "basse", date_limite: "2026-12-01" },
    { id: "6", texte: "normale échéance proche", chantier_id: "c", fait: false, priorite: "normale", date_limite: "2026-12-10" },
    { id: "7", texte: "faite ancienne", chantier_id: "a", fait: true, fait_le: "2026-11-01T08:00:00Z" },
    { id: "8", texte: "faite récente", chantier_id: "b", fait: true, fait_le: "2026-12-02T08:00:00Z" },
  ];
  const { ouvertes, faites } = todosOperation(todos, ["a", "b", "c"], "2026-12-05");
  assert.deepEqual(ouvertes.map((t) => t.id), ["5", "4", "6", "3"]);
  assert.deepEqual(faites.map((t) => t.id), ["8", "7"]);
  assert.ok(estEnRetard(todos[4], "2026-12-05"));
  assert.ok(!estEnRetard({ ...todos[4], fait: true }, "2026-12-05"), "une to-do faite n'est jamais en retard");
  const vide = todosOperation([], ["a"], "2026-12-05");
  assert.equal(vide.ouvertes.length + vide.faites.length, 0);
});

test("5. une to-do ajoutée depuis l'opération a la forme exacte de Notes & To-do", () => {
  const t = nouvelleTodo({
    id: "x1", maintenant: "2026-12-05T09:00:00.000Z", texte: "  Poser la VMC ", priorite: "haute",
    assignes: [{ email: "p@ex.fr", nom: "P" }], date_limite: "2026-12-12", echeance_type: "fin_semaine",
    note: "", chantier: { id: "a", nom: "LOGEMENT A", couleur: "#111111" }, auteurEmail: "moi@ex.fr", auteurNom: "Moi",
  });
  assert.deepEqual(t, {
    id: "x1", texte: "Poser la VMC", priorite: "haute", fait: false, created_at: "2026-12-05T09:00:00.000Z",
    created_by_email: "moi@ex.fr", created_by_nom: "Moi",
    assignes: [{ email: "p@ex.fr", nom: "P" }], assigne_email: "p@ex.fr", assigne_nom: "P",
    date_limite: "2026-12-12", echeance_type: "fin_semaine", note: null,
    chantier_id: "a", chantier_nom: "LOGEMENT A", chantier_couleur: "#111111",
  });
  const s = nouvelleTodo({ id: "x2", maintenant: "m", texte: "t", chantier: null });
  assert.equal(s.assignes, null);
  assert.equal(s.echeance_type, null, "pas de date limite → pas de type d'échéance");
  assert.deepEqual(patchCoche(true, { email: "e", nom: "N", maintenant: "m" }), { fait: true, fait_le: "m", fait_par_email: "e", fait_par_nom: "N" });
  assert.deepEqual(patchCoche(false, {}), { fait: false, fait_le: null, fait_par_email: null, fait_par_nom: null });
});

test("6. mêmes écritures partout : Notes & To-do, bulle « Mes tâches », page Opération", () => {
  const notes = lire("src/Renovation/NotesEtTodo.jsx");
  assert.match(notes, /nouvelleTodo\(\{/, "Notes & To-do construit ses to-do avec le module partagé");
  assert.match(notes, /patchCoche\(devientFait/, "et les coche avec le même patch");
  const bulle = lire("src/Renovation/BulleTodo.jsx");
  assert.match(bulle, /modifierTodos\(/, "la bulle écrit via todosDonnees.js");
  // Refonte fiche chantier (tâche 7) : la check-list est sortie de
  // LocalisationNotesOperation dans ChecklistTodosChantiers, partagé avec la
  // fiche chantier. Mêmes contrôles, sur le composant partagé.
  const loc = sansCommentaires(lire("src/Renovation/LocalisationNotesOperation.jsx"));
  assert.match(loc, /<ChecklistTodosChantiers T=\{T\} acc=\{acc\} chantiers=\{chantiersOp\} portee="operation"/, "la page Opération affiche la check-list partagée");
  assert.match(loc, /Notes illisibles/);
  const ui = sansCommentaires(lire("src/Renovation/ChecklistTodosChantiers.jsx"));
  assert.match(ui, /modifierTodos\(/);
  assert.match(ui, /nouvelleTodo\(\{/);
  assert.match(ui, /patchCoche\(devientFait/);
  assert.match(ui, /envoyerEmailsTerminee\(/, "clôture : les assignés sont prévenus comme dans Notes & To-do");
  assert.ok(!/\.upsert\(/.test(ui) && !/planning_config/.test(ui), "aucune écriture parallèle dans la page Opération");
  assert.match(ui, /Aucune to-do pour cette opération/);
  assert.match(ui, /To-do illisibles/, "erreur de lecture affichée, jamais une liste vide");
  const donnees = lire("src/Renovation/todosDonnees.js");
  assert.match(donnees, /KEY_TODOS = "bloc_todos"/);
  assert.match(donnees, /\.from\("planning_config"\)\.select\("value"\)\.eq\("key", KEY_TODOS\)/, "relit la liste avant de l'écrire");
});

test("7. droits inchangés : to-do réservées à la page Notes & To-do, notes et photo aux fiches chantier", () => {
  const app = lire("src/App.jsx");
  assert.match(app, /<PageOperations [^\n]*peutVoirTodos=\{canAccess\(role,"notes-todo"\)\}/);
  const ui = lire("src/Renovation/LocalisationNotesOperation.jsx");
  assert.match(ui, /const peutVoirNotes = !!onOpenChantier;/);
  // Tâche 7 : la condition d'accès aux to-do vit dans le composant partagé,
  // qui reçoit peutVoirTodos de la page Opération.
  assert.match(ui, /peutVoirTodos=\{peutVoirTodos\}/);
  assert.match(lire("src/Renovation/ChecklistTodosChantiers.jsx"), /!peutVoirTodos \?/);
});

test("8. page Opération : ordre du Tableau de bord, même avancement que l'onglet Financier", () => {
  const page = sansCommentaires(lire("src/Renovation/PageOperations.jsx"));
  const iTdb = page.indexOf('onglet === "tableau-de-bord" ?');
  const iSyn = page.indexOf("<SyntheseCycleVieOperation ");
  const iQcd = page.indexOf("<BandeauQCDOperation ");
  const iPhoto = page.indexOf("Photo du bâtiment");
  const iLoc = page.indexOf("<LocalisationNotesOperation ");
  assert.ok(iTdb > 0 && iSyn > iTdb && iQcd > iSyn && iPhoto > iQcd && iLoc > iPhoto,
    "ordre : cycle de vie → QCD → photo et avancement → localisation et notes");
  assert.match(page, /trouverPhasage\(etat\.tousPhasages \|\| \[\], c\)/, "photo retrouvée comme sur la fiche");
  assert.match(page, /ph\?\.photo_batiment/);
  assert.match(page, /Pas encore de photo du bâtiment/);
  const libelle = "Avancement de l'opération <span style={{ fontWeight: 500, color: textMuted }}>(pondéré par le vendu HT de chaque logement)</span>";
  assert.equal(page.split(libelle).length - 1, 2, "même libellé dans le Tableau de bord et l'onglet Financier");
  assert.equal(page.split("<ProgressBar value={agg.avancement} color={op.couleur} height={8}/>").length - 1, 2, "même valeur agg.avancement");
  assert.match(page, /info\.avancement/, "avancement par logement = celui de la liste (brut.avancementChantier)");
});

test("9. localisation : même composant pour la fiche chantier et l'opération", () => {
  const fiche = lire("src/Renovation/PageChantiers.jsx");
  assert.match(fiche, /<CarteLocalisation T=\{T\} acc=\{acc\} lat=\{adresseGeo\.lat\} lon=\{adresseGeo\.lon\}\/>/);
  assert.ok(!fiche.includes("map_action=pano"), "plus de copie du rendu dans la fiche");
  const ui = lire("src/Renovation/LocalisationNotesOperation.jsx");
  assert.match(ui, /<CarteLocalisation T=\{T\} acc=\{acc\} adresse=\{op\.adresse\}\/>/);
  assert.match(ui, /Adresse non renseignée/);
  const carte = lire("src/Renovation/CarteLocalisation.jsx");
  assert.match(carte, /https:\/\/www\.google\.com\/maps\?q=\$\{cible\}&z=17&output=embed/, "même carte que la fiche");
});

console.log(`\n${n} vérifications passées.`);
