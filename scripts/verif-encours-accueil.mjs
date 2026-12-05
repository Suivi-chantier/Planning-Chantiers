#!/usr/bin/env node
// Vérifie la nouvelle présentation de « Encours fournisseurs » (demande de
// François du 05/12/2026, sur le modèle de Banque, Scanner un document et
// Rapprochement factures) :
//  - module pur encoursFournisseursAccueil.mjs : chiffres du bandeau = sommes
//    des « À payer » des lignes de mois (regrouperEncoursParMois, le même
//    service que la page, le bloc du jour, le PDF et le mail du vendredi) ;
//    « à payer ce mois » = la carte et le chiffre du mail ; date d'échéance
//    inconnue jamais rangée dans une autre case ; filtres, recherche, tri,
//    tranches ;
//  - écran : bandeau MobileHero, vues en pastilles (les trois vues
//    conservées), états chargement / erreur / vide / aucun résultat
//    distincts (une erreur n'est jamais un encours vide), « Afficher les
//    suivants » ;
//  - RIEN NE CHANGE : mêmes lectures, même calcul, même PDF, aucune écriture,
//    mêmes droits, mail du vendredi non modifié.
// Fichiers source et module pur (données fictives) : aucun réseau, aucune base.
//   node scripts/verif-encours-accueil.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

const A = await import("../src/Renovation/encoursFournisseursAccueil.mjs");
const P = await import("../src/Renovation/encoursFournisseursPageV1.mjs");
const M = await import("../src/Renovation/encoursFournisseursMailV2.mjs");
const F = A.FILTRES_ENCOURS;
const centimes = (n) => Math.round(n * 100);

// Exemples issus des tests, données fictives (fournisseurs et montants inventés).
const DONNEES = {
  fournisseurs: [
    { id: "fe", nom: "NEGOCE FICTIF", mode_paiement: "echeance" },
    { id: "f30", nom: "OUTILLAGE FICTIF", mode_paiement: "30j" },
    { id: "fc", nom: "MAGASIN FICTIF", mode_paiement: "comptant" },
    { id: "fq", nom: "QUINCAILLERIE FICTIVE", mode_paiement: "30j" },
  ],
  factures: [
    // échéance novembre (passée face à décembre)
    { id: "a1", numero: "FA-1", fournisseur_id: "fe", fournisseur_nom: "NEGOCE FICTIF", montant_ht: 1000, montant_ttc: 1200, nature: "chantier", type_document: "facture", date_facture: "2026-10-31", date_echeance: "2026-11-30", statut: "rapprochee" },
    // échéance décembre (mois en cours)
    { id: "a2", numero: "FA-2", fournisseur_id: "fe", fournisseur_nom: "NEGOCE FICTIF", montant_ht: 250.5, montant_ttc: 300.6, nature: "chantier", type_document: "facture", date_facture: "2026-11-30", date_echeance: "2026-12-31", statut: "a_rapprocher" },
    // échéance janvier (à venir)
    { id: "a3", numero: "FA-3", fournisseur_id: "f30", fournisseur_nom: "OUTILLAGE FICTIF", montant_ht: 80, montant_ttc: 96, nature: "chantier", type_document: "facture", date_facture: "2026-12-10", date_echeance: "2027-01-09", statut: "a_rapprocher" },
    // sans aucune date : échéance inconnue
    { id: "a4", numero: "FA-4", fournisseur_id: "f30", fournisseur_nom: "OUTILLAGE FICTIF", montant_ht: 40, montant_ttc: 48, nature: "chantier", type_document: "facture", date_facture: null, date_echeance: null, created_at: null, statut: "a_rapprocher" },
  ],
  commandes: [
    // BL non facturé, échéance le 20/12 (30 j depuis le 20/11), mois sans facture
    { id: "c1", fournisseur_id: "fq", fournisseur_nom: "QUINCAILLERIE FICTIVE", doc_type: "bl", doc_numero: "BL-9", montant_ht: 130, date_doc: "2026-11-20", statut_facturation: "en_attente_facture" },
    // BL saisi dans un mois qui a déjà une facture (novembre) : la facture fait foi
    { id: "c2", fournisseur_id: "fe", fournisseur_nom: "NEGOCE FICTIF", doc_type: "bl", doc_numero: "BL-8", montant_ht: 900, date_doc: "2026-10-03", statut_facturation: "en_attente_facture" },
    // ticket payé comptant en décembre
    { id: "c3", fournisseur_id: "fc", fournisseur_nom: "MAGASIN FICTIF", doc_type: "ticket", doc_numero: "T-1", montant_ht: 35.2, date_doc: "2026-12-02", statut_facturation: "facture" },
  ],
  facturesBl: [],
  banque: { lisible: true, liens: [], mouvements: [], comptes: [{ id: "x", nom: "Compte fictif" }] },
};
const { moisMap, moisList } = P.regrouperEncoursParMois(P.itemsEncoursFournisseurs(DONNEES));
const SYN = A.syntheseEncours({ moisList, moisCourant: "2026-12" });
const FOURN = A.fournisseursEncours(moisList, "2026-12");
const parNom = (n) => FOURN.find((f) => f.nom === n);

test("1. bandeau : sommes des « À payer » des lignes de mois, même chiffre que la carte et le mail", () => {
  const somme = moisList.reduce((s, g) => s + g.aPayer, 0);
  assert.equal(centimes(SYN.aPayer), centimes(somme));
  assert.equal(centimes(SYN.aPayer), centimes(1000 + 250.5 + 130 + 80 + 40));
  const carte = P.chiffresMoisCourant(moisMap, "2026-12");
  assert.equal(centimes(SYN.echeanceMois), centimes(carte.aPayer), "à payer ce mois = la carte de la page");
  const mail = M.encoursDuMailV2({ donnees: DONNEES, moisCourant: "2026-12" });
  assert.equal(centimes(SYN.echeanceMois), centimes(mail.moisCourant.aPayer), "= le chiffre du mail du vendredi");
  assert.equal(centimes(SYN.echeanceMois), centimes(250.5 + 130));
  assert.equal(centimes(SYN.echeancePassee), centimes(1000), "le BL de novembre ne s'ajoute pas : la facture du mois fait foi");
  assert.equal(centimes(SYN.aVenir), centimes(80));
  assert.equal(centimes(SYN.sansDate), centimes(40), "date inconnue : case à part, jamais rangée ailleurs");
  assert.equal(centimes(SYN.echeancePassee + SYN.echeanceMois + SYN.aVenir + SYN.sansDate), centimes(SYN.aPayer), "les parts font le total");
  assert.equal(SYN.nbFournisseurs, 4);
  assert.equal(SYN.nbFournisseursAPayer, 3, "le magasin payé comptant n'a rien à payer");
  assert.equal(SYN.nbFacturesAPayer, 4);
  assert.equal(SYN.nbBonsAPayer, 1, "seul le BL d'un mois sans facture compte « à payer »");
});

test("2. par fournisseur : mêmes montants que les lignes de mois (aPayerOf), parts et échéances", () => {
  const n = parNom("NEGOCE FICTIF");
  assert.equal(centimes(n.aPayer), centimes(1250.5));
  assert.equal(centimes(n.echeancePassee), centimes(1000));
  assert.equal(centimes(n.echeanceMois), centimes(250.5));
  assert.equal(n.plusAncienneEcheance, "2026-11");
  assert.equal(n.prochaineEcheance, "2026-12");
  assert.deepEqual(n.mois.map((m) => m.mois), ["2026-12", "2026-11"], "du plus récent au plus ancien, comme la page");
  for (const m of n.mois) {
    const pf = moisMap.get(m.mois).parFourn.get("NEGOCE FICTIF");
    assert.equal(m.aPayer, P.aPayerOf(pf), "même fonction que la page");
  }
  const o = parNom("OUTILLAGE FICTIF");
  assert.equal(centimes(o.sansDate), centimes(40));
  assert.equal(o.prochaineEcheance, "2027-01");
  assert.equal(o.mois.find((m) => m.mois === A.MOIS_SANS_DATE).position, A.POSITIONS_MOIS.SANS_DATE);
  const c = parNom("MAGASIN FICTIF");
  assert.equal(c.aPayer, 0);
  assert.equal(centimes(c.paye), centimes(35.2));
  assert.equal(c.nbPayesComptant, 1);
  // Somme des fournisseurs = encours total.
  assert.equal(centimes(FOURN.reduce((s, f) => s + f.aPayer, 0)), centimes(SYN.aPayer));
});

test("3. positions : mois en cours inconnu ou clé illisible → « sans date », jamais deviné", () => {
  assert.equal(A.positionMois("2026-11", "2026-12"), "passee");
  assert.equal(A.positionMois("2026-12", "2026-12"), "courant");
  assert.equal(A.positionMois("2027-01", "2026-12"), "a_venir");
  assert.equal(A.positionMois("____", "2026-12"), "sans_date");
  assert.equal(A.positionMois("", "2026-12"), "sans_date");
  assert.equal(A.positionMois("2026-11", ""), "sans_date");
  const sansMois = A.syntheseEncours({ moisList, moisCourant: "" });
  assert.equal(sansMois.echeanceMois, 0);
  assert.equal(centimes(sansMois.sansDate), centimes(sansMois.aPayer), "rien n'est rangé en passé / à venir sans mois en cours");
  const vide = A.syntheseEncours({});
  assert.equal(vide.aPayer, 0);
  assert.equal(vide.nbFournisseurs, 0);
});

test("4. paiement bancaire : la part payée sort du « à payer » (même calcul que la page)", () => {
  const avecBanque = {
    ...DONNEES,
    banque: {
      lisible: true, comptes: [{ id: "x", nom: "Compte fictif" }],
      liens: [{ qonto_transaction_id: "q1", facture_id: "a1", montant_affecte: 1200 }],
      mouvements: [{ qonto_transaction_id: "q1", compte_id: "x", settled_at: "2026-12-01T10:00:00Z", montant: 1200, sens: "debit" }],
    },
  };
  const g = P.regrouperEncoursParMois(P.itemsEncoursFournisseurs(avecBanque));
  const syn = A.syntheseEncours({ moisList: g.moisList, moisCourant: "2026-12" });
  assert.equal(centimes(syn.aPayer), centimes(g.moisList.reduce((s, x) => s + x.aPayer, 0)));
  const n = A.fournisseursEncours(g.moisList, "2026-12").find((f) => f.nom === "NEGOCE FICTIF");
  assert.equal(centimes(n.payeBanque), centimes(g.moisList.reduce((s, x) => s + x.payeBanque, 0)));
  assert.equal(centimes(n.payeBanque), centimes(1000), "facture FA-1 payée par la banque (lien fictif)");
  assert.equal(centimes(n.aPayer), centimes(250.5));
  assert.equal(n.echeancePassee, 0, "plus rien d'échu chez ce fournisseur");
  assert.equal(n.nbFacturesAPayer, 1, "facture soldée par la banque : plus comptée à payer");
});

test("5. filtres, recherche, comptes des pastilles, tri, tranches", () => {
  const noms = (l) => l.map((f) => f.nom);
  assert.deepEqual(noms(A.filtrerFournisseursEncours(FOURN, { filtre: F.A_PAYER })).sort(), ["NEGOCE FICTIF", "OUTILLAGE FICTIF", "QUINCAILLERIE FICTIVE"]);
  assert.deepEqual(noms(A.filtrerFournisseursEncours(FOURN, { filtre: F.ECHEANCE_PASSEE })), ["NEGOCE FICTIF"]);
  assert.deepEqual(noms(A.filtrerFournisseursEncours(FOURN, { filtre: F.A_VENIR })), ["OUTILLAGE FICTIF"]);
  assert.deepEqual(noms(A.filtrerFournisseursEncours(FOURN, { filtre: F.SANS_DATE })), ["OUTILLAGE FICTIF"]);
  assert.equal(A.filtrerFournisseursEncours(FOURN, { filtre: F.TOUS }).length, 4);
  assert.deepEqual(noms(A.filtrerFournisseursEncours(FOURN, { texte: "négoce" })), ["NEGOCE FICTIF"], "accents et casse ignorés");
  const c = A.compterFiltresEncours(FOURN);
  assert.deepEqual([c[F.TOUS], c[F.A_PAYER], c[F.ECHEANCE_PASSEE], c[F.CE_MOIS], c[F.A_VENIR], c[F.SANS_DATE]], [4, 3, 1, 2, 1, 1]);
  for (const f of Object.values(F)) assert.equal(c[f], A.filtrerFournisseursEncours(FOURN, { filtre: f }).length, `pastille ${f} = longueur du filtre`);
  assert.deepEqual(noms(A.trierFournisseursEncours(FOURN, A.TRIS_ENCOURS.MONTANT)), ["NEGOCE FICTIF", "QUINCAILLERIE FICTIVE", "OUTILLAGE FICTIF", "MAGASIN FICTIF"]);
  assert.deepEqual(noms(A.trierFournisseursEncours(FOURN, A.TRIS_ENCOURS.NOM)), ["MAGASIN FICTIF", "NEGOCE FICTIF", "OUTILLAGE FICTIF", "QUINCAILLERIE FICTIVE"]);
  assert.deepEqual(noms(A.trierFournisseursEncours(FOURN, A.TRIS_ENCOURS.ECHEANCE)), ["NEGOCE FICTIF", "QUINCAILLERIE FICTIVE", "OUTILLAGE FICTIF", "MAGASIN FICTIF"]);
  const t = A.trancherListe(Array.from({ length: 70 }, (_, i) => i), 30);
  assert.deepEqual([t.visibles.length, t.restants, t.total], [30, 40, 70]);
  assert.equal(A.trancherListe([1, 2], 30).restants, 0);
  assert.equal(centimes(A.totalSelectionEncours(FOURN).aPayer), centimes(SYN.aPayer));
  assert.equal(A.libelleSelectionPDF(["A", "B", "C"], 3), "", "toute la liste : pas de filtre sur le PDF");
  assert.equal(A.libelleSelectionPDF(["A"], 3), "A");
  assert.equal(A.libelleSelectionPDF(["A", "B", "C", "D", "E"], 9), "A, B, C et 2 autres");
});

test("6. module pur, façade .js", () => {
  const pur = sansCommentaires(lire("src/Renovation/encoursFournisseursAccueil.mjs"));
  assert.ok(!/supabase|new Date\(|Date\.now\(|localStorage|fetch\(/.test(pur), "ni base, ni horloge");
  assert.match(pur, /from "\.\/encoursFournisseursPageV1\.mjs"/, "s'appuie sur le calcul de la page");
  assert.ok(!/echeanceISO|itemsEncoursFournisseurs|montant_ht/.test(pur), "aucun recalcul des montants");
  assert.match(lire("src/Renovation/encoursFournisseursAccueil.js"), /export \* from "\.\/encoursFournisseursAccueil\.mjs";/);
});

const PAGE_BRUTE = lire("src/Renovation/PageEncoursFournisseurs.jsx");
const PAGE = sansCommentaires(PAGE_BRUTE);

test("7. écran : bandeau, trois vues en pastilles, chiffres du module sur TOUS les fournisseurs", () => {
  assert.match(PAGE, /<MobileHero accent=\{acc\.accent\}[\s\S]*?title="Encours fournisseurs"/);
  assert.match(PAGE, /<MobileTabs tabs=\{onglets\} value=\{vue\} onChange=\{choisirVue\}/);
  for (const v of ['"Par fournisseur"', '"Par échéance de paiement"', '"Par mois d\'achat"']) assert.ok(PAGE.includes(v), v);
  assert.match(PAGE, /<VueAchatsParMois T=\{T\} acc=\{acc\} entete=\{entete\} \/>/, "vue par mois d'achat conservée");
  assert.match(PAGE, /const tout = regrouperEncoursParMois\(items\);/);
  assert.match(PAGE, /const ceMoisTout = chiffresMoisCourant\(tout\.moisMap, cleMois\);/);
  assert.match(PAGE, /const synthese = syntheseEncours\(\{ moisList: tout\.moisList, moisCourant: cleMois \}\);/);
  assert.match(PAGE, /montant: ceMoisTout\.aPayer/, "tuile « À payer · <mois> » = la carte d'avant et le mail");
  assert.match(PAGE, /montant: ceMoisTout\.paye/, "tuile « Payé comptant · <mois> » conservée");
  assert.match(PAGE, /`\$\{eur\(synthese\.aPayer\)\} € HT`/);
  // PDF : même construction qu'avant, sur la sélection affichée.
  assert.match(PAGE, /const \{ moisMap, moisList \} = regrouperEncoursParMois\(filtered\);/);
  assert.match(PAGE, /buildEncoursDocHTML\(\{/);
});

test("8. états distincts : une erreur n'est jamais un encours vide ; tranches", () => {
  for (const d of ["data-encours-chargement", "data-encours-erreur", "data-encours-vide", "data-encours-aucun-resultat"]) assert.ok(PAGE.includes(d), d);
  assert.match(PAGE, /Ce n'est pas un encours vide : les montants ne sont pas affichés/);
  assert.match(PAGE, /onClick=\{\(\) => setEssai\(n => n \+ 1\)\}[^>]*><Icon as=\{RefreshCw\}[^>]*\/> Réessayer/);
  // Tuiles et total : « … » en chargement, « — » si la lecture a échoué, jamais 0.
  assert.match(PAGE, /\(loading \? "…" : erreur \? "—" : nombre \? String\(montant\) : `\$\{eur\(montant\)\} €`\)/);
  assert.match(PAGE, /\{loading \? "…" : erreur \? "—" : `\$\{eur\(synthese\.aPayer\)\} € HT`\}/);
  assert.match(PAGE, /<BoutonAfficherSuivants T=\{T\} restants=\{trancheF\.restants\}/);
  assert.match(PAGE, /<BoutonAfficherSuivants T=\{T\} restants=\{trancheM\.restants\}/);
  // Téléphone : marge basse (barre du bas, bulle « Mes tâches »).
  assert.match(PAGE, /paddingBottom: isMobile \? 150 : 96/);
});

test("9. rien ne change : mêmes lectures, aucune écriture, mêmes mentions, mêmes droits, mail inchangé", () => {
  assert.ok(!/supabase|\.(insert|update|upsert|delete|rpc)\(/.test(PAGE), "aucun accès direct à la base");
  assert.match(PAGE, /donnees = await chargerDonneesEncoursFournisseurs\(\);/);
  assert.match(PAGE, /setItems\(itemsEncoursFournisseurs\(donnees\)\)/);
  assert.match(PAGE, /setNoteBanque\(noteBanqueEncours\(donnees\.banque\)\)/);
  assert.match(PAGE, /d\.paiementBanque\.texte/);
  assert.match(PAGE, /écart facture − saisi/);
  assert.match(PAGE, /payé comptant/);
  assert.ok(!/encours-accueil|encoursFournisseursAccueil/.test(lire("src/access.js")), "aucune nouvelle page dans access.js");
  assert.ok(!/encoursFournisseursAccueil/.test(lire("api/cron-encours-fournisseurs.js")), "le mail ne dépend pas de la présentation");
});

test("10. journal des mises à jour ; branché dans le workflow factures-v2", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Encours fournisseurs : nouvelle présentation"/);
  const wf = lire(".github/workflows/factures-v2.yml");
  assert.match(wf, /node scripts\/verif-encours-accueil\.mjs/);
  assert.match(wf, /'scripts\/verif-encours-accueil\.mjs'/);
  assert.match(wf, /'src\/Renovation\/encoursFournisseursAccueil\.mjs'/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`✓ ${nom}`); } catch (e) { ko++; console.error(`✗ ${nom}\n  ${e.stack || e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications passées.`);
if (ko) process.exit(1);
