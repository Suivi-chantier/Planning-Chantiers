// Vérifie le relevé laser iMapper joint à la visite terrain d'un bien
// (projet docs/projets/visite-terrain-plan-decoupe.md, tâche 2) :
//  - les anciennes visites (sans relevé laser) se relisent sans perte ;
//  - chemins de stockage déterministes, et défense avant suppression ;
//  - synthèse pièces / surfaces calculée sur la géométrie du DXF, avec les
//    fonctions du relevé iMapper de Rénovation (même calcul que la page Plans) ;
//  - hauteur sous plafond non mesurée : reste « inconnue », jamais présentée
//    comme mesurée ;
//  - fusion à l'enregistrement : niveaux inconnus de l'écran gardés,
//    suppressions respectées ;
//  - module pur ; branchement de l'écran ; journal des MAJ ; série de vérifications.
//
// Exemples issus des tests, données fictives : biens, niveaux et dates
// ci-dessous sont inventés. Le DXF est le relevé de référence ANONYMISÉ déjà
// utilisé par scripts/verif-releve-imapper.mjs (scripts/fixtures/).
// Aucun réseau, aucune base, aucune dépendance npm.
//   node scripts/verif-invest-releve-laser-visite.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as R from "../src/Invest/releveLaserVisite.mjs";
import { releveDepuisDXF, calculerMetres, lireDXF, HSP_DEFAUT, MSG_DXF_SANS_PIECES } from "../src/Renovation/releveImapper.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
let n = 0;
const test = (nom, f) => { f(); n++; console.log("ok -", nom); };

// Exemple issu des tests, données fictives.
const BIEN = "11111111-2222-4333-8444-555555555555";
const AUTRE_BIEN = "99999999-2222-4333-8444-555555555555";
const H = 1797416571000;
const dxfTexte = readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference.dxf"), "latin1");

test("1. anciennes visites sans relevé laser : relevé vide, rien d'inventé", () => {
  for (const v of [undefined, null, {}, { niveaux: null }, { niveaux: "x" }, "abc", 42]) {
    assert.deepEqual(R.normaliserReleveLaser(v), { version: 1, niveaux: [] }, String(v));
  }
  assert.deepEqual(R.totauxReleveLaser(undefined), { nb_niveaux: 0, nb_niveaux_importes: 0, nb_pieces: 0, surface_totale_m2: null, complet: false, hsp_non_mesurees: 0 });
  // L'écran ajoute la clé à côté des autres sans toucher au reste.
  const src = lire("src/Invest/Biens.jsx");
  const norm = src.slice(src.indexOf("function normaliseModeVisiteTerrain("), src.indexOf("\n}\n", src.indexOf("function normaliseModeVisiteTerrain(")));
  assert.match(norm, /releve_laser: normaliserReleveLaser\(raw\.releve_laser\)/);
  for (const cle of ["points", "docs", "photos", "releve_technique", "nombre_lots_possible", "commentaire"]) assert.match(norm, new RegExp(`\\b${cle}\\b`), `${cle} toujours relu`);
});

test("2. relevé enregistré relu tel quel ; entrées invalides écartées ; doublons retirés ; tri par ordre", () => {
  const brut = { version: 1, niveaux: [
    { id: `n${H + 5}`, libelle: "R+1", ordre: 1, hsp_m: 2.62, hsp_statut: "mesuree",
      fichiers: { dxf: { chemin: `biens/${BIEN}/releve/n${H + 5}_${H + 9}.dxf`, nom: "r1.dxf" }, pdf: null },
      synthese: { pieces: [{ nom: "Séjour", type: "sejour", surface_m2: 20.004 }], surface_totale_m2: 20.004, nb_pieces: 1, alertes: [] },
      importe_le: "2026-12-16T10:00:00.000Z", importe_par: "Conseiller fictif" },
    { id: `n${H}`, libelle: "RDC", ordre: 0 },
    { id: `n${H}`, libelle: "doublon", ordre: 3 },
    { id: "../evil", libelle: "x" },
    null,
  ] };
  const r = R.normaliserReleveLaser(brut);
  assert.deepEqual(r.niveaux.map((x) => x.libelle), ["RDC", "R+1"]);
  const r1 = r.niveaux[1];
  assert.equal(r1.hsp_m, 2.62);
  assert.equal(r1.hsp_statut, "mesuree");
  assert.equal(r1.synthese.pieces[0].surface_m2, 20);
  assert.equal(r1.fichiers.dxf.nom, "r1.dxf");
  assert.equal(r1.importe_par, "Conseiller fictif");
  assert.deepEqual(r.niveaux[0].fichiers, { dxf: null, pdf: null });
  assert.equal(r.niveaux[0].synthese, null);
  assert.deepEqual(R.normaliserReleveLaser(r), r, "idempotent");
});

test("3. hauteur sous plafond : vide = non mesurée ; jamais la valeur par défaut présentée comme mesurée", () => {
  assert.deepEqual(R.lireHsp(""), { ok: true, hsp_m: null, hsp_statut: "inconnue" });
  assert.deepEqual(R.lireHsp("  "), { ok: true, hsp_m: null, hsp_statut: "inconnue" });
  assert.deepEqual(R.lireHsp("2,55"), { ok: true, hsp_m: 2.55, hsp_statut: "mesuree" });
  assert.deepEqual(R.lireHsp("2.7 m"), { ok: true, hsp_m: 2.7, hsp_statut: "mesuree" });
  assert.equal(R.lireHsp("abc").ok, false);
  assert.equal(R.lireHsp("25").ok, false, "25 m : hors limites (saisie en dm ?)");
  assert.equal(R.lireHsp("0,8").ok, false);
  // Un statut « mesurée » sans valeur, ou une valeur sans statut, reste inconnue.
  const id = `n${H}`;
  assert.equal(R.normaliserNiveau({ id, hsp_statut: "mesuree", hsp_m: null }).hsp_statut, "inconnue");
  assert.equal(R.normaliserNiveau({ id, hsp_statut: "mesuree", hsp_m: "" }).hsp_statut, "inconnue");
  const sansStatut = R.normaliserNiveau({ id, hsp_m: 2.5 });
  assert.equal(sansStatut.hsp_statut, "inconnue");
  assert.equal(sansStatut.hsp_m, null, "une hauteur sans statut n'est pas une mesure");
  assert.equal(R.normaliserNiveau({ id, hsp_statut: "defaut", hsp_m: 2.5 }).hsp_statut, "inconnue");
  // Textes : la valeur par défaut porte toujours la mention « pas une mesure ».
  const inconnu = R.normaliserNiveau({ id });
  assert.equal(R.texteHsp(inconnu), "non mesurée — 2,50 m par défaut, pas une mesure");
  assert.equal(R.HSP_DEFAUT, HSP_DEFAUT, "même valeur par défaut que le relevé iMapper de Rénovation");
  assert.equal(R.saisieHsp(inconnu), "", "champ vide, pas 2,50");
  assert.equal(R.texteHsp(R.normaliserNiveau({ id, hsp_statut: "mesuree", hsp_m: 2.62 })), "2,62 m (mesurée)");
  assert.equal(R.saisieHsp(R.normaliserNiveau({ id, hsp_statut: "mesuree", hsp_m: 2.62 })), "2,62");
  // Nouveau niveau : hauteur inconnue.
  const nv = R.nouveauNiveau(undefined, H);
  assert.equal(nv.hsp_statut, "inconnue");
  assert.equal(nv.hsp_m, null);
});

test("4. niveaux : identifiant, libellé suggéré, ordre, ajout / modification / retrait", () => {
  assert.equal(R.nouveauNiveau(undefined, 123), null, "horodatage invalide");
  assert.equal(R.nouveauNiveau(undefined, "x"), null);
  let r = R.releveLaserVide();
  const a = R.nouveauNiveau(r, H);
  assert.equal(a.id, `n${H}`);
  assert.equal(a.libelle, "RDC");
  assert.equal(a.ordre, 0);
  r = R.ajouterNiveau(r, a);
  const b = R.nouveauNiveau(r, H);
  assert.equal(b.id, `n${H}_2`, "même horodatage : identifiant rendu unique");
  assert.equal(b.libelle, "R+1");
  assert.equal(b.ordre, 1);
  r = R.ajouterNiveau(r, b);
  assert.equal(R.ajouterNiveau(r, b).niveaux.length, 2, "pas de doublon");
  r = R.majNiveau(r, a.id, { libelle: "Rez-de-chaussée", id: "pirate" });
  assert.equal(r.niveaux[0].libelle, "Rez-de-chaussée");
  assert.equal(r.niveaux[0].id, a.id, "l'identifiant ne change pas");
  r = R.majNiveau(r, b.id, (x) => ({ hsp_m: 2.4, hsp_statut: "mesuree", libelle: x.libelle + " bis" }));
  assert.equal(r.niveaux[1].libelle, "R+1 bis");
  assert.equal(r.niveaux[1].hsp_m, 2.4);
  r = R.retirerNiveau(r, a.id);
  assert.deepEqual(r.niveaux.map((x) => x.id), [b.id]);
  assert.equal(R.libelleNiveauSuggere([{ libelle: "rdc" }]), "R+1");
});

test("5. chemins de stockage : déterministes, dans biens/{id}/releve/, défense avant suppression", () => {
  const id = `n${H}`;
  assert.equal(R.cheminReleveVisite(BIEN, id, H + 42, "dxf"), `biens/${BIEN}/releve/n${H}_${H + 42}.dxf`);
  assert.equal(R.cheminReleveVisite(BIEN, id, H + 42, ".PDF"), `biens/${BIEN}/releve/n${H}_${H + 42}.pdf`);
  assert.equal(R.cheminReleveVisite(BIEN, id, H + 42, "dxf"), R.cheminReleveVisite(BIEN, id, H + 42, "dxf"), "déterministe");
  for (const [b, i, h, e] of [["pas-un-uuid", id, H, "dxf"], [BIEN, "../x", H, "dxf"], [BIEN, id, 12, "dxf"], [BIEN, id, H, "exe"], [BIEN, id, H, "dxf/../a"], [undefined, id, H, "pdf"]]) {
    assert.equal(R.cheminReleveVisite(b, i, h, e), null, `${b} ${i} ${h} ${e}`);
  }
  const bon = R.cheminReleveVisite(BIEN, id, H, "pdf");
  assert.equal(R.cheminReleveDuBien(BIEN, bon), true);
  assert.equal(R.cheminReleveDuBien(AUTRE_BIEN, bon), false, "autre bien");
  for (const c of [`biens/${BIEN}/photos/visite_general_${H}.jpg`, `biens/${BIEN}/releve/../photos/x.jpg`, `biens/${BIEN}/releve/sous/n${H}_${H}.dxf`,
    `biens/${BIEN}/releve/`, `biens/${BIEN}/acte.pdf`, null, 42]) {
    assert.equal(R.cheminReleveDuBien(BIEN, c), false, String(c));
  }
  const niv = R.normaliserNiveau({ id, fichiers: { dxf: { chemin: bon.replace(".pdf", ".dxf"), nom: "a.dxf" }, pdf: { chemin: `biens/${BIEN}/acte.pdf`, nom: "acte.pdf" } } });
  assert.deepEqual(R.cheminsFichiersNiveau(BIEN, niv), [bon.replace(".pdf", ".dxf")], "un fichier hors du dossier relevé n'est jamais supprimé");
  assert.deepEqual(R.cheminsFichiersNiveau(AUTRE_BIEN, niv), []);
  assert.equal(R.extensionFichier("Plan R+1.DXF"), "dxf");
});

test("6. synthèse depuis le DXF de référence anonymisé : mêmes surfaces que la page Plans", () => {
  const res = R.analyserDxfNiveau(dxfTexte);
  assert.equal(res.ok, true);
  const s = res.synthese;
  // Même calcul que la page Plans de Rénovation (releveDepuisDXF + calculerMetres).
  const ref = releveDepuisDXF(dxfTexte).releve;
  const m = calculerMetres(ref);
  assert.equal(s.nb_pieces, 6);
  assert.deepEqual(s.pieces.map((p) => p.nom), ref.pieces.map((p) => p.nom));
  s.pieces.forEach((p, i) => assert.equal(p.surface_m2, Math.round(m.pieces[i].sol * 100) / 100, p.nom));
  assert.equal(s.surface_totale_m2, Math.round(m.total.sol * 100) / 100);
  assert.equal(s.surface_totale_m2, 56.72);
  assert.deepEqual(s.pieces.find((p) => p.nom === "Salon"), { nom: "Salon", type: "sejour", surface_m2: 23.5 });
  assert.ok(s.alertes.some((a) => a.code === "scan_isole"), "alerte de l'import gardée");
  assert.equal(s.version_plan, null);
  // La synthèse ne dépend pas de la hauteur : elle n'en stocke aucune.
  assert.ok(!JSON.stringify(s).includes("hsp"));
  assert.deepEqual(R.normaliserReleveLaser({ niveaux: [{ id: `n${H}`, synthese: s }] }).niveaux[0].synthese, s, "stockée, relue à l'identique");
});

test("7. DXF sans pièces, vide, ou à plusieurs versions : erreur visible ou choix demandé, jamais un résultat inventé", () => {
  const sans = dxfTexte.replace(/A-AREA-ONE-POLYLINE/g, "AUTRE");
  assert.deepEqual(R.analyserDxfNiveau(sans), { ok: false, erreur: MSG_DXF_SANS_PIECES });
  assert.equal(R.analyserDxfNiveau("").ok, false);
  assert.equal(R.analyserDxfNiveau(null).ok, false);
  // DXF à 2 versions (données fictives dérivées de la référence, comme verif-releve-imapper).
  const lignes = dxfTexte.split(/\r?\n/);
  const iEnt = lignes.findIndex((l, i) => l.trim() === "ENTITIES" && lignes[i - 1].trim() === "2");
  const iFin = lignes.findIndex((l, i) => i > iEnt && l.trim() === "ENDSEC");
  const polys = lireDXF(dxfTexte).polylignes.filter((p) => p.calque === "A-AREA-ONE-POLYLINE").map((p) => p.sommets).slice(0, 5)
    .map((P) => { const cx = P.reduce((t, q) => t + q[0], 0) / P.length, cy = P.reduce((t, q) => t + q[1], 0) / P.length; return P.map((q) => [cx + (q[0] - cx) * 1.03, cy + (q[1] - cy) * 1.03]); });
  const ajout = polys.flatMap((P) => ["0", "POLYLINE", "8", "A-AREA-ONE-POLYLINE", "66", "1", "70", "1",
    ...P.flatMap((q) => ["0", "VERTEX", "8", "A-AREA-ONE-POLYLINE", "10", q[0].toFixed(6), "20", q[1].toFixed(6)]), "0", "SEQEND"]);
  const dxf2 = [...lignes.slice(0, iFin - 1), ...ajout, ...lignes.slice(iFin - 1)].join("\n");
  const choix = R.analyserDxfNiveau(dxf2);
  assert.equal(choix.ok, false);
  assert.equal(choix.choix, "version");
  assert.equal(choix.versions.length, 2);
  const v1 = R.analyserDxfNiveau(dxf2, { version: 1 });
  assert.equal(v1.ok, true);
  assert.equal(v1.synthese.version_plan, 1);
  assert.ok(v1.synthese.alertes.some((a) => a.code === "plusieurs_versions"));
});

test("8. alertes du niveau et totaux : hauteur non mesurée signalée, total partiel dit comme tel", () => {
  const s = R.analyserDxfNiveau(dxfTexte).synthese;
  const n1 = R.normaliserNiveau({ id: `n${H}`, libelle: "RDC", ordre: 0, fichiers: { dxf: { chemin: `biens/${BIEN}/releve/n${H}_${H}.dxf`, nom: "rdc.dxf" } }, synthese: s });
  const alertes = R.alertesNiveau(n1);
  assert.equal(alertes[0].code, "hsp_non_mesuree");
  assert.match(alertes[0].texte, /non mesurée : 2,50 m seront appliqués par défaut/);
  assert.ok(alertes.some((a) => a.code === "pdf_manquant"));
  assert.ok(alertes.some((a) => a.code === "scan_isole"));
  const n1m = { ...n1, hsp_m: 2.6, hsp_statut: "mesuree", fichiers: { ...n1.fichiers, pdf: { chemin: `biens/${BIEN}/releve/n${H}_${H + 1}.pdf`, nom: "rdc.pdf" } } };
  assert.ok(!R.alertesNiveau(n1m).some((a) => a.code === "hsp_non_mesuree" || a.code === "pdf_manquant"));
  assert.deepEqual(R.alertesNiveau(R.normaliserNiveau({ id: `n${H}` })), [], "niveau sans DXF : pas d'alerte de hauteur, l'écran dit « pas encore de DXF »");
  const n2 = R.normaliserNiveau({ id: `n${H + 1}`, libelle: "R+1", ordre: 1 });
  const t = R.totauxReleveLaser({ niveaux: [n1, n2] });
  assert.deepEqual(t, { nb_niveaux: 2, nb_niveaux_importes: 1, nb_pieces: 6, surface_totale_m2: 56.72, complet: false, hsp_non_mesurees: 2 });
  const t2 = R.totauxReleveLaser({ niveaux: [n1m, { ...n1, id: `n${H + 2}`, ordre: 2 }] });
  assert.equal(t2.surface_totale_m2, 113.44);
  assert.equal(t2.complet, true);
  assert.equal(R.texteSurface(null), "—");
  assert.equal(R.texteSurface(56.72), "56,72 m²");
});

test("9. fusion à l'enregistrement : niveaux inconnus de l'écran gardés, suppressions respectées, dernier import conservé", () => {
  const niv = (h, extra = {}) => ({ id: `n${h}`, libelle: `N${h - H}`, ordre: h - H, ...extra });
  const ecran = { niveaux: [niv(H), niv(H + 1)] };
  const base = { niveaux: [niv(H, { libelle: "ancien libellé" }), niv(H + 1), niv(H + 2)] };
  const f = R.fusionnerReleveLaser(ecran, base, []);
  assert.deepEqual(f.niveaux.map((x) => x.id), [`n${H}`, `n${H + 1}`, `n${H + 2}`], "niveau ajouté ailleurs gardé");
  assert.equal(f.niveaux[0].libelle, "N0", "l'écran l'emporte pour le libellé");
  const g = R.fusionnerReleveLaser({ niveaux: [niv(H)] }, base, [`n${H + 1}`, `n${H + 2}`]);
  assert.deepEqual(g.niveaux.map((x) => x.id), [`n${H}`], "niveaux supprimés depuis l'écran jamais réintroduits");
  assert.deepEqual(R.fusionnerReleveLaser(undefined, undefined).niveaux, []);
  assert.deepEqual(R.fusionnerReleveLaser({ niveaux: [niv(H)] }, undefined).niveaux.map((x) => x.id), [`n${H}`], "ancienne visite sans clé en base");
  // Un écran resté ouvert sans le dernier import ne l'efface pas.
  const s = R.analyserDxfNiveau(dxfTexte).synthese;
  const dxfNeuf = { chemin: `biens/${BIEN}/releve/n${H}_${H + 500}.dxf`, nom: "neuf.dxf" };
  const dxfVieux = { chemin: `biens/${BIEN}/releve/n${H}_${H + 100}.dxf`, nom: "vieux.dxf" };
  const enBase = { niveaux: [niv(H, { fichiers: { dxf: dxfNeuf, pdf: null }, synthese: s, importe_le: "2026-12-16T11:00:00.000Z" })] };
  const h1 = R.fusionnerReleveLaser({ niveaux: [niv(H, { libelle: "RDC modifié" })] }, enBase, []);
  assert.equal(h1.niveaux[0].libelle, "RDC modifié");
  assert.deepEqual(h1.niveaux[0].fichiers.dxf, dxfNeuf);
  assert.equal(h1.niveaux[0].synthese.nb_pieces, 6);
  const h2 = R.fusionnerReleveLaser({ niveaux: [niv(H, { fichiers: { dxf: dxfVieux, pdf: null }, synthese: null })] }, enBase, []);
  assert.deepEqual(h2.niveaux[0].fichiers.dxf, dxfNeuf, "le plus récent des deux fichiers");
  const h3 = R.fusionnerReleveLaser(enBase, { niveaux: [niv(H, { fichiers: { dxf: dxfVieux, pdf: null } })] }, []);
  assert.deepEqual(h3.niveaux[0].fichiers.dxf, dxfNeuf, "import fait sur cet écran : gardé");
});

test("10. module pur : aucun accès Supabase, aucune horloge, aucun React ; façade .js", () => {
  const src = sansCommentaires(lire("src/Invest/releveLaserVisite.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(|fetch\(|Math\.random|window\.|document\.|localStorage|from "react"/.test(src));
  const imports = [...src.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(imports, ["../Renovation/releveImapper.mjs"], "seul le module pur du relevé iMapper est importé");
  assert.ok(!/^import /m.test(sansCommentaires(lire("src/Renovation/releveImapper.mjs"))), "releveImapper.mjs reste sans dépendance");
  assert.match(lire("src/Invest/releveLaserVisite.js"), /export \* from "\.\/releveLaserVisite\.mjs";/);
});

test("11. écran : carte après le relevé technique, import écrit tout de suite, sauvegarde fusionnée", () => {
  const src = lire("src/Invest/Biens.jsx");
  assert.match(src, /from "\.\/releveLaserVisite\.js";/);
  const i = src.indexOf("function ModeVisiteTerrainOnglet(");
  const corps = src.slice(i, src.indexOf("\nconst STATUTS_BIEN", i));
  // Carte placée juste après « Relevé technique du bâtiment ».
  const iTech = corps.indexOf("<ReleveTechniqueVisiteCard ");
  const iLaser = corps.indexOf("<ReleveLaserVisiteCard ");
  assert.ok(iTech > 0 && iLaser > iTech, "carte présente après le relevé technique");
  assert.ok(!/<div|<QuickInput/.test(corps.slice(corps.indexOf("/>", iTech), iLaser)), "juste après, rien entre les deux");
  // Écriture immédiate après import / suppression (pas seulement la sauvegarde différée).
  assert.match(corps, /const appliquerReleveLaser = async \(transformer\) => \{[\s\S]*?clearTimeout\(autoSaveRef\.current\);\s*return save\(\{ silent:true \}\);/);
  assert.match(corps, /await appliquerReleveLaser\(r => majNiveau\(r, id, n => \(\{\s*fichiers:/, "import : écrit tout de suite");
  assert.match(corps, /await appliquerReleveLaser\(r => retirerNiveau\(r, id\)\)/, "suppression : écrite tout de suite");
  assert.match(corps, /niveauxSupprimesRef\.current\.add\(id\)/);
  // Sauvegarde : fusion avec la base, suppressions respectées.
  assert.match(corps, /fusionnerReleveLaser\(d\.releve_laser, baseVisite\.mode_visite_terrain\?\.releve_laser, \[\.\.\.niveauxSupprimesRef\.current\]\)/);
  assert.match(corps, /releve_laser: releveLaserEcrit,/);
  assert.match(corps, /\.\.\.baseVisite,\s*mode_visite_terrain,/, "le reste de la visite repart de la base");
  assert.match(corps, /fusionnerPhotosVisite\(d\.photos, baseVisite\.mode_visite_terrain\?\.photos/, "fusion des photos intacte");
  // Lecture du DXF et calcul par les fonctions pures ; fichiers d'origine envoyés tels quels.
  assert.match(corps, /analyserDxfNiveau\(texteDxf, \{ version \}\)/);
  assert.match(corps, /new TextDecoder\("windows-1252"\)/);
  assert.match(corps, /cheminReleveVisite\(bien\.id, id, Date\.now\(\), type\)/);
  assert.match(corps, /\.from\("invest-documents"\)\.upload\(chemin, fichier,/);
  // Suppression des fichiers : uniquement dans biens/{id}/releve/.
  assert.match(corps, /const chemins = cheminsFichiersNiveau\(bien\?\.id, n\);/);
  assert.match(corps, /cheminReleveDuBien\(bien\.id, ancien\)/);
  assert.match(corps, /window\.confirm\(`Supprimer le niveau/);
  // Composants au niveau module ; état déclaré avant tout retour.
  const carte = src.slice(src.indexOf("function BoutonFichierReleve("), i);
  assert.match(carte, /function NiveauReleveLaser\(/);
  assert.match(carte, /function ReleveLaserVisiteCard\(/);
  assert.match(carte, /accept="\.dxf"/);
  assert.match(carte, /accept="\.pdf"/);
  assert.match(carte, /Ajouter un niveau/);
  assert.match(carte, /texteHsp\(niveau\)/, "hauteur affichée avec son statut");
  assert.match(carte, /alertesNiveau\(niveau\)/);
  assert.match(carte, /etat\.erreur/);
  const niveau = carte.slice(carte.indexOf("function NiveauReleveLaser("), carte.indexOf("function ReleveLaserVisiteCard("));
  assert.ok(!/return null|if \([^)]*\) return/.test(niveau.slice(0, niveau.lastIndexOf("useState"))), "aucun retour avant useState");
  assert.ok(!corps.includes("function NiveauReleveLaser("), "pas de composant déclaré dans l'onglet");
  // Aucune écriture dans Profero Plan ni dans la table plans (tâche 5 / hors périmètre).
  assert.ok(!/division_fiches_releve|from\("plans"\)/.test(corps));
  // Le relevé technique (tâche 1) n'est pas rempli automatiquement.
  assert.ok(!/levels_count/.test(corps));
});

test("12. journal des MAJ et branchement dans la série de vérifications", () => {
  const j = lire("src/Renovation/journalMaj.js");
  // Entrée présente (pas forcément la première : d'autres mises à jour du jour
  // peuvent passer devant).
  const i = j.indexOf("Visite terrain : relevé laser iMapper");
  assert.ok(i > 0, "entrée présente dans le journal");
  const entree = j.slice(j.lastIndexOf("\n  {", i), j.indexOf("\n  },", i));
  assert.match(entree, /date: "2026-12-16"/);
  assert.match(entree, /\{ id: "biens", label: "Biens" \}/);
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /run: node scripts\/verif-invest-releve-technique-visite\.mjs\n\s+- name: 'Visite terrain : relevé laser iMapper joint à la visite, par niveau \(cas fictifs\)'\n\s+if: \$\{\{ !cancelled\(\) \}\}\n\s+run: node scripts\/verif-invest-releve-laser-visite\.mjs/);
});

console.log(`\n${n} vérifications OK`);
