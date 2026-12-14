// scripts/verif-urbanisme-dossier-ia.mjs — « Dossier pour l'IA » d'une fiche urbanisme.
//
// Le PDF est fait pour être LU par une IA (Claude, ChatGPT). Ce qui compte
// donc, c'est ce qu'on peut en extraire comme texte. Ce script :
//   1. construit le contenu depuis un dossier fictif, avec le VRAI store
//      (complétude, pièces) — exemple issu des tests, données fictives ;
//   2. vérifie les règles : pièces à produire selon la nature, instructions,
//      manques écrits en clair (jamais une valeur supposée), légendes ;
//   3. rend le PDF avec jsPDF, puis relit sa couche texte avec pdf.js : les
//      cotes doivent s'y retrouver telles quelles, accents compris.
//
// Usage : node scripts/verif-urbanisme-dossier-ia.mjs   (après npm ci)

import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const esbuild = require("esbuild");

let passes = 0, echecs = 0;
function verifie(nom, ok, detail = "") {
  if (ok) { passes++; console.log(`  ✓ ${nom}`); }
  else { echecs++; console.log(`  ✗ ${nom}${detail ? `\n      ${detail}` : ""}`); }
}

// ── Store bundlé, supabase et e-mail remplacés par des substituts inertes ──
const dossier = mkdtempSync(join(tmpdir(), "verif-urba-ia-"));
const stub = join(dossier, "supabase-stub.js");
writeFileSync(stub, "export const supabase = { from: () => ({}), storage: { from: () => ({}) } };\n");
const stubMail = join(dossier, "email-stub.js");
writeFileSync(stubMail, "export const envoyerEmailApi = async () => ({ ok:true });\n");
const sortie = join(dossier, "store.mjs");
await esbuild.build({
  entryPoints:["src/Invest/urbanismeStore.js"], outfile:sortie, bundle:true, format:"esm",
  platform:"neutral", logLevel:"silent",
  plugins:[{ name:"stubs", setup(build) {
    build.onResolve({ filter:/(^|\/)supabase$/ }, () => ({ path:stub }));
    build.onResolve({ filter:/(^|\/)emailApi$/ }, () => ({ path:stubMail }));
  } }],
});
const S = await import(sortie);
const IA = await import("../src/Invest/urbanismeDossierIA.mjs");
const { rendreDossierIAPdf } = await import("../src/Invest/urbanismeDossierIAPdf.mjs");
const { jsPDF } = await import("jspdf");

// ── Dossier fictif ─────────────────────────────────────────────────────────
const d = S.urbaDossierVide({});
Object.assign(d.bien, { adresse:"12 rue Fictive", code_postal:"49000", commune:"Angers", abf:"Non",
  cadastre:[{ id:"p1", section:"AB", numero:"123", surface:"240" }] });
d.nature.natures = ["menuiseries", "division"];
d.nature.autorisation = "DP";
d.facade.lignes = [{
  id:"l1", facade:"Façade principale", niveau:"RDC", piece:"Séjour", existant:"Porte bois", projete:"Porte alu",
  ouv_largeur:"100", ouv_hauteur:"215", largeur:"90", hauteur:"215", comblement:"Enduit (teinte façade)",
  allege:"0", distance_angle:"60", materiau:"Alu", couleur:"RAL 7016", type_ouverture:"Porte", modele:"Réf. ZX-90",
  visuels:[{ path:"urbanisme/x/v1.jpg", nom:"devis.jpg", type:"image/jpeg" }],
}];
d.facade.vues.principale = { largeur:"8,6", hauteur_egout:"6,2", hauteur_faitage:"9,1", niveaux:"R+1",
  materiau:"Enduit ton pierre", couverture:"Ardoise", sans_objet:false, motif:"" };
d.pieces.photo_facade_principale = { statut:"recue", fichiers:[{ path:"urbanisme/x/f1.jpg", nom:"facade.jpg", type:"image/jpeg" }] };

const params = {
  reference:"FDU-TEST", statut:"Brouillon",
  naturesLabels:["Changement de menuiseries", "Division de logement(s)"],
  comp:S.urbaCompletude(d), exigences:S.urbaExigences(d),
  vuesFacade:S.URBA_VUES_FACADE, mesuresFacade:S.URBA_MESURES_FACADE,
  piecesPhotosParVue:{ principale:"photo_facade_principale", arriere:"photo_facade_arriere", pignon_1:"photo_pignon_1", pignon_2:"photo_pignon_2" },
};
const blocs = IA.contenuDossierIA(d, params);
const texte = IA.dossierIATexte(blocs);

// ── Règles du contenu ─────────────────────────────────────────────────────
const pieces = IA.piecesAProduire(d);
const codes = pieces.map(p => p.code);
verifie("DP menuiseries + division : DP1, DP2, DP4, DP5, DP6, DP7, DP8 et plans de niveaux",
  ["DP1", "DP2", "DP4", "DP5", "DP6", "DP7", "DP8"].every(c => codes.includes(c)) && !codes.includes("DP3")
  && pieces.some(p => p.id === "niveaux"), codes.join(","));
verifie("plan de situation et photos d'environnement : « à récupérer », pas produits par l'IA",
  pieces.filter(p => ["situation", "photo_proche", "photo_lointain"].includes(p.id)).every(p => p.ia === false));
{
  const pc = S.urbaDossierVide({}); pc.nature.natures = ["extension"]; pc.nature.autorisation = "PC"; pc.nature.pc_maison_individuelle = true;
  const c = IA.piecesAProduire(pc).map(p => p.code);
  verifie("permis maison individuelle : numérotation PCMI, coupe exigée pour une extension", c.includes("PCMI3") && c.includes("PCMI1"));
}
verifie("instructions : interdiction d'inventer une mesure", texte.includes("N'invente jamais une mesure"));
verifie("instructions : numérotation des menuiseries conservée", texte.includes("numérotation des menuiseries"));
verifie("manques écrits en clair (façade arrière non relevée)", /Façade arrière : .*égout/.test(texte));
verifie("mesure absente affichée « NON RELEVÉ », jamais une valeur supposée", texte.includes("NON RELEVÉ"));
verifie("menuiserie n°1 : cotes ouverture et neuve", texte.includes("100 × 215") && texte.includes("90 × 215"));
verifie("menuiserie n°1 : comblement, allège 0, distance 60", texte.includes("Enduit (teinte façade)") && texte.includes("0 / 60"));
verifie("légende de la photo de face avec ses mesures",
  blocs.some(b => b.t === "image" && /Façade principale \(largeur 8,6/.test(b.legende)));
verifie("légende du visuel avec numéro et référence",
  blocs.some(b => b.t === "image" && b.legende.includes("menuiserie n°1") && b.legende.includes("Réf. ZX-90")));
verifie("le schéma figure dans les annexes", blocs.some(b => b.t === "image" && b.ref.type === "schema"));
verifie("texte WinAnsi : flèche et émoji remplacés, accents conservés",
  IA.texteWinAnsi("Existant → projeté ✓ élévation 📐") === "Existant -> projeté OK élévation ");
verifie("nom de fichier sans accent ni espace", IA.nomFichierDossierIA(d) === "12_rue_Fictive_DOSSIER-IA.pdf", IA.nomFichierDossierIA(d));

// ── Rendu PDF + relecture de la couche texte ─────────────────────────────
// Image de test : JPEG 1×1 blanc. Le visuel de la menuiserie est volontairement
// absent pour vérifier que le PDF le signale.
const JPEG_1PX = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
const images = new Map([
  ["schema", [{ dataUrl:JPEG_1PX, largeur:400, hauteur:300, format:"JPEG" }]],
  ["urbanisme/x/f1.jpg", [{ dataUrl:JPEG_1PX, largeur:1600, hauteur:1200, format:"JPEG" }]],
]);
let octets;
try {
  octets = rendreDossierIAPdf(jsPDF, blocs, images).output("arraybuffer");
  verifie("le PDF est produit", octets.byteLength > 2000, `${octets.byteLength} octets`);
} catch (e) {
  verifie("le PDF est produit", false, e.stack || String(e));
}

if (octets) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdf = await pdfjs.getDocument({ data:new Uint8Array(octets), useSystemFonts:true, disableFontFace:true }).promise;
  let lu = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    const c = await (await pdf.getPage(i)).getTextContent();
    lu += c.items.map(x => x.str).join(" ") + "\n";
  }
  const plat = lu.replace(/\s+/g, " ");
  verifie("couche texte : instructions lisibles par l'IA", plat.includes("invente jamais une mesure"));
  verifie("couche texte : cotes exactes « 100 × 215 »", plat.includes("100 × 215"), plat.slice(0, 300));
  verifie("couche texte : accents conservés (« Façade », « allège »)", plat.includes("Façade") && /allège/i.test(plat));
  verifie("couche texte : « NON RELEVÉ » présent", plat.includes("NON RELEVÉ"));
  verifie("image absente signalée en toutes lettres", plat.includes("Image non incluse") && plat.includes("devis.jpg"));
  verifie("pages numérotées pour que l'IA puisse les citer", /page 1\/\d+/.test(plat));
  verifie("annexes sur des pages séparées (au moins 4 pages)", pdf.numPages >= 4, String(pdf.numPages));
}

console.log(`\n${passes} vérification(s) réussie(s), ${echecs} échec(s).`);
process.exit(echecs ? 1 : 0);
