// Vérifie le menu horizontal de la fiche chantier (projet
// refonte-page-operation-fiche-chantier, tâche 7) :
//   - module pur ongletsFicheChantier.mjs (ordre des onglets, onglet demandé) ;
//   - en-tête, bandeau de la fiche sécurité et modales AU-DESSUS du menu ;
//   - Tableau de bord dans l'ordre Cycle de vie → QCD → Photo et avancement →
//     Localisation et notes (+ check-list) ;
//   - inventaire : chaque section d'avant la tâche est présente une fois,
//     dans son onglet (aucune section perdue) ;
//   - navigation : les pages qui ouvrent la fiche arrivent sur le bon onglet ;
//   - droits inchangés, règles des hooks respectées.
// Aucun réseau, aucune base : lecture des sources seulement.
//   node scripts/verif-fiche-chantier-onglets.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ONGLETS_FICHE_CHANTIER, ONGLET_FICHE_DEFAUT, ongletFicheValide } from "../src/Renovation/ongletsFicheChantier.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

// Source brute : la fiche contient des chaînes « image/* » qui fausseraient le
// retrait naïf des commentaires.
const page = lire("src/Renovation/PageChantiers.jsx");
const vue = page.slice(page.indexOf("// ─── VUE DÉTAILLÉE"), page.indexOf("{/* Lightbox galerie */}"));
const pos = (motif) => { const i = vue.indexOf(motif); assert.ok(i >= 0, `présent dans la fiche : ${motif}`); return i; };

const ORDRE = ["tableau-de-bord", "facturation", "financier", "photo", "suivi-terrain"];
// Bornes de chaque onglet dans la vue détaillée.
const debut = Object.fromEntries(ORDRE.map((id) => [id, pos(`ongletFiche === "${id}" && (<>`)]));
const fin = Object.fromEntries(ORDRE.map((id, i) => [id, i + 1 < ORDRE.length ? debut[ORDRE[i + 1]] : vue.lastIndexOf("</>)}") + 5]));
const iMenu = pos("<MenuOngletsHorizontal ");

test("1. module pur : ni Supabase, ni horloge ; façade .js présente", () => {
  const s = sansCommentaires(lire("src/Renovation/ongletsFicheChantier.mjs"));
  assert.ok(!/supabase|fetch\(|Date\.now|new Date\(/.test(s));
  assert.ok(!/^import /m.test(s), "aucun import");
  assert.match(lire("src/Renovation/ongletsFicheChantier.js"), /export \* from "\.\/ongletsFicheChantier\.mjs"/);
});

test("2. ordre des onglets : Tableau de bord · Facturation · Financier · Photo · Suivi terrain", () => {
  assert.deepEqual(ONGLETS_FICHE_CHANTIER.map((o) => o.id), ORDRE);
  assert.deepEqual(ONGLETS_FICHE_CHANTIER.map((o) => o.label), ["Tableau de bord", "Facturation", "Financier", "Photo", "Suivi terrain"]);
  assert.ok(!ONGLETS_FICHE_CHANTIER.some((o) => /divers/i.test(o.label)), "pas d'onglet « Divers »");
  assert.equal(ONGLET_FICHE_DEFAUT, "tableau-de-bord");
  // Mêmes libellés que la page Opération pour les onglets communs.
  const ops = lire("src/Renovation/PageOperations.jsx");
  for (const [id, label] of [["tableau-de-bord", "Tableau de bord"], ["facturation", "Facturation"], ["financier", "Financier"], ["photo", "Photo"]]) {
    assert.ok(ops.includes(`id: "${id}", label: "${label}"`), `page Opération : ${label}`);
  }
  // Les blocs d'onglets de la fiche suivent le même ordre.
  ORDRE.reduce((prec, id) => { assert.ok(debut[id] > prec, `onglet ${id} à sa place`); return debut[id]; }, iMenu);
});

test("3. onglet demandé : connu → appliqué ; absent ou inconnu → Tableau de bord", () => {
  assert.equal(ongletFicheValide("facturation"), "facturation");
  assert.equal(ongletFicheValide(" Photo "), "photo");
  assert.equal(ongletFicheValide("financier"), "financier");
  for (const x of [null, undefined, "", "divers", 42, {}, "chemin-de-fer"]) assert.equal(ongletFicheValide(x), "tableau-de-bord", String(x));
});

test("4. même menu que la page Opération, à la place des onglets réservés au téléphone", () => {
  assert.match(page, /import MenuOngletsHorizontal from "\.\/MenuOngletsHorizontal\.jsx";/);
  assert.match(page, /<MenuOngletsHorizontal T=\{T\} acc=\{acc\} actif=\{ongletFiche\} onChange=\{setOngletFiche\}/);
  assert.match(page, /onglets=\{ONGLETS_FICHE_CHANTIER\.map\(/);
  assert.match(page, /role="tabpanel" aria-labelledby=\{`onglet-\$\{ongletFiche\}`\}/);
  assert.ok(!/<MobileTabs /.test(page), "plus d'onglets « Aperçu / Finances / Suivi » réservés au téléphone");
  assert.ok(!/isMobile \|\| detailTab|detailTab/.test(page), "plus d'affichage conditionné au téléphone");
  assert.match(page, /useState\(\(\) => ongletFicheValide\(ongletDemande\)\)/, "s'ouvre sur l'onglet demandé");
});

test("5. en-tête, bandeau sécurité et modales au-dessus du menu, visibles quel que soit l'onglet", () => {
  for (const m of ['aria-label="Fil d', "Préparation PDF", "<StatutBadge statut={getStatut(selectedChantier, selectedPhasage)}/>",
    "<BandeauFicheSecurite ", "<ModaleDemarrageBloque ", "<FicheSecuriteChantier ",
    "<ModaleEnvoiDocument ", "{showLierPhasage && ("]) {
    assert.ok(pos(m) < iMenu, `au-dessus du menu : ${m}`);
  }
});

test("6. Tableau de bord : Cycle de vie → QCD → Photo et avancement → Localisation et notes", () => {
  const marques = ["<FriseCycleVie ", "<BandeauQCD ", "Photo du bâtiment", "Avancement global",
    "<Icon as={MapPin} size={13}/> Localisation", "<NotesChantier ", "<ChecklistTodosChantiers "];
  let prec = debut["tableau-de-bord"];
  for (const m of marques) {
    const i = pos(m);
    assert.ok(i > prec && i < fin["tableau-de-bord"], `ordre du Tableau de bord : ${m}`);
    prec = i;
  }
});

// Inventaire AVANT la tâche (sections de la fiche, desktop et onglets
// téléphone) → onglet d'arrivée. Aucune ne doit manquer.
const INVENTAIRE = {
  "tableau-de-bord": ["<FriseCycleVie ", "<BandeauQCD ", "Photo du bâtiment", "Avancement global", "onClick={() => setShowLierPhasage(true)}",
    "<Icon as={MapPin} size={13}/> Localisation", "Notes du chantier", "<NotesChantier ", "<ChecklistTodosChantiers ", "<PageNotesOuvriers "],
  facturation: ["<FacturationChantier ", "Facturation indisponible"],
  financier: ["<BlocReferenceFinanciere ", "Suivi des heures par ouvrage", "Finances du chantier", "Budget prévisionnel & suivi des coûts"],
  // Tâche 8 : la galerie « Photos des équipes » est celle de la page Opération,
  // filtrée sur le chantier (voir verif-fiche-chantier-onglets-t8.mjs).
  photo: ["<PhotosOperation "],
  "suivi-terrain": ["Derniers comptes rendus client", "Activité équipe récente", "<PageSuggestionsMateriaux "],
};

test("7. inventaire : chaque section d'avant est présente, dans son onglet", () => {
  for (const [onglet, marques] of Object.entries(INVENTAIRE)) {
    for (const m of marques) {
      const i = pos(m);
      assert.ok(i > debut[onglet] && i < fin[onglet], `« ${m} » dans l'onglet ${onglet}`);
    }
  }
  for (const m of ["<FriseCycleVie ", "<BandeauQCD ", "<FacturationChantier ", "<BlocReferenceFinanciere ", "<NotesChantier ",
    "<PageNotesOuvriers ", "<PageSuggestionsMateriaux ", "<ChecklistTodosChantiers "]) {
    assert.equal(vue.split(m).length - 1, 1, `${m} une seule fois`);
  }
});

test("8. blocs déplacés sans modification : mêmes branchements qu'avant", () => {
  // Tâche 11 : le bloc reçoit en plus la courbe « Production générée » lue
  // par la fiche (mêmes relevés, partagés avec la case du bandeau).
  assert.match(page, /<BlocReferenceFinanciere T=\{T\} chantierId=\{selected\} chantierNom=\{selectedChantier\?\.nom \|\| ""\}\s+phasage=\{phasageAvecCycleVie\} finance=\{finances\?\.fin \|\| null\} auteur=\{auteurCV\}\s+cibleReference=\{cibleReferenceFin\} production=\{productionFiche\.production\} erreurReleves=\{productionFiche\.erreur\}\/>/);
  assert.match(page, /<FacturationChantier T=\{T\} chantierId=\{cvChantierId\} phasageId=\{selectedPhasage\.id\}/);
  // Tâche 11 : la facturation lue par la fiche est transmise au bloc (même résultat que le bandeau).
  assert.match(page, /phasageId=\{selectedPhasage\.id\} lecture=\{lectureFact\}/);
  assert.match(page, /<BandeauQCD qcd=\{qcd\} overrides=\{qcdOverrides\} sansPhasage=\{!selectedPhasage\}/);
  assert.match(page, /\{finances && finances\.prixVendu > 0 && \(/, "Finances du chantier : même condition");
  assert.match(page, /\{heuresParOuvrage\.length > 0 && \(/, "Suivi des heures : même condition");
  assert.match(page, /\{rapportsEquipe\.length > 0 && \(/, "Activité équipe : même condition");
});

test("9. règles des hooks : aucun hook appelé dans les onglets", () => {
  assert.ok(!/\buse[A-Z]\w*\(/.test(vue.slice(iMenu)), "aucun use…() dans le rendu des onglets");
});

test("10. check-list partagée avec la page Opération, même condition d'accès", () => {
  const ck = sansCommentaires(lire("src/Renovation/ChecklistTodosChantiers.jsx"));
  assert.match(ck, /!peutVoirTodos \?/);
  assert.match(ck, /todosOperation\(todos\.liste/, "même filtre que la page Opération (chantier_id)");
  assert.match(ck, /modifierTodos\(/);
  assert.match(ck, /To-do illisibles/, "erreur de lecture affichée, jamais une liste vide");
  assert.match(ck, /Aucune to-do pour ce chantier/);
  assert.match(page, /portee="chantier"\s+peutVoirTodos=\{peutVoirTodos\} profil=\{profil\}/);
  assert.match(sansCommentaires(lire("src/Renovation/LocalisationNotesOperation.jsx")), /<ChecklistTodosChantiers /);
  const app = lire("src/App.jsx");
  assert.match(app, /<PageChantiers [^\n]*peutVoirTodos=\{canAccess\(role,"notes-todo"\)\}/, "lecture d'un droit existant");
  assert.match(app, /<PageOperations [^\n]*peutVoirTodos=\{canAccess\(role,"notes-todo"\)\}/);
  assert.ok(!/ongletsFicheChantier|suivi-terrain|ChecklistTodos/.test(lire("src/access.js")), "droits d'accès inchangés");
});

test("11. navigation : chaque point d'entrée arrive sur le bon onglet", () => {
  const app = lire("src/App.jsx");
  assert.match(app, /const ouvrirFicheChantier = \(chantierId, onglet = null\) => \{/);
  assert.match(app, /initialSelectedId=\{actif\?chantierToOpen:null\} ongletDemande=\{actif\?ongletFicheToOpen:null\}/);
  assert.match(app, /setChantierToOpen\(null\); setOngletFicheToOpen\(null\);/, "onglet remis à zéro avec le chantier");
  assert.match(app, /<PageAlertes [^\n]*ouvrirFicheChantier\(a\.chantierId,"financier"\)/, "alerte de marge → Financier");
  assert.match(app, /ouvrirFicheChantier\(chantier, onglet\)/, "notification : onglet lu dans le lien");
  assert.match(app, /params\.delete\("onglet"\)/);
  assert.match(lire("src/Renovation/FacturationOperation.jsx"), /onOpenChantier\(l\.id, "facturation"\)/, "« Gérer sur la fiche » → Facturation");
  assert.match(lire("src/Renovation/PhotosOperation.jsx"), /onOpenChantier\(l\.id, "photo"\)/, "« Voir la fiche » → Photo");
  assert.match(lire("src/Renovation/factureAEmettre.mjs"), /&onglet=facturation`/, "notification facture à émettre → Facturation");
  // Même chantier déjà ouvert : l'onglet demandé s'applique quand même.
  assert.match(page, /\} else \{\s*setOngletFiche\(onglet\);\s*\}/);
});

test("12. journal des mises à jour", () => {
  assert.ok(lire("src/Renovation/journalMaj.js").includes('titre: "Fiche chantier : menu horizontal et tableau de bord"'));
});

console.log(`\n${n} vérifications « fiche chantier : menu horizontal » passées.`);
