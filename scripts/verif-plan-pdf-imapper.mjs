#!/usr/bin/env node
// Vérifie l'import du PDF iMapper « pour les devis » avec le DXF dans Profero Plan
// (projet plan-decoupe-premiers-retours, tâche 2 ; « Oui, ajoute l'import du PDF
// avec les photos », François, 17/12/2026).
//   1. une seule lecture du PDF : celle de la page Plans de Rénovation
//      (lirePdfImapperFichier, decouperPdfImapper) ; découpage par pièce
//      (« Pièce #N », aire) et photos de chaque page dans l'ordre ;
//   2. pièces du PDF retrouvées dans le plan par la surface du moteur
//      (0,01 m² près) → « Pièce N » ; un nom déjà donné n'est jamais remplacé ;
//   3. refus de deviner : deux pièces de même surface → aucun nom, « pièce du PDF
//      non retrouvée » ; écart signalé (« Pièce 5 : 23,54 m² dans le PDF,
//      23,50 m² dans le plan ») ; pièce du plan absente du PDF ;
//   4. DXF seul : rien ne change (noms, résumé, étiquettes, hauteurs) ;
//   5. stockage privé : chemins seulement (aucune URL enregistrée), dossier de
//      l'étude, helpers uniques de storageChantier.js, aucune policy touchée ;
//   6. noms partagés (plan, liste, fiches, Contraintes, hauteurs, barre
//      d'avancement), photos de la pièce choisie, reprise du PDF de la visite ;
//   7. positions des pastilles photo : non reportées sur le plan (dit à l'écran) ;
//   8. modules purs, composants courts, journal, étape du workflow.
//
// Données : le relevé iMapper de référence du dépôt (DXF réel, plan G2, et textes
// anonymisés de ses PDF, scripts/fixtures/) assemblés en UN PDF à plusieurs pièces
// comme celui de François ; le PDF binaire du point 1 et les variantes des points
// 3 sont fabriqués ici : exemple issu des tests, données fictives.
// Node pur, aucune base, aucun réseau.
//
//   node scripts/verif-plan-pdf-imapper.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const E = "src/Division/ecrans";
const P = await charger(`${E}/plan/pdfImapperPlan.mjs`);
const NP = await charger(`${E}/nomsPieces.mjs`);
const AP = await charger(`${E}/plan/affichagePlan.mjs`);
const IP = await charger(`${E}/plan/importPlan.mjs`);
const H = await charger(`${E}/contraintes/hauteursPieces.mjs`);
const RI = await charger("src/Renovation/releveImapper.mjs");
const D = await charger("src/Division/donnees/pdfImapperDonnees.js");
const RV = await charger("src/Division/visite/repriseVisite.mjs");
const { analyserPlan } = await charger("src/Division/import/importDxf.mjs");

// ── 1. Lecture du PDF : découpage par pièce, photos par page ─────────────────
const fx = JSON.parse(lire("scripts/fixtures/releve-imapper-reference-pdf.json"));
// Un PDF « pour les devis » à plusieurs pièces, comme celui de François : page du plan, puis 2 pages par pièce.
const PAGE_PLAN = [{ str: "Relevé de référence — Plan #1", x: 22.7, y: 799.4 }, { str: "Plan #1", x: 399.3, y: 33.8 }];
const pages = [PAGE_PLAN, ...fx.pdfs.flatMap((p) => [p.page1, p.page2])];
const decoupe = RI.decouperPdfImapper(pages);
ok(decoupe.length === 6 && decoupe.every((d, i) => d.page === 1 + 2 * i), `PDF à plusieurs pièces : 6 pièces trouvées, une par page « Pièce #N » (pages ${decoupe.map((d) => d.page + 1).join(", ")})`);
const entrees = decoupe.map((d) => ({ nom: `releve.pdf — Pièce #${d.lecture.piece_num}`, lecture: d.lecture,
  images: Array.from({ length: 10 }, (_, k) => ({ largeur: 1200, hauteur: 1600, octets: new Uint8Array([0xff, 0xd8, d.lecture.piece_num, k + 1]) })) }));
const piecesPdf = P.piecesDuPdf(entrees);
ok(piecesPdf.map((p) => `${p.num}:${p.aire_m2}`).join(" ") === "3:11.7 4:6.39 5:23.5 6:4.05 7:7.8 8:3.28",
  `pièces du PDF : numéro et aire lus (${piecesPdf.map((p) => `Pièce ${p.num} ${p.aire_m2} m²`).join(", ")})`);
ok(piecesPdf.every((p) => p.nbPhotos === 10 && p.murs.length > 0 && p.perimetre_mm > 0), "chaque pièce : 10 photos, tableau des murs, périmètre");
ok(P.piecesDuPdf([{ nom: "x.pdf", lecture: {}, images: [] }]).length === 0, "page illisible (ni numéro ni aire) : écartée, jamais une pièce inventée");

// PDF binaire fabriqué (exemple issu des tests, données fictives) : 2 pages, photos jsPDF 1200×1600.
function pdfFictif(parPage) {
  const objs = [];
  const add = (txt) => { objs.push(txt); return objs.length; };
  const imgs = parPage.map((n) => Array.from({ length: n }, (_, k) => add({ img: k })));
  const pagesRefs = parPage.map((n, i) => {
    const contenu = imgs[i].map((_, k) => `q 50 0 0 66 ${10 + 52 * k} 700 cm /I${i}_${k} Do Q`).join("\n");
    const c = add(`<< /Length ${contenu.length} >>\nstream\n${contenu}\nendstream`);
    const xo = imgs[i].map((num, k) => `/I${i}_${k} ${num} 0 R`).join(" ");
    return add(`<< /Type /Page /Parent RACINE 0 R /Resources << /XObject << ${xo} >> >> /Contents ${c} 0 R >>`);
  });
  const racinePages = add(`<< /Type /Pages /Kids [${pagesRefs.map((r) => `${r} 0 R`).join(" ")}] /Count ${pagesRefs.length} >>`);
  const morceaux = [];
  objs.forEach((o, i) => {
    if (typeof o === "string") morceaux.push(`${i + 1} 0 obj\n${o.replace("RACINE", racinePages)}\nendobj\n`);
    else {
      const jpeg = String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 7, o.img, 0xff, 0xd9);
      morceaux.push(`${i + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width 1200 /Height 1600 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n${jpeg}\nendstream\nendobj\n`);
    }
  });
  const s = `%PDF-1.3\n${morceaux.join("")}trailer << /Root ${racinePages} 0 R >>\n%%EOF`;
  return Uint8Array.from(s, (ch) => ch.charCodeAt(0));
}
const parPage = RI.extraireJpegsParPage(pdfFictif([0, 10, 6]));
ok(parPage && parPage.length === 3 && parPage[0].length === 0 && parPage[1].length === 10 && parPage[2].length === 6
  && parPage[1].map((im) => im.octets[5]).join() === "0,1,2,3,4,5,6,7,8,9",
  "photos lues page par page, dans l'ordre où la page les dessine (page du plan : aucune ; 10 puis 6 photos)");

// Une seule lecture du PDF dans l'application : celle de Rénovation.
const RII = lire("src/Renovation/releveImapperImport.js");
const LP = lire(`${E}/plan/lecturePdfImapper.js`);
ok(/export async function lirePdfImapperFichier\(f\)/.test(RII) && /for \(const f of pdfsF\) pdfs\.push\(\.\.\.await lirePdfImapperFichier\(f\)\);/.test(RII)
  && /decouperPdfImapper\(pages\)/.test(RII) && /extraireJpegsParPage\(octets\)/.test(RII),
  "Rénovation : lecture d'un PDF iMapper extraite en lirePdfImapperFichier, appelée par lireSourcesReleve (comportement de la page Plans inchangé)");
ok(/import\("\.\.\/\.\.\/\.\.\/Renovation\/releveImapperImport\.js"\)/.test(LP) && /lirePdfImapperFichier\(fichier\)/.test(LP),
  "Profero Plan lit le PDF avec la fonction de Rénovation, chargée à la demande");
const { readdirSync, statSync } = await import("node:fs");
const fichiers = (d) => readdirSync(join(racine, d)).flatMap((f) => (statSync(join(racine, d, f)).isDirectory() ? fichiers(`${d}/${f}`) : [`${d}/${f}`]));
ok(!fichiers(`${E}/plan`).some((f) => /pdfjs-dist|getTextContent|DCTDecode/.test(lire(f))) && !/pdfjs|DCTDecode/.test(lire("src/Division/donnees/pdfImapperDonnees.js")),
  "aucune deuxième lecture du PDF iMapper dans Profero Plan (ni pdf.js, ni extraction de photos)");

// ── 2. Rapprochement par la surface : relevé de référence (G2) ───────────────
const imp = IP.executerImport(new Uint8Array(readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference.dxf"))), { groupePlan: "G2", profilAuto: true });
ok(imp.ok, "relevé iMapper réel du dépôt (G2) importé avec le réglage iMapper");
const ETAT = imp.etat;
const chemins = {};
piecesPdf.forEach((p) => { for (let k = 1; k <= p.nbPhotos; k++) chemins[`${p.num}#${k}`] = `division/etudes/e1/niveaux/n1/pdf-imapper/photos/1_${P.nomFichierPhotoPdf(p.num, k)}`; });
const PDF = { nom: "releve.pdf", bucket: "chantier-documents", chemin: "division/etudes/e1/niveaux/n1/pdf-imapper/1_releve.pdf", taille: 1000 };
const { fiche, erreurs } = P.construireFichePdf({ niveauId: "n1", pdf: PDF, pieces: piecesPdf, chemins, date: "2026-12-17T10:00:00Z" });
ok(erreurs.length === 0 && P.lireFichePdf(JSON.stringify(fiche))?.pieces.length === 6, "fiche du PDF construite et relue");
const R = P.rapprocherPdfPlan(ETAT, P.lireFichePdf(JSON.stringify(fiche)));
const surfaces = Object.fromEntries(Object.entries(ETAT.objects).filter(([, o]) => o.element_type === "ROOM").map(([id, o]) => [id, o.area_m2]));
ok(R.lignes.every((l) => l.statut === "retrouvee") && Object.keys(R.noms).length === 6
  && R.lignes.every((l) => Math.abs(surfaces[l.pieceId] - l.airePdf) <= P.TOLERANCE_SURFACE_M2),
  `6 pièces du PDF retrouvées par la surface du moteur à 0,01 m² près : ${R.lignes.map((l) => `${l.nom} = ${l.pieceId} (${surfaces[l.pieceId].toFixed(4)} m²)`).join(", ")}`);
const noms = NP.nomsPieces(ETAT, { noms: R.noms });
ok(Object.values(noms).every((n) => /^Pièce [3-8]$/.test(n.nom) && n.source === "fourni"), `noms : ${Object.values(noms).map((n) => n.nom).join(", ")} (plus de « Pièce à définir »)`);
ok(P.resumeRapprochement(R) === "6 pièces dans le PDF · 6 retrouvées dans le plan" && R.alertes.length === 0, `résumé : « ${P.resumeRapprochement(R)} », aucune alerte`);
const idP5 = R.lignes.find((l) => l.num === 5).pieceId;
const ph = P.photosPiecePlan(R, idP5);
ok(ph.length === 10 && ph.map((x) => x.num).join() === "1,2,3,4,5,6,7,8,9,10" && ph.every((x) => x.chemin.startsWith("division/etudes/e1/niveaux/n1/pdf-imapper/photos/")),
  "photos de la pièce : 10, dans l'ordre 1 à 10 du PDF, par leur chemin dans le stockage privé");
ok(ph.some((x) => / · mur de \d+,\d\d m$/.test(x.legende)), `légende : mur montré quand le tableau du PDF le dit (« ${ph.find((x) => /mur/.test(x.legende)).legende} »)`);
const nomme = { ...ETAT, objects: { ...ETAT.objects, [idP5]: { ...ETAT.objects[idP5], properties: { ...ETAT.objects[idP5].properties, nom: "Séjour" } } } };
const Rn = P.rapprocherPdfPlan(nomme, fiche);
ok(!Rn.noms[idP5] && NP.nomPiece(nomme, idP5, { noms: Rn.noms }) === "Séjour" && Rn.parPiece[idP5],
  "pièce déjà nommée (« Séjour ») : nom conservé, photos quand même rattachées");

// ── 3. Refus de deviner, écarts signalés ─────────────────────────────────────
const [idA] = Object.keys(surfaces);
const double = { ...ETAT, objects: { ...ETAT.objects, "obj-9999": { ...ETAT.objects[idA] } } };
const Ra = P.rapprocherPdfPlan(double, fiche);
const la = Ra.lignes.find((l) => Math.abs(l.airePdf - surfaces[idA]) <= 0.01);
ok(la.statut === "ambigue" && !Ra.noms[idA] && !Ra.noms["obj-9999"] && la.texte.includes(P.MSG_PIECE_NON_RETROUVEE)
  && NP.nomsPieces(double, { noms: Ra.noms })[idA].aDefinir,
  `deux pièces de même surface : aucun nom deviné (« ${la.texte} »), elles restent « Pièce à définir »`);
const ficheEcart = { ...fiche, pieces: fiche.pieces.map((p) => (p.num === 5 ? { ...p, aire_m2: 23.54 } : p)) };
const Re = P.rapprocherPdfPlan(ETAT, ficheEcart);
const le = Re.lignes.find((l) => l.num === 5);
ok(le.statut === "ecart" && le.pieceId === idP5 && !Re.noms[idP5] && /^Pièce 5 : 23,54 m² dans le PDF, 23,50 m² dans le plan \(Pièce à définir \d\)/.test(le.texte)
  && Re.alertes.includes(le.texte) && P.photosPiecePlan(Re, idP5).length === 0,
  `écart de surface signalé, nom et photos non repris : « ${le.texte} »`);
const ficheManque = { ...fiche, pieces: [...fiche.pieces.filter((p) => p.num !== 8), { num: 9, aire_m2: 42.1, perimetre_mm: 1, murs: [], photos: [] }] };
const Rm = P.rapprocherPdfPlan(ETAT, ficheManque);
ok(Rm.lignes.find((l) => l.num === 9).texte === "Pièce 9 (42,10 m²) : pièce du PDF non retrouvée." && Rm.sansPdf.length === 1
  && /^Pièce à définir \d \(3,28 m²\) : absente du PDF, pas de photos\.$/.test(Rm.sansPdf[0].texte),
  `pièce dans l'un seulement : « ${Rm.lignes.find((l) => l.num === 9).texte} » / « ${Rm.sansPdf[0].texte} »`);
ok(P.resumeRapprochement(Rm) === "6 pièces dans le PDF · 5 retrouvées dans le plan · 1 non retrouvée · 1 pièce du plan absente du PDF", `résumé : « ${P.resumeRapprochement(Rm)} »`);

// ── 4. DXF seul : rien ne change ─────────────────────────────────────────────
const R0 = P.rapprocherPdfPlan(ETAT, null);
const NIVEAU = { id: "n", libelle: "RDC", hsp_m: 2.67 };
const analyse = analyserPlan(ETAT, IP.niveauMoteur(NIVEAU, 1));
const tous = Object.entries(ETAT.objects).map(([id, o]) => ({ id, ...o }));
ok(!R0.avecPdf && Object.keys(R0.noms).length === 0 && R0.alertes.length === 0, "sans PDF : aucun nom fourni, aucune alerte");
ok(JSON.stringify(AP.resumePlan(ETAT, analyse, { noms: null })) === JSON.stringify(AP.resumePlan(ETAT, analyse))
  && JSON.stringify(AP.piecesEtiquetables(tous, tous, null)) === JSON.stringify(AP.piecesEtiquetables(tous, tous))
  && JSON.stringify(H.lignesHauteurs(ETAT, NIVEAU, { noms: null })) === JSON.stringify(H.lignesHauteurs(ETAT, NIVEAU)),
  "DXF seul : résumé du plan, étiquettes et hauteurs par pièce identiques (« Pièce à définir N »)");
ok(AP.piecesEtiquetables(tous, tous, R.noms).find((e) => e.id === idP5).nom === "Pièce 5" && H.lignesHauteurs(ETAT, NIVEAU, { noms: R.noms }).find((l) => l.id === idP5).nom === "Pièce 5",
  "avec le PDF : « Pièce 5 » sur les étiquettes du plan et dans le tableau des hauteurs");
const BI = lire(`${E}/plan/BlocImport.jsx`);
ok(/lancerImportDxf\(octets, o\)/.test(BI) && /accept="\.dxf"/.test(BI) && /accept="\.pdf"/.test(BI) && /onImporte\(\{ version: v\.version, etat: resultat\.etat, importLigne, fichier: src, message, pdf \}\)/.test(BI),
  "import : DXF par le même chemin ; PDF facultatif, choisi à part et transmis avec le plan importé");

// ── 5. Stockage privé : chemins seulement ────────────────────────────────────
const depots = [];
const stockage = {
  deposer: async (f, dossier) => { const path = `${dossier}/${1797000000000 + depots.length}_${f.name}`; depots.push({ path, f }); return { path }; },
  raison: () => "", url: async (c) => `https://exemple.invalid/signe/${c}?token=fictif`,
  lister: async (d) => ({ fichiers: depots.filter((x) => x.path.startsWith(`${d}/`) && !x.path.slice(d.length + 1).includes("/")).map((x) => ({ nom: x.path.split("/").pop(), chemin: x.path })), erreur: null }),
  telecharger: async (c) => { const x = depots.find((y) => y.path === c); return { blob: { text: async () => (typeof x.f.texte === "string" ? x.f.texte : await x.f.text()) }, erreur: null }; },
};
const env = await D.enregistrerPdfImapper({ etudeId: "e1", niveauId: "n1", entrees, fichierPdf: { name: "releve.pdf", size: 1000 }, date: "2026-12-17T10:00:00Z", stockage });
const dossier = P.dossierPdfNiveau("e1", "n1");
ok(!env.erreur && env.echecs.length === 0 && depots.length === 1 + 60 + 1 && depots.every((x) => x.path.startsWith(`${dossier}/`)),
  `envoi : PDF, 60 photos et la fiche, tous dans le dossier de l'étude (${dossier}/)`);
const texteFiche = JSON.stringify(env.fiche);
ok(!/https?:|token|signedUrl|publicUrl/i.test(texteFiche) && env.fiche.pdf.bucket === "chantier-documents"
  && env.fiche.pieces.every((p) => p.photos.every((x) => x.chemin.startsWith(`${dossier}/photos/`))),
  "fiche du PDF : chemins seulement, aucune URL enregistrée");
const relu = await D.lirePdfNiveau({ etudeId: "e1", niveauId: "n1", stockage });
ok(!relu.erreur && relu.fiche?.pieces.length === 6, "fiche relue dans le stockage du niveau (la plus récente fait foi)");
ok((await D.lirePdfNiveau({ etudeId: "e1", niveauId: "n2", stockage })).fiche === null, "niveau sans PDF : aucune fiche (« Aucun PDF iMapper pour ce niveau »)");
const illisible = await D.lirePdfNiveau({ etudeId: "e1", niveauId: "n1", stockage: { ...stockage, lister: async () => ({ fichiers: [], erreur: "refusé" }) } });
ok(illisible.fiche === null && illisible.erreur === "refusé", "stockage illisible : l'erreur remonte (jamais présentée comme « aucun PDF »)");
ok(P.construireFichePdf({ niveauId: "n", pdf: { ...PDF, chemin: "https://exemple.invalid/x.pdf" }, pieces: [] }).erreurs.length === 1, "un chemin qui ressemble à une URL est refusé");
const refus = await D.enregistrerPdfImapper({ etudeId: "e1", niveauId: "n1", entrees: [{ nom: "x", lecture: {}, images: [] }], fichierPdf: { name: "x.pdf" }, stockage });
ok(refus.erreur && /Pièce #N/.test(refus.erreur), "PDF sans page de pièce : refusé avec la raison");
const SRC_D = lire("src/Division/donnees/pdfImapperDonnees.js");
const ST = lire("src/Renovation/storageChantier.js");
ok(!/\.from\(|\.storage\b|\.rpc\(|createSignedUrl|getPublicUrl/.test(SRC_D) && /import\("\.\.\/\.\.\/Renovation\/storageChantier\.js"\)/.test(SRC_D)
  && /s\.uploadDocumentChantier/.test(SRC_D) && /s\.urlDocumentChantier/.test(SRC_D),
  "couche de données : helpers uniques du stockage privé (storageChantier.js), aucune table, aucune URL publique");
ok(/export async function listerDocumentsChantier[\s\S]*?from\(BUCKET_CHANTIER_DOCS\)/.test(ST) && /export async function telechargerDocumentChantier[\s\S]*?from\(BUCKET_CHANTIER_DOCS\)/.test(ST),
  "storageChantier.js : liste et lecture dans le bucket privé chantier-documents seulement");
ok(!fichiers("supabase/migrations").some((f) => /pdf.imapper|pdf_imapper/i.test(f)), "aucune migration, aucune policy ni droit modifiés");

// ── 6. Noms partagés, photos de la pièce choisie, reprise de la visite ───────
const SRC = (f) => lire(`${E}/${f}`);
ok(/useNomsPdf\(\)/.test(SRC("plan/PlanKonva.jsx")) && /useNomsPdf\(\)/.test(SRC("contraintes/PlanSaisie.jsx")) && /useNomsPdf\(\)/.test(SRC("plan/ResumePlan.jsx"))
  && /useNomsPdf\(\)/.test(SRC("contraintes/FicheObjet.jsx")) && /useNomsPdf\(\)/.test(SRC("contraintes/BlocHauteursPieces.jsx"))
  && /resumePlan\(etat, analyse, \{ noms \}\)/.test(SRC("plan/VuePlan.jsx")) && /<PdfPlanContexte\.Provider value=\{contexte\}>/.test(SRC("plan/PanneauPlan.jsx")),
  "noms « Pièce N » partout : plan, liste et fiche, Contraintes, hauteurs par pièce (PdfPlanContexte)");
ok(/noms: lecture\.noms \?\? null/.test(SRC("etude/avancementEtude.mjs")) && /rapprocherPdfPlan\(b\.version\.etat, pdf\.fiche\)/.test(SRC("etude/useAvancementEtude.js")),
  "barre d'avancement : pièces des blocages nommées d'après le PDF");
ok(/<PhotosPiece key=\{choisi\.id\}/.test(SRC("plan/VuePlan.jsx")) && /photosPiecePlan\(pdf, choisi\.id\)/.test(SRC("plan/VuePlan.jsx")),
  "pièce cliquée (plan ou liste) : ses photos sous sa fiche, en haut de la colonne de droite");
const PH = SRC("plan/PhotosPiece.jsx");
ok(/urlPhotoPdf\(p\.chemin\)/.test(PH) && /ArrowLeft/.test(PH) && /ArrowRight/.test(PH) && /Escape/.test(PH) && /Précédente/.test(PH) && /Suivante/.test(PH) && /aria-modal="true"/.test(PH),
  "photos : vignettes, agrandissement au clic, navigation (boutons et flèches), URL signées à l'affichage");
const BIEN = "11111111-2222-4333-8444-555555555555"; // bien fictif
const rv = RV.rapprocherNiveaux({ niveaux: [{ id: "n1797000000000", libelle: "RDC", ordre: 0, fichiers: {
  dxf: { chemin: `biens/${BIEN}/releve/n1797000000000_1797000000001.dxf`, nom: "plan.dxf" }, pdf: { chemin: `biens/${BIEN}/releve/n1797000000000_1797000000002.pdf`, nom: "devis.pdf" } } }] }, [], {}, BIEN);
ok(rv[0].pdf?.nom === "devis.pdf" && rv[0].dxf?.nom === "plan.dxf", "visite terrain : le PDF iMapper du niveau est proposé avec son DXF");
const BRV = SRC("BlocRepriseVisite.jsx");
ok(/telechargerFichierVisite\(supabase, \{ bienId: bien\.bien\.id, chemin: n\.pdf\.chemin/.test(BRV) && /bucket: "invest-documents"/.test(BRV) && /onImporterPlan\?\.\(n\.niveauId, r\.fichier, pdf\)/.test(BRV),
  "reprise : PDF de la visite téléchargé avec les droits de l'utilisateur (lecture seule), joint à l'import, non recopié");
ok(/pdfExistant: existant/.test(SRC("plan/BlocPdfImapper.jsx")) && /fichierPdf: existant \? null : fichier/.test(SRC("plan/BlocPdfImapper.jsx")),
  "PDF de la visite : seul son chemin dans le stockage du bien est noté ; ses photos sont extraites dans le dossier de l'étude");

// ── 7. Positions des pastilles photo ─────────────────────────────────────────
ok(/ne sont pas reportés sur le plan/.test(P.MSG_POSITIONS_PHOTOS) && /MSG_POSITIONS_PHOTOS/.test(SRC("plan/BlocPdfImapper.jsx")),
  "pastilles photo : non placées sur le plan (aucun repère commun page ↔ plan), et l'écran le dit");

// ── 8. Modules purs, composants courts, journal, workflow ────────────────────
const pur = lire(`${E}/plan/pdfImapperPlan.mjs`).replace(/\/\/[^\n]*/g, "");
ok(!/supabase|Date\.now|new Date|Math\.random|window\.|document\.|fetch\(/.test(pur) && SRC("plan/pdfImapperPlan.js").trim() === 'export * from "./pdfImapperPlan.mjs";',
  "pdfImapperPlan.mjs : module pur, façade .js");
for (const f of ["plan/BlocImport.jsx", "plan/BlocPdfImapper.jsx", "plan/PhotosPiece.jsx", "plan/PanneauPlan.jsx", "plan/VuePlan.jsx", "plan/ResumePlan.jsx", "plan/PlanKonva.jsx", "BlocRepriseVisite.jsx"]) {
  const n = SRC(f).split("\n").length;
  ok(n <= 250, `${f} : ${n} lignes (composant court)`);
}
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-17" && /PDF iMapper/.test(x.titre));
ok(j && j.pages?.some((p) => p.id === "plan_v2") && /Pièce 1/.test(j.quoi) && /photos/.test(j.comment), "journal des mises à jour : entrée du 17/12/2026");
const WF = lire(".github/workflows/verifications.yml");
const rapides2 = WF.slice(WF.indexOf("  rapides-2:"), WF.indexOf("  rapides-3:"));
ok((WF.match(/node scripts\/verif-plan-pdf-imapper\.mjs/g) || []).length === 1 && /run: node scripts\/verif-plan-pdf-imapper\.mjs/.test(rapides2),
  "workflow : une étape du lot rapides-2");

console.log(`\n${nb} vérifications « PDF iMapper dans Profero Plan » réussies (relevé de référence du dépôt ; variantes : exemple issu des tests, données fictives).`);
