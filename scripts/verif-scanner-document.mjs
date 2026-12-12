#!/usr/bin/env node
// Vérifie le projet « Scanner un document » :
//  - tâche 1 : la page « Saisie commande » s'appelle « Scanner un document »
//    partout où l'utilisateur voit son nom, SANS changer qui y a accès
//    (identifiant capture-cmd et listes de rôles par défaut inchangés) ;
//  - tâche 2 : un administrateur y scanne une facture de chantier, enregistrée
//    « à rapprocher » par le MÊME circuit que Rapprochement factures (module
//    partagé factureScannee.mjs / factureScanneeDonnees.js) ; valeur illisible
//    jamais 0 ; doublon refusé ; les autres rôles ne voient aucun nouveau choix ;
//  - tâche 3 : un administrateur choisit « Chantier » ou « Frais généraux »
//    pour un ticket ou une facture ; frais généraux = mêmes enregistrements que
//    Rapprochement factures (tickets : ticketsCaisseDonnees.js, factures :
//    facturesFraisGenerauxDonnees.js), jamais dans un coût chantier ni
//    l'encours ; les autres rôles restent sur le circuit habituel ;
//  - tâche 4 : nouvelle présentation de l'accueil (bandeau, bouton « Scanner
//    un document », historique en tableau / cartes, filtres rapides) ;
//    factures et frais généraux listés pour l'administrateur en LECTURE
//    SEULE, sans recalcul ; états chargement / erreur / vide / aucun résultat
//    distincts ; aucun enregistrement nouveau.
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
  // Tâche 4 : l'accueil porte le titre dans le bandeau (MobileHero) ; les écrans de saisie gardent leur en-tête.
  const capture = lire("src/Renovation/CaptureCommandeMobile.jsx");
  const accueil = capture.slice(capture.indexOf('if (step === "home") {'), capture.indexOf('if (step === "setup") {'));
  assert.match(accueil, /<MobileHero accent=\{acc\.accent\}[\s\S]*?title="Scanner un document"/);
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
    "src/Renovation/SaisieTicketFraisGeneraux.jsx",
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
  const wf = lire(".github/workflows/verifications.yml");
  assert.match(wf, /node scripts\/verif-scanner-document\.mjs/);
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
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

// ─── TÂCHE 3 : frais généraux (administrateurs) ──────────────────────────────
// Exemples issus des tests, données fictives.
const FG = await import("../src/Renovation/facturesFraisGeneraux.mjs");

test("13. circuit : chantier / frais généraux pour l'admin ; non-admin toujours sur le circuit habituel", () => {
  const admin = { role: "admin" };
  assert.equal(F.circuitScan({ profil: admin, typeScan: "achat", destination: F.DESTINATION_CHANTIER }), F.CIRCUIT_ACHAT);
  assert.equal(F.circuitScan({ profil: admin, typeScan: "achat", destination: F.DESTINATION_FRAIS_GENERAUX }), F.CIRCUIT_TICKET_FG);
  assert.equal(F.circuitScan({ profil: admin, typeScan: "facture", destination: F.DESTINATION_CHANTIER }), F.CIRCUIT_FACTURE_CHANTIER);
  assert.equal(F.circuitScan({ profil: admin, typeScan: "facture", destination: F.DESTINATION_FRAIS_GENERAUX }), F.CIRCUIT_FACTURE_FG);
  for (const role of ["conducteur", "ouvrier", "comptable", "commercial", "super_admin", undefined]) {
    for (const typeScan of ["achat", "facture"]) for (const destination of [F.DESTINATION_CHANTIER, F.DESTINATION_FRAIS_GENERAUX]) {
      assert.equal(F.circuitScan({ profil: role ? { role } : null, typeScan, destination }), F.CIRCUIT_ACHAT, `${role} ${typeScan} ${destination}`);
    }
    assert.equal(F.peutScannerFraisGeneraux(role ? { role } : null), false);
  }
  assert.equal(F.peutScannerFraisGeneraux(admin), true);
  assert.equal(F.circuitScan(), F.CIRCUIT_ACHAT);
});

test("14. facture de frais généraux : valeurs lues, illisible vide (jamais 0) et signalé ; HT, n°, date obligatoires", () => {
  const v = FG.valeursFactureFgDepuisLecture({ numero: "FG-001", date_facture: "2026-12-01", montant_ht: 100, montant_tva: null, montant_ttc: 0 });
  assert.deepEqual(v, { numero: "FG-001", date_facture: "2026-12-01", date_echeance: "", montant_ht: "100", montant_tva: "", montant_ttc: "0", categorie_fg: "", notes: "" });
  assert.deepEqual(F.champsIllisiblesFactureFg(v), ["TVA"], "0 lu = 0, pas illisible ; TVA non lue signalée");
  assert.deepEqual(F.champsIllisiblesFactureFg(FG.valeursFactureFgDepuisLecture(null)), ["n° de facture", "date", "montant HT", "TVA", "montant TTC"]);
  const ligne = FG.ligneFactureFg({ ...v, fournisseur_id: "f-fictif", fournisseur_nom: "BAILLEUR FICTIF", categorie_fg: "loyer" });
  assert.equal(ligne.nature, "frais_generaux");
  assert.equal(ligne.montant_tva, null, "TVA illisible : null, jamais 0");
  assert.equal(ligne.frais_ht, null);
  assert.ok(!("chantier_id" in ligne));
  assert.throws(() => FG.ligneFactureFg({ ...v, montant_ht: "", fournisseur_id: "f", categorie_fg: "loyer" }), /Montant HT obligatoire/);
  assert.throws(() => FG.ligneFactureFg({ ...v, fournisseur_id: "f", categorie_fg: "" }), /catégorie/);
  // Catégorie proposée : dernière facture FG du fournisseur.
  const p = FG.categorieProposee({ fournisseurId: "f-fictif", factures: [
    { nature: "frais_generaux", fournisseur_id: "f-fictif", categorie_fg: "assurances", date_facture: "2026-10-01" },
    { nature: "frais_generaux", fournisseur_id: "f-fictif", categorie_fg: "loyer", date_facture: "2026-11-01" },
  ] });
  assert.equal(p.categorie, "loyer");
});

test("15. Scanner un document : frais généraux par les MÊMES fonctions que Rapprochement factures (aucun circuit parallèle)", () => {
  const cm = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  const rf = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  // Facture FG : même enregistrement (contrôle + refus du doublon), même écran de vérification, mêmes valeurs lues.
  assert.match(cm, /import \{ lireFacturesFraisGeneraux, enregistrerFactureFraisGeneraux \} from "\.\/facturesFraisGenerauxDonnees"/);
  assert.match(cm, /import \{ RevueFactureFraisGeneraux \} from "\.\/OngletFacturesFraisGeneraux\.jsx"/);
  assert.match(cm, /await enregistrerFactureFraisGeneraux\(\{/);
  for (const src of [cm, rf]) assert.match(src, /valeursFactureFgDepuisLecture\(p\)/);
  assert.match(cm, /lancerFacture\(\{ fg: true \}\)/);
  assert.match(cm, /Rien n'a été créé\./);
  // Ticket FG : écran partagé (le code de l'ancien bouton de l'onglet Tickets de caisse).
  assert.match(cm, /<SaisieTicketFraisGeneraux /);
  // Ticket de chantier : circuit habituel inchangé.
  assert.match(cm, /return lancerAnalyse\(\);/);
  // Jamais d'écriture directe de facture, jamais de coût chantier pour les frais généraux.
  assert.ok(!/from\("factures"\)\.insert/.test(cm));
  const saisie = sansCommentaires(lire("src/Renovation/SaisieTicketFraisGeneraux.jsx"));
  assert.ok(!/commande_lignes|commandes"|facture_bl|facture_frais/.test(saisie));
  // Choix « Concerne » dans la carte réservée à l'administrateur.
  const carte = cm.slice(cm.indexOf("{estAdmin && ("), cm.indexOf("{circuit === CIRCUIT_ACHAT && (<>"));
  assert.match(carte, /<label style=\{labelStyle\}>Document<\/label>/);
  assert.match(carte, /Concerne<\/label>/);
  assert.match(carte, /"Frais généraux"/);
  // Encours et rapprochement excluent toujours les frais généraux.
  assert.match(lire("src/Renovation/encoursFournisseursLecture.mjs"), /\.neq\("nature", "frais_generaux"\)/);
  const journal = lire("src/Renovation/journalMaj.js");
  assert.match(journal, /tickets et factures de frais généraux/);
});

// ─── TÂCHE 4 : nouvelle présentation de l'accueil ────────────────────────────
// Exemples issus des tests, données fictives.
const A = await import("../src/Renovation/accueilScanDocument.mjs");
const CMD = (o) => ({ id: o.id, doc_type: "bl", doc_numero: "BL-1", numero_en_attente: false, statut_completude: "complete", fournisseur_nom: "NEGOCE FICTIF", montant_ht: 100, date_doc: "2026-11-30", created_at: "2026-12-01T10:00:00Z", lignes: [], ...o });

test("16. état d'un document : règle du badge inchangée (BL à venir, N° manquant, Complète, À compléter)", () => {
  assert.deepEqual(A.etatCommande(CMD({ doc_type: "accuse_reception", doc_numero: "" })), { code: "bl_a_venir", label: "BL à venir", ton: "info" });
  assert.equal(A.etatCommande(CMD({ doc_numero: "", numero_en_attente: false })).label, "N° manquant");
  assert.equal(A.etatCommande(CMD({ doc_numero: "", numero_en_attente: true, statut_completude: "complete" })).label, "Complète");
  assert.equal(A.etatCommande(CMD({ statut_completude: "a_completer" })).label, "À compléter");
  assert.equal(A.etatCommande(CMD({ statut_completude: null })).label, "À compléter");
  // L'écran lit cette règle (plus de copie locale).
  const cm = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  assert.match(cm, /const e = etatCommande\(c\);/);
});

test("17. factures et frais généraux : états d'origine, inconnu visible, montants écrits jamais recalculés", () => {
  const fc = A.elementDepuisFactureChantier({ id: "f1", fournisseur_nom: "NEGOCE FICTIF", numero: "FA-1", statut: "a_rapprocher", montant_ht: "250.40", date_facture: "2026-12-02", created_at: "2026-12-02T08:00:00Z" });
  assert.equal(fc.type, "facture");
  assert.deepEqual(fc.etat, { code: "a_rapprocher", label: "À rapprocher", ton: "warning" });
  assert.deepEqual(fc.montant, { valeur: 250.4, base: "HT" });
  assert.equal(A.elementDepuisFactureChantier({ id: "f2", statut: "rapprochee" }).etat.label, "Rapprochée");
  assert.equal(A.elementDepuisFactureChantier({ id: "f3", statut: "archivee", type_document: "avoir" }).type, "avoir");
  const inconnu = A.elementDepuisFactureChantier({ id: "f4", statut: "bizarre" });
  assert.equal(inconnu.etat.code, "inconnu");
  assert.match(inconnu.etat.label, /Statut inconnu \(bizarre\)/);
  assert.equal(A.elementDepuisFactureChantier({ id: "f5", statut: "rapprochee", montant_ht: null }).montant.valeur, null, "montant absent : null, jamais 0");
  const tfg = A.elementDepuisFraisGeneraux({ id: "g1", nature: "frais_generaux", type_document: "ticket", categorie_fg: "carburant", fournisseur_nom: "STATION FICTIVE", date_facture: "2026-12-03", montant_ht: null, montant_ttc: 60, statut: "rapprochee" });
  assert.equal(tfg.type, "ticket_fg");
  assert.deepEqual(tfg.montant, { valeur: 60, base: "TTC" });
  assert.equal(tfg.etat.label, "Validée");
  assert.equal(tfg.categorie, "Carburant");
  const ffg = A.elementDepuisFraisGeneraux({ id: "g2", nature: "frais_generaux", type_document: "facture", categorie_fg: "loyer", montant_ht: 900, statut: "a_rapprocher" });
  assert.equal(ffg.type, "facture_fg");
  assert.equal(ffg.etat.label, "Enregistrée");
  assert.match(A.elementDepuisFraisGeneraux({ id: "g3", nature: "frais_generaux", statut: null }).etat.label, /Statut inconnu/);
  assert.match(A.libelleType("zzz"), /Type inconnu \(zzz\)/);
});

test("18. fusion commandes + factures : ordre de saisie, pas de doublon, jamais de frais généraux côté chantier", () => {
  const h = A.fusionnerHistorique({
    commandes: [CMD({ id: 1, created_at: "2026-12-01T10:00:00Z" })],
    facturesChantier: [{ id: "f1", statut: "a_rapprocher", created_at: "2026-12-03T10:00:00Z" }, { id: "g1", nature: "frais_generaux", statut: "rapprochee" }],
    facturesFg: [{ id: "g1", nature: "frais_generaux", type_document: "ticket", statut: "rapprochee", montant_ttc: 12, created_at: "2026-12-02T10:00:00Z" }, { id: "f9", nature: "chantier", statut: "a_rapprocher" }],
  });
  assert.deepEqual(h.map((x) => x.cle), ["f-f1", "f-g1", "c-1"]);
  assert.equal(h.find((x) => x.cle === "f-g1").type, "ticket_fg");
  // Non-admin : l'écran ne passe aucune facture → seulement les commandes.
  assert.deepEqual(A.fusionnerHistorique({ commandes: [CMD({ id: 2 })] }).map((x) => x.source), ["commande"]);
  const cm = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  assert.match(cm, /facturesChantier: estAdmin \? facturesHisto\.chantier : \[\],/);
  assert.match(cm, /facturesFg: estAdmin \? facturesHisto\.fg : \[\],/);
  assert.match(cm, /if \(estAdmin\) \{\s*Promise\.all\(\[lireFacturesHistorique\(\), lireFacturesFraisGeneraux\(\)\]/);
});

test("19. filtres rapides, type, recherche ; chaque chiffre du bandeau = longueur du filtre du même nom", () => {
  const items = A.fusionnerHistorique({
    commandes: [
      CMD({ id: 1, statut_completude: "a_completer", created_at: "2026-12-01T10:00:00Z", lignes: [{ libelle: "Vis inox", chantier_id: "ch1", prix_total: 10 }] }),
      CMD({ id: 2, doc_numero: "", created_at: "2026-11-15T10:00:00Z", doc_type: "ticket", fournisseur_nom: "QUINCAILLERIE FICTIVE" }),
      CMD({ id: 3, doc_numero: "BL 77 12", created_at: "2026-12-02T10:00:00Z", date_doc: "2026-10-01" }),
      CMD({ id: 4, created_at: null }),
    ],
    facturesChantier: [{ id: "f1", statut: "a_rapprocher", created_at: "2026-12-03T10:00:00Z" }, { id: "f2", statut: "rapprochee", created_at: "2026-11-03T10:00:00Z" }],
  });
  const mois = "2026-12";
  const c = A.compterHistorique(items, { mois });
  assert.deepEqual(c, { total: 6, aCompleter: 1, numeroManquant: 1, saisisCeMois: 3, facturesARapprocher: 1, fgEnregistrees: 0, fgValidees: 0, etatsInconnus: 0 });
  for (const [f, n] of [[A.FILTRES.A_COMPLETER, c.aCompleter], [A.FILTRES.NUMERO_MANQUANT, c.numeroManquant], [A.FILTRES.CE_MOIS, c.saisisCeMois], [A.FILTRES.A_RAPPROCHER, c.facturesARapprocher], [A.FILTRES.TOUS, c.total]]) {
    assert.equal(A.filtrerHistorique(items, { filtre: f, mois }).length, n, f);
  }
  assert.equal(A.filtrerHistorique(items, { filtre: A.FILTRES.CE_MOIS, mois: "" }).length, 0, "sans mois fourni : aucun");
  assert.deepEqual(A.filtrerHistorique(items, { type: "ticket" }).map((x) => x.id), [2]);
  assert.deepEqual(A.filtrerHistorique(items, { texte: "vis" }).map((x) => x.id), [1], "recherche dans les articles");
  assert.deepEqual(A.filtrerHistorique(items, { texte: "bl7712" }).map((x) => x.id), [3], "n° sans espaces");
  assert.deepEqual(A.filtrerHistorique(items, { texte: "fictive" }).map((x) => x.id), [2]);
  assert.deepEqual(A.typesPresents(items), ["bl", "ticket", "facture"]);
  // Recherche : date du document la plus récente d'abord.
  const tri = A.filtrerHistorique(items, { texte: "negoce" }).map((x) => x.id);
  assert.deepEqual(tri.slice(0, 2), [1, 4]);
  assert.equal(tri[tri.length - 1], 3, "BL du 01/10 en dernier");
  // Vue par chantier : documents de chantier seulement, total des prix déjà écrits.
  const g = A.regrouperParChantier(items, (id) => id);
  assert.deepEqual(g.map((x) => x.key), ["ch1", "_sans"]);
  assert.equal(g[0].total, 10);
  assert.ok(g.every((x) => x.docs.every((d) => d.source === "commande")));
});

test("20. Scanner un document : bandeau, bouton principal, états distincts, détail facture en lecture seule", () => {
  const cm = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  const accueil = cm.slice(cm.indexOf('if (step === "home") {'), cm.indexOf('if (step === "setup") {'));
  assert.match(accueil, /<Icon as=\{Camera\} size=\{19\} strokeWidth=\{2\.2\} \/> Scanner un document/);
  assert.match(accueil, /onClick=\{nouvelleCommande\} data-scan-bouton-principal/);
  assert.ok(!/Nouvelle commande<\/button>|\/> Nouvelle commande/.test(accueil), "plus de bouton « Nouvelle commande »");
  assert.match(accueil, /data-scan-bouton-flottant/);
  for (const etat of ["data-scan-chargement", "data-scan-erreur", "data-scan-vide", "data-scan-aucun-resultat"]) assert.match(accueil, new RegExp(etat), etat);
  assert.match(accueil, /Ce n'est pas une liste vide/);
  assert.match(accueil, /onClick=\{loadRecents\} style=\{boutonSecondaire\}><Icon as=\{RefreshCw\} size=\{15\} \/> Réessayer/);
  assert.match(accueil, /recents\.length >= LIMITE_RECENTS/);
  assert.match(accueil, /<DetailModale commande=\{detail\}/);
  assert.match(cm, /if \(error\) setErreurRecents\(/);
  // Détail facture : aucune écriture.
  const modale = cm.slice(cm.indexOf("function DetailFactureModale("), cm.indexOf("export default function CaptureCommandeMobile("));
  assert.ok(modale.length > 200);
  assert.ok(!/\.insert\(|\.update\(|\.delete\(|\.upsert\(/.test(modale), "lecture seule");
  // Accès : le renvoi vers Rapprochement factures passe par canAccess ; access.js inchangé (cas 2).
  assert.match(lire("src/App.jsx"), /onOuvrirPage=\{\(cible\)=>\{ if \(canAccess\(role,cible\)\) setPage\(cible\); \}\}/);
  // Module pur : aucun accès Supabase, aucune horloge.
  const pur = lire("src/Renovation/accueilScanDocument.mjs");
  assert.ok(!/supabase|new Date\(|Date\.now\(/.test(pur));
  assert.match(lire("src/Renovation/accueilScanDocument.js"), /export \* from "\.\/accueilScanDocument\.mjs";/);
  assert.match(lire("src/Renovation/journalMaj.js"), /Scanner un document : nouvelle présentation/);
});

// ─── Demande du 05/12/2026 : onglets « Chantiers » / « Frais généraux » ──────
// Exemples issus des tests, données fictives.
test("21. onglets : chantiers et frais généraux séparés, Frais généraux réservé à l'administrateur, chiffres = lignes de l'onglet", () => {
  const tous = A.fusionnerHistorique({
    commandes: [
      CMD({ id: 1, statut_completude: "a_completer", created_at: "2026-12-01T10:00:00Z" }),
      CMD({ id: 2, doc_type: "ticket", doc_numero: "", created_at: "2026-11-15T10:00:00Z" }),
    ],
    facturesChantier: [{ id: "f1", statut: "a_rapprocher", montant_ht: 300, created_at: "2026-12-03T10:00:00Z" }],
    facturesFg: [
      { id: "g1", nature: "frais_generaux", type_document: "facture", categorie_fg: "loyer", fournisseur_nom: "BAILLEUR FICTIF", numero: "L-1", date_facture: "2026-12-01", montant_ht: 900, statut: "a_rapprocher", created_at: "2026-12-02T10:00:00Z" },
      { id: "g2", nature: "frais_generaux", type_document: "ticket", categorie_fg: "carburant", fournisseur_nom: "STATION FICTIVE", date_facture: "2026-11-20", montant_ht: null, montant_ttc: 60, statut: "rapprochee", created_at: "2026-11-21T10:00:00Z" },
      { id: "g3", nature: "frais_generaux", type_document: "facture", categorie_fg: null, fournisseur_nom: "SANS CAT FICTIF", date_facture: null, montant_ht: 40, statut: "a_rapprocher", created_at: "2026-12-04T10:00:00Z" },
    ],
  });
  const O = A.ONGLETS;
  // Séparation : aucune ligne perdue, aucune ligne dans les deux onglets.
  const ch = A.elementsDeLOnglet(tous, O.CHANTIERS);
  const fg = A.elementsDeLOnglet(tous, O.FRAIS_GENERAUX);
  assert.deepEqual(ch.map((x) => x.cle).sort(), ["c-1", "c-2", "f-f1"]);
  assert.deepEqual(fg.map((x) => x.cle).sort(), ["f-g1", "f-g2", "f-g3"]);
  assert.equal(ch.length + fg.length, tous.length);
  assert.deepEqual(A.compterOnglets(tous), { chantiers: 3, frais_generaux: 3 });
  assert.ok(fg.every(A.estFraisGeneraux) && !ch.some(A.estFraisGeneraux));
  // Un type inconnu reste dans « Chantiers », jamais caché.
  assert.equal(A.elementsDeLOnglet([{ type: "zzz" }], O.CHANTIERS).length, 1);
  // Droits d'affichage : onglet Frais généraux pour l'administrateur seulement.
  assert.deepEqual(A.ongletsDisponibles({ estAdmin: true }), ["chantiers", "frais_generaux"]);
  assert.deepEqual(A.ongletsDisponibles({ estAdmin: false }), ["chantiers"]);
  assert.equal(A.ongletEffectif("frais_generaux", { estAdmin: false }), "chantiers", "onglet mémorisé ignoré pour un non-admin");
  assert.equal(A.ongletEffectif("frais_generaux", { estAdmin: true }), "frais_generaux");
  assert.equal(A.ongletEffectif("n_importe_quoi", { estAdmin: true }), "chantiers");
  // Chiffres de chaque onglet = longueur du filtre du même nom, sur les lignes de l'onglet.
  const mois = "2026-12";
  const cCh = A.compterHistorique(ch, { mois });
  assert.equal(cCh.facturesARapprocher, 1);
  assert.equal(cCh.fgEnregistrees, 0, "aucun frais général compté côté chantiers");
  const cFg = A.compterHistorique(fg, { mois });
  assert.deepEqual([cFg.total, cFg.fgEnregistrees, cFg.fgValidees, cFg.saisisCeMois, cFg.facturesARapprocher], [3, 2, 1, 2, 0]);
  for (const [f, n] of [[A.FILTRES.FG_ENREGISTREE, cFg.fgEnregistrees], [A.FILTRES.FG_VALIDEE, cFg.fgValidees], [A.FILTRES.CE_MOIS, cFg.saisisCeMois]]) {
    assert.equal(A.filtrerHistorique(fg, { filtre: f, mois }).length, n, f);
  }
  assert.deepEqual(A.filtresDeLOnglet(O.FRAIS_GENERAUX), ["tous", "fg_enregistree", "fg_validee", "ce_mois"]);
  assert.ok(!A.filtresDeLOnglet(O.CHANTIERS, { estAdmin: false }).includes("a_rapprocher"));
  assert.ok(A.filtresDeLOnglet(O.CHANTIERS, { estAdmin: true }).includes("a_rapprocher"));
  // Montants : ceux déjà écrits (ticket FG en TTC), jamais recalculés.
  assert.deepEqual(fg.find((x) => x.id === "g2").montant, { valeur: 60, base: "TTC" });
  assert.deepEqual(fg.find((x) => x.id === "g1").montant, { valeur: 900, base: "HT" });
  // Filtres propres aux frais généraux : mois du document, catégorie (sans date / sans catégorie visibles).
  assert.deepEqual(A.moisDisponiblesOnglet(fg), ["2026-12", "2026-11", "sans_date"]);
  assert.deepEqual(A.categoriesDisponiblesOnglet(fg), ["loyer", "carburant", "sans_categorie"]);
  assert.deepEqual(A.filtrerFraisGeneraux(fg, { mois: "2026-11" }).map((x) => x.id), ["g2"]);
  assert.deepEqual(A.filtrerFraisGeneraux(fg, { mois: "sans_date" }).map((x) => x.id), ["g3"]);
  assert.deepEqual(A.filtrerFraisGeneraux(fg, { categorie: "loyer" }).map((x) => x.id), ["g1"]);
  assert.deepEqual(A.filtrerFraisGeneraux(fg, { categorie: "sans_categorie" }).map((x) => x.id), ["g3"]);
  assert.deepEqual(A.filtrerHistorique(fg, { texte: "carburant" }).map((x) => x.id), ["g2"], "recherche par catégorie");
  // Vue « Par chantier » : jamais de frais généraux.
  assert.equal(A.regrouperParChantier(fg).length, 0);
});

test("22. écran : onglets en tête de l'historique, mémorisés, chiffres et états par onglet ; bouton Scanner inchangé", () => {
  const cm = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  const accueil = cm.slice(cm.indexOf('if (step === "home") {'), cm.indexOf('if (step === "setup") {'));
  assert.match(accueil, /const onglet = ongletEffectif\(ongletMemo, \{ estAdmin \}\);/);
  assert.match(accueil, /const items = elementsDeLOnglet\(tousLesElements, onglet\);/);
  assert.match(accueil, /const compte = compterHistorique\(items, \{ mois: moisCourant \}\);/, "bandeau et pastilles : lignes de l'onglet");
  assert.match(accueil, /const listeOnglets = ongletsDisponibles\(\{ estAdmin \}\);/);
  assert.match(accueil, /listeOnglets\.length > 1 \?/, "non-admin : aucun onglet affiché");
  assert.match(accueil, /<MobileTabs /);
  assert.match(accueil, /\{hero\}\s*\{ongletsHistorique\}\s*\{barreOutils\}/);
  assert.match(accueil, /localStorage\.setItem\(LS_ONGLET_ACCUEIL, o\)/, "onglet mémorisé");
  assert.match(cm, /try \{ return localStorage\.getItem\(LS_ONGLET_ACCUEIL\) \|\| ONGLETS\.CHANTIERS; \} catch/);
  assert.match(accueil, /const groupes = ongletFg \? \[\] : regrouperParChantier\(filtres, nomChantier\);/);
  assert.match(accueil, /const chargementOnglet = ongletFg \? facturesHisto\.chargement : loadingRecents;/);
  assert.match(accueil, /const erreurOnglet = ongletFg \? facturesHisto\.erreurFg : erreurRecents;/);
  assert.match(accueil, /\["Type", "Fournisseur \/ commerçant · n°", "Date", "Catégorie", "Montant", "Statut"\]/);
  assert.match(accueil, /data-scan-fg-mois/);
  assert.match(accueil, /data-scan-fg-categorie/);
  assert.match(accueil, /Aucune facture ni aucun ticket de frais généraux pour l'instant\./);
  // Le bouton « Scanner un document » ne dépend pas de l'onglet.
  assert.match(accueil, /onClick=\{nouvelleCommande\} data-scan-bouton-principal/);
  // Frais généraux : même lecture que l'onglet Frais généraux de Rapprochement factures.
  assert.match(cm, /lireFacturesFraisGeneraux\(\)/);
  assert.match(lire("src/Renovation/journalMaj.js"), /Scanner un document : onglet Frais généraux/);
});

test("23. fiche d'une facture : document ouvert par le module partagé avec la page Banque ; « aucun document archivé » sinon", () => {
  const cm = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  const modale = cm.slice(cm.indexOf("function DetailFactureModale("), cm.indexOf("export default function CaptureCommandeMobile("));
  assert.match(modale, /const doc = documentDePiece\(f\);/);
  assert.match(modale, /await ouvrirDocumentPiece\(doc, i\)/);
  assert.match(modale, /Aucun document archivé pour cette pièce\./);
  assert.ok(!/createSignedUrl/.test(modale), "plus de lien signé recopié dans l'écran");
  const liee = cm.slice(cm.indexOf("function FactureLiee("), cm.indexOf("function DetailFactureModale("));
  assert.match(liee, /await ouvrirDocumentPiece\(doc, 0\)/);
});

// ─── Créer un fournisseur depuis le scan (05/12/2026) ────────────────────────
// Exemples issus des tests, données fictives.
const CF = await import("../src/Renovation/creationFournisseur.mjs");
const TVA_PRO = (await import("../src/Renovation/factureScannee.mjs")).TVA_PROFERO;
const REF = [
  { id: "f1", nom: "NEGOCE FICTIF", tva_intracom: "FR11 123 456 789", regles_numero: {} },
  { id: "f2", nom: "Bailleur Imaginaire", tva_intracom: null, regles_numero: { alias: ["SCI DU TEST"] } },
  { id: "f3", nom: "Rexel", tva_intracom: null, regles_numero: {} },
];

test("24. créer un fournisseur : pré-remplissage depuis la lecture, illisible = vide, jamais la TVA de Profero", () => {
  assert.deepEqual(CF.brouillonFournisseurDepuisLecture({ nom: "  Assureur Fictif ", tva: "fr 99 888.777.666" }), { nom: "Assureur Fictif", tva: "FR99888777666", illisibles: [] });
  assert.deepEqual(CF.brouillonFournisseurDepuisLecture({ nom: "", tva: "" }), { nom: "", tva: "", illisibles: ["nom", "tva"] });
  // N° de TVA de Profero lu par erreur : écarté, signalé illisible.
  assert.deepEqual(CF.brouillonFournisseurDepuisLecture({ nom: "Opérateur Fictif", tva: TVA_PRO }), { nom: "Opérateur Fictif", tva: "", illisibles: ["tva"] });
  assert.deepEqual(CF.ligneFournisseurACreer({ nom: " Opérateur Fictif ", tva: TVA_PRO }), { nom: "Opérateur Fictif", tva_intracom: null });
  assert.deepEqual(CF.ligneFournisseurACreer({ nom: "Opérateur Fictif", tva: "fr22 333" }), { nom: "Opérateur Fictif", tva_intracom: "FR22333" });
  assert.equal(CF.controlerNouveauFournisseur({ nom: "Opérateur Fictif", tva: TVA_PRO }, REF).erreur, CF.MESSAGE_TVA_PROFERO);
  assert.equal(CF.controlerNouveauFournisseur({ nom: "  ", tva: "" }, REF).erreur, CF.MESSAGE_NOM_OBLIGATOIRE);
  assert.equal(CF.controlerNouveauFournisseur({ nom: "Opérateur Fictif", tva: "FR22333" }, REF).ok, true);
});

test("25. créer un fournisseur : anti-doublon par n° de TVA puis nom normalisé ; jamais deux fournisseurs au même n° de TVA", () => {
  // Même n° de TVA (écrit autrement), nom différent → existant, bloquant même après « ce n'est pas lui ».
  const parTva = CF.controlerNouveauFournisseur({ nom: "Autre Nom Fictif", tva: "FR11123456789" }, REF, { confirmeProche: true });
  assert.equal(parTva.ok, false);
  assert.equal(parTva.existant.fournisseur.id, "f1");
  assert.equal(parTva.existant.par, "tva");
  assert.match(parTva.erreur, /existe déjà \(même n° de TVA\) : NEGOCE FICTIF/);
  // Même nom normalisé (casse, accents, ponctuation) ou autre nom (alias) → existant, bloquant.
  assert.equal(CF.chercherFournisseurExistant({ nom: "négoce-fictif" }, REF).fournisseur.id, "f1");
  assert.equal(CF.chercherFournisseurExistant({ nom: "Sci du Test" }, REF).par, "nom");
  assert.equal(CF.controlerNouveauFournisseur({ nom: "negoce fictif" }, REF, { confirmeProche: true }).ok, false);
  // Nom seulement proche → proposé ; création possible après « Non, ce n'est pas lui ».
  const proche = CF.controlerNouveauFournisseur({ nom: "Rexel Angers" }, REF);
  assert.equal(proche.ok, false);
  assert.equal(proche.existant.par, "proche");
  assert.equal(CF.controlerNouveauFournisseur({ nom: "Rexel Angers" }, REF, { confirmeProche: true }).ok, true);
  // Rien de semblable → création possible.
  assert.deepEqual(CF.chercherFournisseurExistant({ nom: "Assureur Fictif", tva: "FR99888777666" }, REF), { fournisseur: null, par: null });
});

test("26. créer un fournisseur : un seul circuit pour Rapprochement factures et Scanner un document (admins)", () => {
  const donnees = sansCommentaires(lire("src/Renovation/creationFournisseurDonnees.js"));
  assert.match(donnees, /from\("fournisseurs"\)\.insert\(ligneFournisseurACreer\(brouillon\)\)/);
  assert.match(donnees, /controlerNouveauFournisseur\(brouillon, liste \|\| \[\], \{ confirmeProche \}\)/, "anti-doublon sur la liste à jour de la base");
  const pur = lire("src/Renovation/creationFournisseur.mjs");
  assert.ok(!/supabase|Date\.now|new Date/.test(sansCommentaires(pur)), "module pur");
  assert.match(lire("src/Renovation/creationFournisseur.js"), /export \* from "\.\/creationFournisseur\.mjs"/);
  const rf = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  assert.match(rf, /await creerFournisseur\(\{ nom, tva: fournLecture\.tva \}/);
  assert.ok(!/from\("fournisseurs"\)\s*\.insert/.test(rf), "Rapprochement factures ne crée plus de fournisseur en direct");
  const ecran = sansCommentaires(lire("src/Renovation/CreationFournisseurScan.jsx"));
  assert.match(ecran, /await creerFournisseur\(brouillon, \{ colonnes, confirmeProche \}\)/);
  assert.match(ecran, /Illisible sur le document/);
  assert.match(ecran, /Utiliser \{existant\.fournisseur\.nom\}/);
  assert.ok(!/from\("/.test(ecran), "aucun accès direct à la base dans le formulaire");
  const cm = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  // Facture de chantier et facture de frais généraux : écrans réservés aux admins.
  const ecranFacture = cm.slice(cm.indexOf('if (step === "facture" && estAdmin) {'), cm.indexOf("// ════════════ ÉCRAN ANALYSE EN COURS"));
  assert.equal((ecranFacture.match(/<CreationFournisseurScan /g) || []).length, 2);
  assert.ok(!/crée-le depuis Rapprochement factures sur ordinateur/.test(cm));
  // Ticket de frais généraux : commerçant ponctuel gardé tel quel, création seulement sur bouton explicite.
  const saisie = sansCommentaires(lire("src/Renovation/SaisieTicketFraisGeneraux.jsx"));
  assert.match(saisie, /Commerçant ponctuel : son nom est gardé tel quel, aucun fournisseur n'est créé\./);
  assert.match(saisie, /<CreationFournisseurScan /);
  assert.ok(!/creerFournisseur\(/.test(saisie), "jamais de création automatique dans l'écran ticket");
  // Aucun droit modifié : access.js inchangé pour capture-cmd (test 2), aucune migration.
  assert.match(lire("src/Renovation/journalMaj.js"), /Scanner un document : créer un fournisseur depuis le scan/);
});

test("27. après l'enregistrement : proposition de paiement bancaire (admins), facture, frais généraux, tickets ; jamais de liaison sans clic", () => {
  const cm = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  assert.match(cm, /import PropositionPaiementScan from "\.\/PropositionPaiementScan\.jsx";/);
  // Facture de chantier et facture de frais généraux : écrans « Facture enregistrée ».
  const ecranFacture = cm.slice(cm.indexOf('if (step === "facture" && estAdmin) {'), cm.indexOf("// ════════════ ÉCRAN ANALYSE EN COURS"));
  assert.equal((ecranFacture.match(/<PropositionPaiementScan T=\{T\} acc=\{acc\} estAdmin=\{estAdmin\} piece=\{r\.id \? \{ type: "facture", id: r\.id \} : null\} \/>/g) || []).length, 2);
  assert.equal((cm.match(/resume: \{\s*id: r\.id,/g) || []).length, 2, "id de la facture gardé dans le résumé");
  // Ticket de chantier : administrateurs seulement, sur l'accueil.
  assert.match(cm, /setTicketScanne\(estAdmin && form\.doc_type === "ticket" \? \{ type: "commande", id: cmd\.id \} : null\);/);
  assert.match(cm, /\{ticketScanne && <PropositionPaiementScan T=\{T\} acc=\{acc\} estAdmin=\{estAdmin\} piece=\{ticketScanne\} \/>\}/);
  // Ticket de frais généraux.
  assert.match(cm, /<SaisieTicketFraisGeneraux [^>]*estAdmin=\{estAdmin\}/);
  const saisie = sansCommentaires(lire("src/Renovation/SaisieTicketFraisGeneraux.jsx"));
  assert.match(saisie, /setTicketId\(r\.id \|\| null\);/);
  assert.match(saisie, /<PropositionPaiementScan T=\{T\} acc=\{acc\} estAdmin=\{estAdmin\} piece=\{ticketId \? \{ type: "facture", id: ticketId \} : null\} \/>/);
  assert.match(saisie, /estAdmin = false/);
  // Fenêtre : non-admin → rien ; recherche par le module partagé avec la page Banque.
  const ui = sansCommentaires(lire("src/Renovation/PropositionPaiementScan.jsx"));
  assert.match(ui, /if \(!estAdmin \|\| !piece\?\.id\) return null;/);
  assert.match(ui, /paiementsPourPieceScannee\(\{ type: piece\.type, row: p\.row \}, d\)/);
  assert.match(ui, /from "\.\/banquePropositions\.js";/);
  assert.match(ui, /Plus tard/);
  assert.match(ui, /Ce n'est pas ce paiement/);
  assert.ok(!/useEffect\([^]*?ajouterLien[^]*?\}, \[cle/.test(ui), "aucune liaison au chargement");
  assert.match(lire("src/Renovation/journalMaj.js"), /Scanner un document : lier la pièce au paiement bancaire/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`ok   ${nom}`); } catch (e) { ko++; console.error(`KO   ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications`);
process.exit(ko ? 1 : 0);
