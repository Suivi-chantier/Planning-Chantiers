#!/usr/bin/env node
// Vérifie la tâche 1 du projet simplification-crm, revue par la tâche 9 (« fiche client d'abord », 16/12/2026) :
// la mission en pleine page existe toujours, mais le tableau CRM ouvre d'abord la FICHE CLIENT ; la pleine page
// s'ouvre depuis la fiche (« Voir la mission complète », « Consulter », nouvelle mission créée).
//
//   node scripts/verif-crm-mission-directe.mjs
//
// Lecture statique des sources (aucune base, aucun réseau) :
//   - CrmV2 gère un écran « mission » pleine page, ouvert seulement depuis la fiche client ; l'Avancement et
//     Actions & planning ouvrent la fiche client, la mission cliquée mise en avant ;
//   - FicheClientV2 n'imbrique plus la mission (FicheDossier) ni l'étude dans l'onglet Missions : elle remonte au CRM ;
//   - fil d'Ariane à trois niveaux CRM › Client › Mission (ou Étude patrimoniale), chaque niveau cliquable ramène au bon écran ;
//   - anciens liens : ?crm_client= / mission_action et l'ancien onglet « structuration » restent traduits ;
//   - lecture seule, erreur de lecture du client affichée (une impossibilité reste visible).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const CRM = sansCommentaires(lire("src/Invest/crm/CrmV2.jsx"));
const FICHE = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
const MISSION = sansCommentaires(lire("src/Invest/crm/MissionPleinePage.jsx"));
const PAGE = lire("src/Invest/PageInvest.jsx");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};

test("1. CrmV2 : le tableau ouvre la fiche client (mission mise en avant) ; l'écran « mission » pleine page reste, depuis la fiche", () => {
  assert.match(CRM, /import MissionPleinePage, \{ ETUDE \} from "\.\/MissionPleinePage"/);
  assert.match(CRM, /const ouvrirFicheMission = \(clientId, dossierId\) => setEcran\(\{ type: "client", clientId, missionEnAvant: dossierId \|\| null \}\);/,
    "un dossier du tableau ouvre la fiche client, la mission mise en avant");
  assert.match(CRM, /const ouvrirMissionPleinePage = \(clientId, dossierId, depuis\) => \(dossierId \? setEcran\(\{ type: "mission", clientId, dossierId, depuis \}\) : ouvrirClient\(clientId\)\)/,
    "depuis la fiche : un dossier ouvre la mission en pleine page");
  assert.match(CRM, /if \(ecran\.type === "mission"\) \{\s*return cadre\(<MissionPleinePage /);
  assert.match(CRM, /<CrmAvancement [\s\S]*?onClient=\{ouvrirFicheMission\}/, "Avancement : clic → fiche client");
  assert.match(CRM, /<Planning [\s\S]*?onMission=\{ouvrirFicheMission\}/, "Actions & planning : clic → fiche client");
  assert.equal((CRM.match(/ouvrirMissionPleinePage\(/g) || []).length, 1, "la pleine page n'est appelée que par la fiche client");
  assert.equal((CRM.match(/type: "mission"/g) || []).length, 2, "écran mission : depuis la fiche, ou l'ancien onglet « structuration »");
  assert.ok(!/missionInitiale/.test(CRM), "plus de mission passée à la fiche client");
});

test("2. FicheClientV2 n'imbrique plus la mission : elle remonte au CRM", () => {
  assert.ok(!/<FicheDossier|from "\.\.\/dossiers\/FicheDossier"/.test(FICHE), "plus de FicheDossier dans la fiche client");
  assert.ok(!/<StructurationPatrimoniale|from "\.\.\/Structuration"/.test(FICHE), "plus d'étude imbriquée");
  assert.ok(!/missionOuverte|setMissionOuverte|missionInitiale|Toutes les missions de/.test(FICHE), "plus d'état de mission interne");
  assert.match(FICHE, /onOuvrirMission: ouvrirMissionCrm/);
  assert.match(FICHE, /const onOuvrirMission = \(dossierId\) => ouvrirMissionCrm\?\.\(dossierId\);/);
  assert.match(FICHE, /const onOuvrirEtude = \(\) => ouvrirMissionCrm\?\.\(ETUDE\);/);
  assert.match(FICHE, /<FicheMissions [\s\S]*?onOuvrirMission=\{onOuvrirMission\} onOuvrirEtude=\{onOuvrirEtude\} onCree=\{onOuvrirMission\}/, "nouvelle mission créée → ouverte en pleine page");
  // tâche 3 (simplification-crm) : les actions « Ouvrir » sont dans la colonne de droite, les cartes de mission dans FicheMissions.
  assert.match(FICHE, /<FicheColonneActivite [^>]*?onOuvrirMission=\{onOuvrirMission\} onOuvrirEtude=\{onOuvrirEtude\}/);
  assert.match(CRM, /<FicheClientV2 [\s\S]*?onOuvrirMission=\{\(dossierId\) => ouvrirMissionPleinePage\(ecran\.clientId, dossierId, ecran\.depuis\)\}/, "la mission pleine page reste accessible depuis la fiche");
});

test("3. fil d'Ariane à trois niveaux : CRM › NOM Prénom › Mission / Étude patrimoniale", () => {
  assert.match(MISSION, /\{ libelle: "CRM", onClick: onRetourCrm \}/);
  assert.match(MISSION, /\{ libelle: client \? nomAffiche\(client\) : "Client", onClick: \(\) => onClient\("ensemble"\) \}/);
  assert.match(MISSION, /\{ libelle: etude \? "Étude patrimoniale" : libelleMission\(dossier\) \}/);
  assert.match(MISSION, /String\(c\?\.nom \|\| ""\)\.toUpperCase\(\), c\?\.prenom/, "NOM Prénom, comme la fiche client");
  assert.equal((MISSION.match(/<FilAriane T=\{T\} elements=\{fil\} \/>/g) || []).length, 3, "le fil reste affiché en chargement et en erreur");
  assert.match(CRM, /onRetourCrm=\{retourCrm\}/, "« CRM » : retour au tableau, rechargé");
  assert.match(CRM, /const retourCrm = \(\) => \{ setEcran\(\{ type: "crm" \}\); charger\(\); \};/);
  assert.match(CRM, /onClient=\{\(onglet\) => setEcran\(\{ type: "client", clientId: ecran\.clientId, onglet, depuis: ecran\.depuis, missionEnAvant: ecran\.dossierId !== ETUDE \? ecran\.dossierId : null \}\)\}/, "nom du client : retour à sa fiche, la mission toujours dépliée");
});

test("4. mission et étude affichées sans changement, onClientOnglet ramène à la fiche client", () => {
  assert.match(MISSION, /<FicheDossier client=\{client\} T=\{T\} profil=\{profil\} dossierIdInitial=\{dossierId\} onOpenBien=\{onOpenBien\}/);
  assert.match(MISSION, /onClientOnglet=\{\(o\) => onClient\(o\)\}/);
  assert.match(MISSION, /<StructurationPatrimoniale key=\{client\.id\} profil=\{profil\} T=\{T\} clientIdFixe=\{client\.id\} \/>/);
  assert.match(MISSION, /export const ETUDE = "etude";/);
});

test("5. lecture seule ; client illisible affiché, jamais un écran vide", () => {
  assert.match(MISSION, /from\("invest_clients"\)\.select\("\*"\)\.eq\("id", clientId\)\.single\(\)/);
  assert.ok(!/\.(update|insert|delete|upsert)\(/.test(MISSION), "aucune écriture");
  assert.match(MISSION, /if \(rc\.error\) \{ setErreur\(rc\.error\.message\); return; \}/);
  assert.match(MISSION, /<Vide T=\{T\} titre="Client illisible" texte=\{erreur\} \/>/);
});

test("6. anciens liens : ?crm_client= / mission_action, onglet « structuration » → étude en pleine page", () => {
  assert.match(PAGE, /\["crm_client", +\(v\) => NAV\.actionsClient\(v, params\.get\("mission_action"\) \|\| null\)\]/);
  assert.match(CRM, /\(cible\.action === "open" \|\| cible\.action === "actions"\) && cible\.id/, "lien direct et notifications : la fiche client s'ouvre");
  assert.match(CRM, /initialFilter\?\.onglet === "structuration" \? \{ type: "mission", clientId: cible\.id, dossierId: ETUDE \}/);
  assert.match(CRM, /\{ type: "client", clientId: cible\.id, onglet: initialFilter\?\.onglet, actionEnAvant: cible\.actionId \|\| null \}/, "notification d'action : sa mission mise en avant dans la fiche");
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec`); process.exit(1); }
console.log("\nToutes les vérifications passent.");
