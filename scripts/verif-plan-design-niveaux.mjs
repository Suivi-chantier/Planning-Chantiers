#!/usr/bin/env node
// Vérifie l'onglet « Niveaux » d'une étude Profero Plan en cartes (projet
// design-profero-plan, tâche 5, constats A2 et F2 de l'audit : le tableau des
// niveaux sortait de l'écran sur téléphone).
//
//   node scripts/verif-plan-design-niveaux.mjs
//
//   1. module pur carteNiveau.mjs : hauteur vide → « inconnue » (jamais vide ni 0) ;
//      action principale selon l'état (aucun plan → « Importer le relevé », plan → « Ouvrir le plan ») ;
//      versions pas lues ou illisibles → jamais « aucun plan », action secondaire ; statut de géométrie inconnu visible ;
//   2. cartes : une carte par niveau, groupées par bâtiment, plus de tableau ;
//      bouton principal ≥ 44 px, pleine largeur ; « Modifier » en secondaire ;
//   3. grille : une colonne sur téléphone (min(100%, …)), aucune largeur minimale fixe ;
//   4. « Ajouter un bâtiment » / « Ajouter un niveau » toujours là ; reprise de la visite dans l'onglet ;
//      l'« Étape suivante » sans niveau pointe vers l'onglet Niveaux ; composants courts ; journal des MAJ.
//
// Niveaux et versions : données fictives écrites ici. Node pur, aucune base, aucun réseau.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const DOS = "src/Division/ecrans";
const M = await charger(`${DOS}/etude/carteNiveau.mjs`);

// ── 1. Module pur ────────────────────────────────────────────────────────────
const SRC_M = lire(`${DOS}/etude/carteNiveau.mjs`);
ok(!/supabase|Date\.now|new Date|toLocale(Date)?String\(\)/.test(SRC_M.replace(/\/\/[^\n]*/g, "")), "carteNiveau.mjs : module pur (aucun accès Supabase, aucune horloge)");
ok(lire(`${DOS}/etude/carteNiveau.js`).trim() === 'export * from "./carteNiveau.mjs";', "carteNiveau.js : façade du module pur");

const RDC = { id: "n1", libelle: "RDC", altitude_m: 0, epaisseur_plancher_m: null, hsp_m: 2.5 };
const R1 = { id: "n2", libelle: "R+1", altitude_m: null, epaisseur_plancher_m: undefined, hsp_m: null };
const h0 = M.hauteursNiveau(RDC);
ok(h0.map((h) => h.valeur).join(" | ") === "0 m | inconnue | 2,5 m", "hauteurs : 0 reste « 0 m », vide → « inconnue »");
ok(M.hauteursNiveau(R1).every((h) => h.inconnue) && M.hauteursNiveau(R1).map((h) => h.valeur).join(" | ") === "inconnue | inconnue | non mesurée",
  "hauteurs : toutes inconnues → « inconnue », hauteur sous plafond « non mesurée » (jamais vide ni 0 ; décision du 17/12/2026)");
ok(M.HAUTEURS_NIVEAU.map((h) => h.libelle).join(",") === "Altitude Z,Épaisseur plancher,Hauteur sous plafond", "hauteurs : altitude, plancher, hauteur sous plafond");

const plans = { charge: true, erreur: null, parNiveau: { n1: { niveau_id: "n1", version: 2, origine: "IMPORT", created_at: "2026-12-14T09:30:00Z" } } };
const statuts = { charge: true, erreur: null, parNiveau: { n1: { geometry: { status: "VALIDATED" } } } };
const avec = M.etatCarteNiveau({ niveau: RDC, plans, statuts });
ok(avec.plan.etat === "present" && avec.plan.texte === "Plan version 2", "plan importé : « Plan version 2 »");
ok(avec.geometrie.etat === "statut" && avec.geometrie.statut === "VALIDATED", "plan importé : statut de la géométrie lu (pastille)");
ok(avec.action.cle === "ouvrir" && avec.action.libelle === "Ouvrir le plan" && avec.action.principal, "plan importé : action principale « Ouvrir le plan »");
ok(avec.resume === "Relevé importé le 14/12/2026", "résumé lu tel quel : origine et date de la version (aucun calcul)");
ok(M.resumeVersion({ version: 3, origine: "USER_EDIT", created_at: "2026-12-15T23:59:00Z" }) === "Plan modifié le 15/12/2026", "résumé : plan modifié après l'import");

const sans = M.etatCarteNiveau({ niveau: R1, plans, statuts });
ok(sans.plan.etat === "aucun" && sans.plan.texte === "Aucun plan" && sans.geometrie === null && sans.resume === null, "aucun plan : « Aucun plan », ni géométrie ni résumé");
ok(sans.action.cle === "importer" && sans.action.libelle === "Importer le relevé" && sans.action.principal, "aucun plan : action principale « Importer le relevé »");
const archive = M.etatCarteNiveau({ niveau: R1, plans, statuts, lectureSeule: true });
ok(archive.action.cle === "onglet" && !archive.action.principal, "étude archivée sans plan : pas d'« Importer le relevé »");

const lecture = M.etatCarteNiveau({ niveau: RDC, plans: { charge: false, parNiveau: {}, erreur: null }, statuts });
const illisible = M.etatCarteNiveau({ niveau: RDC, plans: { charge: true, parNiveau: {}, erreur: "réseau" }, statuts });
ok(lecture.plan.etat === "lecture" && illisible.plan.etat === "illisible" && ![lecture, illisible].some((c) => /aucun plan/i.test(c.plan.texte)),
  "versions pas lues ou illisibles : jamais « aucun plan » affirmé");
ok(/inconnu/.test(illisible.plan.texte) && [lecture, illisible].every((c) => c.action.cle === "onglet" && !c.action.principal), "versions illisibles : état inconnu, action secondaire seulement");
const geoInconnue = M.etatCarteNiveau({ niveau: RDC, plans, statuts: { charge: true, erreur: "x", parNiveau: {} } });
ok(geoInconnue.geometrie.etat === "inconnu", "statut de géométrie illisible : « statut inconnu », jamais validé");

// ── 2. Cartes rendues ────────────────────────────────────────────────────────
const CN = lire(`${DOS}/etude/CarteNiveau.jsx`);
const BB = lire(`${DOS}/BlocBatiments.jsx`);
ok(!/<table|<thead|<tr\b|<td\b|<th\b/.test(BB), "BlocBatiments : plus de tableau des niveaux");
ok(/<CarteNiveau /.test(BB) && /niveaux\.map\(\(n\) => formOuvert\(b\.id, n\.id\)/.test(BB) && /donnees\.batiments\.map\(\(b\) =>/.test(BB),
  "une carte par niveau, groupées par bâtiment (formulaire de modification à la place de la carte)");
ok(/etatCarteNiveau\(\{ niveau, plans, statuts, lectureSeule \}\)/.test(CN) && /hauteursNiveau\(niveau\)/.test(CN), "CarteNiveau : contenu rangé par le module pur");
ok(/const GRAND = \{ minHeight: 44, width: "100%"/.test(CN) && /a\.principal \? s\.boutonPrincipal\(\) : s\.bouton\(\)\), \.\.\.GRAND/.test(CN),
  "action principale : bouton plein, ≥ 44 px de haut, pleine largeur de la carte");
ok(/s\.bouton\(\), minHeight: 44, flexShrink: 0 \}\} data-plan-v2-modifier-niveau/.test(CN), "« Modifier » en secondaire (contour), 44 px");
ok(/<Pastille statut=\{c\.geometrie\.statut\}/.test(CN) && /géométrie : statut inconnu/.test(CN), "état de la géométrie en pastille ; inconnu écrit en toutes lettres");

// ── 3. Téléphone : une colonne, rien hors écran ──────────────────────────────
ok(/export const GRILLE_CARTES = \{ display: "grid", gridTemplateColumns: "repeat\(auto-fill, minmax\(min\(100%, \d+px\), 1fr\)\)"/.test(CN),
  "grille de cartes : plusieurs colonnes sur ordinateur, une seule sur 390 px (min(100%, …))");
const LARGE = /minWidth: (?:[3-9]\d{2}|\d{4,})/; // ≥ 300 px : ne tiendrait pas dans une carte sur 390 px
ok(!LARGE.test(BB) && !LARGE.test(CN) && !/overflowX/.test(BB), "aucune largeur minimale de 300 px ou plus ni défilement horizontal dans l'onglet Niveaux");
ok(/minWidth: 0, overflowWrap: "anywhere"/.test(CN), "nom de niveau long : passe à la ligne au lieu de déborder");

// ── 4. Le reste de l'onglet ──────────────────────────────────────────────────
ok(/data-plan-v2-ajouter-batiment=""/.test(BB) && /donnees\.batiments\.length === 0 \? s\.boutonPrincipal\(\) : s\.bouton\(\)/.test(BB),
  "« Ajouter un bâtiment » : plein sur une étude vide, secondaire ensuite");
ok(/data-plan-v2-ajouter-niveau=\{b\.id\}/.test(BB) && /niveaux\.length === 0 \? s\.boutonPrincipal\(\) : s\.bouton\(\)/.test(BB),
  "« Ajouter un niveau » : plein sur un bâtiment sans niveau, secondaire ensuite");
const C = lire(`${DOS}/etude/ContenuOngletEtude.jsx`);
ok(/<BlocRepriseVisite /.test(C) && /<BlocBatiments /.test(C), "onglet Niveaux : reprise de la visite terrain et bâtiments");
const A = await charger(`${DOS}/etude/avancementEtude.mjs`);
ok(/onglet: "niveaux"/.test(lire(`${DOS}/etude/avancementEtude.mjs`)) && A.ETAPES_AVANCEMENT[0].cible.onglet === "plan",
  "« Étape suivante » : sans niveau → onglet Niveaux (Ajouter un bâtiment / un niveau visibles) ; « Importer le relevé » → onglet Plan");
for (const f of ["BlocBatiments.jsx", "etude/CarteNiveau.jsx", "etude/carteNiveau.mjs"]) {
  const n = lire(`${DOS}/${f}`).split("\n").length;
  ok(n < 200, `${f} : composant court (${n} lignes)`);
}
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-16" && /niveaux d'une étude en cartes/i.test(x.titre));
ok(j && j.quoi && j.comment && j.pages?.some((p) => p.id === "plan_v2"), "journal des mises à jour : entrée du 16/12/2026 (niveaux en cartes)");

console.log(`verif-plan-design-niveaux : OK (${nb} contrôles)`);
