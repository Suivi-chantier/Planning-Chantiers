#!/usr/bin/env node
// Vérifie la tâche 3b du projet « Opportunités — réseaux sociaux » : ajouter des
// photos à une opportunité depuis l'ordinateur / le téléphone ou depuis Google
// Drive (demande de Matthieu du 09/12/2026).
//  - seules les images JPEG, PNG et WebP passent : type déclaré ET signature ;
//    un faux type MIME avec une mauvaise signature est refusé ; HEIC refusé
//    avec un message clair ; 20 Mo au plus ;
//  - le fichier est déposé dans `invest-documents/biens/{id}/photos/…`, chemin
//    sûr (pas de « .. », pas de « / » dans le nom), puis copié dans
//    l'opportunité par le mécanisme existant ;
//  - aucune lecture ni écriture si la sélection est verrouillée ;
//  - la case « Aucune photo ne permet de retrouver l'adresse » se décoche
//    (empreinte des photos retenues changée) ;
//  - Google Drive : téléchargement `alt=media`, portée `drive.readonly` seule ;
//  - aucune migration, aucun bucket, aucune policy ajoutés.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-photos-import.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  verifierImage, detecterFormat, nomSurPhoto, cheminPhotoBien, candidateImportee, importPossible, horodatages,
  TAILLE_MAX_IMPORT, MESSAGE_HEIC, ACCEPT_INPUT, BUCKET_BIENS,
} from "../src/Invest/opportunites/importPhotos.mjs";
import { photosCandidates, MAX_PHOTOS } from "../src/Invest/opportunites/photosOpportunite.mjs";
import { empreintePhotosRetenues, majCaseManuelle } from "../src/Invest/opportunites/checklist.mjs";
import { importerPhotos, fichiersDepuisDrive } from "../src/Invest/opportunites/importPhotosSupabase.js";
import { GOOGLE_DRIVE_SCOPE, urlContenuDrive, MIME_IMAGES_DRIVE } from "../src/Invest/googleDrive.js";

let ok = 0;
const tests = [];
const test = (nom, f) => tests.push([nom, f]);
const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// ─── Données fictives ────────────────────────────────────────────────────────
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52];
const WEBP = [...Buffer.from("RIFF"), 0x24, 0, 0, 0, ...Buffer.from("WEBPVP8 ")];
const HEIC = [0, 0, 0, 0x18, ...Buffer.from("ftypheic"), 0, 0, 0, 0];
const PDF = [...Buffer.from("%PDF-1.7\n%âãÏÓ\n1 0")].slice(0, 16);
const GIF = [...Buffer.from("GIF89a"), 1, 0, 1, 0, 0, 0, 0, 0, 0, 0];
const MO = 1024 * 1024;
const BIEN_ID = "11111111-2222-4333-8444-555555555555";
const OPP_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const MAINTENANT = 1765270800000; // horodatage fictif fixe (13 chiffres)
const PHOTO_EXISTANTE = { chemin: `${OPP_ID}/00000000-0000-4000-8000-000000000001.jpg`, ordre: 1, principale: true, droits_verifies: true, origine: "propre", source: "fichier:photos/facade_1765000000000.jpg" };
const opp = (photos = [PHOTO_EXISTANTE]) => ({ id: OPP_ID, statut: "en_preparation", selection: { photos, presentation: { modele: "A" } } });
const blob = (octets, taille) => {
  const contenu = new Uint8Array(Math.max(octets.length, 16)); contenu.set(octets);
  const b = new Blob([contenu]);
  return taille === undefined ? b : Object.assign(b.slice(0), { _taille: taille });
};
const fichier = (nom, type, octets, taille) => ({ nom, type, taille: taille ?? 2048, blob: blob(octets) });

/** Faux client Supabase : enregistre chaque appel (stockage et tables). */
function fauxSupabase({ refuserUpload = false, refuserUpdate = false } = {}) {
  const appels = [];
  const requete = (table) => {
    const r = { table, ops: [] };
    const fin = () => (r.ops[0]?.[0] === "select" ? { data: [], error: null } : refuserUpdate && r.ops[0]?.[0] === "update" ? { error: { message: "refus fictif" } } : { error: null });
    const chaine = new Proxy({}, {
      get(_, op) {
        if (op === "then") return (res, rej) => Promise.resolve(fin()).then(res, rej);
        return (...args) => { r.ops.push([op, ...args]); if (r.ops.length === 1) appels.push({ type: "table", table, op, args }); return chaine; };
      },
    });
    return chaine;
  };
  return {
    appels,
    from: (table) => requete(table),
    storage: {
      from: (bucket) => ({
        upload: async (chemin, corps, options) => { appels.push({ type: "upload", bucket, chemin, options }); return refuserUpload ? { error: { message: "refus fictif" } } : { data: { path: chemin }, error: null }; },
        remove: async (chemins) => { appels.push({ type: "remove", bucket, chemins }); return { error: null }; },
        list: async () => { appels.push({ type: "list", bucket }); return { data: [], error: null }; },
        download: async (p) => { appels.push({ type: "download", bucket, p }); return { data: null, error: { message: "non prévu" } }; },
      }),
    },
  };
}
let n = 0;
const fauxCopier = async (_supabase, { opportuniteId, candidate }) => ({ chemin: `${opportuniteId}/00000000-0000-4000-9000-${String(++n).padStart(12, "0")}.jpg`, candidate });

// ─── Tests ───────────────────────────────────────────────────────────────────
test("1. JPEG, PNG et WebP passent quand le type déclaré concorde avec la signature", () => {
  assert.deepEqual(verifierImage({ nom: "a.jpg", type: "image/jpeg", taille: 1000, octets: JPEG }), { ok: true, format: "jpeg", extension: "jpg", mime: "image/jpeg" });
  assert.equal(verifierImage({ nom: "a.png", type: "image/png", taille: 1000, octets: PNG }).extension, "png");
  assert.equal(verifierImage({ nom: "a.webp", type: "image/webp", taille: 1000, octets: WEBP }).extension, "webp");
  assert.equal(detecterFormat(JPEG), "jpeg"); assert.equal(detecterFormat(PNG), "png"); assert.equal(detecterFormat(WEBP), "webp");
});

test("2. faux type MIME : un PDF déclaré image/jpeg est refusé ; un JPEG déclaré PNG aussi ; GIF, SVG, type vide refusés", () => {
  const pdf = verifierImage({ nom: "contrat.jpg", type: "image/jpeg", taille: 1000, octets: PDF });
  assert.equal(pdf.ok, false); assert.match(pdf.erreur, /pas une image JPEG, PNG ou WebP/);
  const croise = verifierImage({ nom: "x.png", type: "image/png", taille: 1000, octets: JPEG });
  assert.equal(croise.ok, false); assert.match(croise.erreur, /ne correspond pas au contenu/);
  assert.equal(verifierImage({ nom: "x.gif", type: "image/gif", taille: 1000, octets: GIF }).ok, false);
  assert.equal(verifierImage({ nom: "x.svg", type: "image/svg+xml", taille: 1000, octets: [...Buffer.from("<svg xmlns='http")] }).ok, false);
  assert.equal(verifierImage({ nom: "x.jpg", type: "", taille: 1000, octets: JPEG }).ok, false, "type déclaré absent : refusé");
  assert.equal(verifierImage({ nom: "x.jpg", type: "image/jpeg", taille: 1000, octets: [] }).ok, false, "signature absente : refusée");
});

test("3. HEIC / HEIF : refusé avec « format HEIC : exportez la photo en JPEG »", () => {
  for (const cas of [{ type: "image/heic", octets: HEIC }, { type: "image/jpeg", octets: HEIC }, { type: "image/heif", octets: [1, 2, 3, 4] }, { type: "", octets: [], nom: "IMG_0001.HEIC" }]) {
    const r = verifierImage({ nom: cas.nom || "IMG_0001.heic", type: cas.type, taille: 1000, octets: cas.octets });
    assert.equal(r.ok, false); assert.ok(r.erreur.includes(MESSAGE_HEIC), r.erreur);
  }
});

test("4. taille : 20 Mo acceptés, au-delà refusé avec un message clair ; fichier vide refusé", () => {
  assert.equal(TAILLE_MAX_IMPORT, 20 * MO);
  assert.equal(verifierImage({ nom: "a.jpg", type: "image/jpeg", taille: 20 * MO, octets: JPEG }).ok, true);
  const gros = verifierImage({ nom: "a.jpg", type: "image/jpeg", taille: 20 * MO + 1, octets: JPEG });
  assert.equal(gros.ok, false); assert.match(gros.erreur, /limite de 20 Mo/);
  assert.equal(verifierImage({ nom: "a.jpg", type: "image/jpeg", taille: 0, octets: JPEG }).ok, false);
});

test("5. nom sûr comme les documents du bien : {nom}_{horodatage}.{ext} ; extension tirée du contenu ; ni « / » ni « .. »", () => {
  assert.equal(nomSurPhoto("Façade rue.JPG", "jpeg", MAINTENANT), `Fa_ade_rue_${MAINTENANT}.jpg`);
  assert.equal(nomSurPhoto("plan.exe", "png", MAINTENANT), `plan_${MAINTENANT}.png`, "extension du format reconnu, jamais celle du nom");
  for (const piege of ["../../etc/passwd.jpg", "..\\..\\x.jpg", "a/b/../c.jpg", "..", ".jpg", "/", "biens/autre/photos/x.jpg"]) {
    const nom = nomSurPhoto(piege, "jpeg", MAINTENANT);
    assert.ok(nom && !nom.includes("/") && !nom.includes("\\") && !nom.includes(".."), `${piege} → ${nom}`);
    assert.ok(cheminPhotoBien(BIEN_ID, nom), `${piege} → chemin valide`);
  }
  assert.ok(nomSurPhoto("x".repeat(200) + ".jpg", "jpeg", MAINTENANT).length <= 40 + 1 + 13 + 4);
  assert.equal(nomSurPhoto("a.jpg", "gif", MAINTENANT), null, "format non accepté : pas de nom");
  assert.equal(nomSurPhoto("a.jpg", "jpeg", 12), null, "horodatage invalide : pas de nom");
  // La convention reprend celle de DocumentsSection (_shared.jsx).
  const shared = lire("src/Invest/_shared.jsx");
  assert.ok(shared.includes('.replace(/[^a-zA-Z0-9_\\-]/g, "_").slice(0, 40)') && shared.includes("`${base}_${Date.now()}.${ext}`"), "même convention que le dépôt des documents du bien");
});

test("6. destination : biens/{id}/photos/… dans invest-documents ; bien ou nom invalide → aucun chemin", () => {
  const nom = nomSurPhoto("sejour.jpg", "jpeg", MAINTENANT);
  assert.equal(BUCKET_BIENS, "invest-documents");
  assert.equal(cheminPhotoBien(BIEN_ID, nom), `biens/${BIEN_ID}/photos/sejour_${MAINTENANT}.jpg`);
  assert.equal(cheminPhotoBien("../autre", nom), null);
  assert.equal(cheminPhotoBien(`${BIEN_ID}/..`, nom), null);
  for (const mauvais of ["../x_1765270800000.jpg", "a/b_1765270800000.jpg", "..", "x.jpg", `x_${MAINTENANT}.pdf`, ""]) assert.equal(cheminPhotoBien(BIEN_ID, mauvais), null, mauvais);
  // Même clé que les photos du bien listées dans l'opportunité : la photo est reconnue comme « déjà sélectionnée ».
  const [c] = photosCandidates({ bien: { id: BIEN_ID }, fichiers: [`photos/${nom}`] });
  assert.equal(candidateImportee(nom).cle, c.cle); assert.equal(candidateImportee(nom).fichier, c.fichier);
  assert.equal(candidateImportee(nom).libelle, "sejour.jpg");
  assert.deepEqual(horodatages(MAINTENANT, 3), [MAINTENANT, MAINTENANT + 1, MAINTENANT + 2], "noms distincts pour plusieurs fichiers");
});

test("7. sélection verrouillée (version validée) : rien n'est lu ni écrit ; plafond de 20 photos", async () => {
  assert.equal(importPossible({ modifiable: false, photos: [] }).ok, false);
  assert.match(importPossible({ modifiable: false, photos: [] }).raison, /verrouillée/);
  const vingt = Array.from({ length: MAX_PHOTOS }, (_, i) => ({ chemin: `${OPP_ID}/p${i}.jpg`, ordre: i + 1 }));
  assert.equal(importPossible({ modifiable: true, photos: vingt }).ok, false);
  assert.equal(importPossible({ modifiable: true, photos: [] }).places, MAX_PHOTOS);
  for (const [modifiable, photos] of [[false, [PHOTO_EXISTANTE]], [undefined, [PHOTO_EXISTANTE]], [true, vingt]]) {
    const sb = fauxSupabase();
    const r = await importerPhotos(sb, { opp: opp(photos), bien: { id: BIEN_ID }, modifiable, fichiers: [fichier("a.jpg", "image/jpeg", JPEG)], maintenant: MAINTENANT, copier: fauxCopier });
    assert.equal(r.ajoutees, 0); assert.equal(sb.appels.length, 0, "aucun appel au stockage ni à la base");
  }
});

test("8. import : dépôt dans le dossier Photos du bien, copie par le mécanisme existant, sélection enregistrée ; fichiers refusés non déposés", async () => {
  const sb = fauxSupabase();
  const r = await importerPhotos(sb, {
    opp: opp(), bien: { id: BIEN_ID }, modifiable: true, auteurId: "u-fictif", maintenant: MAINTENANT, copier: fauxCopier,
    fichiers: [fichier("salon.jpg", "image/jpeg", JPEG), fichier("contrat.jpg", "image/jpeg", PDF), fichier("plan.png", "image/png", PNG), fichier("IMG.heic", "image/heic", HEIC), { nom: "gros.jpg", erreur: "gros.jpg : refusé en amont" }],
  });
  assert.equal(r.ajoutees, 2); assert.equal(r.deposees, 2); assert.equal(r.erreurs.length, 3, r.erreurs.join(" | "));
  const uploads = sb.appels.filter((a) => a.type === "upload");
  assert.deepEqual(uploads.map((u) => [u.bucket, u.chemin]), [
    ["invest-documents", `biens/${BIEN_ID}/photos/salon_${MAINTENANT}.jpg`],
    ["invest-documents", `biens/${BIEN_ID}/photos/plan_${MAINTENANT + 2}.png`],
  ]);
  assert.ok(uploads.every((u) => u.options.upsert === false), "jamais d'écrasement");
  assert.deepEqual(uploads.map((u) => u.options.contentType), ["image/jpeg", "image/png"]);
  assert.ok(!sb.appels.some((a) => a.type === "upload" && a.bucket !== "invest-documents"), "aucun dépôt ailleurs que dans le dossier du bien (la copie passe par copierPhoto)");
  const maj = sb.appels.find((a) => a.type === "table" && a.table === "invest_opportunites" && a.op === "update");
  assert.ok(maj, "sélection enregistrée par enregistrerPhotos");
  const photos = maj.args[0].selection.photos;
  assert.equal(photos.length, 3); assert.equal(photos[0].chemin, PHOTO_EXISTANTE.chemin, "photo existante conservée en tête");
  assert.deepEqual(photos.slice(1).map((p) => p.source), [`fichier:photos/salon_${MAINTENANT}.jpg`, `fichier:photos/plan_${MAINTENANT + 2}.png`]);
  assert.ok(photos.slice(1).every((p) => p.droits_verifies === false && p.origine === null), "droits et origine jamais inventés");
  assert.deepEqual(maj.args[0].selection.presentation, { modele: "A" }, "autres clés de la sélection conservées");
  assert.ok(sb.appels.some((a) => a.type === "table" && a.table === "invest_opportunite_evenements" && a.op === "insert"), "événement « photos » noté");
});

test("9. la case « Aucune photo ne permet de retrouver l'adresse » se décoche après l'ajout (empreinte changée)", async () => {
  const avant = opp().selection;
  const manuel = majCaseManuelle([], "photos_sans_adresse", true, "2026-12-09", avant);
  const sb = fauxSupabase();
  await importerPhotos(sb, { opp: opp(), bien: { id: BIEN_ID }, modifiable: true, maintenant: MAINTENANT, copier: fauxCopier, fichiers: [fichier("cour.webp", "image/webp", WEBP)] });
  const apres = sb.appels.find((a) => a.op === "update").args[0].selection;
  const saisie = manuel.find((m) => m.cle === "photos_sans_adresse");
  assert.equal(saisie.photos, empreintePhotosRetenues(avant));
  assert.notEqual(saisie.photos, empreintePhotosRetenues(apres), "empreinte différente : la checklist considère la case comme décochée");
});

test("10. échecs : dépôt refusé → rien copié ni enregistré ; enregistrement refusé → copies supprimées", async () => {
  const refus = fauxSupabase({ refuserUpload: true });
  const r1 = await importerPhotos(refus, { opp: opp(), bien: { id: BIEN_ID }, modifiable: true, maintenant: MAINTENANT, copier: fauxCopier, fichiers: [fichier("a.jpg", "image/jpeg", JPEG)] });
  assert.equal(r1.ajoutees, 0); assert.ok(!refus.appels.some((a) => a.type === "table"));
  const sb = fauxSupabase({ refuserUpdate: true });
  const r2 = await importerPhotos(sb, { opp: opp(), bien: { id: BIEN_ID }, modifiable: true, maintenant: MAINTENANT, copier: fauxCopier, fichiers: [fichier("a.jpg", "image/jpeg", JPEG)] });
  assert.equal(r2.ajoutees, 0); assert.match(r2.erreurs.join(" "), /non enregistrée/);
  assert.ok(sb.appels.some((a) => a.type === "remove" && a.bucket === "invest-opportunites"), "copie orpheline supprimée");
});

test("11. Google Drive : contenu téléchargé par alt=media avec le jeton, portée drive.readonly seule, sélecteur limité aux images", async () => {
  assert.equal(GOOGLE_DRIVE_SCOPE, "https://www.googleapis.com/auth/drive.readonly");
  assert.equal(urlContenuDrive("abc/../x"), "https://www.googleapis.com/drive/v3/files/abc%2F..%2Fx?alt=media&supportsAllDrives=true");
  assert.equal(MIME_IMAGES_DRIVE, "image/jpeg,image/png,image/webp");
  const drive = lire("src/Invest/googleDrive.js");
  assert.ok(/setMimeTypes\(MIME_IMAGES_DRIVE\)/.test(drive) && /MULTISELECT_ENABLED/.test(drive), "sélecteur : images seules, sélection multiple");
  const sources = ["src/Invest/googleDrive.js", "src/Invest/_shared.jsx", "src/Invest/opportunites/importPhotosSupabase.js", "src/Invest/opportunites/PhotosOpportunite.jsx"].map(lire).join("\n");
  const portees = [...sources.matchAll(/https:\/\/www\.googleapis\.com\/auth\/[\w.]+/g)].map((m) => m[0]);
  assert.deepEqual([...new Set(portees)], ["https://www.googleapis.com/auth/drive.readonly"], "aucune portée plus large");
  assert.ok(!/["']drive["']\s*\]|auth\/drive["'`]|drive\.file|drive\.appdata/.test(sources), "ni drive, ni drive.file");
  // Téléchargement simulé : le jeton part dans l'en-tête, jamais dans l'adresse.
  const vus = [];
  const fetchOrigine = globalThis.fetch;
  globalThis.fetch = async (url, init) => { vus.push({ url, auth: init?.headers?.Authorization }); return new Response(new Uint8Array(JPEG), { status: 200, headers: { "content-type": "image/jpeg" } }); };
  try {
    const liste = await fichiersDepuisDrive([{ id: "id-fictif", name: "jardin.jpg", mimeType: "image/jpeg", sizeBytes: 16 }, { id: "id-lourd", name: "lourd.jpg", mimeType: "image/jpeg", sizeBytes: 25 * MO }], "jeton-fictif");
    assert.equal(vus.length, 1, "un fichier trop lourd n'est pas téléchargé");
    assert.ok(vus[0].url.includes("alt=media") && !vus[0].url.includes("jeton-fictif")); assert.equal(vus[0].auth, "Bearer jeton-fictif");
    assert.equal(liste[0].type, "image/jpeg"); assert.match(liste[1].erreur, /20 Mo/);
    const sb = fauxSupabase();
    const r = await importerPhotos(sb, { opp: opp(), bien: { id: BIEN_ID }, modifiable: true, maintenant: MAINTENANT, copier: fauxCopier, fichiers: liste });
    assert.equal(r.ajoutees, 1); assert.equal(sb.appels.find((a) => a.type === "upload").chemin, `biens/${BIEN_ID}/photos/jardin_${MAINTENANT}.jpg`);
  } finally { globalThis.fetch = fetchOrigine; }
});

test("12. écran : deux boutons, accept=image/* et sélection multiple, désactivés si verrouillé ; explication si Drive non configuré", () => {
  const ecran = lire("src/Invest/opportunites/PhotosOpportunite.jsx");
  assert.equal(ACCEPT_INPUT, "image/*");
  assert.ok(ecran.includes("Ajouter depuis l'ordinateur") && ecran.includes("Ajouter depuis Google Drive"));
  assert.ok(/type="file" accept=\{ACCEPT_INPUT\} multiple/.test(ecran));
  assert.equal((ecran.match(/disabled=\{occupe \|\| !ajout\.ok\}/g) || []).length, 2, "les deux boutons suivent importPossible");
  assert.ok(ecran.includes("explicationDriveNonPret"), "Drive non configuré : explication affichée");
  const drive = lire("src/Invest/googleDrive.js");
  assert.ok(drive.includes("Configuration Google Drive incomplète : ajoutez VITE_GOOGLE_DRIVE_API_KEY et VITE_GOOGLE_DRIVE_CLIENT_ID."));
  // Les liens Drive du bien réutilisent les mêmes fonctions (aucune copie).
  const shared = lire("src/Invest/_shared.jsx");
  assert.ok(/from "\.\/googleDrive"/.test(shared) && !/function loadExternalScriptOnce/.test(shared) && !/initTokenClient/.test(shared));
});

test("13. aucune migration, aucun bucket, aucune policy ajoutés ; access.js non concerné ; journal des mises à jour", () => {
  const migrations = readdirSync(new URL("../supabase/migrations", import.meta.url));
  assert.deepEqual(migrations.filter((f) => /photos?_import|import_photos?|opportunite.*drive|drive.*photo/i.test(f)), []);
  const code = ["src/Invest/opportunites/importPhotos.mjs", "src/Invest/opportunites/importPhotosSupabase.js", "src/Invest/googleDrive.js"].map(lire).join("\n");
  assert.ok(!/create policy|createBucket|storage\.buckets|\.rpc\(/i.test(code));
  assert.ok(!/from\(["']invest-opportunites["']\)/.test(lire("src/Invest/opportunites/importPhotosSupabase.js")), "la copie dans l'opportunité passe par copierPhoto");
  const pur = lire("src/Invest/opportunites/importPhotos.mjs");
  assert.ok(!/supabase|Date\.now|new Date|fetch\(|Math\.random/.test(pur.replace(/\/\/[^\n]*/g, "")), "module pur");
  assert.ok(lire("src/Renovation/journalMaj.js").includes("Opportunités : ajouter des photos depuis l'ordinateur ou Google Drive"));
});

for (const [nom, f] of tests) { await f(); ok++; console.log(`  ok  ${nom}`); }
console.log(`\n${ok} contrôles verts (photos depuis l'ordinateur ou Google Drive, données fictives).`);
