#!/usr/bin/env node
// Vérifie le projet « Scanner un document » :
//  - tâche 1 : la page « Saisie commande » s'appelle « Scanner un document »
//    partout où l'utilisateur voit son nom, SANS changer qui y a accès
//    (identifiant capture-cmd et listes de rôles par défaut inchangés) ;
//  - tâche 2 : un administrateur y scanne une facture de chantier, enregistrée
//    « à rapprocher » par le MÊME circuit que Rapprochement factures (module
//    partagé factureScannee.mjs / factureScanneeDonnees.js) ; valeur illisible
//    jamais 0 ; doublon refusé ; les autres rôles ne voient aucun nouveau choix.
// Fichiers source et module pur (données fictives) : aucun réseau, aucune base.
//   node scripts/verif-scanner-document.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const NOM = "Scanner un document";
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

const acces = lire("src/access.js");
const bloc = (src, debut, fin) => src.slice(src.indexOf(debut), src.indexOf(fin, src.indexOf(debut)));

test("1. Réglages → Accès : la page capture-cmd s'appelle « Scanner un document »", () => {
  const pages = bloc(acces, "export const PAGES_RENOVATION", "export const PAGES_INVEST");
  const m = pages.match(/\{\s*id:\s*"capture-cmd",\s*label:\s*"([^"]*)"\s*\}/);
  assert.ok(m, "entrée capture-cmd introuvable dans PAGES_RENOVATION");
  assert.equal(m[1], NOM);
});

test("2. Accès inchangé : capture-cmd par défaut pour admin et conducteur seulement", () => {
  const matrice = bloc(acces, "export const ROLE_PAGES_DEFAULT_RENOVATION", "export const ROLE_PAGES_DEFAULT_INVEST");
  const roles = [...matrice.matchAll(/^\s{2}(\w+):\s*\[([\s\S]*?)\]/gm)];
  assert.ok(roles.length >= 6, `rôles lus : ${roles.length}`);
  const avec = roles.filter(([, , liste]) => /"capture-cmd"/.test(liste)).map(([, r]) => r);
  assert.deepEqual(avec, ["admin", "conducteur"]);
});

test("3. Menus bureau et mobile : libellés « Scanner un document » (court : « Scanner »)", () => {
  const nav = lire("src/Renovation/Navigation.jsx");
  const lignes = nav.split("\n").filter((l) => /id:"capture-cmd"/.test(l));
  assert.equal(lignes.length, 2, "deux entrées capture-cmd (barre du bas + barre latérale)");
  assert.ok(lignes.some((l) => /label:"Scanner",\s*longLabel:"Scanner un document"/.test(l)), "barre du bas (téléphone)");
  assert.ok(lignes.some((l) => /label:"Scanner un document"\s*\}/.test(l)), "barre latérale (ordinateur)");
});

test("4. Titre de la page et de son aide", () => {
  assert.match(lire("src/Renovation/CaptureCommandeMobile.jsx"), /<Header titre="Scanner un document" \/>/);
  const aide = lire("src/Renovation/PageAide.jsx");
  const entree = aide.slice(aide.indexOf('"capture-cmd": {'), aide.indexOf('"capture-cmd": {') + 200);
  assert.match(entree, /titre: "Scanner un document",/);
});

test("5. Plus aucun texte visible « Saisie commande » dans les écrans qui y renvoient", () => {
  for (const f of [
    "src/Renovation/CaptureCommandeMobile.jsx",
    "src/Renovation/Navigation.jsx",
    "src/Renovation/RapprochementFactures.jsx",
    "src/Renovation/OngletTicketsCaisse.jsx",
    "src/Renovation/PagePlanningCommandes.jsx",
    "src/Renovation/ticketsCaisseDonnees.js",
    "src/Renovation/PageAide.jsx",
    "src/access.js",
  ]) {
    lire(f).split("\n").forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return; // commentaire
      const code = l.replace(/\s\/\/\s.*$/, "");                               // commentaire en fin de ligne
      assert.ok(!/Saisie commande|Saisie d'une commande/.test(code), `${f}:${i + 1} : ${t.slice(0, 120)}`);
    });
  }
});

test("6. Branché dans le workflow factures-v2 ; entrée au Journal des MAJ", () => {
  const wf = lire(".github/workflows/factures-v2.yml");
  assert.match(wf, /node scripts\/verif-scanner-document\.mjs/);
  assert.match(wf, /'scripts\/verif-scanner-document\.mjs'/);
  const journal = lire("src/Renovation/journalMaj.js");
  assert.match(journal, /\{ id: "capture-cmd", label: "Scanner un document" \}/);
  assert.match(journal, /s'appelle maintenant « Scanner un document »/);
});

// ─── TÂCHE 2 : facture de chantier scannée par un administrateur ─────────────
// Exemples issus des tests, données fictives.
const F = await import("../src/Renovation/factureScannee.mjs");
const D = await import("../src/Renovation/documentAchatScanne.mjs");
const sansCommentaires = (src) => src.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");

test("7. seul l'administrateur peut scanner une facture", () => {
  assert.equal(F.peutScannerFacture({ role: "admin" }), true);
  for (const role of ["conducteur", "ouvrier", "comptable", "commercial", "super_admin", undefined]) {
    assert.equal(F.peutScannerFacture(role ? { role } : null), false, String(role));
  }
});

test("8. ligne « à rapprocher » identique à celle de Rapprochement factures ; illisible → null, jamais 0", () => {
  const extraction = { montant_tva: "20,00", montant_ttc: null, date_echeance: "2026-12-31" };
  const l = F.ligneFactureARapprocher({
    fournisseur: { id: "f-fictif", nom: "NEGOCE FICTIF" },
    valeurs: { numero: "FAC-001", date_facture: "2026-12-01", periode: "", montant_ht: "" },
    fichiers: ["factures/a.jpg"], extraction, fraisHt: 0, saisiPar: "Admin test",
  });
  assert.equal(l.statut, "a_rapprocher");
  assert.equal(l.statut_rapprochement, "a_rapprocher");
  assert.equal(l.montant_ht, null, "montant HT illisible : null, jamais 0");
  assert.equal(l.montant_ttc, null, "TTC illisible : null, jamais 0");
  assert.equal(l.montant_tva, 20);
  assert.deepEqual(l.fichiers, ["factures/a.jpg"]);
  assert.equal(l.photo_url, null);
  assert.equal(l.saisi_par, "Admin test");
  assert.equal(l.date_echeance, "2026-12-31");
  assert.ok(!("nature" in l), "nature par défaut de la table (chantier), comme avant");
  assert.equal(F.ligneFactureARapprocher({ fournisseur: { id: "f", nom: "N" }, valeurs: { numero: "1" }, extraction: { a: 1 }, factureUnitaire: true }).extraction.facture_unitaire, true);
  assert.throws(() => F.ligneFactureARapprocher({ fournisseur: { id: "" }, valeurs: { numero: "1" } }), /Fournisseur non reconnu/);
  assert.throws(() => F.ligneFactureARapprocher({ fournisseur: { id: "f" }, valeurs: { numero: "  " } }), /Numéro de facture obligatoire/);
});

test("9. champs illisibles signalés ; n° de TVA de Profero jamais pris pour celui du fournisseur", () => {
  assert.deepEqual(F.champsIllisibles({ numero: "", date_facture: "", montant_ht: "" }, { montant_ttc: null }), ["n° de facture", "date", "montant HT", "montant TTC"]);
  assert.deepEqual(F.champsIllisibles(F.valeursFactureLue({ numero: "X", date_facture: "2026-12-01", montant_ht: 0 }), { montant_ttc: 0 }), [], "0 lu = 0, pas illisible");
  assert.equal(F.valeursFactureLue({ montant_ht: null }).montant_ht, "");
  assert.equal(F.tvaFournisseurLue({ tva_fournisseur: "FR 52 921024584" }), "");
  assert.equal(F.tvaFournisseurLue({ tva_fournisseur: "FR11111111111" }), "FR11111111111");
  assert.equal(F.tvaFournisseurLue({ tva_fournisseur: "FR11111111111" }, { fournisseur: { id: "x" }, tva: "FR22222222222" }), "FR22222222222");
  assert.equal(F.toNum(""), null);
  assert.equal(F.toNum("1 234,50"), 1234.5);
});

test("10. alerte « ressemble à une facture » : message admin dédié, message des autres rôles inchangé", () => {
  const r = D.classerDocumentScanne({ lecture: { doc_type: "facture", indice_type: "FACTURE N° 1" } });
  const a = r.alertes.find((x) => x.code === "ressemble_facture");
  assert.ok(a);
  assert.match(a.message, /Une facture se traite dans « Rapprochement factures »/);
  assert.match(D.messageFactureAdmin(a), /enregistre-la comme facture/);
  assert.match(D.messageFactureAdmin(a), /FACTURE N° 1/);
});

test("11. un seul circuit : les deux écrans appellent le même enregistrement et la même lecture", () => {
  const donnees = sansCommentaires(lire("src/Renovation/factureScanneeDonnees.js"));
  assert.match(donnees, /storage\.from\("factures-privees"\)\.upload\(path, file, \{ upsert: false \}\)/);
  assert.match(donnees, /\.eq\("fournisseur_id", ligne\.fournisseur_id\)\.ilike\("numero"/);
  assert.match(donnees, /from\("factures"\)\.insert\(ligne\)/);
  assert.ok(!/facture_bl|facture_frais|commande_lignes|commandes"/.test(donnees), "aucun lien BL, frais ni coût chantier écrit ici");
  const rf = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  const cm = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  for (const [nom, src] of [["Rapprochement factures", rf], ["Scanner un document", cm]]) {
    assert.match(src, /from "\.\/factureScanneeDonnees"/, nom);
    assert.match(src, /enregistrerFactureARapprocher\(\{/, nom);
    assert.match(src, /lireFacture\(photos\.map\(p => p\.file\), fournisseurs\)/, nom);
    assert.match(src, /deposerFichierFacture\(p\.file, "factures"\)/, nom);
  }
  assert.ok(!/statut: "a_rapprocher", statut_rapprochement: "a_rapprocher"/.test(rf + cm), "plus aucune insertion de facture « à rapprocher » en direct dans les écrans");
  assert.ok(!/from\("factures"\)\.insert/.test(cm), "Scanner un document n'insère jamais de facture en direct");
});

test("12. Scanner un document : choix « Facture » et bouton réservés à l'administrateur", () => {
  const cm = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  assert.match(cm, /const estAdmin = peutScannerFacture\(profil\);/);
  assert.match(cm, /\{estAdmin && \(\s*<div style=\{card\}>\s*<label style=\{labelStyle\}>Document<\/label>/);
  assert.match(cm, /\{a\.code === "ressemble_facture" && estAdmin && \(/);
  assert.match(cm, /if \(step === "facture" && estAdmin\) \{/);
  assert.match(cm, /if \(!estAdmin \|\| !photos\.length\) return;/);
  assert.match(cm, /MESSAGE_FACTURE_ENREGISTREE/);
  assert.match(F.MESSAGE_FACTURE_ENREGISTREE, /à rapprocher dans « Rapprochement factures »/);
  assert.match(cm, /Rien n'a été créé\./);
  const journal = lire("src/Renovation/journalMaj.js");
  assert.match(journal, /scanner une facture de chantier/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`ok   ${nom}`); } catch (e) { ko++; console.error(`KO   ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications`);
process.exit(ko ? 1 : 0);
