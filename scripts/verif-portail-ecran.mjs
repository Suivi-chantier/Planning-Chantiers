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
import { populationDuJeton, bonjour, etapesTriees, tachesClient, etatSection, libelleEtape, statutEtape, dateFr } from "../src/Portail/portailVue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (r) => readFileSync(join(racine, r), "utf8");
const JSX = lire("src/Portail/PortailClient.jsx");
const MAIN = lire("src/main.jsx");
const VITE = lire("vite.config.js");
// Partie AFFICHAGE (aucun appel à la base) : réutilisée telle quelle par l'aperçu du bureau.
const AFFICHAGE = ["src/Portail/PortailEcran.jsx", "src/Portail/MonDossierEcran.jsx", "src/Portail/MesPiecesEcran.jsx"];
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
  const lectures = [...JSX.matchAll(/lire\("([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual(lectures.sort(), ["portail_client", "portail_documents", "portail_dossier", "portail_etapes", "portail_evenements", "portail_taches"]);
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
await test("8. aucun module du bureau n'est importé par le portail", () => {
  const imports = [...(JSX + lire("src/Portail/portailVue.mjs") + lire("src/Portail/MonDossier.jsx") + lire("src/Portail/MesPieces.jsx") + lire("src/Portail/portailChamps.mjs")
    + AFFICHAGE.map(lire).join("\n")).matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(imports.filter((i) => i.startsWith(".")))].sort(), ["../supabase", "./MesPieces", "./MesPiecesEcran", "./MonDossier", "./MonDossierEcran", "./PortailEcran", "./portailChamps", "./portailVue"]);
  assert.ok(!/Invest|Renovation|App\.jsx|constants/.test(imports.join(" ")));
});
await test("9. main.jsx : /espace-client charge le portail, le reste le bureau ; PWA bureau non enregistrée sur le portail", () => {
  assert.match(MAIN, /\/\^\\\/espace-client\(\\\/\|\$\)\/\.test\(window\.location\.pathname\)/);
  assert.match(MAIN, /import\('\.\/Portail\/PortailClient\.jsx'\)/);
  assert.match(MAIN, /import\('\.\/App\.jsx'\)/);
  assert.match(MAIN, /if \(!estPortailClient && !estPagePublique\) initPWA\(\)/);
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
    for (const i of imports) assert.ok(["react", "./portailVue", "./portailChamps", "./MonDossierEcran", "./MesPiecesEcran"].includes(i), `${f} : import interdit ${i}`);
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
  const fichiers = Object.keys(r.metafile.inputs).map((x) => x.replace(/\\/g, "/").replace(/^.*src\/Portail\//, ""));
  assert.deepEqual(fichiers.sort(), ["MesPiecesEcran.jsx", "MonDossierEcran.jsx", "PortailEcran.jsx", "portailChamps.mjs", "portailVue.js", "portailVue.mjs"]);
  const M = await import(`file://${sortie.replace(/\\/g, "/")}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const appels = [];
  const espion = (nom) => (...args) => { appels.push(nom); return Promise.resolve({ ok: true, error: null }); };
  const actions = Object.fromEntries(["deconnexion", "telecharger", "enregistrerReponse", "majTelephone", "rechargerInfos", "deposer", "rechargerPieces"].map((k) => [k, espion(k)]));
  const html = (props) => renderToStaticMarkup(React.createElement(M.default, { aujourdhui: "2026-10-01", actions, ...props }))
    .replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  rendu = { html, appels };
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
    for (const t of ["Impossible d'afficher votre dossier", "Impossible d'afficher vos documents", "Impossible d'afficher vos tâches", "Impossible d'afficher vos informations", "Impossible d'afficher vos pièces"]) assert.ok(err.includes(t), `erreur attendue : ${t}`);
    for (const t of ["Aucun dossier", "Aucun document", "Rien à faire", "ne vous a pas demandé", "Chargement de vos informations"]) assert.ok(!err.includes(t), `une erreur affichée comme « rien » : ${t}`);
    const vide = html({ espace: { ...ESPACE, dossiers: section([]), documents: section([]), taches: section([]), evenements: section([]) }, infos: { etat: "chargement" }, pieces: { etat: "pret", demandees: [], depots: [] }, lectureSeule: ls });
    for (const t of ["Aucun dossier n'est partagé", "Aucun document n'est partagé", "Rien à faire de votre côté", "Aucune nouvelle", "ne vous a pas demandé de pièce", "Chargement de vos informations…"]) assert.ok(vide.includes(t), `état attendu : ${t}`);
    assert.ok(!/Impossible d'afficher/.test(vide), "un état vide n'est pas une erreur");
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

console.log(`\n${n}/${total} contrôles conformes`);
