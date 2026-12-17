#!/usr/bin/env node
// Vérifie le renommage « Porte intérieure » → « Passage existant entre pièces » dans Profero Plan
// (demande de François du 17/12/2026, projet plan-decoupe-premiers-retours) :
//
//   node scripts/verif-plan-passage-existant.mjs
//
//   1. à l'écran, plus de « Porte intérieure » : choix directs de « Que voulez-vous placer ? », liste « Autre… »
//      (ordinateur et téléphone), fiches, légende des abréviations, bibliothèque du relevé, textes des moteurs ;
//   2. nouveau libellé, abréviation « PAS » dessinée sur le plan, ligne d'aide sous le bouton ;
//   3. message « aucun passage » : nouveau texte et rangé en information (hors compteur « À confirmer ») à l'écran ;
//   4. moteurs inchangés : code INTERIOR_DOOR, libellé et symbole du référentiel, message et classement du module
//      de revue, critère du bilan (aptitude « possible avec limitations ») — réponses de référence tests/division/ ;
//   5. journal des mises à jour.
//
// Données fictives écrites ici. Node pur, aucune base, aucun réseau.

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
const V = await charger(`${E}/vocabulaire.mjs`);
const P = await charger(`${E}/contraintes/placer.mjs`);
const VI = await charger(`${E}/contraintes/viseur.mjs`);
const ER = await charger(`${E}/releve/ecranReleve.mjs`);
const RG = await charger("src/Division/contraintes/revueGuidee.mjs");
const OS = await charger("src/Division/contraintes/outilsSaisie.mjs");
const { BY_TYPE, TYPES } = await charger("src/Division/regles/catalogue.mjs");
const { LIBRARY } = await charger("src/Division/releve/bibliotheque.mjs");

const NOUVEAU = "Passage existant entre pièces";
const AIDE = "Une porte ou une ouverture qui existe aujourd'hui entre deux pièces.";
const MESSAGE = "Aucun passage existant entre pièces : « Regrouper les pièces » sera limité à une pièce par logement. "
  + "Pour un plateau à réaménager, choisissez « Redécouper avec de nouvelles cloisons » (onglet Découpe).";
const MESSAGE_MOTEUR = "Aucun passage entre pièces connu : chaque lot sera limité à une pièce desservie directement.";
const ANCIEN = /porte intérieure/i;

// ── 1. Plus de « Porte intérieure » à l'écran ────────────────────────────────
const choix = V.CHOIX_PLACER.find((c) => c.cle === "INTERIOR_DOOR");
ok(choix && choix.libelle === NOUVEAU, `« Que voulez-vous placer ? » : bouton « ${choix?.libelle} » (type moteur INTERIOR_DOOR)`);
ok(V.CHOIX_PLACER.every((c) => !ANCIEN.test(c.libelle)), "aucun choix direct ne s'appelle plus « Porte intérieure »");
const autre = P.typesAPlacer().flatMap((g) => g.types);
ok(autre.find((t) => t.type === "INTERIOR_DOOR")?.label === NOUVEAU && autre.every((t) => !ANCIEN.test(t.label)),
  "liste « Autre… » (ordinateur) : « Passage existant entre pièces », plus de « Porte intérieure »");
ok(VI.typesPonctuels().flatMap((g) => g.types).every((t) => !ANCIEN.test(t.label)) && VI.CHOIX_TELEPHONE.every((c) => !ANCIEN.test(c.libelle)),
  "téléphone / viseur : aucun libellé « Porte intérieure » (le passage se trace en ligne, sur ordinateur)");
ok(P.nomChoix("INTERIOR_DOOR") === NOUVEAU && P.aidePlacer("INTERIOR_DOOR", "line").startsWith(`${NOUVEAU} :`),
  `consigne pendant le tracé : « ${P.aidePlacer("INTERIOR_DOOR", "line").slice(0, 60)}… »`);
ok(V.libelleCode("INTERIOR_DOOR") === NOUVEAU && V.libelleEquipement("INTERIOR_DOOR") === NOUVEAU && ER.libelleType("INTERIOR_DOOR") === NOUVEAU,
  "fiches, liste des contraintes, revue, relevé : « Passage existant entre pièces »");
const porte = LIBRARY.find((i) => i.type === "INTERIOR_DOOR");
ok(porte && V.libelleBibliotheque(porte) === NOUVEAU && V.symboleBibliotheque(porte) === "PAS",
  "bibliothèque du relevé (visite terrain) : « PAS Passage existant entre pièces »");
const textesMoteurs = [
  "Aucun passage connu entre pièces : un lot ne peut regrouper plusieurs pièces que par une liaison explicite (porte intérieure confirmée ou passage projeté soumis aux règles).",
  "Contrainte INTERIOR_DOOR : Porte intérieure / passage", MESSAGE_MOTEUR,
];
ok(textesMoteurs.every((t) => !ANCIEN.test(V.traduireTexte(t))), "textes des moteurs traduits à l'affichage : plus de « porte intérieure »");

// Code source des écrans : « Porte intérieure » absent hors commentaires.
const sources = [];
const parcourir = (d) => { for (const f of readdirSync(join(racine, d))) { const p = `${d}/${f}`; if (statSync(join(racine, p)).isDirectory()) parcourir(p); else if (/\.(jsx|mjs|js)$/.test(f)) sources.push(p); } };
parcourir(E);
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
// vocabulaire.mjs contient l'ancien libellé comme TEXTE À TRADUIRE (traduireTexte) : vérifié par ses sorties ci-dessus.
const fautifs = sources.filter((f) => !f.endsWith("/vocabulaire.mjs") && ANCIEN.test(sansCommentaires(lire(f))));
ok(fautifs.length === 0, `écrans de Profero Plan (${sources.length - 1} fichiers, hors table de traduction) : aucun « Porte intérieure » affiché${fautifs.length ? ` (${fautifs.join(", ")})` : ""}`);

// ── 2. Abréviation et ligne d'aide ───────────────────────────────────────────
const li = { type: "LineString", coordinates: [[0, 0], [1, 0]] };
const leg = V.legendeSymboles([{ type: "INTERIOR_DOOR", geometry: li }, { type: "INTERIOR_DOOR", geometry: li }]);
ok(leg.length === 1 && leg[0].symbole === "PAS" && leg[0].libelle === NOUVEAU && leg[0].nombre === 2, "légende sous le plan : « PAS Passage existant entre pièces (2) »");
ok(TYPES.every((t) => t.type === "INTERIOR_DOOR" || t.symbol !== "PAS"), "abréviation « PAS » propre à ce type (aucun autre symbole du référentiel)");
const brute = OS.etiquetteContrainte({ type: "INTERIOR_DOOR", confirmation: "OBSERVED", locked: true });
ok(V.etiquettePlan(brute, "INTERIOR_DOOR") === "PAS? 🔒" && V.etiquettePlan(OS.etiquetteContrainte({ type: "SOIL_STACK", confirmation: "CONFIRMED" }), "SOIL_STACK") === "EU",
  "étiquette dessinée sur le plan : « PAS? 🔒 » (non confirmée, verrouillée) ; autres types inchangés (« EU »)");
ok(/text=\{etiquettePlan\(etiquetteContrainte\(c\), c\.type\)\}/.test(lire(`${E}/contraintes/CoucheContraintes.jsx`)), "plan des contraintes : étiquette affichée par etiquettePlan");
ok(choix.aide === AIDE && V.aideEquipement("INTERIOR_DOOR") === AIDE, `ligne d'aide : « ${AIDE} »`);
const QP = lire(`${E}/contraintes/QuePlacer.jsx`);
ok(/c\.aide \?/.test(QP) && /data-plan-v2-placer-aide=\{c\.cle\}/.test(QP) && /\{bouton\}<span data-plan-v2-placer-aide/.test(QP),
  "« Que voulez-vous placer ? » : la ligne d'aide s'affiche sous le bouton");
const FC = lire(`${E}/contraintes/FicheContrainte.jsx`), RGJ = lire(`${E}/contraintes/RevueGuidee.jsx`);
ok(/libelleEquipement\(c\.type\)/.test(FC) && /symboleEquipement\(c\.type\)/.test(FC) && /libelleEquipement\(c\.type\)/.test(lire(`${E}/contraintes/FicheObjet.jsx`))
  && /libelleEquipement\(c\.type\)/.test(RGJ) && /libelleEquipement\(/.test(lire(`${E}/contraintes/EcranContraintes.jsx`)),
  "fiche de la contrainte, fiche de l'objet, liste des contraintes, message « Contrainte ajoutée » : libellés de vocabulaire.mjs");

// ── 3. Message « aucun passage » : texte et classement à l'écran ─────────────
ok(V.traduireTexte(MESSAGE_MOTEUR) === MESSAGE, "message affiché (revue et rapport de préparation) : nouveau texte");
const rv = { unconfirmed_elements: {}, walls_structure_unknown: [], walls_total: 0, openings_type_unknown: [], unconfirmed_constraints: [],
  constraints_with_unknown_values: [], locked: [], rooms_without_ceiling_height: [] };
const prep = { blockers: [], uncertainties: [{ code: "NOT_TECHNICALLY_VALIDATED", message: "Niveau non validé techniquement : résultats provisoires." }],
  missing: [{ code: "NO_ENTRANCE", message: "Aucune entrée ni porte extérieure confirmée : aucun lot ne peut être déclaré accessible." },
    { code: "NO_KNOWN_CONNECTION", message: MESSAGE_MOTEUR }] };
const module = RG.construireRevue(rv, prep);
ok(module.confirm.map((x) => x.cle).join() === "NO_ENTRANCE,NO_KNOWN_CONNECTION" && module.confirm[1].texte === MESSAGE_MOTEUR,
  "sortie du module de revue inchangée (NO_KNOWN_CONNECTION parmi « à confirmer », texte du moteur)");
const ecran = V.revueAffichee(module);
ok(!ecran.confirm.some((x) => x.cle === "NO_KNOWN_CONNECTION") && ecran.info[0].cle === "NO_KNOWN_CONNECTION" && ecran.info[0].texte === MESSAGE,
  "à l'écran : rangé dans « Informations complémentaires », avec le nouveau texte");
const n = RG.comptesRevue(ecran);
ok(n.aConfirmer === 1 && n.complements === 2 && RG.comptesRevue(module).aConfirmer === 2, "compteur « À confirmer » : l'absence de passage n'y est plus comptée (2 → 1)");
ok(V.revueAffichee(RG.construireRevue(rv, { ...prep, missing: prep.missing.slice(0, 1) })).confirm.length === 1, "sans ce message : revue affichée identique");
ok(/const groupes = revueAffichee\(analyse\.groupes\);/.test(RGJ) && /comptesRevue\(groupes\)/.test(RGJ), "écran de la revue : groupes et compteurs lus après revueAffichee");
ok(V.traduireTexte(MESSAGE) === MESSAGE, "nouveau texte stable (aucune double traduction)");

// ── 4. Moteurs et références inchangés ───────────────────────────────────────
ok(BY_TYPE.INTERIOR_DOOR.label === "Porte intérieure / passage" && BY_TYPE.INTERIOR_DOOR.symbol === "PI", "référentiel : code, libellé et symbole d'INTERIOR_DOOR inchangés");
ok(lire("tests/division/references/communs/catalogue-contraintes.json").includes("Porte intérieure / passage"), "réponse de référence du catalogue inchangée");
ok(lire("src/Division/generateur/preparation.mjs").includes(MESSAGE_MOTEUR) && lire("tests/division/references/communs/generateur-3a.json").includes(MESSAGE_MOTEUR),
  "rapport de préparation : message du moteur inchangé, identique aux références");
ok(/const A_CONFIRMER = \["NO_ENTRANCE", "NO_KNOWN_CONNECTION"\];/.test(lire("src/Division/contraintes/revueGuidee.mjs")), "module de revue : classement inchangé");
ok(/prepMissing\.has\("NO_KNOWN_CONNECTION"\)/.test(lire("src/Division/releve/bilan.mjs")),
  "bilan : critère inchangé (aptitude « possible avec limitations » sans passage connu) — reclassement d'affichage seulement");
const calcul = ["src/Division/regles", "src/Division/generateur", "src/Division/contraintes", "src/Division/releve"];
const calc = []; for (const d of calcul) for (const f of readdirSync(join(racine, d))) if (f.endsWith(".mjs")) calc.push(`${d}/${f}`);
ok(calc.every((f) => !/ecrans\/vocabulaire/.test(lire(f))), `modules de calcul (${calc.length}) : aucun n'importe la table d'affichage`);

// ── 5. Journal ───────────────────────────────────────────────────────────────
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const jl = JOURNAL_MAJ.find((x) => x.date === "2026-12-17" && /Passage existant entre pièces/.test(`${x.titre} ${x.quoi ?? ""}`));
ok(jl && jl.type === "amelioration", "journal des mises à jour : entrée du 17/12/2026 (amélioration)");

console.log(`\n${nb} vérifications passées.`);
