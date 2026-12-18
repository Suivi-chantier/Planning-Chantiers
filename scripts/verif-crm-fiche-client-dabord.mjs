#!/usr/bin/env node
// Vérifie la tâche 9 du projet simplification-crm : « la fiche client d'abord ».
//
//   node scripts/verif-crm-fiche-client-dabord.mjs
//
// Demande de Matthieu (16/12/2026) : « La fiche client doit être accessible plus tôt dans le processus […] la fiche
// client, qui ensuite nous laisse lire une mission et son détail. »
// Sans base ni réseau : lecture statique des écrans + modules purs exécutés sur des données fictives
// (exemple issu des tests, données fictives).
//   - aucun clic du tableau CRM (Avancement, Synthèse, Actions & planning) n'ouvre l'écran mission : il ouvre la fiche client ;
//   - la mission cliquée est mise en avant dans la fiche (carte dépliée d'office, écran amené sur elle) ; une notification
//     d'action met en avant la mission de cette action ; mission introuvable dite explicitement ;
//   - dans la fiche, chaque carte de mission se déplie sur place (une seule à la fois, second clic = replier) : chemin
//     d'étapes + étape en cours ouverte en ligne, par le MÊME composant que la ligne dépliée de l'Avancement ;
//   - « Voir la mission complète » ouvre la mission en pleine page ; le retour « Client » ramène à la fiche, mission dépliée ;
//   - l'étude patrimoniale sans dossier garde « Ouvrir l'étude » ;
//   - entrée du journal des mises à jour et étape de vérification.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ruban } from "../src/Invest/dossiers/dossierVue.mjs";
import { cheminEtapes, basculerDepliee } from "../src/Invest/dossiers/ficheDossierVue.mjs";
import { etapeCourante, STATUTS_DOSSIER_NON_CLOS } from "../src/Invest/dossiers/parcours.mjs";
import { JOURNAL_MAJ } from "../src/Renovation/journalMaj.js";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const crm = (f) => sansCommentaires(lire(`src/Invest/crm/${f}.jsx`));
const V2 = crm("CrmV2"), AV = crm("CrmAvancement"), SY = crm("CrmSynthese"), FICHE = crm("FicheClientV2"), MISSIONS = crm("FicheMissions");
const SP = crm("MissionSurPlace"), MISSION = crm("MissionPleinePage");
const WF = lire(".github/workflows/verifications.yml");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};
const depuis = (src, debut) => { const i = src.indexOf(debut); assert.ok(i >= 0, `introuvable : ${debut}`); return src.slice(i); };

test("1. aucun clic du tableau n'ouvre l'écran mission : Avancement, Actions & planning et Synthèse ouvrent la fiche client", () => {
  assert.match(V2, /const ouvrirFicheMission = \(clientId, dossierId\) => setEcran\(\{ type: "client", clientId, missionEnAvant: dossierId \|\| null \}\);/);
  assert.match(V2, /<CrmAvancement [\s\S]*?onClient=\{ouvrirFicheMission\}/, "Avancement → fiche client");
  assert.match(V2, /<Planning [\s\S]*?onMission=\{ouvrirFicheMission\} onClient=\{ouvrirClient\}/, "Actions & planning → fiche client");
  assert.match(V2, /<CrmSynthese [\s\S]*?onClient=\{ouvrirClient\}/, "Synthèse → fiche client");
  assert.match(SY, /onClick=\{\(\) => onClient\(l\.id\)\}/);
  assert.ok(!/\bouvrirMission\b/.test(V2), "plus d'accès direct « ouvrirMission » dans le tableau");
  // L'écran mission n'est plus atteint que par la fiche client (et l'ancien onglet « structuration », qui est l'étude).
  assert.equal((V2.match(/ouvrirMissionPleinePage\(/g) || []).length, 1, "un seul appel de la pleine page…");
  assert.match(V2, /<FicheClientV2 [\s\S]*?onOuvrirMission=\{\(dossierId\) => ouvrirMissionPleinePage\(ecran\.clientId, dossierId, ecran\.depuis\)\}/, "… depuis la fiche client");
  const tableau = V2.slice(V2.indexOf("return cadre(\n    <>"));
  assert.ok(tableau.length > 100 && !/type: "mission"|ouvrirMissionPleinePage/.test(tableau), "rien dans le tableau ni dans Actions & planning ne mène à l'écran mission");
  assert.ok(!/Ouvrir la mission/.test(AV), "Avancement : plus de bouton « Ouvrir la mission »");
  assert.match(AV, />Ouvrir la fiche client →</, "Avancement : « Ouvrir la fiche client » dans la ligne dépliée");
});

test("2. la mission cliquée est mise en avant dans la fiche client (dépliée d'office, écran amené sur elle)", () => {
  assert.match(V2, /missionEnAvant=\{ecran\.missionEnAvant \|\| null\} actionEnAvant=\{ecran\.actionEnAvant \|\| null\}/);
  assert.match(V2, /key=\{\[ecran\.clientId, ecran\.onglet, ecran\.missionEnAvant, ecran\.actionEnAvant\]\.join\("\|"\)\}/, "une autre mise en avant = fiche rouverte");
  assert.match(FICHE, /missionEnAvant = null, actionEnAvant = null \}\) \{/);
  assert.match(FICHE, /const enAvant = missionEnAvant \|\| \(actionEnAvant \? donnees\.taches\.find\(\(t\) => t\.id === actionEnAvant\)\?\.dossier_id \?\? null : null\);/,
    "notification d'action : la mission de l'action, lue dans les tâches déjà chargées");
  assert.match(FICHE, /<FicheMissions [\s\S]*?missionEnAvant=\{enAvant\} sansCartes \/>/);
  // fiche-client-salesforce, tâche 7 : la mission mise en avant est dépliée dans la pile du Dossier, étapes ouvertes.
  assert.match(FICHE, /<OngletDossierFiche [^>]*missionEnAvant=\{enAvant\}/);
  assert.match(sansCommentaires(lire("src/Invest/crm/OngletDossierFiche.jsx")), /etapes: !!enAvant/);
  assert.match(V2, /actionEnAvant: cible\.actionId \|\| null/, "liens tableau de bord / notifications / ?crm_client=&mission_action=");
  assert.match(MISSIONS, /const \[deplie, setDeplie\] = useState\(missionEnAvant\);/, "dépliée d'office");
  assert.match(MISSIONS, /useState\(\(\) => \(missionEnAvant \? etapeEnCours\(donnees, missionEnAvant\) : null\)\)/, "son étape en cours ouverte");
  assert.match(MISSIONS, /ref\.current\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\)/, "l'écran défile jusqu'à elle");
  assert.match(MISSIONS, /data-mission-en-avant=\{enAvant \? "oui" : undefined\}/);
  assert.match(MISSIONS, /const \[terminesOuvert, setTerminesOuvert\] = useState\(enAvantTerminee\);/, "mission terminée mise en avant : liste ouverte");
  assert.match(MISSIONS, /data-mission-introuvable="oui"[\s\S]{0,200}La mission demandée n'apparaît pas dans la fiche de ce client/, "mission introuvable : dit, jamais silencieux");
});

test("3. carte de mission dépliable sur place : une seule à la fois, second clic = replier", () => {
  assert.equal((MISSIONS.match(/const \[(ouverte|deplie|depliee), /g) || []).length, 1, "un seul état « mission dépliée » pour toute la fiche");
  for (const f of ["function CarteMission(", "function MissionTerminee(", "function LectureMission("]) {
    const corps = depuis(MISSIONS, f); assert.ok(!/useState\(/.test(corps.slice(0, corps.indexOf("\n}\n"))), `${f} : pas d'état propre (une seule mission dépliée à la fois)`);
  }
  assert.match(MISSIONS, /const suivante = basculerDepliee\(deplie, dossierId\);/);
  assert.match(MISSIONS, /setEtape\(suivante \? etapeEnCours\(donnees, suivante\) : null\);/);
  const carte = depuis(MISSIONS, "function CarteMission(");
  assert.match(carte, /role: "button", tabIndex: 0, "aria-expanded": deplie, onClick: onBasculer/, "clic sur la carte");
  assert.match(carte, /data-lire-mission="oui"[^>]*onClick=\{\(e\) => \{ e\.stopPropagation\(\); onBasculer\(\); \}\}>\{deplie \? "Replier" : "Lire la mission"\}/, "bouton « Lire la mission » / « Replier »");
  assert.match(carte, /\{!deplie && <Frise /, "dépliée : le chemin remplace la frise (pas de doublon)");
  assert.match(MISSIONS, /deplie=\{!!c\.dossierId && deplie === c\.dossierId\}/);
  assert.match(MISSIONS, /deplie=\{deplie === m\.dossierId\}/, "missions terminées : même lecture sur place");
  // Exemple issu des tests, données fictives.
  assert.equal(basculerDepliee(null, "d1"), "d1");
  assert.equal(basculerDepliee("d1", "d1"), null, "second clic : replier");
  assert.equal(basculerDepliee("d1", "d2"), "d2", "en ouvrir une autre referme la première");
});

test("4. mission lue sur place : chemin + étape en cours en ligne, composant partagé avec l'Avancement (pas de copie)", () => {
  assert.match(MISSIONS, /<MissionSurPlace T=\{T\} dossier=\{dossier\} etapes=\{donnees\.etapes \|\| \[\]\} utilisateurs=\{donnees\.utilisateurs \|\| \[\]\} taches=\{donnees\.taches \|\| \[\]\}/,
    "données déjà chargées par la fiche (étapes, tâches, utilisateurs)");
  assert.match(MISSIONS, /onChange=\{\(\) => onChange\(\)\}/, "après une modification : rafraichir");
  assert.match(FICHE, /<FicheMissions [\s\S]*?onChange=\{rafraichir\}/);
  assert.match(AV, /<MissionSurPlace /, "la ligne dépliée de l'Avancement utilise le même composant");
  for (const f of ["CrmAvancement", "FicheMissions"]) assert.ok(!/<CheminEtapes |<CrmEtapePanneau |cheminEtapes\(/.test(crm(f)), `${f} : aucun chemin recopié`);
  assert.match(SP, /<CheminEtapes T=\{T\} pastilles=/);
  assert.match(SP, /<CrmEtapePanneau key=\{ligneEtape\.id\}/, "étape ouverte avec les mêmes gestes que dans la mission");
  assert.match(SP, /data-etape-absente="oui"/, "étape absente dite");
  assert.match(MISSIONS, /const etapeEnCours = \(donnees, dossierId\) => etapeCourante\(/, "étape ouverte d'office = etapeCourante (même fonction que le chemin et le bandeau)");
  assert.match(MISSIONS, /enCours: STATUTS_DOSSIER_NON_CLOS\.includes\(/, "mission terminée : étapes en lecture (mission close)");
  // Exemple issu des tests, données fictives : l'étape ouverte d'office est celle marquée « en cours » sur le chemin.
  const etapes = [
    { id: "e1", dossier_id: "d1", operation_id: null, etape: "signature", statut: "terminee" },
    { id: "e2", dossier_id: "d1", operation_id: null, etape: "documents", statut: "en_cours" },
    { id: "e3", dossier_id: "d1", operation_id: null, etape: "analyse", statut: "a_venir" },
    { id: "e4", dossier_id: "d2", operation_id: null, etape: "analyse", statut: "bloquee" },
  ];
  const siennes = etapes.filter((e) => e.dossier_id === "d1");
  const courante = etapeCourante(siennes)?.etape;
  assert.equal(courante, "documents");
  const chemin = cheminEtapes(ruban(siennes, []), courante);
  assert.deepEqual(chemin.filter((x) => x.courante).map((x) => x.cle), ["documents"]);
  assert.equal(chemin.find((x) => x.cle === "suivi")?.statutLibelle, "Étape absente", "étape absente jamais montrée comme faite");
  assert.ok(STATUTS_DOSSIER_NON_CLOS.includes("actif") && !STATUTS_DOSSIER_NON_CLOS.includes("clos"));
});

test("5. « Voir la mission complète » : la pleine page reste accessible, retour « Client » = fiche, mission dépliée", () => {
  assert.match(MISSIONS, /data-voir-mission-complete="oui" onClick=\{onComplete\}/);
  assert.match(MISSIONS, />Voir la mission complète →</);
  assert.match(MISSIONS, /lecture\(\(\) => onOuvrirMission\(c\.dossierId\)\)/);
  assert.match(MISSIONS, /onClick=\{\(\) => onOuvrirMission\(m\.dossierId\)\}>Consulter</, "missions terminées : « Consulter » inchangé");
  assert.match(MISSION, /\{ libelle: "CRM", onClick: onRetourCrm \}/);
  assert.match(MISSION, /onClick: \(\) => onClient\("ensemble"\)/);
  assert.match(V2, /onClient=\{\(onglet\) => setEcran\(\{ type: "client", clientId: ecran\.clientId, onglet, depuis: ecran\.depuis, missionEnAvant: ecran\.dossierId !== ETUDE \? ecran\.dossierId : null \}\)\}/,
    "retour à la fiche : la mission toujours dépliée");
});

test("6. l'étude patrimoniale sans dossier garde « Ouvrir l'étude » ; rien d'autre ne change", () => {
  const carte = depuis(MISSIONS, "function CarteMission(");
  assert.match(carte, /const lisible = !!c\.dossierId;/);
  assert.match(carte, /onClick=\{onOuvrirEtude\}>Ouvrir l'étude</);
  assert.ok(!/\.(update|insert|delete|upsert)\(|supabase/.test(SP), "MissionSurPlace ne lit ni n'écrit rien lui-même");
  assert.ok(!/\.(update|insert|delete|upsert)\(/.test(V2 + AV), "tableau en lecture seule");
  assert.match(V2, /\{ type: "mission", clientId: cible\.id, dossierId: ETUDE \}/, "ancien onglet « structuration » toujours valide");
});

test("7. journal des mises à jour et étape de vérification", () => {
  const e = JOURNAL_MAJ.find((x) => x.titre === "CRM Clients : la fiche client d'abord, la mission se lit sur place");
  assert.ok(e, "entrée présente");
  assert.equal(e.date, "2026-12-16");
  assert.equal(e.type, "amelioration");
  assert.deepEqual(e.pages, [{ id: "crm", label: "CRM Clients" }]);
  assert.match(e.quoi, /ouvre maintenant la fiche du client/);
  assert.match(e.comment, /Voir la mission complète/);
  assert.match(WF, /run: node scripts\/verif-crm-fiche-client-dabord\.mjs/);
  const etape = WF.slice(0, WF.indexOf("run: node scripts/verif-crm-fiche-client-dabord.mjs"));
  assert.match(etape.slice(etape.lastIndexOf("- name:")), /if: \$\{\{ !cancelled\(\) \}\}/);
});

console.log(echecs ? `\n${echecs} vérification(s) en échec` : "\nToutes les vérifications réussies (exemple issu des tests, données fictives)");
process.exit(echecs ? 1 : 0);
