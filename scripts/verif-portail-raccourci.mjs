// Vérification du raccourci « Ajouter à l'écran d'accueil » de l'espace client
// (lancement du portail, tâche 4d, I4).
//
//   node scripts/verif-portail-raccourci.mjs        (après npm run build)
//
// Constat de l'audit : ajouté à l'écran d'accueil depuis /espace-client, le raccourci
// s'appelait « Profero Planning » et ouvrait la connexion du bureau. On vérifie :
//   - le manifeste de l'espace client (ouverture et périmètre /espace-client, nom,
//     couleurs de la charte, icônes présentes aux bonnes dimensions) ;
//   - la page d'entrée de l'espace client (balises lues par l'iPhone au moment de l'ajout) ;
//   - que vercel.json sert cette page pour /espace-client, avant la règle générale ;
//   - que le service worker du bureau ne s'interpose jamais sur /espace-client ;
//   - que le manifeste, l'icône et la page du bureau n'ont PAS changé ;
//   - si la construction a eu lieu (dist/), les fichiers réellement produits.
// Contrôle sans réseau ni base : fichiers du dépôt et du dossier de construction.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import {
  MANIFESTE_ESPACE_CLIENT, ICONES_ESPACE_CLIENT, NOM_COURT_ESPACE_CLIENT,
  PAGE_ENTREE_ESPACE_CLIENT, FICHIER_MANIFESTE_ESPACE_CLIENT, pageEntreeEspaceClient,
} from "../src/Portail/raccourciEspaceClient.mjs";
import { CHARTE_FICHE } from "../src/Invest/charteFiche.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (r) => readFileSync(join(racine, r), "utf8");
const cas = [];
const test = (n, f) => cas.push([n, f]);

/** Dimensions d'un PNG (en-tête IHDR), ou null si ce n'est pas un PNG. */
function dimensionsPng(chemin) {
  const b = readFileSync(chemin);
  if (b.length < 24 || b.toString("ascii", 1, 4) !== "PNG") return null;
  return { l: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}
const fichierPublic = (src) => join(racine, "public", src.replace(/^\//, ""));
const attribut = (html, motif) => (html.match(motif) || [])[1];

// Manifeste du bureau tel qu'il est en ligne avant la tâche 4d (dist/manifest.webmanifest).
const MANIFESTE_BUREAU = {
  name: "Profero · Planning Chantiers", short_name: "Profero Planning",
  description: "Planning et suivi des chantiers Profero", start_url: "/", display: "standalone",
  background_color: "#080a0d", theme_color: "#080a0d", lang: "fr", scope: "/", orientation: "portrait",
  icons: [
    { src: "/pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};

test("1. manifeste de l'espace client : ouvre /espace-client, reste dans /espace-client, nom Profero Invest", () => {
  const m = MANIFESTE_ESPACE_CLIENT;
  assert.equal(m.start_url, "/espace-client");
  assert.equal(m.scope, "/espace-client");
  assert.equal(m.id, "/espace-client", "identité distincte de l'application du bureau");
  assert.equal(m.short_name, "Profero Invest");
  assert.ok(m.short_name.length <= 14, "nom court lisible sous l'icône de l'iPhone");
  assert.match(m.name, /Profero Invest/);
  assert.match(m.name, /Espace client/);
  assert.equal(m.display, "standalone");
  assert.equal(m.theme_color, CHARTE_FICHE.marine900, "bleu nuit de la charte");
  assert.equal(m.background_color, CHARTE_FICHE.marine900);
  assert.ok(!/planning|chantier/i.test(JSON.stringify(m)), "aucune mention du bureau");
});

test("2. icônes de l'espace client présentes, PNG aux dimensions annoncées (192, 512, masquable, iPhone 180)", () => {
  for (const i of MANIFESTE_ESPACE_CLIENT.icons) {
    const p = fichierPublic(i.src);
    assert.ok(existsSync(p), `icône absente : ${i.src}`);
    const d = dimensionsPng(p);
    const [l, h] = i.sizes.split("x").map(Number);
    assert.deepEqual(d, { l, h }, `${i.src} annoncée ${i.sizes}`);
  }
  assert.ok(MANIFESTE_ESPACE_CLIENT.icons.some((i) => i.sizes === "192x192" && i.purpose === "any"));
  assert.ok(MANIFESTE_ESPACE_CLIENT.icons.some((i) => i.sizes === "512x512" && i.purpose === "any"));
  assert.ok(MANIFESTE_ESPACE_CLIENT.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));
  assert.deepEqual(dimensionsPng(fichierPublic(ICONES_ESPACE_CLIENT.appleTouch)), { l: 180, h: 180 });
  assert.deepEqual(dimensionsPng(fichierPublic(ICONES_ESPACE_CLIENT.favicon)), { l: 32, h: 32 });
  // Les icônes ne sont pas celles du bureau (fichiers différents).
  assert.notDeepEqual(readFileSync(fichierPublic(ICONES_ESPACE_CLIENT.appleTouch)), readFileSync(fichierPublic("/apple-touch-icon.png")));
  assert.notDeepEqual(readFileSync(fichierPublic(ICONES_ESPACE_CLIENT.i512)), readFileSync(fichierPublic("/pwa-512.png")));
});

// Page du bureau construite = index.html + balise manifeste ajoutée par la construction.
const indexSource = lire("index.html");
const bureauConstruit = indexSource.replace("</head>", '  <link rel="manifest" href="/manifest.webmanifest">\n</head>');

test("3. page d'entrée de l'espace client : balises lues par l'iPhone et Android justes dès le chargement", () => {
  const h = pageEntreeEspaceClient(bureauConstruit);
  assert.equal(attribut(h, /<link rel="manifest" href="([^"]+)"/), `/${FICHIER_MANIFESTE_ESPACE_CLIENT}`);
  assert.equal(attribut(h, /name="apple-mobile-web-app-title" content="([^"]+)"/), NOM_COURT_ESPACE_CLIENT);
  assert.equal(attribut(h, /<link rel="apple-touch-icon"[^>]*href="([^"]+)"/), ICONES_ESPACE_CLIENT.appleTouch);
  assert.equal(attribut(h, /name="theme-color" content="([^"]+)"/), CHARTE_FICHE.marine900);
  assert.equal(attribut(h, /name="apple-mobile-web-app-status-bar-style" content="([^"]+)"/), "black", "le logo n'est pas caché sous l'heure");
  assert.equal(attribut(h, /<title>([^<]+)<\/title>/), "Profero Invest · Espace client");
  assert.ok(!/Profero Planning|manifest\.webmanifest"|href="\/apple-touch-icon\.png"|icon\.svg/.test(h), "plus aucune balise du bureau");
  // Le reste de la page est celui du bureau : même filet anti-écran-blanc, même code.
  assert.ok(h.includes("pwa_recovery_at") && h.includes('src="/src/main.jsx"'));
  assert.equal(h.match(/<script/g).length, bureauConstruit.match(/<script/g).length);
});

test("4. une balise du bureau introuvable ou en double fait échouer la construction (jamais les balises du bureau en silence)", () => {
  assert.throws(() => pageEntreeEspaceClient(indexSource), /manifeste.*0 fois/, "sans balise manifeste");
  assert.throws(() => pageEntreeEspaceClient(bureauConstruit.replace(/<meta name="apple-mobile-web-app-title"[^>]*>/, "")), /apple-mobile-web-app-title/);
  assert.throws(() => pageEntreeEspaceClient(bureauConstruit.replace("</head>", '<link rel="manifest" href="/x"></head>')), /2 fois/);
  assert.throws(() => pageEntreeEspaceClient(""), /illisible/);
});

test("5. page et manifeste du bureau inchangés (index.html, vite.config.js)", () => {
  assert.match(indexSource, /<meta name="apple-mobile-web-app-title" content="Profero Planning" \/>/);
  assert.match(indexSource, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png" \/>/);
  assert.match(indexSource, /<meta name="theme-color" content="#080a0d" \/>/);
  assert.match(indexSource, /<title>Profero · Planning<\/title>/);
  const vite = lire("vite.config.js");
  for (const l of [
    "name: 'Profero · Planning Chantiers'", "short_name: 'Profero Planning'", "start_url: '/'", "scope: '/'",
    "{ src: '/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }",
    "{ src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }",
    "{ src: '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }",
  ]) assert.ok(vite.includes(l), `manifeste du bureau : ${l}`);
  assert.deepEqual(dimensionsPng(fichierPublic("/apple-touch-icon.png")), { l: 180, h: 180 });
});

test("6. le service worker du bureau ne s'interpose jamais sur /espace-client", () => {
  const vite = lire("vite.config.js");
  assert.match(vite, /navigateFallbackDenylist: \[\/\^\\\/espace-client\//, "navigation /espace-client jamais servie par le bureau");
  assert.match(vite, /globIgnores: \[[^\]]*'espace-client\.html'/, "page de l'espace client jamais mise en mémoire par le service worker");
  assert.match(vite, /pageEspaceClient\(\)/, "page d'entrée produite à la construction");
  const main = lire("src/main.jsx");
  assert.match(main, /if \(!estPortailClient && [^)]*\) initPWA\(\)/, "aucun service worker enregistré depuis l'espace client");
});

test("7. vercel.json sert la page de l'espace client pour /espace-client, avant la règle générale", () => {
  const v = JSON.parse(lire("vercel.json"));
  const r = v.rewrites;
  const iClient = r.findIndex((x) => x.source === "/espace-client" && x.destination === `/${PAGE_ENTREE_ESPACE_CLIENT}`);
  const iSous = r.findIndex((x) => x.source === "/espace-client/:chemin*" && x.destination === `/${PAGE_ENTREE_ESPACE_CLIENT}`);
  const iGeneral = r.findIndex((x) => x.destination === "/index.html");
  assert.ok(iClient >= 0 && iSous >= 0, "réécritures de /espace-client présentes");
  assert.ok(iClient < iGeneral && iSous < iGeneral, "avant la règle générale (sinon la page du bureau gagne)");
  assert.ok(v.headers.some((h) => h.source === `/${FICHIER_MANIFESTE_ESPACE_CLIENT}` && /must-revalidate/.test(h.headers[0].value)), "manifeste jamais gardé en cache");
  assert.ok(v.headers.some((h) => h.source === "/espace-client(.*)" && /must-revalidate/.test(h.headers[0].value)), "page jamais gardée en cache");
});

const dist = join(racine, "dist");
test("8. fichiers réellement produits par la construction (dist/)", () => {
  if (!existsSync(join(dist, "index.html"))) {
    // Sur GitHub, ce contrôle tourne juste après la construction : dist/ doit exister.
    assert.ok(!process.env.CI, "dist/ absent : la construction n'a pas eu lieu avant ce contrôle");
    console.log("    (dist/ absent : construction non lancée en local, partie sautée)");
    return;
  }
  const m = JSON.parse(readFileSync(join(dist, FICHIER_MANIFESTE_ESPACE_CLIENT), "utf8"));
  assert.deepEqual(m, JSON.parse(JSON.stringify(MANIFESTE_ESPACE_CLIENT)));
  const b = JSON.parse(readFileSync(join(dist, "manifest.webmanifest"), "utf8"));
  assert.deepEqual(b, MANIFESTE_BUREAU, "manifeste du bureau inchangé");
  const pageClient = readFileSync(join(dist, PAGE_ENTREE_ESPACE_CLIENT), "utf8");
  const pageBureau = readFileSync(join(dist, "index.html"), "utf8");
  assert.equal(pageClient, pageEntreeEspaceClient(pageBureau), "page de l'espace client = page du bureau, balises du raccourci changées");
  assert.match(pageBureau, /<link rel="manifest" href="\/manifest\.webmanifest">/);
  assert.match(pageBureau, /content="Profero Planning"/);
  for (const i of [...m.icons.map((x) => x.src), ICONES_ESPACE_CLIENT.appleTouch]) {
    assert.ok(existsSync(join(dist, i.replace(/^\//, ""))), `icône construite : ${i}`);
  }
  const sw = readFileSync(join(dist, "sw.js"), "utf8");
  assert.ok(!sw.includes(PAGE_ENTREE_ESPACE_CLIENT), "page de l'espace client absente du service worker");
});

test("9. journal des mises à jour : entrée en langage métier", async () => {
  const { JOURNAL_MAJ } = await import("../src/Renovation/journalMaj.js");
  const e = JOURNAL_MAJ.find((x) => /écran d'accueil/i.test(x.titre) && /espace client/i.test(x.titre));
  assert.ok(e, "entrée présente");
  assert.equal(e.date, "2026-12-15");
});

let echecs = 0;
for (const [n, f] of cas) {
  try { await f(); console.log(`  ✓ ${n}`); } catch (e) { echecs++; console.log(`  ✗ ${n}\n      ${e.message.split("\n").slice(0, 8).join("\n      ")}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} vérifications réussies`);
process.exit(echecs ? 1 : 0);
