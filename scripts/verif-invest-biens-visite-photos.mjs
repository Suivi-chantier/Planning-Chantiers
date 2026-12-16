// Vérifie les retouches du Stock de biens (15/12/2026) :
//  - photos de la visite terrain (module pur visiteTerrainPhotos.mjs) ;
//  - menu « Conseiller Profero » (module pur conseillersBien.mjs) ;
//  - formulaire « Modifier le bien » : bouton Archiver, plus de « Travaux
//    estimés » ni d'« Offre cible », et ces chiffres ne sont plus réécrits ;
//  - photos des éléments techniques (16/12/2026, projet visite → Plan et
//    Découpe, tâche 3) : tests 15 à 20.
//
// Tous les biens, chemins et personnes ci-dessous sont des exemples issus des
// tests, données fictives. Aucun réseau, aucune base.
//   node scripts/verif-invest-biens-visite-photos.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as P from "../src/Invest/visiteTerrainPhotos.mjs";
import * as C from "../src/Invest/conseillersBien.mjs";
import { BY_TYPE as TYPES_PLAN } from "../src/Division/regles/catalogue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
let n = 0;
const test = (nom, f) => { f(); n++; console.log("ok -", nom); };

// ─── Exemples issus des tests, données fictives ─────────────────────────────
const ID = "11111111-2222-3333-4444-555555555555";
const H = 1765800000000;

test("1. chemin d'une photo : dossier Photos du bien, point normalisé, refus si bien ou horodatage invalide", () => {
  assert.equal(P.cheminPhotoVisite(ID, "toiture", H), `biens/${ID}/photos/visite_toiture_${H}.jpg`);
  assert.equal(P.cheminPhotoVisite(ID, "../../x", H), `biens/${ID}/photos/visite_general_${H}.jpg`);
  assert.equal(P.cheminPhotoVisite(ID, "", H), `biens/${ID}/photos/visite_general_${H}.jpg`);
  assert.equal(P.cheminPhotoVisite("pas-un-uuid", "toiture", H), null);
  assert.equal(P.cheminPhotoVisite(ID, "toiture", 12), null);
  assert.equal(P.cheminPhotoVisite(ID, "toiture", NaN), null);
});

test("2. suppression : seulement un fichier du dossier photos de CE bien", () => {
  assert.equal(P.cheminDuBien(ID, `biens/${ID}/photos/visite_toiture_${H}.jpg`), true);
  assert.equal(P.cheminDuBien(ID, `biens/${ID}/plans/x.jpg`), false);
  assert.equal(P.cheminDuBien(ID, `biens/${ID}/photos/sous/x.jpg`), false);
  assert.equal(P.cheminDuBien(ID, `biens/99999999-2222-3333-4444-555555555555/photos/x.jpg`), false);
  assert.equal(P.cheminDuBien("x", "biens/x/photos/a.jpg"), false);
});

test("3. liste : entrées vides et doublons écartés, point inconnu → général, comptes par point", () => {
  const brut = [
    { chemin: "a.jpg", point: "toiture", ajoute_le: "2026-12-15T10:00:00Z", ajoute_par: "Conseiller A" },
    { chemin: "a.jpg", point: "humidite" },
    { chemin: "", point: "toiture" },
    null,
    { chemin: "b.jpg", point: "Toiture !" },
    { chemin: "c.jpg", point: "toiture" },
  ];
  const l = P.normaliserPhotosVisite(brut);
  assert.deepEqual(l.map((e) => [e.chemin, e.point]), [["a.jpg", "toiture"], ["b.jpg", "general"], ["c.jpg", "toiture"]]);
  assert.deepEqual(P.comptePhotosParPoint(brut), { toiture: 2, general: 1 });
  assert.deepEqual(P.photosDuPoint(brut, "toiture").map((e) => e.chemin), ["a.jpg", "c.jpg"]);
  assert.deepEqual(P.normaliserPhotosVisite(undefined), []);
});

test("4. ajout, retrait, places restantes", () => {
  let l = P.ajouterPhotos([], [{ chemin: "a.jpg", point: "toiture" }]);
  l = P.ajouterPhotos(l, [{ chemin: "b.jpg", point: "general" }, { chemin: "a.jpg", point: "toiture" }]);
  assert.equal(l.length, 2);
  assert.equal(P.placesRestantes(l), P.MAX_PHOTOS_VISITE - 2);
  l = P.retirerPhoto(l, "a.jpg");
  assert.deepEqual(l.map((e) => e.chemin), ["b.jpg"]);
  const plein = Array.from({ length: P.MAX_PHOTOS_VISITE + 3 }, (_, i) => ({ chemin: `p${i}.jpg` }));
  assert.equal(P.placesRestantes(plein), 0);
});

const UTIL = [
  { nom: "Conseiller Un", role: "commercial", actif: true },
  { nom: "Admin Deux", role: "admin", actif: true },
  { nom: "Ouvrier Trois", role: "ouvrier", actif: true },
  { nom: "Ancien Quatre", role: "commercial", actif: false },
  { nom: "Comptable Cinq", role: "comptable", actif: true },
];

test("5. conseillers : admin et commercial actifs, triés, première option vide", () => {
  const r = C.optionsConseillers(UTIL, "Conseiller Un");
  assert.deepEqual(r.options.map((o) => o.valeur), ["", "Admin Deux", "Conseiller Un"]);
  assert.equal(r.options[0].libelle, "Choisir un conseiller");
  assert.equal(r.ancienneSaisie, false);
  assert.equal(r.indisponible, false);
});

test("6. ancienne saisie libre : conservée et signalée, jamais remplacée en silence", () => {
  const r = C.optionsConseillers(UTIL, "TOM");
  assert.equal(r.ancienneSaisie, true);
  const derniere = r.options[r.options.length - 1];
  assert.equal(derniere.valeur, "TOM");
  assert.match(derniere.libelle, /ancienne saisie, à remplacer/);
  assert.equal(C.optionsConseillers(UTIL, "").ancienneSaisie, false);
});

test("7. liste indisponible : dit, et la valeur actuelle reste sélectionnable", () => {
  const r = C.optionsConseillers(null, "Conseiller Un");
  assert.equal(r.indisponible, true);
  assert.deepEqual(r.options.map((o) => o.valeur), ["", "Conseiller Un"]);
});

test("8. modules purs : aucun accès Supabase, aucune horloge ; façades .js", () => {
  for (const f of ["src/Invest/visiteTerrainPhotos.mjs", "src/Invest/conseillersBien.mjs"]) {
    assert.ok(!/supabase|Date\.now|new Date\(|fetch\(/.test(sansCommentaires(lire(f))), f);
  }
  assert.match(lire("src/Invest/visiteTerrainPhotos.js"), /export \* from "\.\/visiteTerrainPhotos\.mjs";/);
  assert.match(lire("src/Invest/conseillersBien.js"), /export \* from "\.\/conseillersBien\.mjs";/);
});

test("9. formulaire « Modifier le bien » : Archiver, menu conseiller, plus de travaux estimés ni d'offre cible", () => {
  const src = lire("src/Invest/Biens.jsx");
  const debut = src.indexOf("function FormulaireBien(");
  const fin = src.indexOf("\n// ─── FICHE VISITE BIEN", debut);
  assert.ok(debut > 0 && fin > debut, "FormulaireBien introuvable");
  // L'enregistrement du formulaire vit dans bienEnregistrement.js (projet
  // invest-mobile, lot 3) : les interdits ci-dessous le couvrent aussi.
  const corps = sansCommentaires(src.slice(debut, fin)) + sansCommentaires(lire("src/Invest/bienEnregistrement.js"));
  assert.doesNotMatch(corps, /Travaux estimés/);
  assert.doesNotMatch(corps, /Offre cible/);
  assert.doesNotMatch(corps, /prix_travaux\s*:/, "le formulaire ne réécrit plus les travaux");
  assert.doesNotMatch(corps, /montant_offre\s*:/, "le formulaire ne réécrit plus l'offre");
  assert.match(corps, /basculerArchiveBien\(bien\)/);
  assert.match(corps, /Archiver le bien/);
  assert.match(corps, /<SelectConseiller /);
  // Même écriture d'archivage pour la liste et le formulaire.
  assert.equal((src.match(/update\(\{ archive_le \}\)/g) || []).length, 1);
  assert.match(src, /const r = await basculerArchiveBien\(b\);/);
});

test("10. visite terrain : bouton Photo par point, envoi dans invest-documents, menu conseiller", () => {
  const src = lire("src/Invest/Biens.jsx");
  const debut = src.indexOf("function ModeVisiteTerrainOnglet(");
  const corps = src.slice(debut, src.indexOf("\nconst STATUTS_BIEN", debut));
  assert.match(corps, /type="file" accept="image\/\*" multiple/);
  assert.match(corps, /ouvrirAjoutPhoto\(key\)/);
  assert.match(corps, /cheminPhotoVisite\(bien\.id, point,/);
  assert.match(corps, /from\("invest-documents"\)\.upload\(chemin, jpeg/);
  assert.match(corps, /if \(cheminDuBien\(bien\?\.id, chemin\)\)/);
  assert.match(corps, /<SelectConseiller value=\{data\.conseiller\}/);
  assert.match(src, /photos: normaliserPhotosVisite\(raw\.photos\)/);
});

test("10b. fiche du bien : bouton Archiver dans l'en-tête, même écriture, état déclaré avant le chargement", () => {
  const src = lire("src/Invest/Biens.jsx");
  const debut = src.indexOf("function FicheBien(");
  const corps = src.slice(debut, src.indexOf("\nexport {", debut) > 0 ? src.indexOf("\nexport {", debut) : undefined);
  assert.match(corps, /const r = await basculerArchiveBien\(bien\);/);
  assert.match(corps, /onClick=\{archiverDepuisFiche\}/);
  const etat = corps.indexOf("const [archivageFiche, setArchivageFiche] = useState(false);");
  const retourAnticipe = corps.indexOf("if (!bien) return <div");
  assert.ok(etat > 0 && retourAnticipe > etat, "l'état doit être déclaré avant le retour « Chargement… » (règle des hooks)");
});

test("11. journal des MAJ et branchement dans la série de vérifications", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /Stock de biens : photos pendant la visite terrain/);
  assert.match(lire(".github/workflows/verifications.yml"), /run: node scripts\/verif-invest-biens-visite-photos\.mjs/);
});

test("12. rattrapage : une photo déposée mais absente de la liste est retrouvée (point lu dans le nom)", () => {
  const nom = `visite_toiture_${H}.jpg`;
  const e = P.entreeDepuisNomFichier(ID, nom);
  assert.deepEqual(e, { chemin:`biens/${ID}/photos/${nom}`, point:"toiture", ajoute_le:null, ajoute_par:"" });
  assert.equal(P.entreeDepuisNomFichier(ID, "facture.pdf"), null);
  assert.equal(P.entreeDepuisNomFichier(ID, "visite_toiture_12.jpg"), null);
  assert.equal(P.entreeDepuisNomFichier("pas-un-id", nom), null);
  const deja = [{ chemin:`biens/${ID}/photos/visite_general_${H + 5}.jpg`, point:"general" }];
  const orph = P.photosOrphelines(ID, deja, [`visite_general_${H + 5}.jpg`, `visite_humidite_${H + 9}.jpg`, nom, "plan.jpg"]);
  assert.deepEqual(orph.map(o => o.point), ["toiture", "humidite"], "photos connues écartées, ordre de prise conservé");
});

test("13. fusion à la sauvegarde : rien n'écrase une photo déjà enregistrée, une suppression reste une suppression", () => {
  const a = { chemin:"biens/x/photos/a.jpg" }, b = { chemin:"biens/x/photos/b.jpg" }, c = { chemin:"biens/x/photos/c.jpg" };
  assert.deepEqual(P.fusionnerPhotosVisite([], [a, b]).map(e => e.chemin), [a.chemin, b.chemin], "écran sans photo : les photos enregistrées restent");
  assert.deepEqual(P.fusionnerPhotosVisite([c], [a]).map(e => e.chemin), [c.chemin, a.chemin]);
  assert.deepEqual(P.fusionnerPhotosVisite([a], [a, b], [b.chemin]).map(e => e.chemin), [a.chemin], "supprimée depuis l'écran : pas réintroduite");
  assert.equal(P.fusionnerPhotosVisite(Array.from({ length:70 }, (_, i) => ({ chemin:`p${i}` })), []).length, P.MAX_PHOTOS_VISITE);
});

test("14. écran : envoi enregistré tout de suite, sauvegarde repartie de la base, rattrapage au chargement", () => {
  const src = lire("src/Invest/Biens.jsx");
  const i = src.indexOf("function ModeVisiteTerrainOnglet(");
  const corps = src.slice(i, src.indexOf("\nfunction ", i + 10));
  assert.match(corps, /const appliquerPhotos = async/);
  assert.match(corps, /await appliquerPhotos\(prev => \(\{ \.\.\.prev, photos:ajouterPhotos\(prev\.photos, entrees\)/, "envoi : liste écrite sans attendre");
  assert.match(corps, /await save\(\{ silent:true \}\)/);
  assert.match(corps, /select\("visite_data"\)\.eq\("id", bien\.id\)/, "sauvegarde : relit la fiche en base");
  assert.match(corps, /fusionnerPhotosVisite\(d\.photos, baseVisite\.mode_visite_terrain\?\.photos/);
  assert.match(corps, /\.\.\.baseVisite,/, "les autres données de visite partent de la base, pas de la fiche chargée à l'ouverture");
  assert.match(corps, /photosOrphelines\(bien\.id/, "rattrapage des photos déposées non listées");
  assert.match(corps, /photosSupprimeesRef\.current\.add\(chemin\)/);
  assert.match(lire("src/Renovation/journalMaj.js"), /photos de la visite terrain sont enregistrées/);
});

// ─── Photos des éléments techniques (tâche 3) — exemples issus des tests, données fictives ───
const TECH = P.POINTS_PHOTO_TECHNIQUES;
const srcBiens = lire("src/Invest/Biens.jsx");
const clesChecklist = (() => {
  const i = srcBiens.indexOf("const VISITE_TERRAIN_POINTS = [");
  const bloc = srcBiens.slice(i, srcBiens.indexOf("\n];", i));
  return [...bloc.matchAll(/\["([a-z_]+)",\s*"/g)].map((m) => m[1]);
})();

test("15. points techniques : clés uniques, préfixe tech_, valides pour les noms de fichiers, libellé et aide renseignés", () => {
  assert.ok(TECH.length >= 11, "au moins les 11 éléments demandés");
  const cles = TECH.map((p) => p.cle);
  assert.equal(new Set(cles).size, cles.length, "clés uniques");
  for (const p of TECH) {
    assert.match(p.cle, /^tech_[a-z0-9_]+$/, p.cle);
    assert.match(p.cle, /^[a-z][a-z0-9_]{0,40}$/, `${p.cle} : même règle que les noms de fichiers`);
    assert.equal(P.pointValide(p.cle), p.cle, `${p.cle} n'est pas ramené à « general »`);
    assert.ok(p.libelle && p.aide, p.cle);
    assert.equal(P.libellePointTechnique(p.cle), p.libelle);
  }
  assert.equal(P.libellePointTechnique("toiture"), null);
  for (const attendu of ["tech_entree", "tech_chutes_eu_ev", "tech_arrivee_eau", "tech_compteur_eau", "tech_compteur_electrique", "tech_tableau_electrique", "tech_compteur_gaz", "tech_ventilation", "tech_escalier", "tech_murs_porteurs", "tech_plancher", "tech_facades_fenetres"]) {
    assert.ok(cles.includes(attendu), attendu);
  }
});

test("16. aucune collision avec les points de la checklist (les points techniques ne sont pas des points à cocher)", () => {
  assert.ok(clesChecklist.length >= 19 && clesChecklist.includes("toiture"), "checklist lue dans Biens.jsx");
  for (const p of TECH) assert.ok(!clesChecklist.includes(p.cle), p.cle);
  assert.ok(!clesChecklist.some((k) => k.startsWith("tech_")), "aucune clé tech_ dans la checklist");
});

test("17. contrainte_plan : chaque code existe dans le catalogue de Profero Plan, sinon null", () => {
  for (const p of TECH) {
    assert.ok(p.contrainte_plan === null || typeof p.contrainte_plan === "string", p.cle);
    if (p.contrainte_plan !== null) assert.ok(TYPES_PLAN[p.contrainte_plan], `${p.cle} → ${p.contrainte_plan} absent de src/Division/regles/catalogue.mjs`);
  }
  const par = Object.fromEntries(TECH.map((p) => [p.cle, p.contrainte_plan]));
  assert.equal(par.tech_entree, "ENTRANCE");
  assert.equal(par.tech_chutes_eu_ev, "SOIL_STACK");
  assert.equal(par.tech_murs_porteurs, "WALL_STRUCTURE");
  assert.equal(par.tech_compteur_gaz, null, "pas de type gaz dans Profero Plan");
});

test("18. rattrapage et fusion avec les nouvelles clés : visite_tech_<clé>_<13 chiffres>.jpg", () => {
  for (const p of TECH) {
    const chemin = P.cheminPhotoVisite(ID, p.cle, H);
    assert.equal(chemin, `biens/${ID}/photos/visite_${p.cle}_${H}.jpg`);
    const e = P.entreeDepuisNomFichier(ID, `visite_${p.cle}_${H}.jpg`);
    assert.deepEqual(e, { chemin, point: p.cle, ajoute_le: null, ajoute_par: "" });
  }
  const anciennes = [
    { chemin: `biens/${ID}/photos/visite_toiture_${H}.jpg`, point: "toiture", ajoute_le: "2026-12-15T10:00:00Z", ajoute_par: "Conseiller A" },
    { chemin: `biens/${ID}/photos/visite_general_${H + 1}.jpg`, point: "general", ajoute_le: null, ajoute_par: "" },
  ];
  const orph = P.photosOrphelines(ID, anciennes, [`visite_toiture_${H}.jpg`, `visite_tech_tableau_electrique_${H + 7}.jpg`, `visite_tech_entree_${H + 3}.jpg`]);
  assert.deepEqual(orph.map((o) => o.point), ["tech_entree", "tech_tableau_electrique"]);
  const fusion = P.fusionnerPhotosVisite([{ chemin: `biens/${ID}/photos/visite_tech_escalier_${H + 9}.jpg`, point: "tech_escalier" }], [...anciennes, ...orph]);
  assert.deepEqual(fusion.map((e) => e.point), ["tech_escalier", "toiture", "general", "tech_entree", "tech_tableau_electrique"]);
  assert.deepEqual(fusion.slice(1, 3), anciennes, "anciennes photos inchangées (point, date, auteur)");
  assert.deepEqual(P.comptePhotosParPoint(fusion), { tech_escalier: 1, toiture: 1, general: 1, tech_entree: 1, tech_tableau_electrique: 1 });
});

test("19. avancement de la visite inchangé : calculé sur la seule checklist, sans les points techniques", () => {
  const i = srcBiens.indexOf("function ModeVisiteTerrainOnglet(");
  const corps = sansCommentaires(srcBiens.slice(i, srcBiens.indexOf("\nconst STATUTS_BIEN", i)));
  assert.match(corps, /const pointLabels = VISITE_TERRAIN_POINTS\.flatMap\(g => g\.items\);/);
  assert.match(corps, /const total = pointLabels\.length \+ 5 \+ VISITE_TERRAIN_DOCS\.length;/);
  assert.match(corps, /const pct = Math\.min\(100, Math\.round\(\(done \/ Math\.max\(total, 1\)\) \* 100\)\);/);
  assert.match(corps, /completion_pct: pct,/);
  const calcul = corps.slice(corps.indexOf("const pointLabels ="), corps.indexOf("const save = async"));
  assert.doesNotMatch(calcul, /POINTS_PHOTO_TECHNIQUES|tech_/, "les points techniques n'entrent pas dans le calcul");
  const bloc = srcBiens.slice(srcBiens.indexOf("const VISITE_TERRAIN_POINTS = ["), srcBiens.indexOf("const VISITE_TERRAIN_DOCS"));
  assert.doesNotMatch(bloc, /tech_/);
});

test("20. écran : bloc « Photos des éléments techniques » après le relevé laser, même envoi, mêmes vignettes, libellés dans la galerie", () => {
  const d = srcBiens.indexOf("function PhotosTechniquesVisiteCard(");
  assert.ok(d > 0 && d < srcBiens.indexOf("function ModeVisiteTerrainOnglet("), "composant au niveau du module");
  const comp = sansCommentaires(srcBiens.slice(d, srcBiens.indexOf("\nfunction ", d + 10)));
  assert.match(comp, /Photos des éléments techniques/);
  assert.match(comp, /POINTS_PHOTO_TECHNIQUES\.map\(p =>/);
  assert.match(comp, /onClick=\{\(\) => onPhoto\(p\.cle\)\}/);
  assert.match(comp, /rendreVignettes\(p\.cle\)/);
  assert.match(comp, /pas de photo/);
  assert.doesNotMatch(comp, /useState|supabase|upload\(/, "aucun état, aucun envoi propre");
  const i = srcBiens.indexOf("function ModeVisiteTerrainOnglet(");
  const corps = srcBiens.slice(i, srcBiens.indexOf("\nconst STATUTS_BIEN", i));
  const laser = corps.indexOf("<ReleveLaserVisiteCard ");
  const tech = corps.indexOf("<PhotosTechniquesVisiteCard ");
  assert.ok(laser > 0 && tech > laser, "bloc placé après la carte du relevé laser");
  assert.match(corps, /onPhoto=\{point => ouvrirAjoutPhoto\(point\)\}/);
  assert.match(corps, /rendreVignettes=\{point => <Vignettes liste=\{photosDuPoint\(data\.photos, point\)\}/);
  assert.match(corps, /libellePointTechnique\(point\)/, "la galerie nomme les photos techniques");
  assert.equal((srcBiens.match(/\.upload\(chemin, jpeg/g) || []).length, 1, "un seul chemin d'envoi des photos");
  assert.match(lire("src/Renovation/journalMaj.js"), /Visite terrain : photos des éléments techniques pour les plans et la découpe/);
});

console.log(`\n${n} vérifications OK`);
