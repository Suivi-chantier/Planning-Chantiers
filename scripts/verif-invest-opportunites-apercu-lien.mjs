#!/usr/bin/env node
// Vérifie la tâche 2 du projet « Opportunités — réseaux sociaux » : l'image de
// diffusion PAYSAGE (1200 × 627) devient l'image d'aperçu des liens partagés
// (og:image de `/o/:jeton`), servie par la route publique existante
// `GET /api/opportunite-publique?jeton=…&image=apercu`.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
// La base et le stockage sont simulés en mémoire : la route serveur est exécutée
// pour de vrai, avec une fausse base qui ne renvoie QUE les colonnes demandées.
//   node scripts/verif-invest-opportunites-apercu-lien.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import {
  choisirSupportApercu, etatApercuLien, urlImageApercu, balisesOpenGraph, reponsePublique, estPng, jetonValide,
  VARIANTE_APERCU, FORMAT_APERCU, PARAM_IMAGE_APERCU,
} from "../src/Invest/opportunites/pagePublique.mjs";
import { cheminSupport } from "../src/Invest/opportunites/supports/fichiersSupports.mjs";
import { formatImage } from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import { VARIANTES_IMAGE } from "../src/Invest/opportunites/registre.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import { creerLimiteur } from "../api/_lib/limiteDebit.js";

const require = createRequire(import.meta.url);
const { creerHandler } = require("../api/opportunite-publique.js");
const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ─── Données fictives ────────────────────────────────────────────────────────
const OPP_ID = "11111111-1111-4111-8111-111111111111";
const AUTRE_OPP_ID = "22222222-2222-4222-8222-222222222222";
const V_COURANTE = "33333333-3333-4333-8333-333333333333";
const V_ANCIENNE = "44444444-4444-4444-8444-444444444444";
const S_PAYSAGE = "aaaaaaaa-0000-4000-8000-000000000001";
const S_PAYSAGE_ANCIEN = "aaaaaaaa-0000-4000-8000-000000000002";
const S_AUTRE = "aaaaaaaa-0000-4000-8000-000000000003";
const P1 = `${OPP_ID}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.jpg`;
const JETON = "Abcdefgh-ijklmnop_qrstuvwx123456";
const HOTE = "app.exemple.test";
const SIGNATURE_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG = Uint8Array.from([...SIGNATURE_PNG, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
const PIEGE = "NOTE-INTERNE-PIEGE";
const maintenant = () => new Date("2026-12-09T12:00:00Z");

const colonne = {
  titre: "Immeuble de rapport", accroche: "Deux T2 près de la gare", ville: "Exempleville", secteur: "Centre",
  indicateurs: [{ libelle: "Rendement brut", texte: "7,2 %", nature: "estimé" }],
  photos: [{ chemin: P1, principale: true }], mentions: [MENTION_PREVISIONNELLE], coordonnees: { nom: "Équipe", telephone: "", email: "contact@exemple.test" },
  validite: { jusquau: "2026-12-31" }, alertes: [],
};
const support = (patch = {}) => {
  const id = patch.id || S_PAYSAGE;
  return { id, opportunite_id: OPP_ID, version_id: V_COURANTE, type: "image", variante: "A-paysage", diffusable: true, chemin: cheminSupport(OPP_ID, id, "image"), genere_le: "2026-12-09T09:00:00Z", genere_par: "u-1", ...patch };
};
const etatInitial = () => ({
  opps: [{ id: OPP_ID, page_jeton: JETON, page_active: true, statut: "en_commercialisation", a_actualiser: false, ecarts: [], version_courante_id: V_COURANTE, notes_internes: PIEGE }],
  versions: [{ id: V_COURANTE, opportunite_id: OPP_ID, donnees_publiques: JSON.parse(JSON.stringify(colonne)), validee_le: "2026-12-01T10:00:00Z", valide_jusquau: "2026-12-31", donnees: { note: PIEGE } }],
  supports: [support()],
  fichiers: { [cheminSupport(OPP_ID, S_PAYSAGE, "image")]: PNG },
});

function fausseBase(etat, { erreurSupports = false, erreurStockage = false } = {}) {
  const journal = { selects: [], signatures: [], telechargements: [], filtresSupports: [] };
  const table = (nom) => {
    const filtres = []; let cols = ""; let lim = Infinity; let tri = null;
    const lignes = () => (nom === "invest_opportunites" ? etat.opps : nom === "invest_opportunite_versions" ? etat.versions : nom === "invest_opportunite_supports" ? etat.supports : []);
    const projeter = (l) => Object.fromEntries(cols.split(",").map((c) => c.trim()).map((c) => [c, l[c]]));
    const q = {
      select(c) { cols = c; journal.selects.push({ table: nom, cols: c }); return q; },
      eq(k, v) { filtres.push([k, v]); return q; },
      order(k, o) { tri = [k, o?.ascending !== false]; return q; },
      limit(n) { lim = n; return q; },
      async maybeSingle() {
        const l = lignes().filter((r) => filtres.every(([k, v]) => r[k] === v))[0];
        return { data: l ? projeter(l) : null, error: null };
      },
      then(ok, ko) {
        // liste (registre des supports)
        if (nom === "invest_opportunite_supports") journal.filtresSupports.push([...filtres]);
        if (erreurSupports) return Promise.resolve({ data: null, error: { message: `boom ${PIEGE}` } }).then(ok, ko);
        let ls = lignes().filter((r) => filtres.every(([k, v]) => r[k] === v));
        if (tri) ls = [...ls].sort((a, b) => (tri[1] ? 1 : -1) * String(a[tri[0]]).localeCompare(String(b[tri[0]])));
        return Promise.resolve({ data: ls.slice(0, lim).map(projeter), error: null }).then(ok, ko);
      },
    };
    return q;
  };
  return {
    journal,
    from: table,
    storage: {
      from: (bucket) => ({
        createSignedUrls: async (chemins, duree) => { journal.signatures.push({ bucket, chemins }); return { data: chemins.map((path) => ({ path, signedUrl: `https://signe.example/${path}?exp=${duree}` })), error: null }; },
        download: async (chemin) => {
          journal.telechargements.push({ bucket, chemin });
          if (erreurStockage) return { data: null, error: { message: `stockage ${PIEGE}` } };
          const o = etat.fichiers[chemin];
          return o ? { data: new Blob([o]), error: null } : { data: null, error: { message: "Object not found" } };
        },
      }),
    },
  };
}
function fausseReponse() {
  const r = { statut: 0, entetes: {}, corps: "", octets: null };
  return {
    r, setHeader(k, v) { r.entetes[k.toLowerCase()] = String(v); }, status(s) { r.statut = s; return this; },
    send(c) { if (Buffer.isBuffer(c)) r.octets = c; else r.corps = String(c); return this; }, end() { return this; },
  };
}
const APP = "<!DOCTYPE html><html><head><title>Profero</title></head><body><div id=\"root\"></div></body></html>";
async function appeler(etat, { query = {}, jeton = JETON, methode = "GET", options = {} } = {}) {
  const base = fausseBase(etat, options);
  const h = creerHandler({ configure: true, admin: () => base, limiteur: creerLimiteur({ max: 1000 }), maintenant, chargerApp: async () => APP });
  const res = fausseReponse();
  await h({ method: methode, query: { jeton, ...query }, headers: { "x-real-ip": "203.0.113.7", host: HOTE, "x-forwarded-proto": "https" } }, res);
  return { ...res.r, base };
}
const IMAGE = { image: "apercu" };

// ─── 1. Module pur : choix du support ────────────────────────────────────────
test("1. variante et dimensions : une seule définition (format paysage de l'image de diffusion, variante du registre)", () => {
  assert.equal(VARIANTE_APERCU, "A-paysage");
  assert.equal(VARIANTE_APERCU, VARIANTES_IMAGE.paysage);
  assert.equal(FORMAT_APERCU, formatImage("paysage"));
  assert.deepEqual([FORMAT_APERCU.largeur, FORMAT_APERCU.hauteur], [1200, 627]);
  assert.equal(PARAM_IMAGE_APERCU, "apercu");
});
test("1b. choisirSupportApercu : le plus récent image / A-paysage / diffusable / version courante / chemin attendu", () => {
  const ctx = { opportuniteId: OPP_ID, versionCouranteId: V_COURANTE };
  const recent = support({ id: S_AUTRE, genere_le: "2026-12-09T11:00:00Z" });
  assert.equal(choisirSupportApercu([support(), recent], ctx).id, S_AUTRE, "le plus récent");
  assert.equal(choisirSupportApercu([support()], ctx).id, S_PAYSAGE);
  const refus = {
    non_diffusable: support({ diffusable: false }),
    diffusable_texte: support({ diffusable: "true" }),
    variante_portrait: support({ variante: "A" }),
    variante_carre: support({ variante: "A-carre" }),
    variante_story: support({ variante: "A-story" }),
    type_fiche: support({ type: "fiche" }),
    ancienne_version: support({ version_id: V_ANCIENNE }),
    autre_opportunite: support({ opportunite_id: AUTRE_OPP_ID }),
    sans_chemin: support({ chemin: null }),
    chemin_vide: support({ chemin: "" }),
    chemin_autre_opp: support({ chemin: cheminSupport(AUTRE_OPP_ID, S_PAYSAGE, "image") }),
    chemin_autre_support: support({ chemin: cheminSupport(OPP_ID, S_AUTRE, "image") }),
    chemin_photo: support({ chemin: P1 }),
    chemin_pdf: support({ chemin: cheminSupport(OPP_ID, S_PAYSAGE, "fiche") }),
    chemin_remontee: support({ chemin: `${OPP_ID}/supports/../../${AUTRE_OPP_ID}/x.png` }),
    id_invalide: support({ id: "pas-un-uuid", chemin: `${OPP_ID}/supports/pas-un-uuid.png` }),
  };
  for (const [nom, s] of Object.entries(refus)) assert.equal(choisirSupportApercu([s], ctx), null, nom);
  for (const v of [null, undefined, "x", 12, {}, [null, 1, "x"]]) assert.equal(choisirSupportApercu(v, ctx), null);
  assert.equal(choisirSupportApercu([support()], { opportuniteId: OPP_ID }), null, "sans version courante");
  assert.equal(choisirSupportApercu([support()], {}), null);
});
test("1c. etatApercuLien : les deux textes de l'écran, même choix que le serveur", () => {
  const ctx = { opportuniteId: OPP_ID, versionCouranteId: V_COURANTE };
  assert.deepEqual(etatApercuLien([support()], ctx), { paysage: true, texte: "Aperçu du lien : image paysage" });
  const sans = etatApercuLien([support({ variante: "A-carre" }), support({ version_id: V_ANCIENNE })], ctx);
  assert.equal(sans.paysage, false);
  assert.equal(sans.texte, "Aperçu du lien : photo principale — générez l'image Paysage pour un aperçu aux couleurs Profero");
});
test("1d. urlImageApercu : https seulement, jeton valide, aucun identifiant ni chemin dans l'adresse", () => {
  const u = urlImageApercu(`https://${HOTE}`, JETON, support());
  assert.match(u, new RegExp(`^https://${HOTE.replaceAll(".", "\\.")}/api/opportunite-publique\\?jeton=${JETON}&image=apercu&v=[0-9a-z]+$`));
  assert.equal(u.includes(S_PAYSAGE) || u.includes(OPP_ID) || u.includes("supports/"), false);
  assert.notEqual(urlImageApercu(`https://${HOTE}`, JETON, support({ id: S_AUTRE })), u, "nouvelle image → nouvelle adresse (caches des réseaux)");
  assert.equal(urlImageApercu(`http://${HOTE}`, JETON, support()), "");
  assert.equal(urlImageApercu(`https://${HOTE}/x"><script>`, JETON, support()), "");
  assert.equal(urlImageApercu(`https://${HOTE}`, "court", support()), "");
  assert.ok(jetonValide(JETON));
});
test("1e. estPng : seule une signature PNG passe", () => {
  assert.equal(estPng(PNG), true);
  assert.equal(estPng(Buffer.from(PNG)), true);
  for (const v of [null, undefined, new Uint8Array(0), Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0]), Buffer.from("%PDF-1.7 xxxxxxxx"), Buffer.from("<svg onload=alert(1)>")]) assert.equal(estPng(v), false);
});

// ─── 2. Balises d'aperçu ─────────────────────────────────────────────────────
const rep = reponsePublique(colonne, { urlsParChemin: { [P1]: "https://signe.example/p1" }, opportuniteId: OPP_ID });
test("2. balises avec aperçu paysage : og:image = route, dimensions 1200 × 627, PNG, grande carte X ; la photo n'est plus l'image", () => {
  const url = urlImageApercu(`https://${HOTE}`, JETON, support());
  const b = balisesOpenGraph(rep, { urlPage: `https://${HOTE}/o/${JETON}`, urlApercu: url });
  const urlEchappee = url.replaceAll("&", "&amp;");
  assert.ok(b.includes(`<meta property="og:image" content="${urlEchappee}">`));
  assert.ok(b.includes('<meta property="og:image:width" content="1200">'));
  assert.ok(b.includes('<meta property="og:image:height" content="627">'));
  assert.ok(b.includes('<meta property="og:image:type" content="image/png">'));
  assert.ok(b.includes('<meta name="twitter:card" content="summary_large_image">'));
  assert.ok(b.includes(`<meta name="twitter:image" content="${urlEchappee}">`));
  assert.equal(b.includes("signe.example"), false, "la photo signée n'est plus utilisée");
});
test("2b. sans aperçu (ou adresse non https) : sortie IDENTIQUE à l'ancien comportement (photo principale)", () => {
  const ancien = balisesOpenGraph(rep, { urlPage: `https://${HOTE}/o/${JETON}` });
  for (const urlApercu of ["", null, undefined, "http://x.test/a.png", "javascript:alert(1)"]) assert.equal(balisesOpenGraph(rep, { urlPage: `https://${HOTE}/o/${JETON}`, urlApercu }), ancien);
  assert.ok(ancien.includes('<meta property="og:image" content="https://signe.example/p1">'));
  assert.equal(ancien.includes("og:image:width"), false, "pas de dimensions inventées pour une photo");
  const sansPhoto = balisesOpenGraph({ ...rep, photos: [] }, {});
  assert.equal(sansPhoto.includes("og:image"), false);
  assert.ok(sansPhoto.includes('content="summary"'));
});

// ─── 3. Route image : cas nominal ────────────────────────────────────────────
test("3. ?image=apercu : 200, PNG du fichier figé lu dans le bucket privé avec le chemin du registre ; en-têtes noindex, nosniff, cache court", async () => {
  const r = await appeler(etatInitial(), { query: IMAGE });
  assert.equal(r.statut, 200);
  assert.equal(r.entetes["content-type"], "image/png");
  assert.deepEqual([...r.octets], [...PNG]);
  assert.equal(r.entetes["content-length"], String(PNG.length));
  assert.match(r.entetes["x-robots-tag"], /noindex/);
  assert.equal(r.entetes["x-content-type-options"], "nosniff");
  assert.equal(r.entetes["referrer-policy"], "no-referrer");
  const m = /max-age=(\d+)/.exec(r.entetes["cache-control"]);
  assert.ok(m && Number(m[1]) <= 60, r.entetes["cache-control"]);
  assert.deepEqual(r.base.journal.telechargements, [{ bucket: "invest-opportunites", chemin: cheminSupport(OPP_ID, S_PAYSAGE, "image") }]);
  assert.deepEqual(r.base.journal.signatures, [], "aucune photo signée pour servir l'image");
});
test("3b. registre lu avec des colonnes nommées et filtré sur l'opportunité, la version courante, image, A-paysage, diffusable", async () => {
  const r = await appeler(etatInitial(), { query: IMAGE });
  const s = r.base.journal.selects.filter((x) => x.table === "invest_opportunite_supports");
  assert.equal(s.length, 1);
  assert.equal(s[0].cols.includes("*"), false);
  assert.deepEqual(r.base.journal.filtresSupports[0], [["opportunite_id", OPP_ID], ["version_id", V_COURANTE], ["type", "image"], ["variante", "A-paysage"], ["diffusable", true]]);
  assert.deepEqual([...new Set(r.base.journal.selects.map((x) => x.table))].sort(), ["invest_opportunite_supports", "invest_opportunite_versions", "invest_opportunites"]);
});
test("3c. le plus récent des supports paysage de la version courante est servi", async () => {
  const etat = etatInitial();
  const PNG2 = Uint8Array.from([...SIGNATURE_PNG, 42, 42]);
  etat.supports.push(support({ id: S_AUTRE, genere_le: "2026-12-09T11:00:00Z" }));
  etat.fichiers[cheminSupport(OPP_ID, S_AUTRE, "image")] = PNG2;
  const r = await appeler(etat, { query: IMAGE });
  assert.deepEqual([...r.octets], [...PNG2]);
});
test("3d. HEAD : 200 et en-têtes, sans corps", async () => {
  const r = await appeler(etatInitial(), { query: IMAGE, methode: "HEAD" });
  assert.equal(r.statut, 200);
  assert.equal(r.entetes["content-type"], "image/png");
  assert.equal(r.octets, null);
});

// ─── 4. Tout refus = le même 404 que le JSON ─────────────────────────────────
test("4. 404 IDENTIQUE à un jeton inconnu (statut, en-têtes, corps) pour chaque refus ; aucun fichier lu", async () => {
  const ref = await appeler(etatInitial(), { jeton: "Z".repeat(32) }); // 404 du JSON, référence
  assert.equal(ref.statut, 404);
  const attendu = JSON.stringify({ statut: ref.statut, entetes: ref.entetes, corps: ref.corps });
  const variantes = {
    inconnu: { jeton: "Z".repeat(32) },
    malforme: { jeton: "../../etc/passwd" },
    absent: { jeton: null },
    desactivee: { modif: (e) => { e.opps[0].page_active = false; } },
    non_commercialisee: { modif: (e) => { e.opps[0].statut = "validee"; } },
    a_actualiser: { modif: (e) => { e.opps[0].a_actualiser = true; } },
    ecarts: { modif: (e) => { e.opps[0].ecarts = [{ champ: "travaux" }]; } },
    expiree: { modif: (e) => { e.versions[0].valide_jusquau = "2026-12-08"; } },
    non_validee: { modif: (e) => { e.versions[0].validee_le = null; } },
    sans_version: { modif: (e) => { e.opps[0].version_courante_id = null; } },
    colonne_vide: { modif: (e) => { e.versions[0].donnees_publiques = {}; } },
    alertes: { modif: (e) => { e.versions[0].donnees_publiques.alertes = [{ motif: "adresse" }]; } },
    aucun_support: { modif: (e) => { e.supports = []; } },
    support_non_diffusable: { modif: (e) => { e.supports = [support({ diffusable: false })]; } },
    variante_carre: { modif: (e) => { e.supports = [support({ variante: "A-carre" })]; } },
    variante_portrait: { modif: (e) => { e.supports = [support({ variante: "A" })]; } },
    ancienne_version: { modif: (e) => { e.supports = [support({ id: S_PAYSAGE_ANCIEN, version_id: V_ANCIENNE })]; e.fichiers[cheminSupport(OPP_ID, S_PAYSAGE_ANCIEN, "image")] = PNG; } },
    sans_chemin: { modif: (e) => { e.supports = [support({ chemin: null })]; } },
    chemin_autre_opp: { modif: (e) => { const c = cheminSupport(AUTRE_OPP_ID, S_PAYSAGE, "image"); e.supports = [support({ chemin: c })]; e.fichiers[c] = PNG; } },
  };
  for (const [nom, v] of Object.entries(variantes)) {
    const etat = etatInitial(); v.modif?.(etat);
    const r = await appeler(etat, { jeton: "jeton" in v ? v.jeton : JETON, query: IMAGE });
    assert.equal(JSON.stringify({ statut: r.statut, entetes: r.entetes, corps: r.corps }), attendu, `réponse de « ${nom} » différente du 404 de référence`);
    assert.equal(r.octets, null, nom);
    assert.deepEqual(r.base.journal.telechargements, [], `${nom} : aucun fichier lu`);
  }
});
test("4b. le fichier lu n'est pas un PNG (ou trop gros) : même 404, rien n'est servi", async () => {
  const etat = etatInitial();
  etat.fichiers[cheminSupport(OPP_ID, S_PAYSAGE, "image")] = new TextEncoder().encode("<svg onload=alert(1)></svg>");
  const ref = await appeler(etatInitial(), { jeton: "Z".repeat(32) });
  const r = await appeler(etat, { query: IMAGE });
  assert.equal(JSON.stringify({ s: r.statut, e: r.entetes, c: r.corps }), JSON.stringify({ s: ref.statut, e: ref.entetes, c: ref.corps }));
  assert.equal(r.octets, null);
});
test("4c. registre ou stockage indisponible : 503 sans cache ni fuite (jamais un faux PNG)", async () => {
  for (const options of [{ erreurSupports: true }, { erreurStockage: true }]) {
    const r = await appeler(etatInitial(), { query: IMAGE, options });
    assert.equal(r.statut, 503, JSON.stringify(options));
    assert.equal(r.entetes["cache-control"], "no-store");
    assert.equal(r.corps.includes(PIEGE), false);
    assert.equal(r.octets, null);
  }
});

// ─── 5. Le chemin ne vient jamais de la requête ──────────────────────────────
test("5. paramètres chemin / path / bucket / support / version ajoutés à la requête : ignorés, seul le chemin du registre est lu", async () => {
  const etat = etatInitial();
  const piege = cheminSupport(AUTRE_OPP_ID, S_AUTRE, "image");
  etat.fichiers[piege] = Uint8Array.from([...SIGNATURE_PNG, 66]);
  const r = await appeler(etat, { query: { ...IMAGE, chemin: piege, path: piege, bucket: "invest-documents", support: S_AUTRE, support_id: S_AUTRE, version: V_ANCIENNE, variante: "A" } });
  assert.equal(r.statut, 200);
  assert.deepEqual([...r.octets], [...PNG]);
  assert.deepEqual(r.base.journal.telechargements, [{ bucket: "invest-opportunites", chemin: cheminSupport(OPP_ID, S_PAYSAGE, "image") }]);
  // même sans support au registre, un chemin passé en paramètre ne sert à rien
  const vide = etatInitial(); vide.supports = []; vide.fichiers[piege] = PNG;
  const r2 = await appeler(vide, { query: { ...IMAGE, chemin: piege } });
  assert.equal(r2.statut, 404);
  assert.deepEqual(r2.base.journal.telechargements, []);
});
test("5b. code source : la route ne lit de la requête que jeton / format / image / formulaire / actualites ; le téléchargement prend support.chemin", () => {
  const route = lire("api/opportunite-publique.js");
  const params = [...route.matchAll(/req\.query\.(\w+)/g)].map((m) => m[1]);
  // « actualites » : aiguillage vers la source publique des Actualités du site (tâche 17b portail-client-invest),
  // qui ne lit aucun autre paramètre (contrôlé par verif-actualites-publiques).
  assert.deepEqual([...new Set(params)].sort(), ["actualites", "format", "formulaire", "image", "jeton"]);
  const lib = lire("api/_lib/opportunitePublique.js");
  assert.match(lib, /\.download\(support\.chemin\)/);
  assert.equal((lib.match(/\.download\(/g) || []).length, 1);
  assert.equal(/req\b/.test(lib), false, "la bibliothèque ne voit jamais la requête");
});

// ─── 6. Aperçu de lien (HTML pour les robots) ───────────────────────────────
test("6. aperçu HTML avec image paysage : og:image = route d'image absolue, dimensions ; ni identifiant, ni chemin, ni photo signée", async () => {
  const r = await appeler(etatInitial(), { query: { format: "html" } });
  assert.equal(r.statut, 200);
  const url = urlImageApercu(`https://${HOTE}`, JETON, support()).replaceAll("&", "&amp;");
  assert.ok(r.corps.includes(`<meta property="og:image" content="${url}">`), r.corps);
  assert.ok(r.corps.includes('<meta property="og:image:width" content="1200">') && r.corps.includes('<meta property="og:image:height" content="627">'));
  assert.ok(r.corps.includes('<meta property="og:image:type" content="image/png">'));
  for (const interdit of [OPP_ID, S_PAYSAGE, V_COURANTE, "supports/", PIEGE, "signe.example"]) assert.equal(r.corps.includes(interdit), false, interdit);
  assert.deepEqual(r.base.journal.telechargements, [], "le HTML ne lit pas le fichier");
});
test("6b. aperçu HTML sans image paysage (aucune, autre variante, ancienne version, non diffusable) : photo principale, comme avant", async () => {
  for (const supports of [[], [support({ variante: "A-carre" })], [support({ version_id: V_ANCIENNE })], [support({ diffusable: false })]]) {
    const etat = etatInitial(); etat.supports = supports;
    const r = await appeler(etat, { query: { format: "html" } });
    assert.equal(r.statut, 200);
    assert.ok(r.corps.includes(`<meta property="og:image" content="https://signe.example/${P1}`));
    assert.equal(r.corps.includes("image=apercu"), false);
    assert.equal(r.corps.includes("og:image:width"), false);
  }
});
test("6c. registre illisible pendant l'aperçu HTML : repli sur la photo principale (200), jamais une erreur pour le robot", async () => {
  const r = await appeler(etatInitial(), { query: { format: "html" }, options: { erreurSupports: true } });
  assert.equal(r.statut, 200);
  assert.ok(r.corps.includes(`<meta property="og:image" content="https://signe.example/${P1}`));
  assert.equal(r.corps.includes(PIEGE), false);
});
test("6d. page désactivée : l'aperçu HTML reste le 404 habituel, sans balise et sans lecture du registre", async () => {
  const etat = etatInitial(); etat.opps[0].page_active = false;
  const r = await appeler(etat, { query: { format: "html" } });
  assert.equal(r.statut, 404);
  assert.equal(r.corps.includes("og:"), false);
  assert.equal(r.base.journal.selects.some((s) => s.table === "invest_opportunite_supports"), false);
});
test("6e. la lecture JSON de la page publique ne change pas : aucune lecture du registre, aucune donnée d'aperçu dans la réponse", async () => {
  const r = await appeler(etatInitial());
  assert.equal(r.statut, 200);
  assert.deepEqual([...new Set(r.base.journal.selects.map((s) => s.table))].sort(), ["invest_opportunite_versions", "invest_opportunites"]);
  assert.equal(/apercu|supports\//.test(r.corps), false);
});

// ─── 7. Garde-fous du dépôt ──────────────────────────────────────────────────
test("7. aucune nouvelle fonction Vercel (≤ 12), vercel.json : règle des robots inchangée ; aucune migration ajoutée", () => {
  const fonctions = readdirSync(new URL("../api", import.meta.url)).filter((f) => f.endsWith(".js"));
  assert.ok(fonctions.length <= 12, `${fonctions.length} fonctions`);
  const v = JSON.parse(lire("vercel.json"));
  const bots = v.rewrites.find((r) => r.source === "/o/:jeton");
  assert.equal(bots.destination, "/api/opportunite-publique?jeton=:jeton&format=html");
  const migrations = readdirSync(new URL("../supabase/migrations", import.meta.url));
  assert.deepEqual(migrations.filter((f) => /opportunite.*apercu|apercu_lien|og_image/i.test(f)), [], "aucune migration pour l'aperçu de lien");
});
test("7b. écran « Page publique » : ligne « Aperçu du lien » calculée par etatApercuLien, état inconnu visible si le registre est illisible", () => {
  const src = lire("src/Invest/opportunites/PagePubliqueOpportunite.jsx");
  assert.ok(src.includes("etatApercuLien(") && src.includes("chargerSupportsImages("));
  assert.ok(src.includes("data-apercu-lien"));
  assert.match(src, /Aperçu du lien : état inconnu/);
  const reg = lire("src/Invest/opportunites/registreSupabase.js");
  const f = reg.slice(reg.indexOf("export async function chargerSupportsImages"));
  assert.equal(/select\(\s*["'`]\*/.test(f.slice(0, f.indexOf("}\n"))), false, "colonnes nommées");
});
test("7c. journalMaj.js : entrée du 2026-12-09 sur l'aperçu des liens", () => {
  const j = lire("src/Renovation/journalMaj.js");
  // D'autres mises à jour du même jour peuvent être fusionnées avant celle-ci :
  // on cherche l'entrée du 2026-12-09 sur l'aperçu des liens, où qu'elle soit.
  const debut = j.indexOf("export const JOURNAL_MAJ = [");
  const entrees = j.slice(debut).split(/\n  \{\n/).slice(1);
  const trouvee = entrees.find((e) => /date: "2026-12-09"/.test(e) && /titre: "[^"]*lien partagé[^"]*"/.test(e));
  assert.ok(trouvee, "aucune entrée du 2026-12-09 sur le lien partagé");
  assert.match(trouvee, /aperçu/i);
});

let echecs = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok  ${nom}`); } catch (e) { echecs++; console.log(`  ECHEC ${nom}\n      ${String(e.message).split("\n")[0]}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles conformes`);
process.exit(echecs ? 1 : 0);
