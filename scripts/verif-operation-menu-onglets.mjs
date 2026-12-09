// Vérifie la tâche 1 du projet refonte-page-operation-fiche-chantier :
//   - module pur operationPersonnalisation (quels chantiers s'écartent de
//     l'opération pour le client ou le chargé d'affaires) ;
//   - composant MenuOngletsHorizontal (accessible, défilant) ;
//   - page Opération : en-tête compact, « Exporter ▾ » branché sur les mêmes
//     fonctions, menu horizontal à la place des pastilles, onglet
//     « Client et chargé d'affaires » ;
//   - OperationCommercial : filtrage d'AFFICHAGE seulement (enregistrement
//     inchangé).
// Aucun réseau, aucune base : exemple issu des tests, données fictives.
//   node scripts/verif-operation-menu-onglets.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  personnalisationChantier, chantierPersonnalise, repartirPersonnalisation,
} from "../src/Renovation/operationPersonnalisation.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur (ni Supabase, ni horloge, ni navigateur) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/operationPersonnalisation.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(/.test(s), "aucune horloge");
  assert.ok(!/localStorage|window\.|document\./.test(s), "aucun effet de bord navigateur");
  assert.match(lire("src/Renovation/operationPersonnalisation.js"), /export \* from "\.\/operationPersonnalisation\.mjs"/);
});

// exemple issu des tests, données fictives
const A = { id: "a", nom: "T1 TEST" };                                       // suit l'opération
const B = { id: "b", nom: "T2 TEST", client_id: "cli-1" };                   // client propre
const C = { id: "c", nom: "T3 TEST", charge_affaires_id: "ca-1", charge_affaires_nom: "Testeur" }; // CA propre
const D = { id: "d", nom: "T4 TEST", client_id: "  ", charge_affaires_id: "" }; // vides = comme l'opération
const E = { id: "e", nom: "T5 TEST", client_id: null, charge_affaires_id: null };
const F = { id: "f", nom: "T6 TEST", client_id: "cli-1", charge_affaires_id: "ca-1" };

test("2. un chantier sans client ni chargé d'affaires propre suit l'opération", () => {
  for (const c of [A, D, E]) assert.equal(chantierPersonnalise(c), false, c.nom);
  assert.deepEqual(personnalisationChantier(D), { client: false, chargeAffaires: false, personnalise: false });
});

test("3. client OU chargé d'affaires propre = chantier personnalisé", () => {
  assert.deepEqual(personnalisationChantier(B), { client: true, chargeAffaires: false, personnalise: true });
  assert.deepEqual(personnalisationChantier(C), { client: false, chargeAffaires: true, personnalise: true });
  assert.deepEqual(personnalisationChantier(F), { client: true, chargeAffaires: true, personnalise: true });
});

test("4. répartition : ordre d'origine conservé, rien de perdu, entrées invalides ignorées", () => {
  const r = repartirPersonnalisation([A, B, null, C, D, "x", E, F]);
  assert.deepEqual(r.personnalises.map((c) => c.id), ["b", "c", "f"]);
  assert.deepEqual(r.suivantOperation.map((c) => c.id), ["a", "d", "e"]);
  assert.deepEqual(repartirPersonnalisation(undefined), { personnalises: [], suivantOperation: [] });
  assert.equal(chantierPersonnalise(null), false);
});

test("5. même règle de lecture que clientEffectif / chargeAffairesEffectif (valeurHeritee)", () => {
  const s = sansCommentaires(lire("src/Renovation/operationPersonnalisation.mjs"));
  assert.match(s, /import \{ valeurHeritee \} from "\.\/statutsChantier\.mjs"/);
});

// ─── 2. Composant menu horizontal ───────────────────────────────────────────
test("6. MenuOngletsHorizontal : tablist / tab / aria-selected, défilement horizontal, accent sur l'onglet actif", () => {
  const m = lire("src/Renovation/MenuOngletsHorizontal.jsx");
  assert.match(m, /role="tablist"/);
  assert.match(m, /role="tab"/);
  assert.match(m, /aria-selected=\{estActif\}/);
  assert.match(m, /overflowX: "auto"/);
  assert.match(m, /flexShrink: 0, whiteSpace: "nowrap"/);
  // Tâche 10 (présentation, demande de François du 05/12/2026) : l'onglet
  // actif n'est plus souligné, il devient une pastille pleine à la couleur
  // d'accent, comme les pastilles des autres pages refaites (MobileTabs). Le
  // contrôle vérifie donc la pastille au lieu du soulignement.
  assert.match(m, /background: estActif \? `linear-gradient\(135deg, \$\{acc\.accent\}, \$\{acc\.accent\}cc\)` : T\.surface/);
  assert.match(m, /ArrowRight/);
  assert.match(m, /ArrowLeft/);
});

// ─── 3. Page Opération ──────────────────────────────────────────────────────
const page = lire("src/Renovation/PageOperations.jsx");
const pageCode = sansCommentaires(page);

test("7. menu horizontal à la place des pastilles, onglets attendus, Tableau de bord par défaut", () => {
  assert.match(page, /import MenuOngletsHorizontal from "\.\/MenuOngletsHorizontal\.jsx";/);
  assert.match(page, /<MenuOngletsHorizontal T=\{T\} acc=\{acc\} actif=\{onglet\} onChange=\{setOnglet\}/);
  assert.match(page, /useState\("tableau-de-bord"\)/);
  for (const [id, label] of [["tableau-de-bord", "Tableau de bord"], ["financier", "Financier"], ["chemin-de-fer", "Chemin de fer"], ["client", "Client et chargé d'affaires"]]) {
    assert.ok(page.includes(`{ id: "${id}", label: "${label}"`), `onglet ${label}`);
  }
  assert.match(page, /\.\.\.\(peutPlanifier \? \[\{ id: "planifier", label: "Planifier"/, "Planifier seulement si peutPlanifier");
  assert.ok(!/\["synthese", "Synthèse"/.test(page), "anciennes pastilles retirées");
  // Tâche 5 : Facturation et Photo existent, chacun avec son contenu (détail :
  // verif-facturation-operation), et pour les seuls profils qui ouvrent les fiches.
  assert.match(pageCode, /\.\.\.\(onOpenChantier \? \[\{ id: "facturation"/, "Facturation seulement avec accès aux fiches");
  assert.match(pageCode, /\.\.\.\(onOpenChantier \? \[\{ id: "photo"/, "Photo seulement avec accès aux fiches");
  assert.ok(pageCode.includes("<FacturationOperation ") && pageCode.includes("<PhotosOperation "), "aucun onglet vide");
});

test("8. contenus des onglets : Tableau de bord = cycle de vie, Client = OperationCommercial, Financier = ancien Synthèse", () => {
  const iTdb = page.indexOf('onglet === "tableau-de-bord" ?');
  const iClient = page.indexOf('onglet === "client" ?');
  assert.ok(iTdb > 0 && iClient > 0);
  assert.ok(page.indexOf("<OperationCommercial ") > iClient && page.indexOf("<OperationCommercial ") < iTdb, "OperationCommercial dans l'onglet Client");
  assert.ok(page.indexOf("<SyntheseCycleVieOperation ") > iTdb, "cycle de vie dans le Tableau de bord");
  assert.equal((page.match(/<OperationCommercial /g) || []).length, 1, "le formulaire n'est plus en haut de la page");
  // Financier : les cartes, le tableau et le diagramme d'avant, mêmes expressions.
  for (const expr of ['label="Vendu HT"', 'label="Marge à terminaison"', 'label="Marge probable"', "<DiagrammeFinancierChart", "Total opération", "consoliderSeries(entrees)"]) {
    assert.ok(page.includes(expr), expr);
  }
  // Sans chantier : le message reste, l'onglet Client passe avant ce test.
  assert.match(page, /Aucun chantier rattaché à cette opération\./);
  assert.ok(page.indexOf('onglet === "client" ?') < page.indexOf(") : chantiersOp.length === 0 ? ("), "onglet Client accessible sans chantier");
});

test("9. en-tête : changement d'opération sur le titre, plus de <select> séparé", () => {
  assert.match(page, /className="pops-titre"/);
  assert.match(page, /<select value=\{op\.id\} onChange=\{\(e\) => ouvrirOp\(e\.target\.value\)\}\s+aria-label=/);
  assert.equal((page.match(/onChange=\{\(e\) => ouvrirOp\(e\.target\.value\)\}/g) || []).length, 1, "un seul sélecteur d'opération");
  assert.ok(!/ouvrirOp\(e\.target\.value\)\} style=\{selectStyle\}/.test(page), "ancien sélecteur à droite retiré");
});

test("10. en-tête : adresse, logements, statut calculé, client, chargé d'affaires, « Modifier » vers l'onglet Client", () => {
  assert.match(page, /const so = statutOperation\(chantiersOp\);/);
  assert.match(page, /libelleClient\(clientOp\)/);
  assert.match(page, /import \{ chargerClients, libelleClient \} from "\.\/clientsDonnees\.js";/);
  assert.match(page, /op\.charge_affaires_nom/);
  assert.match(page, /onClick=\{\(\) => setOnglet\("client"\)\}/);
  assert.match(page, /onClientsCharges=\{setClientsEntete\}/);
  // Une absence reste visible : jamais un vide à la place d'un client.
  assert.ok(page.includes('"aucun client"') && page.includes('"client introuvable"') && page.includes('"aucun chargé d\'affaires"'));
});

test("11. « Exporter ▾ » : Dossier PDF et fichier ChatGPT appellent les mêmes fonctions, états busy conservés", () => {
  assert.match(page, /onClick=\{\(\) => \{ setExportOuvert\(false\); exportFichePDF\(\); \}\}/);
  assert.match(page, /onClick=\{\(\) => \{ setExportOuvert\(false\); exporterMarkdown\(\); \}\}/);
  assert.match(page, /disabled=\{pdfBusy\}/);
  assert.match(page, /disabled=\{mdBusy\}/);
  assert.match(page, /"Dossier PDF"/);
  assert.match(page, /"Fichier pour ChatGPT \(\.md\)"/);
  assert.match(page, /role="menu"/);
  assert.match(page, /<Icon as=\{ShieldCheck\} size=\{15\}\/> Fiche sécurité/, "Fiche sécurité conservée");
  assert.equal((page.match(/const exportFichePDF = async/g) || []).length, 1);
  assert.equal((page.match(/const exporterMarkdown = async/g) || []).length, 1);
});

// ─── 4. OperationCommercial : filtrage d'affichage seulement ────────────────
test("12. OperationCommercial : exceptions seules par défaut, bouton pour tout afficher, enregistrement inchangé", () => {
  const oc = lire("src/Renovation/OperationCommercial.jsx");
  assert.match(oc, /import \{ repartirPersonnalisation \} from "\.\/operationPersonnalisation\.js";/);
  assert.match(oc, /const chantiersAffiches = tousLesChantiers \? chantiersOp : repartition\.personnalises;/);
  assert.match(oc, /\{chantiersAffiches\.map\(\(c\) => \{/);
  assert.match(oc, /Tous les chantiers suivent l'opération \(client et chargé d'affaires\)\./);
  assert.match(oc, /"Personnaliser un chantier"/);
  assert.match(oc, /"Afficher tous les chantiers"/);
  // Logique d'enregistrement intacte.
  assert.match(oc, /const majChantier = async \(chantierId, champs\) => \{\s+const u = chantiers\.map\(\(c\) => \(c\.id === chantierId \? \{ \.\.\.c, \.\.\.champs \} : c\)\);\s+setChantiers\(u\);\s+await saveConfig\("chantiers", u\);/);
  assert.match(oc, /onChange=\{\(id\) => majChantier\(c\.id, \{ client_id: id \}\)\}/);
  assert.match(oc, /onChange=\{\(\{ id, nom \}\) => majChantier\(c\.id, \{ charge_affaires_id: id, charge_affaires_nom: nom \}\)\}/);
  // Statut calculé conservé.
  assert.match(oc, /<BadgeStatut operation statut=\{statutOp\.statut\}/);
  assert.match(oc, /\{statutOp\.raison\}/);
});

test("13. aucun accès touché : pas de modification de src/access.js requise", () => {
  assert.ok(!/MenuOngletsHorizontal|tableau-de-bord/.test(lire("src/access.js")));
});

console.log(`\n${n} vérifications « Opération : menu horizontal, en-tête, onglet Client » réussies.`);
