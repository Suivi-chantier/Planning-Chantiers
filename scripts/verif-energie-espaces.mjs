#!/usr/bin/env node
// Profero Énergie, tâche 3 — mêmes outils, chantiers clim seulement.
//
//   node scripts/verif-energie-espaces.mjs
//
// Décisions de François (16/12/2026) : dans l'espace Énergie, les pages de
// Rénovation ne montrent que les chantiers clim ; dans Rénovation, les
// chantiers clim disparaissent ; chaque chantier est dans un seul espace,
// jamais compté deux fois, jamais perdu ; aucun chiffre recalculé.
//
// Contrôles (node pur, aucun accès réseau). Toutes les données sont FICTIVES
// (exemple issu des tests, données fictives) : chantiers « FICTIF-… ».
//   1. module pur src/energieChantiers.mjs : séparation exacte, aucun
//      chantier compté deux fois ni perdu, objets et ordre inchangés ;
//   2. copie de secours (clé est_clim absente) : chantier gardé dans
//      Rénovation, bandeaux « Information clim indisponible », jamais rangé
//      en silence ;
//   3. listes modifiées par une page : chantiers masqués remis à leur place
//      (ni perdus, ni réordonnés) ; lignes des autres espaces retirées ;
//   4. bandeau de l'espace et fiche d'un chantier passé dans l'autre espace ;
//   5. branchement dans App.jsx : les pages reçoivent la liste de l'espace,
//      branch reste « renovation », bandeau « en construction » retiré ;
//      pages qui lisent leurs propres lignes (Alertes, Tournée, Bilan semaine) ;
//   6. aucun calcul ni droit d'accès touché ; entrée du journal.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (p) => readFileSync(join(RACINE, p), "utf8");
const M = await import(pathToFileURL(join(RACINE, "src/energieChantiers.mjs")).href);
const sansCommentaires = (s) => s.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");

let n = 0;
function test(nom, f) {
  try { f(); n += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// Données fictives : trois chantiers lus dans la table (est_clim présent).
const FICTIFS = () => [
  { id: "f1", nom: "FICTIF-A", est_clim: false, statut: "en_cours" },
  { id: "f2", nom: "FICTIF-CLIM-B", est_clim: true, statut: "en_cours" },
  { id: "f3", nom: "FICTIF-C", est_clim: false, statut: "termine" },
  { id: "f4", nom: "FICTIF-CLIM-D", est_clim: true, statut: "planifie" },
];
// Copie de secours fictive : clé est_clim absente.
const SECOURS = () => [{ id: "s1", nom: "FICTIF-SECOURS-1" }, { id: "s2", nom: "FICTIF-SECOURS-2" }];

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur : ni base, ni réseau, ni horloge, aucun import ; façade .js", () => {
  const src = sansCommentaires(lire("src/energieChantiers.mjs"));
  assert.doesNotMatch(src, /supabase|fetch\(|\bimport\b|Date\.now|new Date|Math\.random|process\./);
  assert.ok(lire("src/energieChantiers.js").includes('export * from "./energieChantiers.mjs"'));
});
test("1. séparation exacte : Énergie = est_clim true, Rénovation = le reste", () => {
  const tous = FICTIFS();
  assert.deepEqual(M.chantiersDeLEspace(tous, "energie").map((c) => c.id), ["f2", "f4"]);
  assert.deepEqual(M.chantiersDeLEspace(tous, "renovation").map((c) => c.id), ["f1", "f3"]);
  assert.equal(M.espaceDuChantier(tous[0]), "renovation");
  assert.equal(M.espaceDuChantier(tous[1]), "energie");
});
test("1. aucun chantier compté deux fois ni perdu (avec la copie de secours)", () => {
  for (const tous of [FICTIFS(), SECOURS(), [...FICTIFS(), ...SECOURS()], []]) {
    const e = M.chantiersDeLEspace(tous, "energie").map((c) => c.id);
    const r = M.chantiersDeLEspace(tous, "renovation").map((c) => c.id);
    assert.equal(e.filter((id) => r.includes(id)).length, 0, "jamais dans les deux espaces");
    assert.deepEqual([...e, ...r].sort(), tous.map((c) => c.id).sort(), "jamais perdu");
  }
});
test("1. mêmes objets, même ordre (aucun montant recalculé ni chantier recopié)", () => {
  const tous = FICTIFS();
  const r = M.chantiersDeLEspace(tous, "renovation");
  assert.equal(r[0], tous[0]);
  assert.equal(r[1], tous[2]);
  assert.deepEqual(tous, FICTIFS(), "liste d'origine intacte");
  assert.deepEqual(M.chantiersDeLEspace(null, "energie"), []);
  assert.deepEqual(M.chantiersDeLEspace(tous, "n'importe quoi").map((c) => c.id), ["f1", "f3"], "espace inconnu → Rénovation");
});
test("1. chantiers de l'autre espace (identifiants)", () => {
  assert.deepEqual(M.idsChantiersHorsEspace(FICTIFS(), "renovation"), ["f2", "f4"]);
  assert.deepEqual(M.idsChantiersHorsEspace(FICTIFS(), "energie"), ["f1", "f3"]);
  assert.deepEqual(M.idsChantiersHorsEspace(SECOURS(), "renovation"), [], "copie de secours : rien retiré de Rénovation");
});

// ─── 2. Copie de secours ────────────────────────────────────────────────────
test("2. clé est_clim absente : information inconnue, chantier gardé dans Rénovation", () => {
  const s = SECOURS();
  assert.equal(M.informationClimConnue(s[0]), false);
  assert.equal(M.espaceDuChantier(s[0]), "inconnu");
  assert.deepEqual(M.chantiersDeLEspace(s, "renovation").map((c) => c.id), ["s1", "s2"]);
  assert.deepEqual(M.chantiersDeLEspace(s, "energie"), []);
});
test("2. bandeaux « Information clim indisponible (copie de secours) »", () => {
  assert.deepEqual(M.bandeauEspaceChantiers({ espace: "renovation", chantiers: SECOURS(), lus: true }),
    { ton: "alerte", texte: "Information clim indisponible (copie de secours) : les chantiers clim peuvent apparaître ici." });
  assert.deepEqual(M.bandeauEspaceChantiers({ espace: "energie", chantiers: SECOURS(), lus: true }),
    { ton: "alerte", texte: "Information clim indisponible (copie de secours) : liste des chantiers clim incomplète." });
  assert.equal(M.bandeauEspaceChantiers({ espace: "energie", chantiers: [...FICTIFS(), ...SECOURS()], lus: true }).ton, "alerte", "un seul chantier inconnu suffit");
});

// ─── 3. Listes modifiées par une page ───────────────────────────────────────
test("3. chantiers masqués remis à leur place (ni perdus, ni réordonnés)", () => {
  const tous = FICTIFS();
  const reno = M.chantiersDeLEspace(tous, "renovation");
  // Liste inchangée : liste complète identique.
  assert.deepEqual(M.reintegrerChantiersMasques(tous, reno, "renovation").map((c) => c.id), ["f1", "f2", "f3", "f4"]);
  // Un chantier modifié par la page : remplacé à sa place.
  const modif = reno.map((c) => (c.id === "f3" ? { ...c, statut: "en_cours" } : c));
  const fus = M.reintegrerChantiersMasques(tous, modif, "renovation");
  assert.deepEqual(fus.map((c) => c.id), ["f1", "f2", "f3", "f4"]);
  assert.equal(fus[2].statut, "en_cours");
  // Deux chantiers échangés : les masqués ne bougent pas.
  assert.deepEqual(M.reintegrerChantiersMasques(tous, [reno[1], reno[0]], "renovation").map((c) => c.id), ["f3", "f2", "f1", "f4"]);
  // Chantier retiré par la page : reste retiré ; nouveau chantier : à la fin.
  assert.deepEqual(M.reintegrerChantiersMasques(tous, [reno[1], { id: "n1", nom: "FICTIF-NOUVEAU" }], "renovation").map((c) => c.id), ["f2", "f3", "f4", "n1"]);
  // Liste complète renvoyée (relecture de la base) : gardée telle quelle.
  assert.deepEqual(M.reintegrerChantiersMasques(tous, FICTIFS(), "energie").map((c) => c.id), ["f1", "f2", "f3", "f4"]);
  // Aucun masqué : la liste de la page, même objet.
  const seule = M.chantiersDeLEspace(SECOURS(), "renovation");
  assert.equal(M.reintegrerChantiersMasques(SECOURS(), seule, "renovation"), seule);
});
test("3. case clim cochée depuis Rénovation : le chantier reste en mémoire, rangé dans Énergie", () => {
  const tous = FICTIFS();
  const reno = M.chantiersDeLEspace(tous, "renovation");
  const coche = reno.map((c) => (c.id === "f1" ? { ...c, est_clim: true } : c));
  const fus = M.reintegrerChantiersMasques(tous, coche, "renovation");
  assert.deepEqual(fus.map((c) => c.id), ["f1", "f2", "f3", "f4"]);
  assert.deepEqual(M.chantiersDeLEspace(fus, "renovation").map((c) => c.id), ["f3"]);
  assert.deepEqual(M.chantiersDeLEspace(fus, "energie").map((c) => c.id), ["f1", "f2", "f4"]);
});
test("3. lignes (relevés, comptes rendus) des chantiers de l'autre espace retirées", () => {
  const lignes = [{ chantier_id: "f1" }, { chantier_id: "f2" }, { chantier_id: null }, { chantier_id: "inconnu" }];
  assert.deepEqual(M.retirerLignesHorsEspace(lignes, ["f2"]), [{ chantier_id: "f1" }, { chantier_id: null }, { chantier_id: "inconnu" }]);
  assert.equal(M.retirerLignesHorsEspace(lignes, []), lignes, "rien à retirer : même liste");
  assert.equal(M.retirerLignesHorsEspace(null, ["f2"]), null, "pas encore lu : inchangé");
});

// ─── 4. Bandeau de l'espace, fiche hors espace ──────────────────────────────
test("4. bandeau : rien avant lecture ; Énergie vide dit clairement « aucun chantier clim »", () => {
  assert.equal(M.bandeauEspaceChantiers({ espace: "energie", chantiers: [], lus: false }), null, "pas avant la lecture");
  assert.deepEqual(M.bandeauEspaceChantiers({ espace: "energie", chantiers: FICTIFS().filter((c) => !c.est_clim), lus: true }),
    { ton: "info", texte: "Aucun chantier clim pour l'instant — cochez « Chantier clim » sur la fiche d'un chantier (page Chantiers, dans Rénovation)." });
  assert.equal(M.bandeauEspaceChantiers({ espace: "energie", chantiers: [], lus: true }).texte, M.TEXTE_AUCUN_CHANTIER_LU, "rien lu : pas « aucun chantier clim »");
  assert.equal(M.bandeauEspaceChantiers({ espace: "energie", chantiers: FICTIFS(), lus: true }), null);
  assert.equal(M.bandeauEspaceChantiers({ espace: "renovation", chantiers: FICTIFS(), lus: true }), null, "Rénovation normale : aucun bandeau");
});
test("4. fiche d'un chantier passé dans l'autre espace : message clair + bouton pour le remettre", () => {
  const tous = FICTIFS();
  assert.equal(M.explicationChantierHorsEspace({ chantiers: tous, id: "f1", espace: "renovation" }), null, "dans l'espace : fiche normale");
  assert.equal(M.explicationChantierHorsEspace({ chantiers: tous, id: "absent", espace: "renovation" }), null, "inconnu : comportement habituel");
  const r = M.explicationChantierHorsEspace({ chantiers: tous, id: "f2", espace: "renovation", peutOuvrirEnergie: false });
  assert.match(r.texte, /« FICTIF-CLIM-B » est maintenant un chantier clim : il est suivi dans l'espace Profero Énergie, ouvert pour l'instant aux administrateurs et aux conducteurs\./);
  assert.equal(r.remettre, "Ce n'est pas un chantier clim : le remettre dans Profero Rénovation");
  assert.match(M.explicationChantierHorsEspace({ chantiers: tous, id: "f2", espace: "renovation", peutOuvrirEnergie: true }).texte, /bouton « Portail », puis Profero Énergie/);
  const e = M.explicationChantierHorsEspace({ chantiers: tous, id: "f1", espace: "energie" });
  assert.match(e.texte, /n'est pas un chantier clim : il est suivi dans l'espace Profero Rénovation/);
  assert.equal(e.remettre, "C'est un chantier clim : le remettre dans Profero Énergie");
  const s = M.explicationChantierHorsEspace({ chantiers: SECOURS(), id: "s1", espace: "energie" });
  assert.match(s.texte, /information clim indisponible \(copie de secours\)/);
  assert.equal(s.remettre, null, "information inconnue : rien à proposer");
});

// ─── 5. Branchement ─────────────────────────────────────────────────────────
const APP = lire("src/App.jsx");
const main = APP.slice(APP.indexOf("function MainApp("), APP.indexOf("export default function App"));
test("5. App.jsx : liste de l'espace calculée par le module, liste complète gardée", () => {
  assert.match(APP, /import \{ chantiersDeLEspace, idsChantiersHorsEspace, reintegrerChantiersMasques, bandeauEspaceChantiers, explicationChantierHorsEspace \} from "\.\/energieChantiers\.js";/);
  assert.match(main, /const chantiersEspace=useMemo\(\(\)=>chantiersDeLEspace\(chantiers,espace\),\[chantiers,espace\]\);/);
  assert.match(main, /const chantiersHorsEspace=useMemo\(\(\)=>idsChantiersHorsEspace\(chantiers,espace\),\[chantiers,espace\]\);/);
  assert.match(main, /const chantiersExploitation=useMemo\(\(\)=>filtrerChantiersActifs\(chantiersEspace,\{inclureTermines:true\}\),\[chantiersEspace\]\);/);
  assert.match(main, /setChantiers\(await chargerChantiers\(\)\);\s*setChantiersLus\(true\);/, "liste complète lue, puis marquée lue");
});
test("5. aucune page ne reçoit la liste complète ni le setter brut", () => {
  const props = main.slice(main.indexOf("{onglets.map(o=>{"));
  assert.doesNotMatch(props, /\bchantiers=\{chantiers\}/);
  assert.doesNotMatch(props, /referentielChantiers=\{chantiers\}/);
  assert.doesNotMatch(props, /setChantiers=\{setChantiers\}/);
  assert.doesNotMatch(props, /saveConfig=\{saveConfig\}/);
  for (const page of ["PageChantiers", "PageOperations", "PageInfoClient", "PageAdmin"]) {
    assert.match(props, new RegExp(`<${page} [^\\n]*chantiers=\\{chantiersEspace\\} setChantiers=\\{setChantiersEspace\\} saveConfig=\\{saveConfigEspace\\}`), page);
  }
  assert.match(props, /<PageChantiers [^\n]*chantierHorsEspace=\{chantierHorsEspace\}/);
  assert.match(props, /<PageDashboard chantiers=\{chantiersExploitation\} referentielChantiers=\{chantiersEspace\} chantiersHorsEspace=\{chantiersHorsEspace\} /);
  assert.match(props, /<PageAlertes T=\{T\} referentielChantiers=\{chantiersEspace\} chantiersHorsEspace=\{chantiersHorsEspace\} /);
  assert.match(props, /<PageBilanPeriode chantiers=\{chantiersExploitation\} chantiersHorsEspace=\{chantiersHorsEspace\} /);
});
test("5. setter et enregistrement : chantiers de l'autre espace remis à leur place", () => {
  assert.match(main, /const setChantiersEspace=useCallback\(\(suivant\)=>setChantiers\(prev=>\{[\s\S]{0,200}reintegrerChantiersMasques\(prev,liste,espace\)/);
  assert.match(main, /const saveConfigEspace=\(key,value\)=>saveConfig\(key,key==="chantiers"\?reintegrerChantiersMasques\(chantiersRef\.current,value,espace\):value\);/);
});
test("5. branch reste « renovation » (agenda, « Mes tâches », droits des pages)", () => {
  assert.match(main, /const branch="renovation";/);
  assert.match(main, /<BulleTodo T=\{T\} profil=\{profil\} branch="renovation"/);
  assert.match(main, /loadAccessConfig\("renovation"\)/);
});
test("5. bandeau « en construction » retiré, bandeau de l'espace branché", () => {
  assert.ok(!APP.includes("Espace Énergie en construction"));
  assert.match(main, /const bandeauEspace=bandeauEspaceChantiers\(\{espace,chantiers,lus:chantiersLus\}\);/);
  assert.match(main, /\{bandeauEspace && \(\s*<div data-energie-bandeau role="status"[\s\S]{0,700}\{bandeauEspace\.texte\}/);
});
test("5. fiche chantier : chantier passé dans l'autre espace → message, pas une fiche vide", () => {
  const page = lire("src/Renovation/PageChantiers.jsx");
  assert.match(page, /import BlocClimChantier, \{ FicheHorsEspace \} from "\.\/BlocClimChantier\.jsx";/);
  assert.match(page, /if \(!selectedChantier && chantierHorsEspace\) \{\s*const horsEspace = chantierHorsEspace\(selected\);/);
  const bloc = lire("src/Renovation/BlocClimChantier.jsx");
  assert.match(bloc, /export function FicheHorsEspace\(/);
  assert.match(bloc, /Revenir à la liste des chantiers/);
  assert.doesNotMatch(sansCommentaires(bloc), /supabase/, "aucun accès base direct");
  assert.match(main, /est_clim:espaceEnergie/, "« remettre » : la case reprend la valeur de l'espace ouvert");
});
test("5. pages qui lisent leurs propres lignes : relevés et comptes rendus de l'autre espace retirés", () => {
  assert.match(lire("src/Renovation/PageAlertes.jsx"), /lignes: retirerLignesHorsEspace\(lignes, chantiersHorsEspace\), semaines,/);
  const bloc = lire("src/Renovation/blocsDuJour/BlocTourneeChantiers.jsx");
  assert.match(bloc, /lignes: retirerLignesHorsEspace\(releves\.lignes, horsEspace\)/);
  assert.match(bloc, /rapports: retirerLignesHorsEspace\(retours\.rapports, horsEspace\)/);
  assert.match(lire("src/Renovation/Dashboard.jsx"), /referentielChantiers, chantiersHorsEspace \};/);
  const bilan = lire("src/Renovation/BilanSemaine.jsx");
  assert.match(bilan, /retirerLignesHorsEspace\(rapports, chantiersHorsEspace\)/);
  assert.match(bilan, /\(chantiersHorsEspace \|\| \[\]\)\.forEach\(id => ids\.delete\(String\(id\)\)\);/);
  assert.match(lire("src/Renovation/BilanPeriode.jsx"), /<PageBilanSemaine chantiers=\{chantiers\} chantiersHorsEspace=\{chantiersHorsEspace\} /);
});
test("5. espace ouvrier sur téléphone non filtré (mêmes ouvriers, décision de François)", () => {
  for (const f of ["src/Renovation/OuvrierChantiers.jsx", "src/Renovation/OuvrierPlanning.jsx", "src/Renovation/OuvrierDashboard.jsx"]) {
    assert.doesNotMatch(lire(f), /energieChantiers|est_clim/, f);
  }
});

// ─── 6. Ni calcul ni droit d'accès ──────────────────────────────────────────
test("6. aucun module de calcul ni droit d'accès ne lit le tri", () => {
  for (const f of ["src/access.js", "src/espacesPortail.mjs", "src/chantierFinance.js", "src/Renovation/chantiersDonnees.js", "src/Renovation/chantiersTables.mjs", "src/Renovation/alertesEcranV1.mjs"]) {
    assert.doesNotMatch(lire(f), /energieChantiers/, f);
  }
});
test("6. entrée du journal des mises à jour", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /date: "2026-12-17",\s*type: "nouveaute",\s*titre: "Profero Énergie : les chantiers clim ont leur propre espace"/);
});

if (process.exitCode) process.exit(process.exitCode);
console.log(`\n${n} vérifications OK (Profero Énergie, tâche 3 — exemple issu des tests, données fictives)`);
