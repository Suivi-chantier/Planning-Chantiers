// Vérifie la règle « chantier de nos équipes » (projet « Chantiers
// sous-traités », tâche 6 ; docs/projets/chantiers-sous-traites.md, étape 4)
// et son branchement sur les écrans réservés à nos équipes. Aucun réseau,
// aucune base : données fictives construites ici, plus lecture des sources.
//   node scripts/verif-chantier-nos-equipes.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { estChantierActif, filtrerChantiersActifs } from "../src/Renovation/chantierActif.mjs";
import {
  estChantierNosEquipes, filtrerChantiersNosEquipes, idsChantiersSousTraites,
} from "../src/Renovation/chantierNosEquipes.mjs";
import { modeleCommandesAPasser, indexMateriaux, lignesACommander } from "../src/Renovation/commandesAPasserV1.mjs";
import { COLONNES_LECTURE_CHANTIERS, depuisLigneChantier } from "../src/Renovation/chantiersTables.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.split("\n").filter(l => !/^\s*(\/\/|\*)/.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur : ni Supabase, ni horloge, ni accès base ; façade .js", () => {
  const s = lire("src/Renovation/chantierNosEquipes.mjs");
  assert.ok(!/(?:\bimport\b|\bfrom\b)[^\n]*supabase/i.test(s), "aucun import Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(/.test(s), "aucune horloge");
  assert.ok(!/\.from\s*\(\s*["']|\.rpc\s*\(|fetch\(|process\.env/.test(s), "aucun accès base ni réseau");
  assert.match(lire("src/Renovation/chantierNosEquipes.js"), /export \* from "\.\/chantierNosEquipes\.mjs"/);
});

// ─── 2. La règle ────────────────────────────────────────────────────────────
const STATUTS = [undefined, "", "planifie", "en_cours", "en_pause", "termine", "a_l_etude", "perdu"];
const MODES_INTERNES = [undefined, null, "", "interne", " interne ", "inconnu", 42];

test("2. chantier interne (mode absent, 'interne' ou inconnu) : exactement estChantierActif()", () => {
  let cas = 0;
  for (const statut of STATUTS) for (const mode of MODES_INTERNES) for (const archive_le of [null, "2026-11-06T10:00:00Z"]) {
    const c = { id: "c1", statut, archive_le };
    if (mode !== undefined) c.mode_execution = mode;
    for (const options of [undefined, {}, { inclureTermines: false }, { inclureTermines: true }]) {
      assert.equal(estChantierNosEquipes(c, options), estChantierActif(c, options), JSON.stringify({ c, options }));
      cas++;
    }
  }
  for (const x of [null, undefined, "c1", 3, { nom: "sans id" }, { id: " " }]) assert.equal(estChantierNosEquipes(x), false);
  assert.ok(cas > 400);
});

test("3. chantier sous-traité : jamais de nos équipes, mais toujours actif (Bilan, opérations, facturation le gardent)", () => {
  for (const statut of STATUTS) for (const mode of ["sous_traite", " sous_traite "]) {
    const c = { id: "s1", statut, mode_execution: mode };
    assert.equal(estChantierNosEquipes(c), false);
    assert.equal(estChantierNosEquipes(c, { inclureTermines: true }), false);
  }
  assert.equal(estChantierActif({ id: "s1", mode_execution: "sous_traite" }), true, "estChantierActif n'est pas modifié");
  assert.equal(estChantierActif({ id: "s1", mode_execution: "sous_traite", statut: "termine" }, { inclureTermines: true }), true);
});

test("4. filtre de liste et identifiants sous-traités", () => {
  const liste = [
    { id: "a" }, { id: "b", mode_execution: "sous_traite" }, { id: "c", statut: "termine" },
    { id: "d", mode_execution: "interne" }, { id: "e", archive_le: "x" }, { id: 7, mode_execution: "sous_traite", statut: "perdu" },
  ];
  assert.deepEqual(filtrerChantiersNosEquipes(liste).map(c => c.id), ["a", "d"]);
  assert.deepEqual(filtrerChantiersNosEquipes(liste, { inclureTermines: true }).map(c => c.id), ["a", "c", "d"]);
  assert.deepEqual(filtrerChantiersNosEquipes(null), []);
  // Sans aucun chantier sous-traité : même liste, même ordre que filtrerChantiersActifs.
  const internes = liste.filter(c => c.mode_execution !== "sous_traite");
  for (const o of [undefined, { inclureTermines: true }]) assert.deepEqual(filtrerChantiersNosEquipes(internes, o), filtrerChantiersActifs(internes, o));
  assert.deepEqual([...idsChantiersSousTraites(liste)].sort(), ["7", "b"]);
  assert.deepEqual([...idsChantiersSousTraites(null)], []);
});

// ─── 3. Commandes à passer (page, blocs du jour, mail du vendredi, notification C3) ──
const MAT = indexMateriaux([{ id: "m1", nom: "Plaque fictive", unite: "U", prix_unitaire: 10 }]);
const phasage = (id, chantier_id) => ({
  id, chantier_id, chantier_nom: chantier_id.toUpperCase(),
  ouvrages: [{ id: `o-${id}`, nom: "Ouvrage fictif", lot_id: "plaquiste", materiaux_liens: [{ materiau_id: "m1", quantite: 2 }], taches: [] }],
});
const PHASAGES = [phasage("p1", "ch-a"), phasage("p2", "ch-b"), phasage("p3", "ch-inconnu")];
const modele = (chantiers) => modeleCommandesAPasser({ phasages: PHASAGES, chantiers, matById: MAT, lotById: {}, lignesCmd: [], lots: [], achatsParCh: {} });

test("5. commandes à passer : le chantier sous-traité sort ; interne et chantier inconnu inchangés", () => {
  const avant = modele([{ id: "ch-a", nom: "A" }, { id: "ch-b", nom: "B" }]);
  assert.deepEqual(avant.map(r => r.chantierId).sort(), ["ch-a", "ch-b", "ch-inconnu"], "jeu fictif : les trois phasages ont un article");
  const internes = modele([{ id: "ch-a", nom: "A", mode_execution: "interne" }, { id: "ch-b", nom: "B", mode_execution: "interne" }]);
  assert.deepEqual(internes, avant, "mode 'interne' explicite : modèle strictement identique");
  const apres = modele([{ id: "ch-a", nom: "A" }, { id: "ch-b", nom: "B", mode_execution: "sous_traite" }]);
  assert.deepEqual(apres.map(r => r.chantierId).sort(), ["ch-a", "ch-inconnu"]);
  assert.deepEqual(apres.find(r => r.chantierId === "ch-a"), avant.find(r => r.chantierId === "ch-a"), "chantier interne : mêmes chiffres");
  assert.equal(lignesACommander(avant).some(l => l.chantierId === "ch-b"), true, "jeu fictif : un article à commander sur B avant");
  assert.equal(lignesACommander(apres).some(l => l.chantierId === "ch-b"), false, "plus aucun article pour B une fois sous-traité");
});

test("6. le réglage arrive jusqu'au calcul : colonnes lues par l'appli, le mail du vendredi et la notification C3", () => {
  assert.match(COLONNES_LECTURE_CHANTIERS, /\bmode_execution\b/, "chargerChantiers / lireChantiersCommandesAvec lisent mode_execution");
  assert.equal(depuisLigneChantier({ id: "x", nom: "X", mode_execution: "sous_traite", donnees: {} }).mode_execution, "sous_traite");
  const job = sansCommentaires(lire("api/_cron/cron-push-materiaux.js"));
  assert.match(job, /lireTout\(supabase, "chantiers", "[^"]*\bmode_execution\b[^"]*"\)/, "notification C3 : mode_execution lu");
  assert.match(job, /C\.modeleCommandesAPasser\(\{/);
  const recap = sansCommentaires(lire("api/_cron/cron-recap-commandes.js"));
  assert.match(recap, /L\.lireChantiersCommandesAvec\(supabase\)/);
  assert.match(sansCommentaires(lire("src/Renovation/commandesAPasserLecture.mjs")), /select\(COLONNES_LECTURE_CHANTIERS\)/);
  const v1 = sansCommentaires(lire("src/Renovation/commandesAPasserV1.mjs"));
  assert.match(v1, /import \{ idsChantiersSousTraites \} from "\.\/chantierNosEquipes\.mjs";/);
  assert.match(v1, /const sousTraites = idsChantiersSousTraites\(chantiers\);\s*phasages\.forEach\(p => \{\s*if \(sousTraites\.has\(String\(p\.chantier_id\)\)\) return;/);
  // Page « Commandes à passer » : liste de l'application (chargerChantiers, mode_execution lu).
  assert.match(lire("src/App.jsx"), /<PagePlanningCommandes chantiers=\{chantiersExploitation\}/);
});

// ─── 4. Branchements écran par écran ────────────────────────────────────────
test("7. écrans réservés à nos équipes : chacun appelle la règle", () => {
  const attendus = {
    // Validation de fin de journée : listes de choix de la modale (corriger le
    // chantier d'un compte rendu, basculer des heures). Recherches de nom et
    // production de la semaine gardent la liste complète.
    "src/Renovation/Validation.jsx": [
      /const chantiersChoix = useMemo\(\(\) => filtrerChantiersNosEquipes\(chantiers, \{ inclureTermines: true \}\), \[chantiers\]\);/,
      /rapport=\{opened\}\s*chantiers=\{chantiersChoix\}/,
      /productionSemaineV1\(\{ date: dateFilter, releves: donneesSemaine\.releves, chantiers,/,
    ],
    // Objectifs de la semaine (analyse du planning à imprimer).
    "src/Renovation/PlanningExportModal.jsx": [
      /const chantiers=filtrerChantiersNosEquipes\(chantiersPlanning,\{inclureTermines:true\}\);/,
      /analyserObjectifsSemaine\(\{weekId,chantiers,/,
    ],
    // Espace ouvrier.
    "src/Renovation/OuvrierChantiers.jsx": [/filtrerChantiersNosEquipes\(tous, \{ inclureTermines: true \}\)/],
    "src/Renovation/OuvrierMesPhases.jsx": [/filtrerChantiersNosEquipes\(tousChantiers, \{ inclureTermines: true \}\)/],
    "src/Renovation/OuvrierCommande.jsx": [/chantiers\.filter\(c=>estChantierNosEquipes\(c,\{inclureTermines:true\}\)\)\.map/],
    "src/Renovation/OuvrierNotes.jsx": [/chantiers\.filter\(c => estChantierNosEquipes\(c, \{ inclureTermines: true \}\) \|\| c\.id === b\.chantier_id\)/],
    // Compte rendu de l'ouvrier : heures indirectes et « autres chantiers ».
    "src/Renovation/RapportMobile.jsx": [/\(planData\?\.chantiersData \|\| \[\]\)\.filter\(c => estChantierNosEquipes\(c, \{ inclureTermines: true \}\)\)/],
    "src/Renovation/PanneauAutreChose.jsx": [/estChantierNosEquipes\(c\)\)/],
  };
  for (const [f, motifs] of Object.entries(attendus)) {
    const s = sansCommentaires(lire(f));
    assert.match(s, /from "\.\/chantierNosEquipes(\.mjs)?"|from '\.\/chantierNosEquipes(\.mjs)?'/, `${f} : importe la règle`);
    for (const re of motifs) assert.match(s, re, `${f} : ${re}`);
  }
  // Planning semaine et mensuel (tâche 7) : la règle passe par le module pur
  // planningSousTraitant.mjs (lignes, choix, barre « Sous-traitant »), détaillé
  // par scripts/verif-planning-sous-traitant.mjs.
  const pst = sansCommentaires(lire("src/Renovation/planningSousTraitant.mjs"));
  assert.match(pst, /import \{ estChantierNosEquipes \} from "\.\/chantierNosEquipes\.mjs";/);
  assert.match(pst, /if \(estChantierNosEquipes\(c\)\) \{ lignes\.push\(c\); continue; \}/, "lignes du planning semaine");
  assert.match(pst, /\.filter\(\(c\) => estChantierNosEquipes\(c, \{ inclureTermines: true \}\) \|\|/, "choix du planning mensuel");
  assert.match(sansCommentaires(lire("src/Renovation/Planning.jsx")), /lignesPlanningSemaine\(\{ chantiers: chantiersActifs, cells, jours: JOURS \}\)/);
  assert.match(sansCommentaires(lire("src/Renovation/PlanningMensuel.jsx")), /chantiersChoixMensuel\(\{ chantiers: chantiersTous, /);
});

function fichiers(dir) {
  const out = [];
  for (const nom of readdirSync(join(racine, dir))) {
    const rel = `${dir}/${nom}`;
    if (statSync(join(racine, rel)).isDirectory()) out.push(...fichiers(rel));
    else if (/\.(m?js|jsx)$/.test(nom)) out.push(rel);
  }
  return out;
}

test("8. périmètre : seuls ces écrans utilisent la règle (Bilan, opérations, facturation, visites, fiche chantier, heures : non)", () => {
  const importeurs = [...fichiers("src"), ...fichiers("api")]
    .filter(f => !/chantierNosEquipes\.m?js$/.test(f))
    .filter(f => /chantierNosEquipes/.test(sansCommentaires(lire(f))))
    .sort();
  assert.deepEqual(importeurs, [
    "src/Renovation/OuvrierChantiers.jsx",
    "src/Renovation/OuvrierCommande.jsx",
    "src/Renovation/OuvrierMesPhases.jsx",
    "src/Renovation/OuvrierNotes.jsx",
    "src/Renovation/PanneauAutreChose.jsx",
    "src/Renovation/PlanningExportModal.jsx",
    "src/Renovation/RapportMobile.jsx",
    "src/Renovation/Validation.jsx",
    "src/Renovation/commandesAPasserV1.mjs",
    "src/Renovation/planningSousTraitant.mjs",
  ], "nouvel écran branché : l'ajouter ici ET au test 7, en le justifiant");
  // estChantierActif n'est pas modifié : il ignore le mode d'exécution.
  assert.ok(!/sous_traite|sousTraitance|estSousTraite/.test(sansCommentaires(lire("src/Renovation/chantierActif.mjs"))));
  // Heures des salariés : la liste ne sert qu'à retrouver un nom ; les heures
  // déjà saisies restent dans les totaux.
  assert.ok(!/estSousTraite|sous_traite/.test(sansCommentaires(lire("src/Renovation/HeuresSalaries.jsx"))));
});

console.log(`\n${n} vérifications « chantier de nos équipes » réussies.`);
