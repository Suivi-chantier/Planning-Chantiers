// Vérifie la barre « Sous-traitant » du planning semaine et mois (projet
// « Chantiers sous-traités », tâche 7 ; docs/projets/chantiers-sous-traites.md,
// étape 4) et son branchement dans Planning.jsx / PlanningMensuel.jsx.
// Aucun réseau, aucune base : données fictives construites ici (exemple issu
// des tests, données fictives), plus lecture des sources.
//   node scripts/verif-planning-sous-traitant.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { filtrerChantiersActifs } from "../src/Renovation/chantierActif.mjs";
import {
  barresSousTraitants, barresDuJour, barresDeLaPeriode, barreCouvre, lignesPlanningSemaine,
  chantiersChoixMensuel, nomSousTraitant, libelleBarre, indexNomsSousTraitants, celluleRemplie, dateISO,
  SOUS_TRAITANT_NON_RENSEIGNE, SOUS_TRAITANT_INTROUVABLE, SOUS_TRAITANT_EN_LECTURE,
  ETAT_DATES_NON_RENSEIGNEES, ETAT_DEBUT_NON_RENSEIGNE, ETAT_FIN_NON_RENSEIGNEE, ETAT_DATES_INCOHERENTES,
} from "../src/Renovation/planningSousTraitant.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.split("\n").filter(l => !/^\s*(\/\/|\*)/.test(l)).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
const SEMAINE = JOURS.map((jour, i) => ({ jour, date: `2026-12-${String(14 + i).padStart(2, "0")}` }));
const NOMS = indexNomsSousTraitants([{ id: "f1", nom: "Artisan Fictif" }, { id: "f2", nom: "  " }]);

// ─── 1. Module pur ──────────────────────────────────────────────────────────
test("1. module pur : ni Supabase, ni horloge, ni accès base ; façade .js", () => {
  const s = lire("src/Renovation/planningSousTraitant.mjs");
  assert.ok(!/(?:\bimport\b|\bfrom\b)[^\n]*supabase/i.test(s), "aucun import Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\(/.test(s), "aucune horloge");
  assert.ok(!/\.from\s*\(\s*["']|\.rpc\s*\(|fetch\(|process\.env/.test(s), "aucun accès base ni réseau");
  assert.match(lire("src/Renovation/planningSousTraitant.js"), /export \* from "\.\/planningSousTraitant\.mjs"/);
});

// ─── 2. Libellés ────────────────────────────────────────────────────────────
test("2. libellé « Sous-traitant <nom> — <chantier> », jamais un faux nom", () => {
  assert.equal(libelleBarre({ nom: "CH A", sous_traitant_id: "f1" }, NOMS), "Sous-traitant Artisan Fictif — CH A");
  assert.equal(nomSousTraitant({ sous_traitant_id: null }, NOMS), SOUS_TRAITANT_NON_RENSEIGNE);
  assert.equal(nomSousTraitant({}, NOMS), SOUS_TRAITANT_NON_RENSEIGNE);
  assert.equal(libelleBarre({ nom: "CH A" }, NOMS), "Sous-traitant non renseigné — CH A");
  assert.equal(nomSousTraitant({ sous_traitant_id: "f1" }, null), SOUS_TRAITANT_EN_LECTURE, "liste pas encore lue");
  assert.equal(nomSousTraitant({ sous_traitant_id: "zz" }, NOMS), SOUS_TRAITANT_INTROUVABLE);
  assert.equal(nomSousTraitant({ sous_traitant_id: "f2" }, NOMS), SOUS_TRAITANT_INTROUVABLE, "nom vide");
  assert.equal(libelleBarre({ sous_traitant_id: "f1" }, NOMS), "Sous-traitant Artisan Fictif — chantier sans nom");
});

// ─── 3. Barres et dates ─────────────────────────────────────────────────────
const ST = (id, extra = {}) => ({ id, nom: id.toUpperCase(), couleur: "#123456", mode_execution: "sous_traite", sous_traitant_id: "f1", ...extra });

test("3. barre sur les dates d'intervention, bornes incluses ; sans dates : pas de barre, raison affichée", () => {
  const { barres, sansDates } = barresSousTraitants({ nomsParId: NOMS, chantiers: [
    { id: "int", nom: "INTERNE", intervention_debut: "2026-12-14", intervention_fin: "2026-12-18" },
    ST("a", { intervention_debut: "2026-12-15", intervention_fin: "2026-12-16" }),
    ST("b"),
    ST("c", { intervention_debut: "2026-12-15" }),
    ST("d", { intervention_fin: "2026-12-15" }),
    ST("e", { intervention_debut: "2026-12-18", intervention_fin: "2026-12-15" }),
    ST("f", { intervention_debut: "2026-12-01", intervention_fin: "2026-12-31", statut: "perdu" }),
    ST("g", { intervention_debut: "2026-12-01", intervention_fin: "2026-12-31", archive_le: "2026-12-01T00:00:00Z" }),
    ST("h", { intervention_debut: "2026-12-10T00:00:00", intervention_fin: "2026-12-14", statut: "termine", sous_traitant_id: null }),
  ] });
  assert.deepEqual(barres.map(b => [b.chantierId, b.debut, b.fin]), [["a", "2026-12-15", "2026-12-16"], ["h", "2026-12-10", "2026-12-14"]],
    "chantier interne : aucune barre ; perdu / archivé : aucune barre");
  assert.equal(barres[1].libelle, "Sous-traitant non renseigné — H");
  assert.deepEqual(sansDates.map(x => [x.chantierId, x.etat]), [
    ["b", ETAT_DATES_NON_RENSEIGNEES], ["c", ETAT_FIN_NON_RENSEIGNEE], ["d", ETAT_DEBUT_NON_RENSEIGNE], ["e", ETAT_DATES_INCOHERENTES],
  ]);
  assert.equal(sansDates[0].raison, "dates d'intervention non renseignées");
  const a = barres[0];
  assert.deepEqual(SEMAINE.map(j => barreCouvre(a, j.date)), [false, true, true, false, false]);
  assert.deepEqual(barresDuJour(barres, "2026-12-14").map(b => b.chantierId), ["h"]);
  assert.deepEqual(barresDuJour(barres, "2026-12-19"), []);
  const periode = barresDeLaPeriode(barres, SEMAINE);
  assert.deepEqual(periode.map(b => b.chantierId), ["a", "h"]);
  assert.deepEqual(periode[0].parJour, { Lundi: false, Mardi: true, Mercredi: true, Jeudi: false, Vendredi: false });
  assert.deepEqual(barresDeLaPeriode(barres, [{ jour: "Lundi", date: "2027-01-04" }]), [], "semaine hors intervention : aucune barre");
  assert.equal(dateISO("pas une date"), null);
  assert.equal(dateISO("2026-13-01"), null);
  assert.deepEqual(barresSousTraitants({}), { barres: [], sansDates: [] });
});

// ─── 4. Lignes du planning semaine ──────────────────────────────────────────
test("4. semaine : plus de ligne pour un sous-traité ; historique déjà saisi conservé ; internes identiques", () => {
  const chantiers = [
    { id: "a" }, { id: "b", mode_execution: "interne" }, { id: "t", statut: "termine" },
    ST("s1"), ST("s2"), { id: "x", archive_le: "x" },
  ];
  const actifs = filtrerChantiersActifs(chantiers);
  // Aucune case : seules les lignes « nos équipes ».
  const vide = lignesPlanningSemaine({ chantiers: actifs, cells: {}, jours: JOURS });
  assert.deepEqual(vide.lignes.map(c => c.id), ["a", "b"]);
  assert.equal(vide.historique.size, 0);
  // Case remplie sur s2 (affectation saisie avant le passage en sous-traitance).
  const cells = { s2_Mardi: { planifie: "Pose fictive", ouvriers: ["Ouvrier Fictif"] }, s1_Lundi: { planifie: "", ouvriers: [] } };
  const avec = lignesPlanningSemaine({ chantiers: actifs, cells, jours: JOURS });
  assert.deepEqual(avec.lignes.map(c => c.id), ["a", "b", "s2"], "s2 reste à sa place, s1 (case vide) non");
  assert.deepEqual([...avec.historique], ["s2"]);
  // Sans chantier sous-traité : exactement filtrerChantiersActifs (mêmes objets, même ordre).
  const internes = chantiers.filter(c => c.mode_execution !== "sous_traite");
  const r = lignesPlanningSemaine({ chantiers: filtrerChantiersActifs(internes), cells, jours: JOURS });
  assert.deepEqual(r.lignes, filtrerChantiersActifs(internes));
  r.lignes.forEach((c, i) => assert.equal(c, filtrerChantiersActifs(internes)[i]));
  assert.equal(celluleRemplie({ vehicules: [{ id: "v" }] }), true);
  assert.equal(celluleRemplie({ planifie: "", reel: "", ouvriers: [], vehicules: [] }), false);
  assert.equal(celluleRemplie(null), false);
});

// ─── 5. Choix du planning mensuel ───────────────────────────────────────────
test("5. mois : sous-traité retiré des choix, sauf s'il est déjà lié à un événement", () => {
  const chantiers = [{ id: "a" }, { id: "t", statut: "termine" }, ST("s1"), ST("s2"), { id: 7, mode_execution: "sous_traite" }];
  assert.deepEqual(chantiersChoixMensuel({ chantiers }).map(c => c.id), ["a", "t"]);
  assert.deepEqual(chantiersChoixMensuel({ chantiers, idsDejaUtilises: ["s2", null, 7] }).map(c => c.id), ["a", "t", "s2", 7]);
  const internes = [{ id: "a" }, { id: "t", statut: "termine" }, { id: "b", mode_execution: "interne" }];
  assert.deepEqual(chantiersChoixMensuel({ chantiers: internes }), internes, "internes : liste identique");
});

// ─── 6. Branchement des écrans ──────────────────────────────────────────────
test("6. Planning semaine : lignes, barres, historique, noms", () => {
  const s = sansCommentaires(lire("src/Renovation/Planning.jsx"));
  assert.match(s, /from "\.\/planningSousTraitant"/);
  assert.match(s, /const chantiersActifs = useMemo\(\(\) => filtrerChantiersActifs\(chantiersAll\), \[chantiersAll\]\);/);
  assert.match(s, /lignesPlanningSemaine\(\{ chantiers: chantiersActifs, cells, jours: JOURS \}\)/);
  assert.match(s, /barresSousTraitants\(\{ chantiers: chantiersAll, nomsParId: nomsSousTraitants \}\)/);
  assert.match(s, /barresDeLaPeriode\(sousTraitants\.barres, /);
  assert.match(s, /if \(estHistorique\(cId\) && !celluleRemplie\(cells\[`\$\{cId\}_\$\{jour\}`\]\)\) return;/, "case vide d'une ligne historique : ne s'ouvre pas");
  assert.match(s, /\{barresSemaine\.map\(renderBarre\)\}/, "barres dans la grille PC");
  assert.match(s, /\{barresJour\.map\(renderBarreMobile\)\}/, "barres dans la vue téléphone");
  assert.match(s, /!isFilled\(cc\) && !estHistorique\(cc\.id\)/, "ligne historique jamais dans « À planifier »");
  assert.match(s, /useNomsSousTraitants\(chantiersAll\)/);
  // Les barres ne sont jamais cliquables.
  const debut = s.indexOf("const renderBarre = ");
  assert.ok(debut > 0 && !/onClick/.test(s.slice(debut, s.indexOf("{actifs.map(renderRow)}", debut))), "barre PC sans clic");
  const debutM = s.indexOf("const renderBarreMobile = ");
  assert.ok(debutM > 0 && !/onClick/.test(s.slice(debutM, s.indexOf("if (chantiers.length === 0", debutM))), "barre téléphone sans clic");
});

test("7. Planning mensuel : choix filtrés, barres en lecture seule", () => {
  const s = sansCommentaires(lire("src/Renovation/PlanningMensuel.jsx"));
  assert.match(s, /chantiersChoixMensuel\(\{ chantiers: chantiersTous, idsDejaUtilises: events\.map\(e => e\.chantier_id\) \}\)/);
  assert.match(s, /barresSousTraitants\(\{ chantiers: chantiersTous, nomsParId: nomsSousTraitants \}\)/);
  assert.match(s, /barresDuJour\(sousTraitants\.barres, iso\)/);
  assert.match(s, /data-planning-barre-sous-traitant\s+onClick=\{e => e\.stopPropagation\(\)\}/, "clic sur la barre : n'ouvre pas d'événement");
  assert.match(s, /const placeEvents = Math\.max\(0, 3 - dayBarres\.length\);/, "sans barre : 3 événements par case, comme avant");
});

test("8. noms des sous-traitants : même lecture que la fiche chantier, rien lu sans chantier sous-traité", () => {
  const s = sansCommentaires(lire("src/Renovation/useNomsSousTraitants.js"));
  assert.match(s, /chargerFournisseursSousTraitance\(\)/);
  assert.match(s, /\.some\(estSousTraite\)/);
  assert.match(s, /if \(!besoin\) return undefined;/);
});

console.log(`\n${n} vérifications « planning sous-traitant » réussies.`);
