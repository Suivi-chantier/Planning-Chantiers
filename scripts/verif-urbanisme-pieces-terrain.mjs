// scripts/verif-urbanisme-pieces-terrain.mjs — Les pièces terrain bloquent la
// transmission d'une FDU au pôle urbanisme.
//
// Décision de Matthieu (14/12/2026) : pour que Camille dépose sans renvoyer
// quelqu'un sur place, le commercial / l'équipe terrain DOIT fournir avant de
// transmettre :
//   • les cotes de l'ouverture existante ET de la menuiserie neuve, ligne par ligne ;
//   • le visuel de chaque modèle posé (photo de la réf. ou fiche produit) ;
//   • ce qui comble la différence quand l'ouverture est plus grande ;
//   • (le schéma d'emplacement est GÉNÉRÉ depuis le tableau : il n'est plus exigé
//     en pièce jointe, voir verif-urbanisme-schema.mjs) ;
//   • une photo de face de chaque façade (principale, arrière, deux pignons) ;
//   • un plan coté par niveau, avec les futures découpes.
//
// Le dossier de test est construit champ par champ (données fictives) ; on
// retire ensuite UN élément à la fois et on vérifie que la transmission se
// referme — sinon le test ne prouverait rien.
//
// Usage :  node scripts/verif-urbanisme-pieces-terrain.mjs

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

const dossier = mkdtempSync(join(tmpdir(), "verif-urba-terrain-"));
const stub = join(dossier, "supabase-stub.js");
writeFileSync(stub, "export const supabase = { from: () => ({}), storage: { from: () => ({}) } };\n");
const stubMail = join(dossier, "email-stub.js");
writeFileSync(stubMail, "export const envoyerEmailApi = async () => ({ ok:true });\n");
const sortie = join(dossier, "store.mjs");
await esbuild.build({
  entryPoints: ["src/Invest/urbanismeStore.js"],
  outfile: sortie, bundle: true, format: "esm", platform: "neutral", logLevel: "silent",
  plugins: [{
    name: "stubs",
    setup(build) {
      build.onResolve({ filter: /(^|\/)supabase$/ }, () => ({ path: stub }));
      build.onResolve({ filter: /(^|\/)emailApi$/ }, () => ({ path: stubMail }));
    },
  }],
});
const S = await import(sortie);

const fichier = (n) => [{ path:`urbanisme/test/${n}.jpg`, nom:`${n}.jpg`, type:"image/jpeg", taille:1000 }];
const TERRAIN = ["plans_niveaux", "photo_facade_principale", "photo_facade_arriere",
  "photo_pignon_1", "photo_pignon_2"];

// Dossier complet — exemple issu des tests, données fictives.
function dossierComplet() {
  const d = S.urbaDossierVide({});
  Object.assign(d.identification, {
    reference:"FDU-TEST", entite:"Profero Invest", commercial:"Test", date_demande:"2026-12-01",
    date_max_depot:"2027-01-31", origine_contrainte:"Date compromis", date_travaux:"2027-04-01",
    deja_proprietaire:"Oui",
  });
  Object.assign(d.demandeur.societe, {
    denomination:"SCI Fictive", forme:"SCI", siret:"12345678901234", adresse_siege:"1 rue A",
    representant:"M. Fictif", qualite:"Gérant", telephone:"0600000000",
  });
  Object.assign(d.bien, {
    adresse:"1 rue Fictive", commune:"Angers", abf:"Non", copro:"Non", occupation:"Vacant",
    assainissement:"Collectif", contact_nom:"M. Fictif", contact_tel:"0600000000",
    cadastre:[{ id:"p1", section:"AB", numero:"1", surface:"100" }],
  });
  d.nature.natures = ["menuiseries"];
  d.nature.autorisation = "DP";
  d.facade.lignes = [{
    id:"l1", facade:"Façade principale", niveau:"RDC", allege:"90", distance_angle:"150", piece:"Séjour", existant:"Fenêtre bois", projete:"Fenêtre PVC",
    ouv_largeur:"120", ouv_hauteur:"140", largeur:"120", hauteur:"140", comblement:"",
    materiau:"PVC", couleur:"RAL 7016", type_ouverture:"À la française", modele:"Réf. X", visuels:fichier("visuel"),
  }];
  d.facade.vitrage = "4/16/4"; d.facade.volets = "Roulants";
  for (const v of S.URBA_VUES_FACADE) {
    d.facade.vues[v.id] = { largeur:"9,5", hauteur_egout:"6,2", hauteur_faitage:"9", niveaux:"R+1",
      materiau:"Enduit ton pierre", couverture:"Ardoise", sans_objet:false, motif:"" };
  }
  d.complement = "RAS";
  Object.assign(d.validation, { commercial_nom:"Test", commercial_date:"2026-12-01", commercial_visa:"T" });
  for (const id of TERRAIN) d.pieces[id] = { statut:"recue", fichiers:fichier(id) };
  return d;
}

const comp = S.urbaCompletude(dossierComplet());
verifie("le dossier de test est complet et transmissible", comp.transmissible === true,
  comp.manquants.map(m => m.label).join(" · "));

for (const id of TERRAIN) {
  const d = dossierComplet();
  d.pieces[id] = { statut:"a_produire", fichiers:[] };
  verifie(`sans « ${id} », la FDU n'est plus transmissible`, S.urbaCompletude(d).transmissible === false);
}

{
  const d = dossierComplet();
  d.pieces.photo_facade_principale = { statut:"recue", fichiers:[] };
  verifie("statut « Reçue » sans fichier ni lien ne suffit pas pour une pièce terrain",
    S.urbaCompletude(d).transmissible === false);
  d.pieces.photo_facade_principale = { statut:"recue", fichiers:[], lien:"https://drive.google.com/x" };
  verifie("un lien Drive suffit", S.urbaCompletude(d).transmissible === true);
}
{
  const d = dossierComplet();
  d.pieces.photo_pignon_2 = { statut:"sans_objet", fichiers:[] };
  verifie("pignon « Sans objet » sans justification : bloqué", S.urbaCompletude(d).transmissible === false);
  d.pieces.photo_pignon_2.commentaire = "Pignon mitoyen";
  verifie("pignon « Sans objet » justifié : accepté", S.urbaCompletude(d).transmissible === true);
}
for (const champ of ["ouv_largeur", "ouv_hauteur", "largeur", "hauteur", "modele"]) {
  const d = dossierComplet();
  d.facade.lignes[0][champ] = "";
  verifie(`ligne sans « ${champ} » : bloqué`, S.urbaCompletude(d).transmissible === false);
}
{
  const d = dossierComplet();
  d.facade.lignes[0].visuels = [];
  const c = S.urbaCompletude(d);
  verifie("ligne sans visuel du modèle : bloqué", c.transmissible === false);
  verifie("le manque est nommé (n° de menuiserie + visuel)",
    c.manquants.some(m => /Menuiserie n°1/.test(m.label) && /visuel/.test(m.label)));
}
{
  const d = dossierComplet();
  d.facade.lignes[0].ouv_largeur = "140";
  verifie("ouverture plus large que la menuiserie : comblement exigé", S.urbaComblementRequis(d.facade.lignes[0]) === true
    && S.urbaCompletude(d).transmissible === false);
  d.facade.lignes[0].comblement = "Enduit (teinte façade)";
  verifie("comblement renseigné : accepté", S.urbaCompletude(d).transmissible === true);
  d.facade.lignes[0].ouv_largeur = "120"; d.facade.lignes[0].comblement = "";
  verifie("mêmes cotes : pas de comblement exigé", S.urbaComblementRequis(d.facade.lignes[0]) === false);
  d.facade.lignes[0].hauteur = "";
  verifie("cote manquante : on ne conclut pas sur le comblement", S.urbaComblementRequis(d.facade.lignes[0]) === false);
}
{
  // Les pièces produites par le pôle (cadastre…) ne bloquent toujours pas la transmission.
  const c = S.urbaCompletude(dossierComplet());
  verifie("les pièces du pôle restent non bloquantes (transmissible mais pas déposable)",
    c.transmissible === true && c.deposable === false && c.pieces.every(p => !p.terrain));
}
{
  const d = dossierComplet();
  d.nature.natures = ["cloture"];
  const ex = S.urbaExigences(d);
  verifie("photos de face exigées sur tout dossier, même sans façade modifiée",
    S.URBA_PIECES_PHOTOS_FACADES.every(id => ex.find(p => p.id === id)?.requis));
  verifie("schéma d'emplacement non exigé sans modification de façade",
    ex.find(p => p.id === "schema_menuiseries")?.requis === false);
}
{
  const ex = S.urbaExigences(dossierComplet());
  verifie("croquis d'emplacement facultatif même avec façade modifiée (le schéma est généré)",
    ex.find(p => p.id === "schema_menuiseries")?.requis === false);
}

// ── Mesures des façades et placement des menuiseries ─────────────────────
for (const champ of ["allege", "distance_angle"]) {
  const d = dossierComplet();
  d.facade.lignes[0][champ] = "";
  const c = S.urbaCompletude(d);
  verifie(`ligne sans « ${champ} » : bloqué, et nommé`, c.transmissible === false
    && c.manquants.some(m => /Menuiserie n°1/.test(m.label)));
}
{
  const d = dossierComplet();
  d.facade.lignes[0].allege = "0";
  verifie("allège à 0 (porte) acceptée", S.urbaCompletude(d).transmissible === true);
  d.facade.lignes[0].allege = ""; d.facade.lignes[0].distance_angle = "";
  d.facade.lignes[0].facade = "Toiture";
  verifie("fenêtre de toit : allège et distance non exigées", S.urbaCompletude(d).transmissible === true);
}
for (const v of ["principale", "arriere", "pignon_1", "pignon_2"]) {
  const d = dossierComplet();
  d.facade.vues[v].hauteur_egout = "";
  const c = S.urbaCompletude(d);
  verifie(`façade « ${v} » sans hauteur à l'égout : bloqué`, c.transmissible === false
    && c.manquants.some(m => /égout/.test(m.label)));
}
{
  const d = dossierComplet();
  d.facade.vues.pignon_2 = { sans_objet:true, motif:"" };
  verifie("pignon « Sans objet » sans motif : bloqué", S.urbaCompletude(d).transmissible === false);
  d.facade.vues.pignon_2.motif = "Mitoyen";
  verifie("pignon « Sans objet » justifié : accepté", S.urbaCompletude(d).transmissible === true);
}
{
  const d = dossierComplet();
  d.nature.natures = ["cloture"];
  d.facade.vues = {};
  verifie("mesures de façade non exigées sans modification de façade", S.urbaCompletude(d).transmissible === true);
}
{
  const vierge = S.urbaDossierVide({});
  verifie("un nouveau dossier contient les 4 vues de façade, vides",
    S.URBA_VUES_FACADE.every(v => vierge.facade.vues[v.id] && vierge.facade.vues[v.id].largeur === ""));
}

console.log(`\n${passes} vérification(s) réussie(s), ${echecs} échec(s).`);
process.exit(echecs ? 1 : 0);
