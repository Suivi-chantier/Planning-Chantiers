#!/usr/bin/env node
// Vérifie la tâche 7 du projet simplification-crm : Vue d'ensemble de la mission allégée et « un seul geste partout ».
//
//   node scripts/verif-crm-mission-ensemble-allegee.mjs
//
// Sans base ni réseau : modules purs exécutés (offre2Vue.mjs, ficheDossierVue.mjs, crmV2Vue.mjs) sur des données
// fictives (exemple issu des tests, données fictives) + lecture statique des écrans.
//   - plus de grille « Avancement » : le chemin d'étapes est l'unique affichage de l'avancement, rien n'est perdu
//     (chaque jalon garde libellé, état et résumé dans l'étape dépliée) ;
//   - Vue d'ensemble, de haut en bas : À faire maintenant · Points d'attention (état du dossier + anomalies) · En bref ·
//     Activité récente ; plus de blocs « Projet », « Recherche / bien », « État du dossier » qui répétaient le chemin ;
//   - aucun bouton de la Vue d'ensemble ne change d'onglet ni n'ouvre de panneau latéral : il ouvre l'étape SUR PLACE
//     sous le chemin (Patrimoine / Documents : fiche du client, qui fonctionne via les anciens noms d'onglet) ;
//   - toutes les autres entrées vers une étape (Définir la prochaine action, Analyse, Opportunités, phases de l'offre,
//     parcours détaillé) ouvrent aussi l'étape sur place ; « Définir » ouvre le formulaire « Prochaine action » ;
//   - entrée du journal des mises à jour présente.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as O2 from "../src/Invest/dossiers/offre2Vue.mjs";
import * as V from "../src/Invest/dossiers/ficheDossierVue.mjs";
import { cibleOnglet } from "../src/Invest/crm/crmV2Vue.mjs";
import { JOURNAL_MAJ } from "../src/Renovation/journalMaj.js";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const ENSEMBLE = sansCommentaires(lire("src/Invest/dossiers/MissionEnsemble.jsx"));
const OFFRE2 = sansCommentaires(lire("src/Invest/dossiers/MissionOffre2.jsx"));
const FICHE = sansCommentaires(lire("src/Invest/dossiers/FicheDossier.jsx"));
const UI = sansCommentaires(lire("src/Invest/dossiers/MissionUi.jsx"));
const CARTE = sansCommentaires(lire("src/Invest/dossiers/DossierInvestCard.jsx"));
const PROJET = sansCommentaires(lire("src/Invest/dossiers/MissionProjet.jsx"));

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};
const depuis = (src, debut) => { const i = src.indexOf(debut); assert.ok(i >= 0, `introuvable : ${debut}`); return src.slice(i); };
const VUE = depuis(ENSEMBLE, "export default function MissionEnsemble(");
const CHANGE_D_ONGLET = /setOnglet|onOnglet|naviguer|setPanneau|onOuvrirEtape\(|deplierJalon|window\.location|navigate\(/;

test("1. plus de grille « Avancement » : le chemin d'étapes est l'unique affichage de l'avancement", () => {
  assert.ok(!/function Avancement\(|<Avancement |titre="Avancement"/.test(ENSEMBLE), "MissionEnsemble : plus de grille");
  assert.ok(!/titre="Avancement"|<Avancement /.test(OFFRE2 + FICHE), "ni ailleurs dans la mission");
  assert.equal((OFFRE2.match(/<CheminEtapes /g) || []).length, 1, "Offre 2 : un seul chemin");
  assert.equal((FICHE.match(/<CheminEtapes /g) || []).length, 1, "autres offres : un seul chemin");
  // Rien de perdu : ce que montrait chaque carte (libellé, état, résumé) est dans l'étape dépliée du jalon.
  assert.match(OFFRE2, /<EtapeDepliee T=\{T\} cle=\{jalonOuvert\.cle\} titre=\{jalonOuvert\.libelle\} statut=\{m\.frise\.jalons\.find\(\(j\) => j\.cle === jalonOuvert\.cle\)\?\.etatLibelle\}/);
  assert.match(depuis(ENSEMBLE, "export function InfosJalon("), /const resume = resumeJalons\(m\)\[cle\];/);
  assert.deepEqual(Object.keys(O2.DETAIL_JALON), O2.JALONS_MISSION.map((j) => j.cle), "chaque jalon a sa sous-section");
});

test("2. Vue d'ensemble, de haut en bas : À faire maintenant · Points d'attention · En bref · Activité récente", () => {
  const ordre = ["titre={`À faire maintenant", "titre={`Points d'attention", 'titre="En bref"', 'titre="Activité récente"'].map((t) => VUE.indexOf(t));
  for (const i of ordre) assert.ok(i > 0, "bloc présent");
  assert.deepEqual([...ordre].sort((a, b) => a - b), ordre, "ordre voulu");
  for (const ancien of ['titre="État du dossier"', 'titre="Projet"', 'titre="Recherche / bien"']) assert.ok(!VUE.includes(ancien), `plus de bloc ${ancien}`);
  assert.equal((VUE.match(/<Bloc /g) || []).length, 4, "quatre blocs, pas plus");
  // Points d'attention : les 4 tuiles de l'ancien « État du dossier » + les anomalies, sans répéter le bandeau ni les tuiles.
  for (const l of ["Patrimoine client", "Documents", "Financement", "Acquisition"]) assert.ok(VUE.includes(`l: "${l}"`), `tuile ${l}`);
  assert.match(VUE, /const DEJA_AFFICHEES|DEJA_AFFICHEES\.has\(x\.code\)/);
  assert.match(ENSEMBLE, /const DEJA_AFFICHEES = new Set\(\["sans_action", "patrimoine", "documents"\]\);/, "sans action = bandeau ; patrimoine / documents = tuiles");
  assert.match(VUE, /data-points-attention="oui"/);
});

test("3. aucun bouton de la Vue d'ensemble ne change d'onglet ni n'ouvre de panneau latéral : il ouvre l'étape sur place", () => {
  assert.ok(!CHANGE_D_ONGLET.test(ENSEMBLE), `MissionEnsemble : ${ENSEMBLE.match(CHANGE_D_ONGLET)?.[0]}`);
  const props = VUE.match(/export default function MissionEnsemble\(\{([^}]*)\}\)/)[1].split(",").map((x) => x.trim());
  assert.deepEqual(props.filter((p) => ["naviguer", "onOuvrirEtape", "setOnglet", "deplierJalon"].includes(p)), [], "ne reçoit plus ces gestes");
  for (const p of ["ouvrirSurPlace", "ouvrirEtapeSurPlace", "ouvrirDefinir", "onClientOnglet"]) assert.ok(props.includes(p), p);
  // Chaque onClick de la vue passe par un geste « sur place » (ou replie / déplie la liste des actions).
  const clics = [...VUE.matchAll(/onClick=\{([^\n]*?)\}(?: |>)/g)].map((m) => m[1]);
  assert.ok(clics.length >= 4, `clics trouvés : ${clics.length}`);
  for (const c of clics) assert.match(c, /^(ouvrirDefinir|t\.f|\(\) => (ouvrirSurPlace\(jalon\)|agir\(x\.cible, x\.code\)|setTout\(\(v\) => !v\)))$/, `clic autorisé : ${c}`);
  assert.match(VUE, /onOuvrirEtape=\{\(\) => ouvrirEtapeSurPlace\(/, "« À faire maintenant » → Ouvrir : sur place");
  assert.match(VUE, /onDefinir=\{ouvrirDefinir\}/, "« À faire maintenant » → Définir : sur place, formulaire ouvert");
  // Tuiles et anomalies : agir(cible) → étape sur place, sauf ce qui appartient au client.
  assert.match(VUE, /if \(c\.startsWith\("client:"\)\) onClientOnglet\?\.\(c\.slice\(7\)\);/);
  assert.match(VUE, /else ouvrirSurPlace\(JALON_DE_CIBLE\[c\] \?\? null\);/);
  assert.match(VUE, /f: \(\) => agir\("financement"\)/); assert.match(VUE, /f: \(\) => agir\("acquisition"\)/);
  assert.match(VUE, /f: \(\) => agir\("client:patrimoine"\)/); assert.match(VUE, /f: \(\) => agir\("client:documents"\)/);
  for (const j of ["projet", "recherche", "bien"]) assert.ok(VUE.includes(`lien("${j[0].toUpperCase() + j.slice(1)}", "${j}")`), `En bref → ${j}`);
});

test("4. chaque cible d'un point d'attention mène à un jalon du chemin (ou à la fiche du client) — exemple issu des tests, données fictives", () => {
  const jalons = new Set(O2.JALONS_MISSION.map((j) => j.cle));
  for (const [cible, jalon] of Object.entries(O2.JALON_DE_CIBLE)) assert.ok(jalons.has(jalon), `${cible} → ${jalon}`);
  // Toutes les anomalies possibles, déclenchées sur des données fictives.
  const an = O2.anomaliesMission({ aFaire: { sansAction: true, balleType: "profero" }, pilotage: { blocages: [{ etape: "Analyse", motif: "pièce manquante" }] },
    completudePatrimoine: { vide: false, pourcentage: 60 }, documents: { recus: 1, total: 4 }, capaciteEvaluee: false,
    synthRecherche: { plusieursRetenus: true }, offre: { vide: false, statut: "Refusée" } });
  assert.equal(an.length, 7, "sept anomalies fictives");
  for (const a of an) {
    const ok = String(a.cible).startsWith("client:") ? ["patrimoine", "documents"].includes(a.cible.slice(7))
      : ["definir", "etape"].includes(a.cible) || jalons.has(O2.JALON_DE_CIBLE[a.cible]);
    assert.ok(ok, `${a.code} (${a.cible}) a un geste`);
  }
  // Patrimoine / Documents : la fiche du client ouvre le bon onglet ET le bon bloc (anciens noms d'onglet).
  assert.deepEqual(cibleOnglet("patrimoine"), { onglet: "profil", ancre: "patrimoine" }, "fiche-client-salesforce, tâche 7 : le patrimoine est dans l'onglet Profil");
  assert.deepEqual(cibleOnglet("documents"), { onglet: "documents", ancre: "documents" }, "fiche-client-salesforce, tâche 6 : onglet Documents");
  assert.match(sansCommentaires(lire("src/Invest/crm/MissionPleinePage.jsx")), /onClientOnglet=\{\(o\) => onClient\(o\)\}/);
  // Étape bloquée : on ouvre l'étape nommée, sinon l'étape à renseigner.
  assert.match(VUE, /const etapeNommee = \(libelle\) => fiche\.parcours\.find\(\(e\) => e\.present && e\.libelle === libelle\)\?\.cle \?\? m\.etapeDefinir;/);
});

test("5. une étape du parcours s'ouvre toujours dans un jalon du chemin (les 11 étapes)", () => {
  const jalons = new Set(O2.JALONS_MISSION.map((j) => j.cle));
  for (const e of ["signature", "collecte", "documents", "analyse", "strategie", "recherche", "opportunites", "financement", "structuration", "acquisition", "suivi"]) {
    assert.ok(jalons.has(O2.jalonDeLEtape(e, null)), `${e} → ${O2.jalonDeLEtape(e, null)}`);
  }
  assert.equal(O2.jalonDeLEtape("suivi", "transmission"), "transmission", "suivi : le jalon en cours");
  assert.equal(O2.jalonDeLEtape("suivi", "projet"), "travaux");
  assert.equal(O2.jalonDeLEtape("inconnue"), null, "étape inconnue : rien d'inventé");
  assert.match(OFFRE2, /if \(!jalon\) \{ onMessage\?\.\("Étape introuvable dans le chemin de la mission\."\); return; \}/, "impossibilité visible");
});

test("6. un seul geste partout : plus de panneau latéral d'étape depuis la mission, tout s'ouvre sur place", () => {
  // Offre 2 : ouvrir sur place = déplier (sans basculer) + demande de défilement ; « Définir » ouvre le formulaire.
  assert.match(OFFRE2, /const ouvrirEtapeSurPlace = \(cleEtape, geste = null\) => ouvrirSurPlace\(jalonDeLEtape\(cleEtape, m\.frise\.courante\), cleEtape, geste\);/);
  assert.match(OFFRE2, /const ouvrirDefinir = \(\) => \(m\.etapeDefinir \? ouvrirEtapeSurPlace\(m\.etapeDefinir, "prochaine_action"\)/);
  assert.match(OFFRE2, /onClick=\{ouvrirDefinir\}>Définir la prochaine action<\/button>/, "bandeau d'alerte : sur place");
  assert.match(OFFRE2, /onOuvrirEtape: ouvrirEtapeSurPlace/, "Analyse (onglet Projet) : sur place");
  assert.match(PROJET, /onOuvrirEtape=\{onOuvrirEtape\}/);
  assert.match(OFFRE2, /parcoursDetail\?\.\(\(cle\) => ouvrirEtapeSurPlace\(cle\)\)/, "parcours détaillé : sur place");
  assert.ok(!/onOuvrirEtape\b[^:]*[,}]/.test(OFFRE2.match(/export default function MissionOffre2\(\{([^}]*)\}\)/)[1]), "Offre 2 ne reçoit plus de panneau latéral");
  // Autres offres : phases de l'offre, Opportunités, Analyse, parcours détaillé → ouvrirSurPlace.
  assert.ok(!/setPanneau|const \[panneau/.test(FICHE), "FicheDossier : plus d'état de panneau latéral");
  assert.equal((FICHE.match(/<PanneauEtape /g) || []).length, 1, "un seul PanneauEtape : celui affiché en ligne");
  assert.match(FICHE, /<PanneauEtape key=\{`\$\{cle\}-\$\{ligne\.id\}`\} enLigne /);
  for (const re of [/onOuvrir=\{ouvrirSurPlace\} onGeste=\{setGeste\}/, /<Opportunites T=\{T\} fiche=\{fiche\} propositions=\{donnees\.propositions\} onOuvrirEtape=\{ouvrirSurPlace\} \/>/,
    /onOuvrirEtape=\{ouvrirSurPlace\} onOnglet=\{setOnglet\} \/>/, /onOuvrir=\{ouvrir\}/]) assert.match(FICHE, re);
  assert.match(FICHE, /setDepliee\(cle\); setDemande\(\{ cle, geste, n: Date\.now\(\) \}\);/);
  // Le panneau d'étape garde son enveloppe latérale (fiche Dossier historique) ; le tableau CRM l'affiche en ligne depuis la tâche 8.
  assert.match(CARTE, /role="dialog"/);
  assert.match(sansCommentaires(lire("src/Invest/crm/CrmEtapePanneau.jsx")), /<PanneauEtape T=\{T\} cle=\{cellule\.etape\}/);
  // Projet crm-frise-cartes, tâche 2 : CrmEtapePanneau relaie `gesteInitial` (absent par défaut) pour la carte « Faire le point ».
  // L'Avancement et la fiche client ne le passent pas : comportement inchangé pour eux.
  assert.match(sansCommentaires(lire("src/Invest/crm/CrmEtapePanneau.jsx")), /gesteInitial = null \}\) \{/, "CRM : relais facultatif, absent par défaut");
  for (const f of ["CrmAvancement", "FicheMissions"]) assert.ok(!/gesteInitial/.test(sansCommentaires(lire(`src/Invest/crm/${f}.jsx`))), `${f} : comportement inchangé`);
});

test("7. ouvrir sur place : l'étape est dépliée, l'écran remonte jusqu'au chemin, le geste demandé est ouvert", () => {
  assert.match(UI, /export function EtapeDepliee\(\{[^}]*demande = null[^}]*\}\)/);
  assert.match(UI, /const zone = demande \? ref\.current\?\.closest\?\.\("\[data-zone-chemin\]"\) : null;/);
  assert.match(UI, /zone\.scrollIntoView\(\{ behavior: "smooth", block: "start" \}\)/);
  assert.match(UI, /\}, \[cle, demande\]\);/, "chaque demande rejoue le défilement");
  for (const [nom, src] of [["Offre 2", OFFRE2], ["fiche", FICHE]]) {
    const zone = src.indexOf('data-zone-chemin="oui"');
    assert.ok(zone > 0 && zone < src.indexOf("<CheminEtapes") && src.indexOf("<CheminEtapes") < src.indexOf("<EtapeDepliee"), `${nom} : la zone englobe le chemin et l'étape`);
    assert.match(src, /demande=\{forcee\?\.n \?\? null\}/, `${nom} : demande transmise`);
  }
  // Formulaire en évidence : le geste demandé s'ouvre seulement s'il est permis (mêmes règles que les boutons).
  assert.match(CARTE, /const g = gestesDisponibles\(etape\)\.find\(\(x\) => x\.cle === gesteInitial\.geste\);\s*if \(g\) ouvrirGeste\(g\);/);
  assert.match(CARTE, /if \(!etape \|\| clos \|\| !gesteInitial\?\.geste\) return;/, "mission close : lecture seule");
  // Projet completion-avancement, tâche 1 : la demande ouvre « Faire le point » (ou le geste rare demandé), souligné en doré.
  assert.match(CARTE, /const demande = !clos && gesteInitial\?\.geste \? ouvertureDepuisGeste\(etape, gesteInitial\.geste\) : null;/);
  assert.match(CARTE, /const surligne = !!demande && \(demande\.mode === "point" \? estPoint : geste\?\.cle === demande\.cle\);/);
  assert.equal((CARTE.match(/style=\{surligne \? \{ border: "2px solid #d6a84c" \} : undefined\}/g) || []).length, 2, "formulaire souligné en doré (point et geste rare)");
  assert.match(lire("src/Invest/dossiers/transitions.mjs"), /cle: "prochaine_action"/, "le geste « Prochaine action » existe");
  // Un clic du chemin oublie la demande (pas de formulaire rouvert par surprise).
  assert.match(OFFRE2, /const ouvrirJalon = \(pa\) => \{ setDemande\(null\); deplierJalon\(pa\.cle\); \};/);
  assert.match(FICHE, /onClic=\{\(x\) => \{ setDemande\(null\); setDepliee/);
});

test("8. même chiffre = même service : « En bref » relit les données déjà calculées ; modules purs inchangés", () => {
  assert.match(VUE, /const projet = Object\.fromEntries\(donneesProjet\(m\)\.map\(\(x\) => \[x\.cle, x\]\)\);/);
  assert.match(VUE, /const resume = resumeJalons\(m\);/);
  assert.match(VUE, /b\.prix === null \? "Prix à compléter" : eur\(b\.prix\)/, "prix absent : dit, jamais 0");
  assert.ok(!/supabase/.test(ENSEMBLE + UI), "affichage seul");
  for (const m of ["src/Invest/dossiers/offre2Vue.mjs", "src/Invest/dossiers/ficheDossierVue.mjs"]) assert.ok(!/supabase|Date\.now|new Date\(\)/.test(sansCommentaires(lire(m))), `${m} reste pur`);
  assert.ok(V.basculerDepliee, "ficheDossierVue inchangé");
});

test("9. journal des mises à jour : entrée des tâches 6 et 7, en langage métier", () => {
  const e = JOURNAL_MAJ.find((x) => x.titre === "CRM Clients : une mission plus simple, chaque étape s'ouvre sur place");
  assert.ok(e, "entrée présente");
  assert.equal(e.date, "2026-12-16"); assert.equal(e.type, "amelioration");
  assert.deepEqual(e.pages, [{ id: "crm", label: "CRM Clients" }]);
  assert.match(e.titre, /sur place/);
  for (const mot of ["chemin", "Avancement", "Points d'attention", "Définir la prochaine action", "Étape absente"]) assert.ok(`${e.quoi} ${e.comment}`.includes(mot), mot);
  assert.ok(!/\d+ ?%|\d+ ?€/.test(`${e.quoi} ${e.comment}`), "aucun chiffre inventé");
});

test("10. Offre 3 : « Ouvrir » Projet et Situation patrimoniale déplient l'étape Collecte sur place, sans changer d'onglet", () => {
  const vue = depuis(FICHE, "function VueEnsemble(");
  const corps = vue.slice(0, vue.indexOf("\n}\n"));
  assert.ok(!/onOnglet|setOnglet/.test(corps), "la Vue d'ensemble Offre 3 ne change plus d'onglet");
  assert.equal((corps.match(/onOuvrirEtape\("collecte"\)/g) || []).length, 2);
  assert.match(FICHE, /<VueEnsemble T=\{T\} fiche=\{fiche\} onGeste=\{setGeste\} onOuvrirEtape=\{ouvrirSurPlace\} /);
  assert.ok(/collecte: \{ infos: "projet_situation"/.test(lire("src/Invest/dossiers/ficheDossierVue.mjs")), "l'étape Collecte montre Projet et Situation");
});

console.log(echecs ? `\n${echecs} vérification(s) en échec` : "\nToutes les vérifications réussies (exemple issu des tests, données fictives)");
process.exit(echecs ? 1 : 0);
