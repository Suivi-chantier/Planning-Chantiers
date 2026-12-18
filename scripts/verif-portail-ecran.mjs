#!/usr/bin/env node
// Vérifie l'écran client /espace-client : logique pure + règles de sécurité du code
// + découpage affichage / chargement (l'affichage ne touche jamais la base ; en lecture seule,
// aucune action d'écriture n'est rendue — prérequis de l'aperçu « Voir comme le client »).
// Exemples issus des tests, données fictives : aucune donnée réelle.
//   npm ci && node scripts/verif-portail-ecran.mjs   (esbuild, react et react-dom pour le rendu)
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { populationDuJeton, bonjour, nomAffiche, etapesTriees, tachesClient, etatSection, libelleEtape, statutEtape, dateFr } from "../src/Portail/portailVue.mjs";
import { C as CHARTE_PORTAIL, MOTS_INTERDITS_CLIENT, motsInterditsTrouves } from "../src/Portail/portailCharte.mjs";
import { CHARTE_FICHE } from "../src/Invest/charteFiche.mjs";
import { rubriquesEspace, ORDRE_RUBRIQUES, TEXTES_RUBRIQUES, deuxColonnes, SEUIL_DEUX_COLONNES } from "../src/Portail/rubriquesVue.mjs";
import { hierarchieEspace, TEXTES_HIERARCHIE } from "../src/Portail/hierarchieVue.mjs";
import { ouEnEstLeProjet } from "../src/Portail/ouEnEst.mjs";
import { TEXTES_RECHERCHE } from "../src/Portail/rechercheVue.mjs";
import { TEXTES_BIENS } from "../src/Portail/biensVue.mjs";
import { TEXTES_PROPOSITIONS } from "../src/Portail/propositionsVue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (r) => readFileSync(join(racine, r), "utf8");
const JSX = lire("src/Portail/PortailClient.jsx");
const MAIN = lire("src/main.jsx");
const VITE = lire("vite.config.js");
// Partie AFFICHAGE (aucun appel à la base) : réutilisée telle quelle par l'aperçu du bureau.
const AFFICHAGE = ["src/Portail/PortailEcran.jsx", "src/Portail/MonDossierEcran.jsx", "src/Portail/MesPiecesEcran.jsx", "src/Portail/CarteConseillerEcran.jsx", "src/Portail/ReponsePropositionEcran.jsx", "src/Portail/MessagesEcran.jsx", "src/Portail/ActualitesEcran.jsx", "src/Portail/AccueilEcran.jsx"]; // lancement 4f : accueil
let n = 0, total = 0;
const test = async (nom, fn) => { total++; try { await fn(); n++; console.log(`  ✔ ${nom}`); } catch (e) { console.log(`  ✘ ${nom}\n      ${e.message.split("\n")[0]}`); process.exitCode = 1; } };
const jwt = (charge) => `e30.${Buffer.from(JSON.stringify(charge)).toString("base64url")}.sig`;

await test("1. population lue dans le jeton ; jeton illisible ou sans claim = null (donc refusé)", () => {
  assert.equal(populationDuJeton(jwt({ profero_population: "client_invest" })), "client_invest");
  assert.equal(populationDuJeton(jwt({ profero_population: "collaborateur" })), "collaborateur");
  assert.equal(populationDuJeton(jwt({ sub: "x" })), null);
  for (const mauvais of ["", null, undefined, "abc", "a.b", "a.%%%.c"]) assert.equal(populationDuJeton(mauvais), null);
});
await test("2. message d'accueil : prénom, sinon nom, sinon « Bonjour » seul", () => {
  assert.equal(bonjour({ prenom: "Alice", nom: "Martin" }), "Bonjour Alice");
  assert.equal(bonjour({ prenom: " ", nom: "Laurent Martin" }), "Bonjour Laurent Martin");
  assert.equal(bonjour({ prenom: null, nom: null }), "Bonjour");
  assert.equal(bonjour(null), "Bonjour");
  // Lancement 4a (C4) : prénom mis en forme, sans jamais le vider ni le casser (exemples issus des tests, données fictives).
  assert.equal(bonjour({ prenom: "ALICE", nom: "EXEMPLE" }), "Bonjour Alice");
  assert.equal(bonjour({ prenom: "", nom: "EXEMPLE" }), "Bonjour Exemple");
  const cas = [["FRANÇOIS", "François"], ["ÉLODIE", "Élodie"], ["JEAN-BAPTISTE", "Jean-Baptiste"], ["jean-baptiste", "Jean-Baptiste"],
    ["LEO et LEA", "Leo et Lea"], ["MAËLYS ET LUCAS", "Maëlys et Lucas"], ["jean d'ormesson", "Jean d'Ormesson"], ["D'ARTAGNAN", "D'Artagnan"],
    ["LÉA DE LA TOUR", "Léa de la Tour"], ["Stéphane MARET", "Stéphane Maret"], ["Alice", "Alice"], ["McKenzie", "McKenzie"],
    ["CGP49 Marius and co", "CGP49 Marius and co"], ["J.", "J."], ["  ALICE   EXEMPLE ", "Alice Exemple"], ["ß", "ß"], ["", ""], [null, ""]];
  for (const [entree, attendu] of cas) assert.equal(nomAffiche(entree), attendu, `nomAffiche(${JSON.stringify(entree)})`);
  for (const x of ["X", "Æ", "Ω", "ÑÚÑEZ", "李", "O'NEIL"]) assert.ok(nomAffiche(x).length > 0 && nomAffiche(x).toLocaleLowerCase("fr-FR") === x.toLocaleLowerCase("fr-FR"), `jamais vidé ni altéré : ${x}`);
});
await test("3. étapes dans l'ordre du parcours, vocabulaire client, « bloquée » jamais affichée", () => {
  const e = etapesTriees([{ id: 3, etape: "acquisition", statut: "a_venir" }, { id: 1, etape: "signature", statut: "terminee" },
    { id: 2, etape: "recherche", statut: "bloquee" }, { id: 4, etape: "inconnue_x", statut: "zzz" }]);
  assert.deepEqual(e.map((x) => x.cle), ["signature", "recherche", "acquisition", "inconnue_x"]);
  assert.equal(e[1].statut, "En attente");
  assert.ok(!JSON.stringify(e).toLowerCase().includes("bloqu"));
  assert.equal(libelleEtape("recherche"), "Recherche de biens");
  assert.equal(e[3].titre, "inconnue x", "clé inconnue lisible, jamais vide");
  assert.deepEqual(statutEtape("zzz"), ["zzz", "neutre"], "statut inconnu jamais présenté comme terminé");
});
await test("4. tâches : à faire d'abord par échéance, sans échéance en dernier ; terminées à part ; « non concerné » écarté", () => {
  const r = tachesClient([
    { id: "a", action_title: "A", status: "a_faire", due_date: "2026-12-01" }, { id: "b", action_title: "B", status: "a_faire", due_date: "2026-09-01" },
    { id: "c", action_title: "C", status: "a_faire", due_date: null }, { id: "d", action_title: "D", status: "fait", due_date: "2026-01-01" },
    { id: "e", action_title: "E", status: "non_concerne", due_date: null }], "2026-10-01");
  assert.deepEqual(r.aFaire.map((t) => t.id), ["b", "a", "c"]);
  assert.deepEqual(r.terminees.map((t) => t.id), ["d"]);
  assert.equal(r.aFaire[0].enRetard, true);
  assert.equal(r.aFaire[1].enRetard, false);
  assert.equal(r.aFaire[2].enRetard, false, "sans échéance : jamais en retard");
});
await test("5. une erreur n'est JAMAIS présentée comme « vide »", () => {
  assert.equal(etatSection({ data: [], error: { message: "x" } }).etat, "erreur");
  assert.equal(etatSection({ data: null, error: { message: "x" } }).etat, "erreur");
  assert.equal(etatSection(undefined).etat, "erreur");
  assert.equal(etatSection({ data: [], error: null }).etat, "vide");
  assert.equal(etatSection({ data: [{ id: 1 }], error: null }).etat, "ok");
  assert.equal(dateFr("2026-10-01T10:00:00Z"), "01/10/2026");
  assert.equal(dateFr(null), "");
});
await test("6. l'écran lit QUE les vues portail_* et n'écrit rien lui-même ; la saisie du client passe par MonDossier et par des fonctions de la base", () => {
  // Une vue peut être lue plusieurs fois (repli sur les colonnes d'avant : 5b, puis 4l pour la date des étapes).
  const lectures = [...new Set([...JSX.matchAll(/lire\("([a-z_]+)"/g)].map((m) => m[1]))];
  assert.deepEqual(lectures.sort(), ["portail_biens", "portail_client", "portail_conseiller", "portail_documents", "portail_dossier", "portail_etapes", "portail_evenements", "portail_memorandums", "portail_messages", "portail_propositions", "portail_recherche", "portail_taches"]);
  assert.ok(!/\.from\("(?!portail_)/.test(JSX), "aucun .from() hors vues portail_");
  assert.ok(!/\.(insert|update|upsert|delete|rpc)\(/.test(JSX), "PortailClient.jsx : lecture seule");
  assert.ok(!/service_role|SERVICE_ROLE/.test(JSX));
  const MON = lire("src/Portail/MonDossier.jsx");
  assert.deepEqual([...MON.matchAll(/\.from\("([a-z_]+)"\)/g)].map((m) => m[1]), ["portail_reponses"], "une seule vue lue");
  assert.deepEqual([...MON.matchAll(/\.rpc\("([a-z_]+)"/g)].map((m) => m[1]).sort(), ["portail_donnees_dossier", "portail_enregistrer_reponse", "portail_maj_telephone"]);
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(MON), "aucune écriture directe en table");
  assert.ok(!/service_role|SERVICE_ROLE|client_id/.test(MON), "le client n'envoie jamais d'identifiant de client");
  const PIE = lire("src/Portail/MesPieces.jsx");
  assert.deepEqual([...PIE.matchAll(/\.from\("([a-z_-]+)"\)/g)].map((m) => m[1]).sort(), ["invest-documents", "portail_depots"], "une vue lue, et le stockage seulement pour déposer");
  assert.deepEqual([...PIE.matchAll(/\.rpc\("([a-z_]+)"/g)].map((m) => m[1]), ["portail_pieces_demandees"]);
  assert.ok(!/\.(insert|update|upsert|delete|download|createSignedUrl|list|remove)\(/.test(PIE), "dépôt seulement : ni lecture, ni suppression de fichier");
  assert.match(PIE, /uploadToSignedUrl\(chemin, token, fichier/, "dépôt par adresse à usage unique fournie par le serveur");
  assert.ok(!/service_role|SERVICE_ROLE|client_id/.test(PIE));
});
await test("7. le téléchargement passe uniquement par la fonction portail-document-url (jamais le stockage)", () => {
  assert.match(JSX, /functions\.invoke\("portail-document-url"/);
  assert.ok(!/storage\.from|createSignedUrl|invest-documents/.test(JSX));
});
await test("8. aucun module du bureau n'est importé par le portail (seule exception : la charte de couleurs, module sans aucun import)", () => {
  const imports = [...(JSX + lire("src/Portail/portailVue.mjs") + lire("src/Portail/MonDossier.jsx") + lire("src/Portail/MesPieces.jsx") + lire("src/Portail/portailChamps.mjs")
    + lire("src/Portail/portailCharte.mjs") + lire("src/Portail/ouEnEst.mjs") + lire("src/Portail/conseillerVue.mjs") + lire("src/Portail/rechercheVue.mjs") + lire("src/Portail/biensVue.mjs") + lire("src/Portail/propositionsVue.mjs") + lire("src/Portail/memorandumVue.mjs") + lire("src/Portail/lecturePortail.js") + lire("src/Portail/messagesVue.mjs") + lire("src/Portail/MesMessages.jsx") + lire("src/Portail/actualitesVue.mjs") + lire("src/Portail/lectureActualites.js") + lire("src/Portail/rubriquesVue.mjs") + lire("src/Portail/friseVue.mjs") + lire("src/Portail/connexionVue.mjs") + lire("src/Portail/accueilVue.mjs") + lire("src/Portail/nouveautesVue.mjs") + lire("src/Portail/memoireVisite.js") + lire("src/Portail/premiereConnexionVue.mjs") + lire("src/Portail/memoireLien.js") + lire("src/Portail/habillage.mjs") + lire("src/Portail/hierarchieVue.mjs") + AFFICHAGE.map(lire).join("\n")).matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(imports.filter((i) => i.startsWith(".")))].sort(), ["../../supabase/functions/_partage/dureeLienPortail.mjs", "../Invest/charteFiche.mjs", "../SousTraitant/espaceSousTraitantVue.mjs", "../SousTraitant/routageSousTraitant", "../supabase", "./AccueilEcran", "./ActualitesEcran", "./CarteConseillerEcran", "./MesMessages", "./MesPieces", "./MesPiecesEcran", "./MesPropositions", "./MessagesEcran", "./MonDossier", "./MonDossierEcran", "./PortailEcran", "./ReponsePropositionEcran", "./accueilVue", "./actualitesVue", "./biensVue", "./biensVue.mjs", "./connexionVue", "./connexionVue.mjs", "./conseillerVue", "./conseillerVue.mjs", "./friseVue", "./habillage", "./hierarchieVue", "./lectureActualites", "./lecturePortail", "./memoireLien", "./memoireVisite", "./memorandumVue", "./messagesVue", "./messagesVue.mjs", "./nouveautesVue", "./ouEnEst", "./ouEnEst.mjs", "./portailChamps", "./portailChamps.mjs", "./portailCharte", "./portailCharte.mjs", "./portailVue", "./portailVue.mjs", "./premiereConnexionVue", "./propositionsVue", "./propositionsVue.mjs", "./raccourciEspaceClient.mjs", "./rechercheVue", "./rechercheVue.mjs", "./reponsePropositionVue", "./rubriquesVue"]); // lancement 4b : rubriquesVue.mjs ; 4c : friseVue.mjs ; 4e : connexionVue.mjs ; 4f : accueil ; 4h : pastille « Nouveau » ; 5b : première connexion (modules du portail seulement) ; 5c : durée du lien, constante partagée avec l'e-mail d'invitation (module sans aucun import) ; 4j : habillage « Clarté Profero » (feuille de style pure, couleurs et polices de portailCharte) ; 4l : hierarchieVue (organisation de l'espace, module pur)
  assert.ok(!/\bimport\b|require\(/.test(lire("supabase/functions/_partage/dureeLienPortail.mjs").replace(/\/\/.*$/gm, "")), "dureeLienPortail.mjs ne charge rien d'autre");
  assert.ok(!/Invest|Renovation|App\.jsx|constants/.test(imports.filter((i) => i !== "../Invest/charteFiche.mjs").join(" ")));
  assert.ok(!/\bimport\b|require\(/.test(lire("src/Invest/charteFiche.mjs").replace(/\/\/.*$/gm, "")), "charteFiche.mjs ne charge rien d'autre");
  // Seconde exception (tâche 9b) : le mémorandum est mis en page par le MÊME module que le bureau (même chiffre = même
  // service), chargé à la demande par lecturePortail.js, et par lui seul.
  const dyn = [...(JSX + AFFICHAGE.map(lire).join("\n") + lire("src/Portail/lecturePortail.js")).matchAll(/import\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.deepEqual(dyn, ["../Invest/opportunites/supports/memorandum.mjs"]);
});
await test("9. main.jsx : /espace-client charge le portail, le reste le bureau ; PWA bureau non enregistrée sur le portail", () => {
  assert.match(MAIN, /\/\^\\\/espace-client\(\\\/\|\$\)\/\.test\(window\.location\.pathname\)/);
  assert.match(MAIN, /import\('\.\/Portail\/PortailClient\.jsx'\)/);
  assert.match(MAIN, /import\('\.\/App\.jsx'\)/);
  assert.match(MAIN, /if \(!estPortailClient && !estPagePublique( && !estEspaceSousTraitant)?\) initPWA\(\)/);
  assert.match(VITE, /navigateFallbackDenylist: \[\/\^\\\/espace-client\//, "le service worker n'intercepte pas le portail");
});
await test("10. refus des comptes non clients ; message d'accès refusé du hook compris ; aucun mot « balle »/« bloquée » à l'écran", () => {
  assert.match(JSX, /populationDuJeton\(session\.access_token\) === POPULATION_CLIENT/);
  assert.match(JSX, /Accès Profero refusé/);
  for (const f of [JSX, ...AFFICHAGE.map(lire)]) assert.ok(!/balle|bloqu/i.test(f.replace(/\/\/.*$/gm, "")));
  assert.ok(!/signOut\(\)[\s\S]{0,40}refuse/.test(JSX), "un collaborateur connecté n'est pas déconnecté d'office");
});

// ── Découpage affichage / chargement (prérequis de l'aperçu « Voir comme le client ») ─────────────
await test("11. la partie AFFICHAGE ne touche jamais la base : ni supabase, ni fonction serveur, ni stockage, ni réseau", () => {
  for (const f of AFFICHAGE) {
    const code = lire(f).replace(/\/\/.*$/gm, "");
    assert.ok(!/supabase/i.test(code), `${f} : aucune mention de supabase`);
    assert.ok(!/\.(from|rpc|select|insert|update|upsert|delete|invoke|uploadToSignedUrl)\(|\bstorage\b|\bauth\.|fetch\(|window\.open|XMLHttpRequest/.test(code), `${f} : aucun appel de chargement ni d'écriture`);
    const imports = [...code.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    for (const i of imports) assert.ok(["react", "./portailVue", "./portailChamps", "./portailCharte", "./ouEnEst", "./conseillerVue", "./rechercheVue", "./biensVue", "./propositionsVue", "./memorandumVue", "./MonDossierEcran", "./MesPiecesEcran", "./CarteConseillerEcran", "./reponsePropositionVue", "./ReponsePropositionEcran", "./messagesVue", "./MessagesEcran", "./actualitesVue", "./ActualitesEcran", "./rubriquesVue", "./friseVue", "./AccueilEcran", "./accueilVue", "./nouveautesVue", "./habillage", "./hierarchieVue"].includes(i), `${f} : import interdit ${i}`);
  }
});
await test("12. la partie CHARGEMENT alimente l'affichage : PortailClient rend EcranPortail ; MonDossier et MesPieces ne rendent plus rien", () => {
  assert.match(JSX, /import EcranPortail, \{[^}]*\} from "\.\/PortailEcran"/);
  assert.match(JSX, /<EcranPortail [\s\S]*lectureSeule=\{false\}/);
  for (const f of ["src/Portail/MonDossier.jsx", "src/Portail/MesPieces.jsx"]) {
    const code = lire(f).replace(/\/\/.*$/gm, "");
    assert.ok(!/<[A-Za-z]/.test(code), `${f} : aucun affichage (chargement seul)`);
  }
  assert.match(lire("src/Portail/MonDossier.jsx"), /export function useMonDossier\(\)/);
  assert.match(lire("src/Portail/MesPieces.jsx"), /export function useMesPieces\(\)/);
});

// Rendu réel des composants d'affichage (react-dom/server) : bundle esbuild de PortailEcran.jsx,
// toute tentative d'importer supabase fait échouer la construction.
const require = createRequire(import.meta.url);
let rendu = null;
await test("13. l'affichage se construit seul, sans le module supabase (bundle esbuild)", async () => {
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-portail-ecran");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "ecran.mjs");
  const r = await esbuild.build({
    entryPoints: [join(racine, "src/Portail/PortailEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", metafile: true, resolveExtensions: [".jsx", ".js", ".mjs", ".json"], // comme Vite (portailChamps.mjs)
    plugins: [{ name: "interdit-supabase", setup(b) { b.onResolve({ filter: /supabase/ }, (a) => ({ errors: [{ text: `import interdit dans l'affichage : ${a.path}` }] })); } }],
  });
  const fichiers = Object.keys(r.metafile.inputs).map((x) => x.replace(/\\/g, "/").replace(/^.*src\//, ""));
  assert.deepEqual(fichiers.sort(), ["Invest/charteFiche.mjs", "Portail/CarteConseillerEcran.jsx", "Portail/MesPiecesEcran.jsx", "Portail/MonDossierEcran.jsx", "Portail/PortailEcran.jsx", "Portail/biensVue.js", "Portail/biensVue.mjs", "Portail/conseillerVue.js", "Portail/conseillerVue.mjs", "Portail/memorandumVue.js", "Portail/memorandumVue.mjs", "Portail/ouEnEst.js", "Portail/ouEnEst.mjs", "Portail/portailChamps.mjs",
    "Portail/portailCharte.js", "Portail/portailCharte.mjs", "Portail/portailVue.js", "Portail/portailVue.mjs", "Portail/propositionsVue.js", "Portail/propositionsVue.mjs", "Portail/rechercheVue.js", "Portail/rechercheVue.mjs", "Portail/rubriquesVue.js", "Portail/rubriquesVue.mjs", // lancement 4b : ordre des rubriques
    "Portail/friseVue.js", "Portail/friseVue.mjs", // lancement 4c : frise d'avancement
   
    "Portail/ReponsePropositionEcran.jsx", "Portail/reponsePropositionVue.js", "Portail/reponsePropositionVue.mjs", // tâche 10 : réponse à une proposition
    "Portail/MessagesEcran.jsx", "Portail/messagesVue.js", "Portail/messagesVue.mjs", // tâche 12 : fil de messages
    "Portail/ActualitesEcran.jsx", "Portail/actualitesVue.js", "Portail/actualitesVue.mjs", // tâche 17 : actualités
    "Portail/AccueilEcran.jsx", "Portail/accueilVue.js", "Portail/accueilVue.mjs", "Portail/raccourciEspaceClient.mjs", // lancement 4f : première connexion guidée
    "Portail/nouveautesVue.js", "Portail/nouveautesVue.mjs", // lancement 4h : pastille « Nouveau »
    "Portail/habillage.js", "Portail/habillage.mjs", // lancement 4j : habillage « Clarté Profero »
    "Portail/hierarchieVue.js", "Portail/hierarchieVue.mjs"].sort()); // lancement 4l : organisation de l'espace
  const M = await import(`file://${sortie.replace(/\\/g, "/")}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const appels = [];
  const espion = (nom) => (...args) => { appels.push(nom); return Promise.resolve({ ok: true, error: null }); };
  const actions = Object.fromEntries(["deconnexion", "telecharger", "enregistrerReponse", "majTelephone", "rechargerInfos", "deposer", "rechargerPieces"].map((k) => [k, espion(k)]));
  const html = (props) => renderToStaticMarkup(React.createElement(M.default, { aujourdhui: "2026-10-01", actions, ...props }))
    .replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  rendu = { html, appels, module: M };
});

// Données fictives (exemple issu des tests, données fictives) : aucun client réel.
const section = (lignes, erreur = null) => etatSection({ data: lignes, error: erreur });
const ESPACE = {
  client: { prenom: "Alice", nom: "Exemple", telephone: "06 00 00 00 00" },
  dossiers: section([{ id: "d1", reference: "INV-TEST", libelle: "Dossier fictif", statut: "actif", date_ouverture: "2026-09-01", lettre_mission_statut: "signee", lettre_mission_signee_le: "2026-09-02" }]),
  etapes: section([{ id: 1, dossier_id: "d1", etape: "recherche", statut: "en_cours" }]),
  taches: section([{ id: "t1", action_title: "Tâche fictive", status: "a_faire", due_date: "2026-12-01" }]),
  documents: section([{ id: "doc1", libelle: "Document fictif", partage_le: "2026-09-10" }]),
  evenements: section([{ id: "e1", resume: "Nouvelle fictive", survenu_le: "2026-09-15" }]),
};
const INFOS = { etat: "pret", reponses: { foyer: { section: "foyer", statut: "brouillon", donnees: { enfants_liste: [{}] } } }, connu: {}, telephone: "06 00 00 00 00" };
const PIECES = { etat: "pret", demandees: [{ id: "p1", label: "Pièce fictive" }],
  depots: [{ id: "x1", piece_cle: "p1", nom_fichier: "fictif.pdf", statut: "a_verifier", depose_le: "2026-09-20", taille: 2048 },
    { id: "x2", piece_cle: null, libelle: "Autre pièce fictive", nom_fichier: "autre.pdf", statut: "accepte" }] };
const ECRITURES = ["Se déconnecter", "Enregistrer le brouillon", "Envoyer à mon conseiller", ">Enregistrer<", "Déposer", "Choisir le fichier", "Retirer", "Ajouter un enfant", "Télécharger", 'type="file"', "Un autre document"];
const exiger = () => { if (!rendu) throw new Error("rendu indisponible (contrôle 13 en échec)"); return rendu; };

await test("14. écran client (lectureSeule = false) : toutes les actions d'écriture sont présentes", () => {
  const { html } = exiger();
  const h = html({ espace: ESPACE, infos: INFOS, pieces: PIECES, lectureSeule: false });
  for (const t of ECRITURES) assert.ok(h.includes(t), `action attendue à l'écran client : ${t}`);
  assert.ok(h.includes("Bonjour Alice") && h.includes("Pièce fictive") && h.includes("Document fictif"));
});
await test("15. aperçu (lectureSeule = true) : aucune action d'écriture rendue, tous les champs désactivés, aucune action appelée", () => {
  const { html, appels } = exiger();
  appels.length = 0;
  const h = html({ espace: ESPACE, infos: INFOS, pieces: PIECES, lectureSeule: true });
  for (const t of ECRITURES) assert.ok(!h.includes(t), `action d'écriture rendue en lecture seule : ${t}`);
  const boutons = h.match(/<button[^>]*>/g) || [];
  assert.ok(boutons.length > 0 && boutons.every((b) => /role="tab"/.test(b)), "seuls les onglets de navigation restent des boutons");
  const champs = h.match(/<(input|select|textarea)\b[^>]*>/g) || [];
  assert.ok(champs.length > 0 && champs.every((c) => /\sdisabled=""/.test(c)), "tout champ de saisie est désactivé");
  assert.ok(!/<form\b/.test(h) && !/<label[^>]*pc-btn/.test(h));
  assert.deepEqual(appels, [], "aucune action appelée à l'affichage");
  for (const t of ["Bonjour Alice", "Dossier fictif", "Recherche de biens", "Tâche fictive", "Document fictif", "Nouvelle fictive", "Pièce fictive", "fictif.pdf", "Autre pièce fictive"])
    assert.ok(h.includes(t), `contenu attendu dans l'aperçu : ${t}`);
});
await test("16. chargement, erreur et vide restent trois états distincts (écran complet et sous-sections)", () => {
  const { html } = exiger();
  for (const ls of [false, true]) {
    assert.ok(html({ espace: null, infos: INFOS, pieces: PIECES, lectureSeule: ls }).includes("Chargement de votre espace…"));
    const err = html({ espace: { ...ESPACE, dossiers: section(null, { message: "x" }), documents: section([], { message: "x" }), taches: section(null, { message: "x" }) }, infos: { etat: "erreur" }, pieces: { etat: "erreur" }, lectureSeule: ls });
    for (const t of ["Impossible d'afficher votre projet", "Impossible d'afficher vos documents", "Impossible d'afficher vos prochaines actions", "Impossible d'afficher vos informations", "Impossible d'afficher les documents demandés"]) assert.ok(err.includes(t), `erreur attendue : ${t}`);
    for (const t of ["prépare votre dossier", "pas encore partagé", "Rien à faire", "ne vous a pas demandé", "Chargement de vos informations", "Votre projet avance"]) assert.ok(!err.includes(t), `une erreur affichée comme « rien » ou comme un progrès : ${t}`);
    const vide = html({ espace: { ...ESPACE, dossiers: section([]), documents: section([]), taches: section([]), evenements: section([]) }, infos: { etat: "chargement" }, pieces: { etat: "pret", demandees: [], depots: [] }, lectureSeule: ls });
    // Lancement 4b : « rien à faire » n'est dit qu'une fois, en haut de page (« Ce qui vous concerne » vide = doublon retiré).
    // Lancement 4l : ce « rien à faire » est la ligne compacte de « À faire de votre côté ».
    for (const t of ["Votre conseiller prépare votre dossier", "Votre conseiller ne vous a pas encore partagé de document", TEXTES_HIERARCHIE.rien, "Pas encore de nouvelle", "ne vous a pas demandé de document", "Chargement de vos informations…"]) assert.ok(vide.includes(t), `état attendu : ${t}`);
    assert.ok(!/Impossible d'afficher/.test(vide), "un état vide n'est pas une erreur");
    assert.ok(!vide.includes("Votre projet avance"), "aucun projet affiché : on ne dit pas qu'il avance");
  }
});

await test("17. téléphone : un nouveau numéro « en cours de vérification » ou refusé est affiché au client, et à l'identique dans l'aperçu", () => {
  const { html } = exiger();
  const avec = (tel) => ({ ...INFOS, reponses: { ...INFOS.reponses, telephone: tel } });
  for (const ls of [false, true]) {
    const att = html({ espace: ESPACE, infos: avec({ section: "telephone", statut: "soumis", donnees: { telephone: "07 99 99 99 99" }, soumis_le: "2026-12-09" }), pieces: PIECES, lectureSeule: ls });
    assert.ok(att.includes("Votre nouveau numéro (07 99 99 99 99) est en cours de vérification par votre conseiller"), "demande en attente affichée");
    const ref = html({ espace: ESPACE, infos: avec({ section: "telephone", statut: "refuse", donnees: { telephone: "07 99 99 99 99" }, traite_le: "2026-12-10", note_traitement: "Motif fictif" }), pieces: PIECES, lectureSeule: ls });
    assert.ok(ref.includes("n'a pas retenu le numéro 07 99 99 99 99") && ref.includes("« Motif fictif »") && ref.includes("numéro actuel est conservé"), "refus clair, avec le motif");
    const sans = html({ espace: ESPACE, infos: INFOS, pieces: PIECES, lectureSeule: ls });
    assert.ok(!/data-demande-telephone/.test(sans), "aucune demande : aucun message");
  }
});

// ── Charte bleu nuit et or, téléphone d'abord, ton chaleureux (tâche 4 du projet portail v2) ─────
const sansCommentaires = (code) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
// Habillage « Clarté Profero » (choix de Matthieu, 16/12/2026, lancement 4j) : fond ivoire, cartes blanches, bandeau
// bleu nuit à filet or. Le détail (contrastes AA, police locale, styles limités au portail) : verif-portail-habillage.
await test("18. charte « Clarté Profero » : bleu nuit et or pris dans CHARTE_FICHE, teintes claires dans portailCharte seulement (aucun code recopié), fond ivoire, bandeau bleu nuit, bouton principal bleu nuit", () => {
  for (const [cle, val] of [["marine", "marine900"], ["or", "or500"], ["orFonce", "or600"], ["bleu", "bleu700"], ["bleu700", "bleu700"]])
    assert.equal(CHARTE_PORTAIL[cle], CHARTE_FICHE[val], `couleur ${cle} = CHARTE_FICHE.${val}`);
  assert.equal(CHARTE_FICHE.marine900, "#071426");
  assert.equal(CHARTE_FICHE.or500, "#d6a84c");
  for (const [cle, val] of [["fond", "#faf7f1"], ["carte", "#ffffff"], ["creme", "#f5efe3"], ["texte", "#161b26"], ["doux", "#5b6170"], ["orTexte", "#7f5b1d"], ["orPale", "#f4e9d2"], ["secondaire", "#f1ebdf"]])
    assert.equal(CHARTE_PORTAIL[cle], val, `couleur ${cle} = ${val} (choix de Matthieu)`);
  for (const f of AFFICHAGE) {
    const code = sansCommentaires(lire(f));
    assert.ok(!/#[0-9a-fA-F]{6}\b/.test(code), `${f} : aucun code couleur recopié (tout vient de portailCharte)`);
    assert.match(code, /import \{[^}]*\bC\b[^}]*\} from "\.\/portailCharte"/, `${f} : couleurs importées de portailCharte`);
  }
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(sansCommentaires(lire("src/Portail/habillage.mjs"))), "habillage.mjs : aucun code couleur recopié");
  const { CSS_ESPACE } = rendu?.module || {};
  assert.ok(CSS_ESPACE, "CSS de l'espace disponible (contrôle 13)");
  // Dernière valeur d'une propriété pour un sélecteur (l'habillage est ajouté après les styles de mise en page).
  const derniere = (sel, prop) => {
    const vals = [...CSS_ESPACE.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(",").map((x) => x.trim()).includes(sel))
      .flatMap((m) => [...m[2].matchAll(new RegExp(`(?:^|;)\\s*${prop}:([^;]+)`, "g"))].map((d) => d[1].trim()));
    return vals.at(-1);
  };
  assert.equal(derniere(".pc-racine", "background-color"), "#faf7f1", "fond principal ivoire très pâle");
  assert.equal(derniere(".pc-racine", "color"), CHARTE_PORTAIL.texte, "texte courant foncé sur le fond clair");
  assert.equal(derniere(".pc-entete", "background"), CHARTE_FICHE.marine900, "bandeau bleu nuit");
  assert.match(derniere(".pc-entete", "border-bottom"), new RegExp(`solid ${CHARTE_FICHE.or500}$`), "filet or sous le bandeau");
  assert.equal(derniere(".pc-carte", "background"), "#ffffff", "cartes blanches");
  assert.equal(derniere(".pc-btn-or", "background"), CHARTE_FICHE.marine900, "bouton principal bleu nuit");
  assert.match(derniere(".pc-btn-or", "box-shadow"), new RegExp(`inset 0 -3px 0 ${CHARTE_FICHE.or500}`), "souligné d'or");
});
await test("19. téléphone d'abord : zones tactiles de 44 px au moins, texte de 16 px, champs à 16 px (pas de zoom forcé), grilles sans débordement", () => {
  const { CSS_ESPACE } = rendu?.module || {};
  assert.ok(CSS_ESPACE, "CSS de l'espace disponible (contrôle 13)");
  const regle = (css, sel) => { const m = css.match(new RegExp(`(^|\\})\\s*${sel.replace(/[.[\]"=]/g, "\\$&")}\\{([^}]*)\\}`, "m")); assert.ok(m, `règle ${sel} présente`); return m[2]; };
  const px = (decl, prop) => { const m = decl.match(new RegExp(`(^|;)${prop}:(\\d+)px`)); return m ? Number(m[2]) : 0; };
  assert.ok(px(regle(CSS_ESPACE, ".pc-btn"), "min-height") >= 44, "boutons : 44 px au moins");
  assert.ok(px(regle(CSS_ESPACE, ".pc-input"), "min-height") >= 44, "champs : 44 px au moins");
  assert.ok(px(regle(CSS_ESPACE, ".pc-input"), "font-size") >= 16, "champs : 16 px (évite le zoom automatique du téléphone)");
  assert.ok(px(regle(CSS_ESPACE, ".pc-racine"), "font-size") >= 16, "texte courant : 16 px");
  assert.ok(px(regle(CSS_ESPACE, ".pc-details summary"), "min-height") >= 44, "« Déjà fait » : 44 px au moins");
  assert.match(regle(CSS_ESPACE, ".pc-etapes"), /minmax\(min\(100%,/, "grille des étapes : jamais plus large que l'écran");
  const MD = lire("src/Portail/MonDossierEcran.jsx").replace(/\$\{[^}]*\}/g, "X"); // couleurs interpolées retirées
  assert.ok(px(regle(MD, ".md-onglet"), "min-height") >= 44, "onglets : 44 px au moins");
  assert.ok(px(regle(MD, ".md-case label"), "min-height") >= 44, "cases à cocher : ligne de 44 px");
  assert.match(regle(MD, ".md-grille"), /minmax\(min\(100%,/, "grille du formulaire : jamais plus large que l'écran");
  assert.match(regle(MD, ".md-onglets"), /minmax\(min\(100%,/, "onglets : jamais plus larges que l'écran");
  for (const f of AFFICHAGE) assert.ok(!/fontSize: 1[0-2]\b|font-size:1[0-2]px/.test(sansCommentaires(lire(f)).replace(/\.pc-logo-sous\{[^}]*\}/, "")), `${f} : aucun texte sous 13 px (hors logo)`);
});
// Texte visible d'un rendu : sans balises, sans feuille de style, entités décodées.
const texteVisible = (h) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ");
await test("20. aucun mot interdit (skill portail-client) dans les textes lus par le client : écran, aperçu, vide, erreur, refus, connexion", () => {
  // Le détecteur lui-même : chaque famille de mots interdits est bien reconnue.
  for (const [t, attendu] of [["La balle est chez vous", "balle"], ["Étape bloquée", "bloqu"], ["Non concerné", "concern"], ["Sans honoraires internes", "honoraires"], ["Le vendeur a accepté", "vendeur"],
    ["Prix négocié : 1 €", "négoci"], ["Vois avec ton conseiller", "tutoiement"], ["statut a_venir", "snake_case"], ["Lien d'annonce", "annonce"], ["Votre agence", "agence"]])
    assert.ok(motsInterditsTrouves(t).some((n) => n.toLowerCase().includes(attendu)), `détecteur : « ${t} »`);
  assert.deepEqual(motsInterditsTrouves("Votre projet avance : votre conseiller vérifie vos documents."), []);
  assert.ok(MOTS_INTERDITS_CLIENT.length >= 10);
  const { html } = exiger();
  // Exemple issu des tests, données fictives : statuts internes « bloquee », « non_applicable », « non_concerne » fournis exprès.
  const jargon = { ...ESPACE,
    etapes: section([{ id: 1, dossier_id: "d1", etape: "recherche", statut: "bloquee" }, { id: 2, dossier_id: "d1", etape: "financement", statut: "non_applicable" }, { id: 3, dossier_id: "d1", etape: "signature", statut: "terminee" }]),
    taches: section([{ id: "t1", action_title: "Tâche fictive", status: "a_faire", due_date: "2026-09-01" }, { id: "t2", action_title: "Tâche écartée", status: "non_concerne" }, { id: "t3", action_title: "Tâche faite", status: "fait" }]),
    dossiers: section([{ ...ESPACE.dossiers.lignes[0], statut: "suspendu", lettre_mission_statut: "a_emettre" }]) };
  const PIECES_TOUS = { ...PIECES, depots: [...PIECES.depots, { id: "x3", piece_cle: "p1", nom_fichier: "refus.pdf", statut: "refuse", motif: "Illisible" }] };
  const telRefus = { ...INFOS, reponses: { ...INFOS.reponses, telephone: { section: "telephone", statut: "refuse", donnees: { telephone: "07 99 99 99 99" }, note_traitement: "Motif fictif" } } };
  const ecrans = [];
  for (const ls of [false, true]) {
    ecrans.push([`écran (lecture seule ${ls})`, html({ espace: jargon, infos: telRefus, pieces: PIECES_TOUS, lectureSeule: ls })]);
    ecrans.push([`vide (${ls})`, html({ espace: { ...ESPACE, dossiers: section([]), documents: section([]), taches: section([]), evenements: section([]) }, infos: { etat: "chargement" }, pieces: { etat: "pret", demandees: [], depots: [] }, lectureSeule: ls })]);
    ecrans.push([`erreur (${ls})`, html({ espace: { ...ESPACE, dossiers: section(null, { message: "x" }), etapes: section(null, { message: "x" }), documents: section(null, { message: "x" }), taches: section(null, { message: "x" }), evenements: section(null, { message: "x" }) }, infos: { etat: "erreur" }, pieces: { etat: "erreur" }, lectureSeule: ls })]);
    ecrans.push([`chargement (${ls})`, html({ espace: null, infos: INFOS, pieces: PIECES, lectureSeule: ls })]);
  }
  for (const [nom, h] of ecrans) assert.deepEqual(motsInterditsTrouves(texteVisible(h)), [], `${nom} : mot interdit à l'écran`);
  const ecran = texteVisible(ecrans[0][1]);
  assert.ok(ecran.includes("En attente") && ecran.includes("Sans objet") && !ecran.includes("Tâche écartée"), "statuts internes traduits, tâche « non concernée » masquée");
  // Écrans de connexion, de mot de passe, lien expiré, accès refusé (PortailClient.jsx) : textes JSX et messages.
  const code = sansCommentaires(JSX);
  const textes = [...code.matchAll(/>([^<>{}]*[A-Za-zÀ-ÿ][^<>{}]*)</g), ...[...code.matchAll(/"([^"\n]*)"/g)].filter((m) => /\s/.test(m[1]))].map((m) => m[1]);
  assert.ok(textes.some((t) => t.includes("Se connecter")) && textes.some((t) => t.includes("Bienvenue")), "textes de connexion trouvés");
  const regles = MOTS_INTERDITS_CLIENT.filter(([nom]) => !/snake_case/.test(nom)); // les clés techniques du code (token_hash…) ne sont pas affichées
  for (const t of textes) for (const [nom, re] of regles) assert.ok(!re.test(t), `PortailClient.jsx : ${nom} dans « ${t.trim()} »`);
});
await test("21. ton chaleureux : vouvoiement et formulations claires (phrase personnalisée de l'en-tête, libellés client)", () => {
  const { html } = exiger();
  const h = texteVisible(html({ espace: ESPACE, infos: INFOS, pieces: PIECES, lectureSeule: false }));
  // Lancement 4l : l'en-tête dit où en est le projet (« Votre projet en est à l'étape « … » ») ; « Votre projet » devient « Votre avancement ».
  for (const t of ["Votre espace client", "Votre projet en est à l'étape", "Votre avancement", "À faire de votre côté", "Ce qui vous concerne", "Vos informations", "Documents à nous transmettre", "Documents de votre conseiller", "Les nouvelles de votre dossier"])
    assert.ok(h.includes(t), `libellé attendu : ${t}`);
  for (const t of ["Mes informations", "Pièces à nous transmettre", "Dernières nouvelles", "dernières nouvelles", "Voici l'avancement"]) assert.ok(!h.includes(t), `ancien libellé encore présent : ${t}`);
  const code = sansCommentaires(JSX);
  const textes = code + lire("src/Portail/premiereConnexionVue.mjs"); // lancement 5b : textes du lien dans le module pur
  for (const t of ["Bienvenue", "Connexion", "Se connecter", "Ce lien n'est plus valable", "Espace réservé aux clients"]) assert.ok(textes.includes(t), `connexion : ${t}`);
  assert.ok(!/>Connexion<\/h1>/.test(code), "la connexion accueille le client (« Bienvenue ») au lieu d'un titre technique");
});

// ── Lancement 4b (I1) : rubriques vides regroupées dans « Bientôt dans votre espace », contenu d'abord ─────
// Exemples issus des tests, données fictives.
const VIDES = { client: { prenom: "Alice" }, dossiers: section([]), etapes: section([]), taches: section([]), documents: section([]), evenements: section([]),
  conseiller: section([{ nom_complet: "Conseiller fictif", telephone: "06 00 00 00 01" }]), recherche: section([{}]), biens: section([]), propositions: section([]), messages: section([]) };
const PIECES_RIEN = { etat: "pret", demandees: [], depots: [] };
const INFOS_RIEN = { etat: "pret", reponses: {} };
const planDe = (espace, { infos = INFOS_RIEN, pieces = PIECES_RIEN, aujourdhui = "2026-12-15" } = {}) => {
  const blocs = ouEnEstLeProjet({ dossiers: espace.dossiers, etapes: espace.etapes, taches: espace.taches, pieces, infos, aujourdhui, conseiller: espace.conseiller });
  return rubriquesEspace({ espace, infos, pieces, aujourdhui, blocs });
};
await test("22. 4b : espace qui démarre — conseiller, messages, informations facultatives ; tout le reste en « Bientôt » ; doublons retirés", () => {
  const p = planDe(VIDES);
  assert.deepEqual(p.ordre, ["conseiller", "messages", "infos"]);
  assert.deepEqual(p.bientot.map((x) => x.cle), ["recherche", "biens", "propositions", "pieces", "documents", "evenements"]);
  assert.deepEqual(p.omises.map((x) => x.cle).sort(), ["projet", "taches"], "« Votre projet » et « Ce qui vous concerne » vides : doublons du haut de page");
  // Le texte de chaque ligne est celui de la carte (selon l'étape, tâche 4a), mot pour mot.
  const t = Object.fromEntries(p.bientot.map((x) => [x.cle, x.texte]));
  assert.equal(t.recherche, TEXTES_RECHERCHE.avantStrategie);
  assert.equal(t.biens, TEXTES_BIENS.avantStrategie);
  assert.equal(t.propositions, TEXTES_PROPOSITIONS.avantRecherche);
  assert.equal(t.documents, TEXTES_RUBRIQUES.documentsVide);
  for (const l of p.bientot) assert.ok(l.titre && l.texte, `ligne lisible : ${l.cle}`);
  assert.deepEqual([...ORDRE_RUBRIQUES].sort(), ["biens", "documents", "evenements", "infos", "messages", "pieces", "projet", "propositions", "recherche", "taches"]);
});
await test("23. 4b : une ERREUR n'est jamais dans « Bientôt » ni retirée ; « vide » et « pas encore chargé » ne se confondent pas", () => {
  const err = (x) => section(null, { message: x });
  const p = planDe({ ...VIDES, dossiers: err("d"), recherche: err("r"), biens: err("b"), propositions: err("p"), documents: err("doc"), evenements: err("e"), taches: err("t") },
    { infos: { etat: "erreur" }, pieces: { etat: "erreur" } });
  assert.deepEqual(p.bientot, [], "aucune erreur rangée dans « Bientôt »");
  assert.deepEqual(p.omises, [], "aucune erreur retirée");
  for (const cle of ORDRE_RUBRIQUES) assert.ok(p.ordre.includes(cle), `erreur visible à sa place : ${cle}`);
  // Rubriques où une action du client peut attendre : en erreur, elles restent en haut (avant le conseiller).
  const avantConseiller = p.ordre.slice(0, p.ordre.indexOf("conseiller"));
  assert.deepEqual(avantConseiller.sort(), ["infos", "pieces", "taches"]);
  // Pas encore chargé : jamais présenté comme vide.
  const c = planDe({ ...VIDES, recherche: undefined, biens: undefined, propositions: undefined }, { infos: { etat: "chargement" }, pieces: { etat: "chargement" } });
  for (const cle of ["recherche", "biens", "propositions", "infos", "pieces"]) assert.equal(c.groupes[cle], "contenu", `chargement à sa place : ${cle}`);
  assert.ok(!c.bientot.some((x) => ["recherche", "biens", "propositions", "pieces"].includes(x.cle)));
});
await test("24. 4b : ce qu'on attend du client n'est jamais relégué — en haut, avant le conseiller ; ordre où j'en suis → attente → conseiller → contenu → actualités", () => {
  const espace = { ...VIDES,
    taches: section([{ id: "t1", action_title: "Tâche fictive", status: "a_faire", due_date: "2026-12-20" }]),
    propositions: section([{ id: "o1", titre: "Proposition fictive", etat_reponse: "en_attente" }]),
    documents: section([{ id: "doc1", libelle: "Document fictif" }]),
    actualites: { etat: "pret", articles: [] } };
  const p = planDe(espace, { pieces: { etat: "pret", demandees: [{ id: "p1", label: "Pièce fictive" }], depots: [] } });
  assert.deepEqual(p.ordre, ["propositions", "taches", "pieces", "conseiller", "messages", "infos", "documents", "actualites"]);
  assert.deepEqual(p.bientot.map((x) => x.cle), ["recherche", "biens", "evenements"]);
  // Pièce déjà envoyée (en vérification) : plus rien à faire, la rubrique garde son contenu, après le conseiller.
  const envoyee = planDe(VIDES, { pieces: { etat: "pret", demandees: [{ id: "p1" }], depots: [{ id: "x", piece_cle: "p1", statut: "a_verifier" }] } });
  assert.equal(envoyee.groupes.pieces, "contenu");
  // Pièce refusée : à renvoyer, donc en haut (même règle que « Nous avons besoin de vous »).
  assert.equal(planDe(VIDES, { pieces: { etat: "pret", demandees: [{ id: "p1" }], depots: [{ id: "x", piece_cle: "p1", statut: "refuse" }] } }).groupes.pieces, "attente");
  // Informations demandées pendant la collecte : en haut.
  const collecte = { ...VIDES, dossiers: section([{ id: "d1", statut: "actif" }]), etapes: section([{ id: 1, dossier_id: "d1", etape: "signature", statut: "terminee" }, { id: 2, dossier_id: "d1", etape: "collecte", statut: "en_cours" }]) };
  const pc = planDe(collecte);
  assert.equal(pc.groupes.infos, "attente");
  assert.ok(pc.ordre.indexOf("infos") < pc.ordre.indexOf("conseiller"));
  assert.equal(pc.groupes.projet, "contenu", "dossier montré : la liste des étapes reste une rubrique à contenu");
  // Proposition déjà répondue : contenu, après le conseiller.
  assert.equal(planDe({ ...VIDES, propositions: section([{ id: "o1", etat_reponse: "repondue" }]) }).groupes.propositions, "contenu");
  // Seulement des actions faites : « Déjà fait » reste une rubrique à contenu.
  assert.equal(planDe({ ...VIDES, taches: section([{ id: "t1", status: "fait" }]) }).groupes.taches, "contenu");
});
await test("25. 4b / 4l à l'écran : un seul bloc « Bientôt », en dernier et replié, une ligne par rubrique vide ; erreur visible ; aperçu identique sans écriture", () => {
  const { html } = exiger();
  for (const ls of [false, true]) {
    const h = html({ espace: VIDES, infos: INFOS_RIEN, pieces: PIECES_RIEN, lectureSeule: ls });
    const titres = [...h.matchAll(/<h2 class="(?:pc-h2|pc-cons-lib)">([^<]*)<\/h2>/g)].map((m) => m[1]);
    assert.deepEqual(titres, ["Votre avancement", "Votre conseiller", "Messages", "Vos informations", "Bientôt dans votre espace"]);
    assert.equal((h.match(/id="pc-bientot"/g) || []).length, 1, "un seul bloc");
    const b = h.match(/<section class="pc-carte" id="pc-bientot"[\s\S]*?<\/section>/)[0];
    assert.ok(!h.slice(h.indexOf(b) + b.length).includes("<h2"), "en dernier : aucune rubrique après");
    assert.match(b, /<details class="pc-bientot-court"><summary class="pc-btn pc-btn-clair"><span class="pc-deplier">Voir les 6 rubriques à venir<\/span>/, "replié derrière « Voir les 6 rubriques à venir »");
    assert.equal((b.match(/class="pc-bientot-ligne"/g) || []).length, 6);
    for (const t of [TEXTES_RECHERCHE.avantStrategie, TEXTES_BIENS.avantStrategie, TEXTES_PROPOSITIONS.avantRecherche, TEXTES_RUBRIQUES.piecesVide, TEXTES_RUBRIQUES.documentsVide, TEXTES_RUBRIQUES.evenementsVide])
      assert.ok(b.includes(t), `ligne attendue : ${t}`);
    assert.ok(!/role="alert"/.test(b), "aucune erreur dans « Bientôt »");
    assert.ok(!h.includes("Votre projet</h2>") && !h.includes('id="pc-taches"'), "doublons retirés");
    // Envoi spontané d'un document : pour le client seulement, replié ; jamais dans l'aperçu.
    if (ls) assert.ok(!b.includes("Choisir le fichier") && !b.includes(TEXTES_RUBRIQUES.piecesEnvoyer) && !/<(input|button|form)\b/.test(b), "aperçu : aucune écriture");
    else assert.ok(b.includes(TEXTES_RUBRIQUES.piecesEnvoyer) && b.includes("Choisir le fichier") && !/<details[^>]*\sopen/.test(b), "client : envoi replié");
    assert.ok(!/<details[^>]*\sopen/.test(b), "« Bientôt » replié par défaut");
    assert.deepEqual(motsInterditsTrouves(texteVisible(h)), [], "aucun mot interdit");
  }
  const e = html({ espace: { ...VIDES, documents: section(null, { message: "x" }), recherche: section(null, { message: "x" }) }, infos: INFOS_RIEN, pieces: PIECES_RIEN, lectureSeule: false });
  const b = e.match(/<section class="pc-carte" id="pc-bientot"[\s\S]*?<\/section>/)[0];
  assert.ok(!b.includes("Documents de votre conseiller") && !b.includes("Votre recherche"), "erreur hors de « Bientôt »");
  assert.ok(e.indexOf("Impossible d'afficher vos documents") < e.indexOf('id="pc-bientot"') && e.indexOf("Impossible d'afficher vos critères") < e.indexOf('id="pc-bientot"'), "erreur visible, à sa place");
});

await test("26. 4e (C2) : « Se déconnecter » rendu en bas de page, après tout le contenu, jamais dans l'en-tête ni en lecture seule", () => {
  const { html } = exiger();
  const h = html({ espace: ESPACE, infos: INFOS, pieces: PIECES, lectureSeule: false });
  const entete = h.match(/<header[\s\S]*?<\/header>/)[0];
  assert.ok(!entete.includes("Se déconnecter"), "plus dans l'en-tête");
  const pied = h.match(/<footer class="pc-pied">[\s\S]*?<\/footer>/);
  assert.ok(pied && pied[0].includes('<button type="button" class="pc-btn pc-btn-clair">Se déconnecter</button>'), "bouton dans le bas de page");
  assert.ok(h.indexOf("<footer") > h.lastIndexOf("</main>"), "après tout le contenu");
  assert.equal((h.match(/Se déconnecter/g) || []).length, 1);
  const ls = html({ espace: ESPACE, infos: INFOS, pieces: PIECES, lectureSeule: true });
  assert.ok(!ls.includes("Se déconnecter") && !ls.includes("<footer"), "lecture seule : aucune déconnexion");
});
await test("27. 4f (U2) : accueil de la première connexion rendu seulement quand il est ouvert, pour le client connecté ; jamais en lecture seule ; « Revoir la présentation » en bas de page", () => {
  const { html } = exiger();
  const base = { espace: ESPACE, infos: INFOS, pieces: PIECES };
  const ferme = html({ ...base, lectureSeule: false });
  assert.ok(!ferme.includes('role="dialog"'), "fermé par défaut");
  const ouvert = html({ ...base, lectureSeule: false, accueil: { ouvert: true, appareil: { appareil: "iphone", safari: true }, pleinEcran: false } });
  const dlg = ouvert.match(/<div class="pc-acc"[^>]*>/);
  assert.ok(dlg && /role="dialog"/.test(dlg[0]) && /aria-modal="true"/.test(dlg[0]) && /aria-labelledby="[^"]+"/.test(dlg[0]), "fenêtre modale nommée par son titre");
  const id = dlg[0].match(/aria-labelledby="([^"]+)"/)[1];
  assert.ok(ouvert.includes(`<h2 id="${id}" tabindex="-1" class="pc-acc-titre">Bienvenue Alice`), "titre focalisable : « Bienvenue Alice »");
  assert.ok(ouvert.includes(">Passer</button>") && ouvert.includes(">Suivant</button>"), "passable dès le premier écran");
  assert.ok(ouvert.indexOf('class="pc-acc-voile"') > ouvert.lastIndexOf("</main>"), "rendu par-dessus l'espace, qui reste chargé dessous");
  const ls = html({ ...base, lectureSeule: true, accueil: { ouvert: true, appareil: { appareil: "iphone" } }, actions: { revoirAccueil: () => {}, fermerAccueil: () => {} } });
  assert.ok(!ls.includes('role="dialog"') && !ls.includes('class="pc-acc'), "jamais ouvert en lecture seule (aperçu), même si on le demande");
  assert.ok(!ls.includes("Revoir la présentation"), "aucun lien « Revoir » en lecture seule");
  assert.ok(!ferme.includes("Revoir la présentation"), "sans action fournie, pas de lien (jamais un bouton mort)");
  const avecRevoir = html({ ...base, lectureSeule: false, actions: { deconnexion: () => {}, revoirAccueil: () => {} } });
  const pied = avecRevoir.match(/<footer class="pc-pied">[\s\S]*?<\/footer>/)[0];
  assert.ok(pied.includes('<button type="button" class="pc-pied-revoir">Revoir la présentation</button>'), "lien discret en bas de page");
  assert.ok(pied.indexOf("Revoir la présentation") < pied.indexOf("Se déconnecter"));
});

// ── Lancement 4g (C1) : deux colonnes sur ordinateur. Exemples issus des tests, données fictives. ─────
await test("28. 4g / 4l : seuil de place réellement disponible ; répartition sans perte ; ce qu'on attend du client jamais relégué", () => {
  assert.equal(SEUIL_DEUX_COLONNES, 940);
  for (const l of [undefined, null, NaN, "1440", 0, 390, 820, 834, 939]) assert.equal(deuxColonnes(l), false, `une colonne : ${l}`);
  for (const l of [940, 986, 1146, 1440]) assert.equal(deuxColonnes(l), true, `deux colonnes : ${l}`);
  const espace = { ...VIDES,
    taches: section([{ id: "t1", action_title: "Tâche fictive", status: "a_faire", due_date: "2026-12-20" }]),
    propositions: section([{ id: "o1", titre: "Proposition fictive", etat_reponse: "en_attente" }]),
    documents: section([{ id: "doc1", libelle: "Document fictif" }]), actualites: { etat: "pret", articles: [] } };
  const err = (x) => section(null, { message: x });
  for (const p of [planDe(VIDES), planDe(espace, { pieces: { etat: "pret", demandees: [{ id: "p1", label: "Pièce fictive" }], depots: [] } }),
    planDe({ ...VIDES, conseiller: err("c"), messages: err("m"), taches: err("t"), documents: err("d") }, { infos: { etat: "erreur" }, pieces: { etat: "erreur" } })]) {
    const h = hierarchieEspace(p);
    // Lancement 4l : chaque rubrique du plan a une place, et une seule (projet = « Votre avancement », conseiller et
    // messages à place fixe, actualités en G).
    const places = [...h.actions, ...h.prepare, ...h.infos, ...h.autres, ...p.ordre.filter((c) => ["conseiller", "messages"].includes(c)), ...(h.actualites ? ["actualites"] : [])];
    assert.deepEqual([...places].sort(), p.ordre.filter((c) => c !== "projet").sort(), "aucune rubrique ajoutée, perdue ni doublée");
    for (const cle of p.ordre) if (p.groupes[cle] === "attente" && ["pieces", "taches", "infos"].includes(cle)) assert.ok(h.actions.includes(cle), `action du client juste après « Votre avancement » : ${cle}`);
    for (const cle of h.prepare) assert.ok(["contenu", "attente"].includes(p.groupes[cle]), `« Préparé pour vous » : seulement du contenu (${cle})`);
  }
  assert.deepEqual(hierarchieEspace({}), { actions: [], prepare: [], infos: [], autres: [], actualites: false });
});
await test("29. 4g à l'écran : téléphone et tablette inchangés au caractère près ; sur ordinateur, colonne principale puis colonne latérale dans le document ; erreur visible ; aperçu sans écriture", () => {
  const { html } = exiger();
  for (const ls of [false, true]) {
    const props = { espace: ESPACE, infos: INFOS, pieces: PIECES, lectureSeule: ls };
    const tel = html(props);
    for (const l of [390, 820, 939]) assert.equal(html({ ...props, largeurForcee: l }), tel, `largeur ${l} : rendu identique au téléphone`);
    assert.ok(!tel.includes('class="pc-colonnes"') && !tel.includes("<aside"), "téléphone : une seule colonne");
    const ordi = html({ ...props, largeurForcee: 1440 });
    assert.ok(ordi.includes('<main class="pc-main pc-large">') && ordi.includes('class="pc-colonnes"'));
    const debutLat = ordi.indexOf('<aside class="pc-col pc-col-laterale" aria-label="Votre conseiller, vos messages et vos informations">');
    assert.ok(debutLat > 0, "colonne latérale nommée pour les lecteurs d'écran");
    const titres = [...ordi.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => [m[1], m.index < debutLat ? "principale" : "laterale"]);
    const ou = Object.fromEntries(titres);
    // Lancement 4l : à gauche l'avancement, ce qu'on attend du client et ce qui a été préparé ; à droite le
    // conseiller, les messages, « Vos informations » (quand elle n'est pas demandée) et « Bientôt ».
    assert.equal(ou["À faire de votre côté"], "principale");
    assert.equal(ou["Votre avancement"], "principale");
    assert.equal(ou["Ce qui vous concerne"], "principale");
    assert.equal(ou["Documents de votre conseiller"], "principale");
    assert.equal(ou["Votre conseiller"], "laterale");
    assert.equal(ou["Messages"], "laterale");
    assert.equal(ou["Bientôt dans votre espace"] ?? "laterale", "laterale");
    assert.ok(ordi.indexOf("Bonjour Alice") < ordi.indexOf('class="pc-colonnes"'), "accueil au-dessus des deux colonnes");
    // Mêmes rubriques, mêmes textes : seule la disposition change.
    const h2 = (h) => [...h.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]).sort();
    assert.deepEqual(h2(ordi), h2(tel));
    if (ls) for (const t of ECRITURES) assert.ok(!ordi.includes(t), `aperçu deux colonnes : aucune écriture (${t})`);
    // Une erreur reste visible, dans sa colonne, jamais rangée dans « Bientôt ».
    const e = html({ ...props, largeurForcee: 1440, espace: { ...ESPACE, taches: section(null, { message: "x" }), conseiller: section(null, { message: "x" }) } });
    const lat = e.indexOf("<aside");
    assert.ok(e.indexOf("Impossible d'afficher vos prochaines actions") > 0 && e.indexOf("Impossible d'afficher vos prochaines actions") < lat, "erreur d'actions : colonne principale, en haut");
    assert.ok(/role="alert"/.test(e.slice(lat)), "erreur du conseiller : visible dans la colonne latérale");
  }
});

// ── Lancement 4h (C5) : pastille « Nouveau » — exemples issus des tests, données fictives ─────────────
await test("30. 4h : pastille « Nouveau » : rubrique et élément arrivés depuis la visite précédente ; aucune sans référence ; jamais dans l'aperçu", () => {
  const { html } = exiger();
  const espace = { ...ESPACE,
    documents: section([{ id: "doc1", libelle: "Document fictif", partage_le: "2026-09-10T08:00:00+00:00" }, { id: "doc2", libelle: "Document fictif récent", partage_le: "2026-12-14T08:00:00+00:00" }]),
    messages: section([{ id: "m1", envoye_le: "2026-12-14T09:00:00+00:00", auteur: "client", auteur_nom: null, texte: "Message fictif du client", lu_client_le: null }]) };
  const avec = html({ espace, infos: INFOS, pieces: PIECES, lectureSeule: false, nouveautesDepuis: "2026-12-01T08:00:00.000Z" });
  assert.equal((avec.match(/data-nouveau=""/g) || []).length, 2, "titre « Documents de votre conseiller » + le document récent, rien d'autre");
  assert.match(avec, /Documents de votre conseiller<span class="pc-nouveau" data-nouveau=""><span class="pc-sr">, <\/span>Nouveau<\/span><\/h2>/, "lue « nouveau » par un lecteur d'écran, texte écrit");
  assert.match(avec, /Document fictif récent<span class="pc-nouveau"/);
  assert.ok(!/Document fictif<span class="pc-nouveau"/.test(avec), "document ancien : pas de pastille");
  assert.ok(!/Messages<span class="pc-nouveau"/.test(avec), "le message du client lui-même n'est jamais « nouveau »");
  for (const props of [{ lectureSeule: false }, { lectureSeule: false, nouveautesDepuis: null }, { lectureSeule: true, nouveautesDepuis: "2026-12-01T08:00:00.000Z" }])
    assert.ok(!/data-nouveau=""/.test(html({ espace, infos: INFOS, pieces: PIECES, ...props })), `aucune pastille : ${JSON.stringify(props)}`);
});

console.log(`\n${n}/${total} contrôles conformes`);
