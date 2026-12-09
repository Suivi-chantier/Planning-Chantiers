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
//    mêmes droits, mail du vendredi non modifié ;
//  - (décision de François du 05/12/2026) échéances antérieures au suivi
//    bancaire : non comptées dans l'encours, montrées à part (case grise,
//    bascule afficher / masquer), même règle et même explication pour la page,
//    le PDF, le bloc du jour et le mail du vendredi (tests 11 à 16).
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
const BLOC = await import("../src/Renovation/administratifFournisseursV1.mjs");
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
  assert.match(PAGE, /const synthese = syntheseEncours\(\{ moisList: tout\.moisList, moisCourant: cleMois, suivi \}\);/);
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

// ═══ Échéances antérieures au suivi bancaire (décision du 05/12/2026) ═══════
// Exemples issus des tests, données fictives. Suivi bancaire fictif à partir
// du 01/12/2026 (la vraie date est lue dans planning_config, jamais codée).
const SUIVI = P.suiviBancaireEncours({ valeur: "2026-12-01", erreur: null });
const DONNEES_SUIVI = { ...DONNEES, debutSuivi: { valeur: "2026-12-01", erreur: null } };
const SYN_S = A.syntheseEncours({ moisList, moisCourant: "2026-12", suivi: SUIVI });
const FOURN_S = A.fournisseursEncours(moisList, "2026-12", SUIVI);

test("11. règle : antérieur = mois entièrement avant le début du suivi ET aucun paiement bancaire lié ; sans date jamais", () => {
  assert.deepEqual(SUIVI, { date: "2026-12-01", mois: "2026-12", dateLisible: "01/12/2026", erreur: null });
  const pf = { payeBanque: 0, docs: [{ kind: "fact" }] };
  assert.equal(P.estAnterieurAuSuivi("2026-11", pf, SUIVI), true, "novembre, rien de lié : antérieur");
  assert.equal(P.estAnterieurAuSuivi("2026-12", pf, SUIVI), false, "mois de début : compté, même en retard plus tard");
  assert.equal(P.estAnterieurAuSuivi("2027-01", pf, SUIVI), false);
  assert.equal(P.estAnterieurAuSuivi("____", pf, SUIVI), false, "sans date : inconnu ≠ antérieur");
  assert.equal(P.estAnterieurAuSuivi("", pf, SUIVI), false);
  assert.equal(P.estAnterieurAuSuivi("2026-11", { payeBanque: 10, docs: [] }, SUIVI), false, "part payée par la banque : compté");
  assert.equal(P.estAnterieurAuSuivi("2026-11", { payeBanque: 0, docs: [{ kind: "fact", paiementBanque: { statut: "payee_reference_inconnue" } }] }, SUIVI), false,
    "paiement bancaire lié (même sans TTC) : compté");
  // Début en cours de mois : le mois de début n'est pas « entièrement avant ».
  const mi = P.suiviBancaireEncours("2026-12-15");
  assert.equal(P.estAnterieurAuSuivi("2026-12", pf, mi), false);
  assert.equal(P.estAnterieurAuSuivi("2026-11", pf, mi), true);
  // Date illisible ou absente : rien n'est séparé, et c'est dit.
  for (const d of [P.suiviBancaireEncours(null), P.suiviBancaireEncours({ valeur: null, erreur: "réseau coupé" }), P.suiviBancaireEncours("12/2026")]) {
    assert.ok(d.erreur && !d.mois, "erreur renseignée");
    assert.equal(P.estAnterieurAuSuivi("2026-11", pf, d), false);
    assert.match(P.noteSuiviIllisible(d), /non séparées .* restent comptées dans l'encours/);
  }
  assert.equal(P.noteSuiviIllisible(SUIVI), null);
});

test("12. bandeau : encours total hors antérieurs, montant masqué à part, mêmes autres parts, décembre inchangé", () => {
  assert.equal(centimes(SYN_S.anterieurSuivi), centimes(1000), "facture FA-1 d'échéance novembre : non comptée");
  assert.equal(centimes(SYN_S.aPayer), centimes(SYN.aPayer - 1000));
  assert.equal(SYN_S.echeancePassee, 0, "plus aucun retard depuis le début du suivi");
  assert.equal(centimes(SYN_S.echeanceMois), centimes(SYN.echeanceMois), "à payer ce mois inchangé");
  assert.equal(centimes(SYN_S.sansDate), centimes(40), "sans date : jamais masqué");
  assert.equal(centimes(SYN_S.aVenir), centimes(80));
  assert.equal(centimes(SYN_S.echeancePassee + SYN_S.echeanceMois + SYN_S.aVenir + SYN_S.sansDate), centimes(SYN_S.aPayer), "les parts comptées font le total");
  assert.equal(centimes(SYN_S.aPayer + SYN_S.anterieurSuivi), centimes(SYN.aPayer), "rien ne disparaît : compté + masqué = avant");
  assert.equal(SYN_S.libelleAnterieur, "Avant le 01/12/2026 — paiement non vérifié");
  assert.equal(SYN_S.explicationAnterieur, `hors ${P.eur(1000)} € d'échéances antérieures au suivi bancaire du 01/12/2026, non vérifiables`);
  assert.equal(SYN_S.nbMoisAnterieurs, 1);
  assert.equal(SYN_S.nbFacturesAPayer, 3, "la facture antérieure n'est plus « à payer »");
  // Sans suivi (lecture ratée) : comportement d'avant, avec la mention.
  const sans = A.syntheseEncours({ moisList, moisCourant: "2026-12", suivi: P.suiviBancaireEncours(null) });
  assert.equal(centimes(sans.aPayer), centimes(SYN.aPayer));
  assert.equal(sans.anterieurSuivi, 0);
  assert.ok(sans.noteSuivi);
});

test("13. par fournisseur : à payer hors antérieurs, filtre et pastille, total de sélection explicite", () => {
  const n = FOURN_S.find((f) => f.nom === "NEGOCE FICTIF");
  assert.equal(centimes(n.aPayer), centimes(250.5));
  assert.equal(centimes(n.anterieurSuivi), centimes(1000));
  assert.equal(n.echeancePassee, 0);
  assert.equal(n.plusAncienneEcheance, null, "une échéance antérieure n'est pas un retard");
  assert.equal(n.mois.find((m) => m.mois === "2026-11").position, A.POSITIONS_MOIS.ANTERIEUR_SUIVI);
  assert.equal(n.mois.find((m) => m.mois === "2026-11").aPayer, 1000, "montant inchangé, seulement rangé à part");
  assert.deepEqual(A.filtrerFournisseursEncours(FOURN_S, { filtre: F.ANTERIEUR_SUIVI }).map((f) => f.nom), ["NEGOCE FICTIF"]);
  assert.equal(A.filtrerFournisseursEncours(FOURN_S, { filtre: F.ECHEANCE_PASSEE }).length, 0);
  const c = A.compterFiltresEncours(FOURN_S);
  assert.equal(c[F.ANTERIEUR_SUIVI], 1);
  const t = A.totalSelectionEncours(FOURN_S);
  assert.equal(centimes(t.aPayer), centimes(SYN_S.aPayer), "somme des fournisseurs = encours total affiché");
  assert.equal(centimes(t.anterieur), centimes(SYN_S.anterieurSuivi));
  // Un fournisseur dont tout est antérieur sort du filtre « À payer » par défaut.
  const seul = { ...DONNEES, factures: [DONNEES.factures[0]], commandes: [] };
  const g = P.regrouperEncoursParMois(P.itemsEncoursFournisseurs(seul));
  const l = A.fournisseursEncours(g.moisList, "2026-12", SUIVI);
  assert.equal(A.filtrerFournisseursEncours(l, { filtre: F.A_PAYER }).length, 0);
  assert.equal(A.filtrerFournisseursEncours(l, { filtre: F.ANTERIEUR_SUIVI }).length, 1, "consultable en un clic");
});

test("14. même chiffre partout : page (bandeau), vue par échéance / PDF, mail du vendredi, bloc du jour", () => {
  const rep = P.repartirEncoursSuivi(moisList, SUIVI);
  assert.equal(centimes(rep.aPayer), centimes(SYN_S.aPayer), "répartition partagée = bandeau");
  assert.equal(centimes(rep.anterieur), centimes(SYN_S.anterieurSuivi));
  assert.equal(rep.explication, SYN_S.explicationAnterieur, "même explication");
  // Vue par échéance et PDF : lignes de mois affichées (masquées par défaut).
  const affiches = P.moisAffichesEncours(moisList, rep);
  assert.ok(!affiches.some((g) => g.mois === "2026-11"), "novembre masqué par défaut");
  assert.equal(centimes(affiches.reduce((s, g) => s + rep.parMois.get(g.mois).aPayerCompte, 0)), centimes(SYN_S.aPayer), "« À payer · tous les mois » du PDF = bandeau");
  // Bascule : affichés, ils reviennent dans la liste mais restent non comptés.
  const tous = P.moisAffichesEncours(moisList, rep, { afficherAnterieurs: true });
  assert.equal(tous.length, moisList.length);
  assert.equal(centimes(tous.reduce((s, g) => s + rep.parMois.get(g.mois).aPayerCompte, 0)), centimes(SYN_S.aPayer), "le total ne les inclut pas");
  assert.equal(rep.parMois.get("2026-11").entierementAnterieur, true);
  // Mail du vendredi.
  const mail = M.encoursDuMailV2({ donnees: DONNEES_SUIVI, moisCourant: "2026-12" });
  assert.equal(centimes(mail.moisCourant.aPayer), centimes(SYN_S.echeanceMois), "chiffre annoncé inchangé");
  assert.ok(!mail.mois.some((g) => g.mois === "2026-11"), "mois antérieur absent du détail");
  assert.equal(centimes(mail.anterieurs.montant), centimes(SYN_S.anterieurSuivi));
  assert.equal(mail.anterieurs.explication, SYN_S.explicationAnterieur, "même phrase que la page");
  assert.equal(mail.anterieurs.libelle, SYN_S.libelleAnterieur);
  // Bloc du jour : il ne montre que le mois en cours et les suivants (non concernés).
  const B = BLOC.partieEncoursV1({ donnees: DONNEES_SUIVI, moisCourant: "2026-12" });
  assert.equal(centimes(B.aPayer), centimes(SYN_S.echeanceMois));
  assert.ok(B.suivants.every((x) => x.mois >= SUIVI.mois));
  // Le calcul par document / par mois ne change pas.
  const sansSuivi = P.regrouperEncoursParMois(P.itemsEncoursFournisseurs(DONNEES_SUIVI));
  assert.deepEqual(sansSuivi.moisList.map((g) => [g.mois, g.aPayer]), moisList.map((g) => [g.mois, g.aPayer]));
});

test("15. lecture de la date de début : même requête que la page Banque, jamais codée en dur", () => {
  const lecture = sansCommentaires(lire("src/Renovation/encoursFournisseursLecture.mjs"));
  assert.match(lecture, /from\("planning_config"\)\.select\("value"\)\.eq\("key", "banque_debut_suivi_justificatifs"\)\.maybeSingle\(\)/);
  assert.match(lecture, /debutSuivi,/);
  for (const f of ["encoursFournisseursPageV1.mjs", "encoursFournisseursAccueil.mjs", "encoursFournisseursMailV2.mjs", "PageEncoursFournisseurs.jsx", "encoursDoc.js"]) {
    assert.ok(!/2026-12-01|01\/12\/2026/.test(sansCommentaires(lire(`src/Renovation/${f}`))), `${f} : pas de date en dur`);
  }
  assert.ok(!/2026-12-01|01\/12\/2026/.test(sansCommentaires(lire("api/cron-encours-fournisseurs.js"))), "mail : pas de date en dur");
  const pur = sansCommentaires(lire("src/Renovation/encoursFournisseursPageV1.mjs"));
  // (echeanceISO, déjà là avant, manipule une date reçue en paramètre : pas d'horloge.)
  assert.ok(!/supabase|Date\.now\(|new Date\(\)|localStorage|fetch\(/.test(pur), "règle dans un module pur, sans horloge");
});

test("16. écran, PDF, mail : case grise, bascule, colonne, mention, explication", () => {
  assert.match(PAGE, /const suivi = suiviBancaireEncours\(debutSuivi\);/);
  assert.match(PAGE, /setDebutSuivi\(donnees\.debutSuivi/);
  assert.match(PAGE, /useState\(false\); \/\/ échéances antérieures au suivi : masquées par défaut/);
  assert.match(PAGE, /cle: "anterieur_suivi", icon: CalendarClock, couleur: "#a0a6b4", gris: true/);
  assert.match(PAGE, /non compté dans l'encours · /);
  assert.match(PAGE, /action: basculerAnterieurs, actifForce: afficherAnterieurs/);
  assert.match(PAGE, /synthese\.explicationAnterieur \? `, \$\{synthese\.explicationAnterieur\}`/, "phrase sous l'encours total");
  assert.match(PAGE, /cle: "anterieur_suivi", titre: synthese\.libelleAnterieur, gris: true/, "colonne du tableau, même libellé");
  assert.match(PAGE, /f === FILTRES_ENCOURS\.ANTERIEUR_SUIVI && synthese\.libelleAnterieur \? synthese\.libelleAnterieur/, "pastille, même libellé");
  assert.match(PAGE, /const repSel = repartirEncoursSuivi\(moisList, suivi\);/);
  assert.match(PAGE, /const moisVisibles = moisAffichesEncours\(moisList, repSel, \{ afficherAnterieurs \}\);/);
  assert.match(PAGE, /trancherListe\(moisVisibles,/, "vue par échéance : mois antérieurs masqués par défaut");
  assert.match(PAGE, /noteAnterieurs: repSel\.explication \|\| repSel\.note \|\| ""/, "PDF : même explication");
  assert.match(PAGE, /data-encours-bascule-anterieurs/);
  assert.match(PAGE, /MENTION_ANTERIEUR_SUIVI/);
  assert.equal(P.MENTION_ANTERIEUR_SUIVI, "antérieur au suivi bancaire — non vérifié");
  const mail = lire("api/cron-encours-fournisseurs.js");
  assert.match(mail, /encours\.anterieurs && encours\.anterieurs\.explication/);
  assert.match(mail, /encours\.noteSuivi/);
  assert.match(sansCommentaires(lire("src/Renovation/VueAchatsParMois.jsx")), /data-achats-note-encours/, "vue par mois d'achat : explication");
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Encours fournisseurs : les restes à payer antérieurs au suivi bancaire ne sont plus comptés"/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`✓ ${nom}`); } catch (e) { ko++; console.error(`✗ ${nom}\n  ${e.stack || e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications passées.`);
if (ko) process.exit(1);
