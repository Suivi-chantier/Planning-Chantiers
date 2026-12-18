#!/usr/bin/env node
// Projet fiche-client-salesforce, tâche 6 : onglet « Documents » de la fiche client (toutes les pièces du client).
//
//   node scripts/verif-fiche-client-documents.mjs
//
// Sans base (Node pur), exemple issu des tests, données fictives :
//   1. module pur, écran sans calcul ;
//   2. acte authentique : SEULEMENT par acteSigneVue (signatureNotaire.mjs), même libellé que la fiche mission ;
//   3. missions empilées comme l'onglet Dossier, pièces rangées par mission ; avancement par piecesMission.mjs ;
//   4. pièces demandées dans l'espace client : mêmes statuts que portail_pieces_demandees / « Prêt pour le portail »,
//      demandé / reçu ; dépôts du client ;
//   5. toutes les pièces reprises : la partie documents de l'ancien onglet « Patrimoine & documents » (FicheDocuments :
//      pièces suivies, dépôts, pièces de l'étude, Drive) est dans Documents ; « Patrimoine » ne garde que le patrimoine ;
//      les anciens liens « documents » ouvrent Documents ;
//   6. aucun nouveau chemin d'écriture, aucune suppression nouvelle (DocumentsMission sans ses gestes de suppression) ;
//   7. lecture impossible ≠ vide ; absent = « aucun document » / « non renseigné » ;
//   8. onglet après Biens, journal des mises à jour, une étape d'un lot « rapides-* ».
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as D from "../src/Invest/crm/ficheDocumentsVue.mjs";
import { acteSigneVue, libelleActeSigne } from "../src/Invest/dossiers/signatureNotaire.mjs";
import { avancementPieces } from "../src/Invest/dossiers/piecesMission.mjs";
import { STATUTS_PIECE_TRAITEE } from "../src/Invest/crm/pretPortail.mjs";
import { ONGLETS_CLIENT, cibleOnglet } from "../src/Invest/crm/crmV2Vue.mjs";
import { missionsEmpilees } from "../src/Invest/crm/ficheClientVue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (src) => src.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.stack || e.message}`); }
};

// ── Exemple issu des tests, données fictives ────────────────────────────────
const AUJ = "2026-12-18";
const DOSSIERS = [
  { id: "d-old", reference: "INV-T-OLD", statut: "termine", date_ouverture: "2025-01-10", date_cloture: "2025-06-01", motif_cloture: "projet terminé" },
  { id: "d-new", reference: "INV-T-NEW", statut: "actif", date_ouverture: "2026-06-02", libelle: "T3 fictif" },
];
const PIECES = [
  { id: "p1", dossier_id: "d-new", genre: "piece_client", categorie: "identite", libelle: "Pièce d'identité", statut: "recue", obligatoire: true },
  { id: "p2", dossier_id: "d-new", genre: "piece_client", categorie: "revenus", libelle: "Avis d'imposition", statut: "demandee", obligatoire: true },
  { id: "p3", dossier_id: "d-new", genre: "piece_client", categorie: "acte_authentique", libelle: "Acte authentique du 10/12/2026", statut: "recue",
    chemin: "clients/c/mission/d-new/piece_client/1_acte.pdf", nom_fichier: "acte.pdf", recu_le: "2026-12-10" },
  { id: "p4", dossier_id: "d-new", genre: "document_profero", categorie: "lettre_mission", libelle: "Lettre de mission", statut: "depose" },
  { id: "p5", dossier_id: "d-old", genre: "piece_client", categorie: "identite", libelle: "Pièce d'identité", statut: "validee" },
];

const ECRAN = lire("src/Invest/crm/OngletDocumentsFiche.jsx");
const MODULE = lire("src/Invest/crm/ficheDocumentsVue.mjs");
const FICHE = lire("src/Invest/crm/FicheClientV2.jsx");
const MISSION = lire("src/Invest/dossiers/DocumentsMission.jsx");

test("1. module pur (aucun accès Supabase, aucune horloge), façade .js, écran sans calcul", () => {
  assert.ok(!/supabase|new Date\(|Date\.now|fetch\(/.test(sansCommentaires(MODULE)), "module pur");
  assert.equal(lire("src/Invest/crm/ficheDocumentsVue.js").trim(), 'export * from "./ficheDocumentsVue.mjs";');
  assert.match(ECRAN, /import \{ documentsMissions, piecesPortail \} from "\.\/ficheDocumentsVue"/);
  assert.ok(!/acteSigneVue|avancementPieces|libelleActeSigne/.test(sansCommentaires(ECRAN)), "l'écran ne calcule ni l'acte ni l'avancement");
});

test("2. acte authentique : par acteSigneVue (signatureNotaire.mjs), même libellé que la fiche mission, jamais recalculé", () => {
  assert.match(MODULE, /import \{ acteSigneVue, CATEGORIE_ACTE \} from "\.\.\/dossiers\/signatureNotaire\.mjs"/);
  assert.ok(!/Acte signé le/.test(sansCommentaires(MODULE)), "aucun libellé d'acte écrit à la main");
  const v = D.documentsMissions({ dossiers: DOSSIERS, pieces: PIECES, aujourdhui: AUJ });
  const neuf = v.missions.find((m) => m.dossierId === "d-new");
  assert.deepEqual(neuf.acte.vue, acteSigneVue(PIECES.filter((p) => p.dossier_id === "d-new" && p.categorie === "acte_authentique")));
  assert.equal(neuf.acte.texte, libelleActeSigne("2026-12-10"));
  assert.equal(neuf.acte.etat, "ok");
  const vieux = v.missions.find((m) => m.dossierId === "d-old");
  assert.equal(vieux.acte.etat, "absent"); assert.equal(vieux.acte.texte, D.AUCUN_ACTE);
  // Ouverture de l'acte : même bucket que la fiche mission, lien de courte durée.
  assert.match(ECRAN, /import \{ BUCKET \} from "\.\.\/dossiers\/ActeSigne"/);
  assert.match(ECRAN, /createSignedUrl\(acte\.vue\.chemin, 300\)/);
});

test("3. missions empilées comme l'onglet Dossier ; pièces de chaque mission ; avancement par piecesMission.mjs", () => {
  const v = D.documentsMissions({ dossiers: DOSSIERS, pieces: PIECES, aujourdhui: AUJ });
  assert.equal(v.etat, "ok");
  assert.deepEqual(v.missions.map((m) => m.dossierId), missionsEmpilees(DOSSIERS, AUJ).map((m) => m.dossierId));
  assert.deepEqual(v.missions.map((m) => [m.dossierId, m.depliee, m.modifiable]), [["d-new", true, true], ["d-old", false, false]]);
  const neuf = v.missions[0];
  assert.equal(neuf.nombre, 4, "toutes les lignes de la mission, acte et document Profero compris");
  assert.deepEqual(neuf.avancement, avancementPieces(PIECES.filter((p) => p.dossier_id === "d-new")));
  assert.equal(neuf.resume, "1 / 2 pièces reçues", "l'acte n'entre pas dans les pièces attendues (CATEGORIES_HORS_AVANCEMENT)");
  assert.equal(v.missions[1].nombre, 1);
  // Somme des lignes réparties = toutes les pièces : aucune pièce perdue.
  assert.equal(v.missions.reduce((s, m) => s + m.nombre, 0), PIECES.length);
  // Le détail par catégorie est l'écran existant de la mission, mission close = consultation seule.
  assert.match(ECRAN, /<DocumentsMission T=\{T\} client=\{client\} dossier=\{m\.dossier\} profil=\{profil\} modifiable=\{m\.modifiable\} suppression=\{false\} \/>/);
  assert.match(ECRAN, /\.from\("invest_dossier_pieces"\)\.select\([^)]*\)\.in\("dossier_id", ids\)/, "une seule lecture pour toutes les missions");
});

test("4. pièces demandées dans l'espace client : mêmes statuts que portail_pieces_demandees, demandé / reçu ; dépôts", () => {
  assert.deepEqual(Object.keys(D.ETATS_PIECE_PORTAIL).sort(), [...STATUTS_PIECE_TRAITEE].sort());
  const structuration = { donnees: { collecte: { documents: [
    { id: "cni", label: "Pièce d'identité", statut: "Demandé", required: true },
    { id: "avis", label: "Avis d'imposition", statut: "Reçu" },
    { id: "rib", label: "RIB", statut: "Validé" },
    { id: "bulletins", label: "Bulletins de salaire", statut: "À demander" },
    { id: "taxe", label: "Taxe foncière", statut: "À vérifier" },
  ] } } };
  const depots = [
    { id: "x1", libelle: "Avis d'imposition", nom_fichier: "avis.pdf", statut: "accepte", depose_le: "2026-12-01T10:00:00Z" },
    { id: "x2", libelle: "Taxe foncière", nom_fichier: "taxe.pdf", statut: "a_verifier", depose_le: "2026-12-15T10:00:00Z" },
    { id: "x3", libelle: "Brouillon", nom_fichier: "b.pdf", statut: "en_attente_fichier" },
    { id: "x4", libelle: "RIB", nom_fichier: "rib.pdf", statut: "refuse", depose_le: "2026-11-01T10:00:00Z", motif: "illisible" },
  ];
  const p = D.piecesPortail({ structuration, depots });
  assert.equal(p.pieces.etat, "ok");
  assert.deepEqual(p.pieces.lignes.map((l) => [l.id, l.etatLibelle]), [["cni", "demandé"], ["taxe", "reçu, à vérifier"], ["avis", "reçu"], ["rib", "reçu (validé)"]]);
  assert.equal(p.demandees, 1); assert.equal(p.recues, 3); assert.equal(p.pieces.aDemander, 1, "« À demander » : pas encore demandée au client");
  assert.deepEqual(p.depots.lignes.map((d) => [d.id, d.statutLibelle]), [["x2", "à vérifier"], ["x1", "accepté"], ["x4", "refusé"]]);
  assert.equal(p.depots.lignes.find((d) => d.id === "x4").motif, "illisible");
  assert.deepEqual(D.STATUTS_DEPOT_MONTRES, ["a_verifier", "accepte", "refuse"], "les dépôts que le client voit lui-même (vue portail_depots)");
  const migr = lire("supabase/migrations/20261002200000_portail_client_invest_depots.sql");
  assert.match(migr, /where x ->> 'statut' = 'Demandé'/, "le client voit les pièces au statut « Demandé »");
  // Aucune pièce demandée / pas d'étude : dit, jamais une liste vide muette.
  assert.equal(D.piecesPortail({ structuration: { donnees: { collecte: { documents: [{ id: "a", label: "A", statut: "À demander" }] } } }, depots: [] }).pieces.etat, "aucune");
  assert.equal(D.piecesPortail({ structuration: null, depots: [] }).pieces.etat, "sans_etude");
  assert.equal(D.piecesPortail({ structuration: null, depots: [] }).depots.etat, "aucun");
});

test("5. toutes les pièces reprises : la partie documents de « Patrimoine & documents » est dans Documents ; « Patrimoine » seul", () => {
  const cles = ONGLETS_CLIENT.map((o) => o.cle);
  assert.equal(cles[cles.indexOf("biens") + 1], "documents", "Documents juste après Biens");
  assert.equal(ONGLETS_CLIENT.find((o) => o.cle === "documents").libelle, "Documents");
  // Tâche 7 : l'ancien onglet « Patrimoine » est dans « Profil » (clé patrimoine_documents redirigée).
  assert.equal(ONGLETS_CLIENT.find((o) => o.cle === "profil").libelle, "Profil");
  assert.deepEqual(cibleOnglet("patrimoine_documents"), { onglet: "profil", ancre: null });
  assert.deepEqual(cibleOnglet("documents"), { onglet: "documents", ancre: "documents" }, "les anciens liens « documents » ouvrent Documents");
  assert.deepEqual(cibleOnglet("patrimoine"), { onglet: "profil", ancre: "patrimoine" });
  // FicheDocuments (pièces suivies, dépôts à vérifier, pièces de l'étude, Drive) déménagé tel quel dans Documents.
  assert.match(ECRAN, /<div id="fiche-documents"[^>]*>\s*<FicheDocuments T=\{T\} client=\{client\} profil=\{profil\} depotsClient=\{depotsClient\} etude=\{etude\} onChange=\{onChange\} onOuvrirEtude=\{onOuvrirEtude\} \/>/);
  const fd = lire("src/Invest/crm/FicheDocuments.jsx");
  for (const m of [/syntheseDocuments\(liste, demandes\)/, /depotsClient === null/, /Pièces de l'étude patrimoniale/, /<DocumentsSection folder=\{`clients\/\$\{client\.id\}`\} T=\{T\} lectureSeule \/>/]) assert.match(fd, m);
  const pd = FICHE.slice(FICHE.indexOf('{onglet === "profil" && ('));
  const bloc = pd.slice(0, pd.indexOf(")}") + 2);
  assert.match(bloc, /<OngletProfilFiche /); assert.ok(!/FicheDocuments/.test(bloc + lire("src/Invest/crm/OngletProfilFiche.jsx")), "plus de documents dans Profil / Patrimoine");
  assert.match(FICHE, /onglet === "documents" && \(\s*<OngletDocumentsFiche /);
  // Les sections de l'onglet dans l'ordre annoncé.
  assert.deepEqual(D.SECTIONS_DOCUMENTS.map((s) => s.cle), ["missions", "pieces_suivies", "portail", "drive"]);
  const ordre = ["Documents des missions", 'id="fiche-documents"', "Pièces demandées dans l'espace client"].map((t) => ECRAN.indexOf(t));
  assert.ok(ordre.every((i, k) => i > 0 && (k === 0 || i > ordre[k - 1])), "missions, pièces suivies, espace client");
  // Le panneau latéral « Documents du client » du Suivi reste ; depuis l'onglet Documents, on s'y place.
  assert.match(FICHE, /const ouvrirPanneau = \(cle\) => \(cibleOnglet\(cle\)\.onglet === onglet \? allerA\(cle\) : setPanneau\(cle\)\);/);
});

test("6. aucun nouveau chemin d'écriture, aucune suppression nouvelle", () => {
  const code = sansCommentaires(ECRAN);
  assert.ok(!/\.(insert|update|upsert|delete|remove|upload)\(/.test(code), "l'onglet n'écrit rien lui-même");
  assert.ok(!/\.rpc\(/.test(code));
  // DocumentsMission : sans suppression, Remplacer / Retirer le fichier / Supprimer la ligne sont masqués.
  assert.match(MISSION, /export default function DocumentsMission\(\{ T, client, dossier, profil, modifiable, onRestitution, suppression = true \}\)/);
  for (const geste of ["choisirFichier(p)}>Remplacer", "retirerFichier(p)", "supprimerLigne(p)"]) {
    const lignes = MISSION.split("\n").filter((l) => l.includes(geste) && l.includes("<button"));
    assert.ok(lignes.length >= 1 && lignes.every((l) => l.includes("modifiable && suppression &&")), `${geste} : réservé à suppression`);
  }
  // La fiche mission garde ses gestes (valeur par défaut) : rien ne change pour elle.
  assert.ok(!/suppression=/.test(lire("src/Invest/dossiers/FicheDossier.jsx")));
});

test("7. lecture impossible ≠ vide ; absent = « aucun document »", () => {
  const ill = D.documentsMissions({ dossiers: DOSSIERS, pieces: null, aujourdhui: AUJ });
  assert.equal(ill.etat, "ok");
  for (const m of ill.missions) {
    assert.equal(m.etat, "illisible"); assert.equal(m.nombre, null); assert.equal(m.acte.etat, "illisible");
    assert.match(m.resume, /lecture impossible/); assert.match(m.acte.texte, /lecture impossible/);
  }
  assert.equal(D.documentsMissions({ dossiers: null, pieces: [] }).etat, "illisible");
  assert.equal(D.documentsMissions({ dossiers: [], pieces: [] }).etat, "aucune_mission");
  const vide = D.documentsMissions({ dossiers: DOSSIERS, pieces: [], aujourdhui: AUJ });
  assert.ok(vide.missions.every((m) => m.etat === "vide" && m.resume === D.AUCUN_DOCUMENT && m.nombre === 0));
  const pi = D.piecesPortail({ structurationIllisible: true, depots: null });
  assert.equal(pi.pieces.etat, "illisible"); assert.equal(pi.depots.etat, "illisible");
  assert.match(pi.pieces.texte, /lecture impossible/); assert.match(pi.depots.texte, /lecture impossible/);
  assert.match(D.piecesPortail({ structuration: { donnees: { collecte: { documents: [{ id: "z", statut: "Demandé" }] } } } }).pieces.lignes[0].libelle, /non renseigné/);
  // Écran : erreur de lecture → null (jamais [] ) ; texte affiché en rouge.
  assert.match(ECRAN, /setPieces\(error \? null : data \|\| \[\]\)/);
  assert.match(ECRAN, /setDepots\(error \? null : data \|\| \[\]\)/);
  assert.match(FICHE, /dossiers=\{illisible \? null : donnees\.dossiers\}[\s\S]{0,200}structurationIllisible=\{donnees\.structurationIllisible\}/);
});

test("8. onglet branché, journal des mises à jour en tête, étape d'un lot « rapides-* »", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("nouvel onglet « Documents »");
  assert.ok(i > 0 && i < j.indexOf("nouvel onglet « Biens »"), "entrée en tête, avant celle de la tâche 5");
  assert.match(j.slice(i, i + 400), /pages: \[\{ id: "crm", label: "CRM Clients" \}\]/);
  const wf = lire(".github/workflows/verifications.yml");
  const lignes = wf.split("\n");
  const k = lignes.findIndex((l) => l.includes("node scripts/verif-fiche-client-documents.mjs"));
  assert.ok(k > 0, "étape branchée");
  assert.match(lignes.slice(Math.max(0, k - 3), k).join("\n"), /if: \$\{\{ !cancelled\(\) \}\}/);
  const lot = lignes.slice(0, k).reverse().find((l) => /^  [a-z0-9-]+:\s*$/.test(l));
  assert.match(lot, /^  rapides-/);
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec.`); process.exit(1); }
console.log("\nToutes les vérifications passent.");
