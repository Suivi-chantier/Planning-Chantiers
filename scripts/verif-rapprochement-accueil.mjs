#!/usr/bin/env node
// Vérifie la nouvelle présentation de « Rapprochement factures » (demande de
// François du 04/12/2026, sur le modèle de « Scanner un document ») :
//  - module pur accueilRapprochement.mjs : filtres rapides, recherche
//    (règle de la page déplacée à l'identique), regroupement par mois (même
//    total), chiffres du bandeau = longueur du filtre du même nom ;
//  - écran : bandeau MobileHero, onglets en pastilles, états chargement /
//    erreur / vide / aucun résultat distincts (une erreur n'est jamais une
//    liste vide), lecture partielle signalée ;
//  - colonne « BL liés » (demande du 04/12/2026) : résumé par la règle
//    partagée avec la fiche (liaisonsBlFacture.mjs), lecture groupée en
//    lecture seule, « lecture impossible » jamais confondue avec « aucun BL » ;
//  - « Afficher les suivants » : tranches de 100, totaux sur toutes les lignes ;
//  - RIEN NE CHANGE fonctionnellement : mêmes écritures en base (mêmes RPC,
//    mêmes insert / update), mêmes mentions de paiement bancaire, renvoi vers
//    « Scanner un document » seulement si le rôle y a accès.
// Fichiers source et module pur (données fictives) : aucun réseau, aucune base.
//   node scripts/verif-rapprochement-accueil.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

const A = await import("../src/Renovation/accueilRapprochement.mjs");
const { construireHistoriqueRapprochement, facturesARapprocherV1 } = await import("../src/Renovation/historiqueRapprochementV1.mjs");
const F = A.FILTRES_RAPPROCHEMENT;

// Exemples issus des tests, données fictives.
const HISTO = construireHistoriqueRapprochement({
  fournisseurs: [{ id: "f30", mode_paiement: "30j" }],
  factures: [
    { id: 1, fournisseur_nom: "NEGOCE FICTIF", numero: "FA 2026 001", date_facture: "2026-12-02", montant_ht: 100, statut: "a_rapprocher" },
    { id: 2, fournisseur_nom: "NEGOCE FICTIF", numero: "FA-002", date_facture: "2026-11-15", montant_ht: 250.5, statut: "rapprochee" },
    { id: 3, fournisseur_nom: "BOIS FICTIF", numero: "B-9", date_facture: "2026-10-03", montant_ht: null, statut: "archivee" },
    { id: 4, fournisseur_nom: "BOIS FICTIF", numero: "", date_facture: null, created_at: "2026-09-20T08:00:00Z", montant_ht: 40, statut: "a_rapprocher" },
  ],
  commandes: [
    { id: 10, fournisseur_id: "x", fournisseur_nom: "QUINCAILLERIE FICTIVE", doc_numero: "T1", date_doc: "2026-12-01", montant_ht: 12, statut_facturation: "facture" },
    { id: 11, fournisseur_id: "f30", fournisseur_nom: "LOUEUR FICTIF", doc_numero: "L7", date_doc: "2026-11-30", montant_ht: 80, statut_facturation: "en_attente_facture" },
  ],
});

test("1. filtres rapides : mêmes états que les badges de la liste", () => {
  const ids = (f, o) => A.filtrerHistoriqueRapprochement(HISTO, { filtre: f, ...o }).map((it) => it.key);
  assert.deepEqual(ids(F.TOUS), HISTO.map((it) => it.key));
  assert.deepEqual(ids(F.A_RAPPROCHER).sort(), ["f_1", "f_4"]);
  assert.deepEqual(ids(F.RAPPROCHEES), ["f_2"]);
  assert.deepEqual(ids(F.ARCHIVEES), ["f_3"]);
  assert.deepEqual(ids(F.RECUS).sort(), ["c_10", "c_11"]);
  assert.deepEqual(ids(F.CE_MOIS, { mois: "2026-12" }).sort(), ["c_10", "f_1"]);
  assert.deepEqual(ids(F.CE_MOIS, { mois: "" }), [], "mois inconnu : rien, jamais tout");
  // Un reçu n'est jamais « à rapprocher ».
  assert.ok(!A.correspondFiltreRapprochement(HISTO.find((it) => it.key === "c_10"), F.A_RAPPROCHER));
});

test("2. recherche : règle de la page inchangée (casse, n° sans espaces)", () => {
  const r = (t) => A.filtrerHistoriqueRapprochement(HISTO, { texte: t }).map((it) => it.key).sort();
  assert.deepEqual(r("negoce"), ["f_1", "f_2"]);
  assert.deepEqual(r("fa2026001"), ["f_1"]);
  assert.deepEqual(r("  B-9 "), ["f_3"]);
  assert.deepEqual(r(""), HISTO.map((it) => it.key).sort());
  // Filtre + recherche se combinent.
  assert.deepEqual(A.filtrerHistoriqueRapprochement(HISTO, { filtre: F.A_RAPPROCHER, texte: "bois" }).map((it) => it.key), ["f_4"]);
});

test("3. regroupement par mois : même total que la page, sans montant compté à part", () => {
  const g = A.regrouperParMoisRapprochement(HISTO);
  assert.deepEqual(g.map((x) => x.mois), ["2026-12", "2026-11", "2026-10", "2026-09"]);
  assert.equal(g[0].total, 112);
  assert.equal(g[1].total, 330.5);
  assert.equal(g[2].total, 0);
  assert.equal(g[2].sansMontant, 1, "montant absent : dit, pas confondu avec 0 €");
  const sansDate = A.regrouperParMoisRapprochement([{ key: "z", dateISO: "", montant: 5 }]);
  assert.equal(sansDate[0].mois, "____");
});

test("4. chiffres du bandeau = longueur du filtre du même nom", () => {
  const FG = [{ id: "a", statut: "a_rapprocher" }, { id: "b", statut: "rapprochee" }, { id: "c", statut: "a_rapprocher" }];
  const c = A.compterAccueilRapprochement({ historique: HISTO, facturesFg: FG, mois: "2026-12" });
  const n = (f) => A.filtrerHistoriqueRapprochement(HISTO, { filtre: f, mois: "2026-12" }).length;
  assert.equal(c.total, n(F.TOUS));
  assert.equal(c.aRapprocher, n(F.A_RAPPROCHER));
  assert.equal(c.aRapprocher, facturesARapprocherV1(HISTO).length, "même nombre que le bloc du jour");
  assert.equal(c.rapprochees, n(F.RAPPROCHEES));
  assert.equal(c.archivees, n(F.ARCHIVEES));
  assert.equal(c.recus, n(F.RECUS));
  assert.equal(c.ceMois, n(F.CE_MOIS));
  assert.equal(c.plusAncienneARapprocher, "2026-09-20");
  assert.equal(c.fgTotal, 3);
  assert.equal(c.fgAValider, 2);
  assert.deepEqual(A.filtrerFgParStatut(FG, "a_rapprocher").map((f) => f.id), ["a", "c"]);
  assert.equal(A.filtrerFgParStatut(FG, "").length, 3);
  const vide = A.compterAccueilRapprochement({});
  assert.equal(vide.aRapprocher, 0);
  assert.equal(vide.plusAncienneARapprocher, null);
});

test("5. module pur, façade .js", () => {
  const pur = sansCommentaires(lire("src/Renovation/accueilRapprochement.mjs"));
  assert.ok(!/supabase|new Date\(|Date\.now\(|localStorage|fetch\(/.test(pur), "ni base, ni horloge");
  assert.match(lire("src/Renovation/accueilRapprochement.js"), /export \* from "\.\/accueilRapprochement\.mjs";/);
});

const PAGE_BRUTE = lire("src/Renovation/RapprochementFactures.jsx");
const PAGE = sansCommentaires(PAGE_BRUTE);
const accueil = PAGE.slice(PAGE.indexOf('if (step === "home") {'), PAGE.indexOf('if (step === "capture") {'));

test("6. écran : bandeau, onglets en pastilles, chiffres du module", () => {
  assert.match(accueil, /<MobileHero accent=\{acc\.accent\}[\s\S]*?title="Rapprochement factures"/);
  assert.match(accueil, /<MobileTabs tabs=\{onglets\} value=\{ongletAccueil\}/);
  assert.match(accueil, /const compte = compterAccueilRapprochement\(\{ historique, facturesFg, mois: moisCourant, liaisonsBl \}\);/);
  assert.match(accueil, /const histFiltre = filtrerHistoriqueRapprochement\(historique, \{ filtre: filtreRapide, texte: recherche, mois: moisCourant, liaisonsBl \}\);/);
  assert.match(accueil, /const groupesMois = regrouperParMoisRapprochement\(histFiltre\);/);
  for (const o of ['"Factures de chantier"', '"Frais généraux"', '"Tickets de caisse"']) assert.ok(accueil.includes(o), o);
  // Bouton principal existant mis en valeur, même action.
  assert.match(accueil, /nouvelleFacture\(ongletAccueil === NATURE_FRAIS_GENERAUX \? NATURE_FRAIS_GENERAUX : NATURE_CHANTIER\)/);
});

test("7. états distincts : une erreur n'est jamais une liste vide", () => {
  for (const d of ["data-rappro-chargement", "data-rappro-erreur", "data-rappro-vide", "data-rappro-aucun-resultat", "data-rappro-liste-incomplete"]) {
    assert.ok(accueil.includes(d), d);
  }
  assert.match(accueil, /Ce n'est pas une liste vide : la lecture a échoué/);
  assert.match(accueil, /onClick=\{loadHistorique\}[^>]*><Icon as=\{RefreshCw\}[^>]*\/> Réessayer/);
  // Tuiles : « — » si la lecture a échoué, « … » pendant le chargement, jamais 0.
  assert.match(accueil, /\(chargement \? "…" : erreur \? "—" : String\(n\)\)/);
  // La lecture remonte ses erreurs (rapprochementDonnees.js) et la page les garde.
  const donnees = sansCommentaires(lire("src/Renovation/rapprochementDonnees.js"));
  assert.match(donnees, /return \{ fournisseurs: fournData \|\| \[\], factures: fRes\.data \|\| \[\], commandes, erreurs \};/);
  assert.match(PAGE, /setErreurHist\(\{ factures: lectures\.erreurs\?\.factures \|\| null, recus: lectures\.erreurs\?\.recus \|\| null, autre: null \}\);/);
  for (const f of ["src/Renovation/OngletFacturesFraisGeneraux.jsx", "src/Renovation/OngletTicketsCaisse.jsx"]) {
    const src = sansCommentaires(lire(f));
    assert.match(src, /Ce n'est pas une liste vide : la lecture a échoué\./, f);
    assert.match(src, /Réessayer/, f);
  }
});

test("8. rien ne change : mêmes écritures en base, mêmes RPC", () => {
  const ecritures = (PAGE_BRUTE.match(/rpc\("[a-z_]+"|from\("[a-z_]+"\)\.(insert|update|delete|upsert)/g) || []).sort();
  assert.deepEqual(ecritures, [
    'from("commande_lignes").insert', 'from("commandes").insert', 'from("commandes").update',
    'from("facture_bl").insert', 'from("facture_bl").update', 'from("factures").insert',
    'rpc("affecter_frais_facture"', 'rpc("affecter_frais_facture"', 'rpc("affecter_frais_generaux"', 'rpc("affecter_frais_generaux"',
    'rpc("cloturer_avoir_fournisseur"', 'rpc("contester_ecart_facture_bl"', 'rpc("creer_avoir_fournisseur"',
    'rpc("diagnostiquer_rattrapage_facture"', 'rpc("imputer_avoir_fournisseur"', 'rpc("rattraper_couts_facture"',
    'rpc("resoudre_ecart_facture_bl"', 'rpc("valider_rapprochement_facture"',
  ]);
  for (const f of ["src/Renovation/OngletFacturesFraisGeneraux.jsx", "src/Renovation/OngletTicketsCaisse.jsx", "src/Renovation/accueilRapprochement.mjs"]) {
    assert.ok(!/supabase/.test(sansCommentaires(lire(f))), `${f} : aucun accès direct à la base`);
  }
  // Source brute : le retrait des commentaires /* */ mangerait « image/* ».
  assert.match(PAGE_BRUTE, /accept="image\/\*" capture="environment"/);
  assert.match(PAGE_BRUTE, /accept="image\/\*,application\/pdf" multiple/);
});

test("9. paiements bancaires : mêmes mentions (dont « paiement antérieur au suivi… non vérifié »)", () => {
  assert.match(accueil, /<MentionPaiement T=\{T\} paiements=\{paiements\} type=\{it\.kind === "facture" \? "facture" : "commande"\} id=\{it\.raw\?\.id\} \/>/);
  assert.match(lire("src/Renovation/OngletFacturesFraisGeneraux.jsx"), /<MentionPaiement T=\{T\} paiements=\{paiements\} type="facture" id=\{f\.id\} \/>/);
  assert.match(lire("src/Renovation/OngletTicketsCaisse.jsx"), /<MentionPaiement T=\{T\} paiements=\{paiements\} type=\{t\.origine === "commande" \? "commande" : "facture"\} id=\{t\.sourceId\} \/>/);
  assert.match(lire("src/Renovation/facturesPayees.mjs"), /Paiement antérieur au suivi bancaire \(\$\{dateSuiviLisible\(d\.date\)\}\) — non vérifié/);
});

test("10. droits : renvoi vers Scanner un document seulement si autorisé ; aucune nouvelle page", () => {
  const app = lire("src/App.jsx");
  assert.match(app, /<PageRapprochementFactures [^>]*chantiers=\{chantiersExploitation\} pageAutorisee=\{\(id\)=>canAccess\(role,id\)\} onOuvrirPage=\{\(cible\)=>\{ if \(canAccess\(role,cible\)\) setPage\(cible\); \}\}\/>/);
  assert.match(app, /p==="rapprochement"\s+&& \(canAccess\(role,"rapprochement"\)\s+\?/);
  assert.match(accueil, /const peutScanner = !!onOuvrirPage && \(!pageAutorisee \|\| pageAutorisee\("capture-cmd"\)\);/);
  assert.ok(!/accueil-rapprochement|rapprochement-accueil/.test(lire("src/access.js")), "aucune nouvelle page dans access.js");
});

test("11. journal des mises à jour ; branché dans le workflow factures-v2", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Rapprochement factures : nouvelle présentation"/);
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Rapprochement factures : BL liés et affichage par tranches"/);
  const wf = lire(".github/workflows/factures-v2.yml");
  assert.match(wf, /node scripts\/verif-rapprochement-accueil\.mjs/);
  assert.match(wf, /'scripts\/verif-rapprochement-accueil\.mjs'/);
  assert.match(wf, /'src\/Renovation\/accueilRapprochement\.mjs'/);
  assert.match(wf, /'src\/Renovation\/liaisonsBlFacture\.mjs'/);
});


const L = await import("../src/Renovation/liaisonsBlFacture.mjs");
// Exemples issus des tests, données fictives.
const FACT = (id, statut = "rapprochee", extra = {}) => ({ key: `f_${id}`, kind: "facture", id, statut, dateISO: "2026-11-01", raw: { id, statut, ...extra } });
const LIAISONS = [
  { facture_id: "a", statut: "rapproche" }, { facture_id: "a", statut: "rapproche" },
  { facture_id: "b", statut: "rapproche" }, { facture_id: "b", statut: "ecart" }, { facture_id: "b", statut: "rapproche" },
  { facture_id: "c", statut: "manquant" }, { facture_id: "c", statut: "rapproche" },
  { facture_id: "d", statut: "ecart", resolution: "accepte" },
  { facture_id: "e", statut: "bizarre" },
];
const LECTURE = { parFacture: L.regrouperLiaisonsParFacture(LIAISONS), erreur: null, chargement: false };

test("12. résumé « BL liés » : rapprochés, écart, manquant, aucun, archivée, sans objet, lecture impossible", () => {
  const r = (it, lec = LECTURE) => L.resumeBlFacture(it, lec);
  assert.deepEqual([r(FACT("a")).texte, r(FACT("a")).etat], ["2 BL · rapprochés", "rapproches"]);
  assert.deepEqual([r(FACT("b")).texte, r(FACT("b")).ton], ["3 BL · 1 écart", "warning"]);
  assert.deepEqual([r(FACT("c")).texte, r(FACT("c")).ton], ["2 BL · 1 manquant", "danger"]);
  assert.equal(r(FACT("d")).texte, "1 BL · 1 écart accepté");
  assert.equal(r(FACT("d")).etat, "rapproches", "écart accepté : plus une anomalie");
  assert.equal(r(FACT("e")).texte, "1 BL · 1 statut inconnu", "statut inconnu dit, jamais compté rapproché");
  assert.equal(r(FACT("z", "a_rapprocher")).texte, "aucun BL lié");
  assert.deepEqual([r(FACT("z", "archivee")).texte, r(FACT("z", "archivee")).etat], ["archivée sans BL", "archivee_sans_bl"]);
  // Sans objet : reçu comptant / facture 30j, avoir.
  assert.equal(r({ key: "c_1", kind: "recu", id: 1, raw: {} }).texte, "—");
  assert.equal(r(FACT("a", "rapprochee", { type_document: "avoir" })).texte, "—");
  // Lecture impossible : jamais « aucun BL lié » ; en cours : « … ».
  const ko = { parFacture: null, erreur: "réseau", chargement: false };
  assert.deepEqual([r(FACT("z", "a_rapprocher"), ko).texte, r(FACT("z", "a_rapprocher"), ko).etat], ["BL : lecture impossible", "lecture_impossible"]);
  assert.equal(r(FACT("a"), ko).texte, "BL : lecture impossible");
  assert.equal(r(FACT("a"), { parFacture: null, erreur: null, chargement: true }).texte, "…");
  assert.equal(r(FACT("a"), {}).etat, "chargement", "lecture absente : jamais « aucun BL »");
});

test("13. règle partagée fiche / liste : mêmes statuts, mêmes couleurs, même phrase « aucun BL »", () => {
  assert.deepEqual({ ...L.LIBELLE_STATUT_BL }, { rapproche: "Rapproché", ecart: "Écart", manquant: "Manquant" });
  assert.equal(L.libelleStatutBl("bizarre"), "Statut inconnu (bizarre)");
  assert.equal(L.libelleStatutBl(null), "Statut inconnu (vide)");
  assert.deepEqual(["rapproche", "ecart", "manquant", "x"].map(L.tonStatutBl), ["success", "warning", "danger", "danger"]);
  assert.equal(L.libelleAucunBlFiche("archivee"), "Aucun BL rattaché (facture archivée sans rapprochement).");
  assert.equal(L.libelleAucunBlFiche("a_rapprocher"), "Aucun BL rattaché.");
  // La fiche appelle le module (plus de table de libellés locale ni de couleur recalculée).
  assert.ok(!/LIBELLE_STATUT_BL\s*=/.test(PAGE), "aucune table de statuts BL dans la page");
  assert.match(PAGE, /import \{ libelleStatutBl, tonStatutBl, libelleAucunBlFiche, regrouperLiaisonsParFacture, resumeBlFacture, blSansObjet \} from "\.\/liaisonsBlFacture\.js";/);
  assert.match(PAGE, /const sem = SEMANTIC\[tonStatutBl\(b\.statut\)\];/);
  assert.match(PAGE, /\{libelleStatutBl\(b\.statut\)\}/);
  assert.match(PAGE, /\{libelleAucunBlFiche\(c\.statut\)\}/);
  assert.match(PAGE, /BL : lecture impossible \(\{blErreur\}\)/, "fiche : lecture en échec dite, jamais « aucun BL »");
  // La liste : même module.
  assert.match(accueil, /const r = resumeBlFacture\(it, liaisonsBl\);/);
  assert.match(accueil, /"BL liés"/);
  assert.match(accueil, /loadLiaisonsBl\(historique\)/, "réessayer la lecture des BL");
  const pur = sansCommentaires(lire("src/Renovation/liaisonsBlFacture.mjs"));
  assert.ok(!/supabase|new Date\(|Date\.now\(|localStorage|fetch\(/.test(pur), "module pur");
  assert.match(lire("src/Renovation/liaisonsBlFacture.js"), /export \* from "\.\/liaisonsBlFacture\.mjs";/);
});

test("14. lecture groupée des liaisons : une requête pour la liste, lecture seule", () => {
  const donnees = sansCommentaires(lire("src/Renovation/rapprochementDonnees.js"));
  const fn = donnees.slice(donnees.indexOf("export async function lireLiaisonsBlFactures"));
  assert.match(fn, /from\("facture_bl"\)\s*\.select\("id, facture_id, statut, resolution"\)\s*\.in\("facture_id", lot\)/);
  assert.match(fn, /if \(err\) return \{ data: null, error: err \};/, "échec : data null, pas une liste vide");
  assert.ok(!/\.(insert|update|upsert|delete|rpc)\(/.test(donnees), "lecture seule");
  // Pas une requête par ligne : la page appelle la lecture groupée une fois pour l'historique.
  assert.equal((PAGE.match(/lireLiaisonsBlFactures\(/g) || []).length, 1);
  // Filtre « Écart ou BL manquant » : même règle, compte = lignes du filtre, « — » si illisible.
  const h = [FACT("a"), FACT("b"), FACT("c"), FACT("d"), FACT("e"), FACT("z", "archivee"), { key: "c_1", kind: "recu", id: 1, raw: {} }];
  const ids = A.filtrerHistoriqueRapprochement(h, { filtre: F.ECART_BL, liaisonsBl: LECTURE }).map((it) => it.key);
  assert.deepEqual(ids, ["f_b", "f_c", "f_e"]);
  assert.equal(A.compterAccueilRapprochement({ historique: h, liaisonsBl: LECTURE }).ecartBl, ids.length);
  assert.equal(A.compterAccueilRapprochement({ historique: h, liaisonsBl: { erreur: "x" } }).ecartBl, null, "illisible : jamais 0");
  assert.deepEqual(A.filtrerHistoriqueRapprochement(h, { filtre: F.ECART_BL, liaisonsBl: { erreur: "x" } }), []);
  assert.match(accueil, /Les BL liés n'ont pas pu être lus : ce filtre ne peut pas être calculé/);
});

test("15. afficher les suivants : tranches de 100, totaux des mois et du bandeau sur toutes les lignes", () => {
  assert.equal(A.TAILLE_TRANCHE, 100);
  // 150 documents fictifs : 80 en décembre (1 € chacun), 70 en novembre (2 € chacun).
  const liste = [
    ...Array.from({ length: 80 }, (_, i) => ({ key: `d${i}`, kind: "facture", statut: "a_rapprocher", dateISO: "2026-12-05", montant: 1 })),
    ...Array.from({ length: 70 }, (_, i) => ({ key: `n${i}`, kind: "facture", statut: "a_rapprocher", dateISO: "2026-11-05", montant: 2 })),
  ];
  const groupes = A.regrouperParMoisRapprochement(liste);
  const t1 = A.trancherGroupes(groupes, A.TAILLE_TRANCHE, "items");
  assert.equal(t1.affiches, 100);
  assert.equal(t1.restants, 50);
  assert.equal(t1.total, 150);
  assert.deepEqual(t1.groupes.map((g) => [g.mois, g.items.length, g.nbLignes, g.total, g.coupe]),
    [["2026-12", 80, 80, 80, false], ["2026-11", 20, 70, 140, true]], "mois coupé : total complet (140 €), pas 40 €");
  const t2 = A.trancherGroupes(groupes, 2 * A.TAILLE_TRANCHE, "items");
  assert.equal(t2.restants, 0);
  assert.deepEqual(t2.groupes.map((g) => [g.items.length, g.coupe]), [[80, false], [70, false]]);
  // Le bandeau compte toutes les lignes, pas seulement celles affichées.
  assert.equal(A.compterAccueilRapprochement({ historique: liste }).aRapprocher, 150);
  assert.deepEqual(A.trancherGroupes([], 100), { groupes: [], affiches: 0, total: 0, restants: 0 });
  // Autres clés (frais généraux : factures, tickets : tickets) ; champs du groupe conservés.
  const fg = A.trancherGroupes([{ mois: "2026-12", factures: [1, 2, 3], totalHt: 99 }], 2, "factures");
  assert.deepEqual([fg.groupes[0].factures, fg.groupes[0].totalHt, fg.groupes[0].nbLignes, fg.restants], [[1, 2], 99, 3, 1]);
  // Écrans : totaux sur la liste complète, tranche pour l'affichage, retour à la 1re tranche.
  assert.match(accueil, /const groupesMois = regrouperParMoisRapprochement\(histFiltre\);\s*const tranche = trancherGroupes\(groupesMois, nbAffiches, "items"\);/);
  assert.match(accueil, /tranche\.groupes\.map\(g =>/);
  assert.match(accueil, /<BoutonAfficherSuivants T=\{T\} restants=\{tranche\.restants\}/);
  assert.match(PAGE, /useEffect\(\(\) => \{ setNbAffiches\(TAILLE_TRANCHE\); \}, \[filtreRapide, recherche, ongletAccueil\]\);/);
  const fgSrc = sansCommentaires(lire("src/Renovation/OngletFacturesFraisGeneraux.jsx"));
  assert.match(fgSrc, /const \{ groupes: groupesComplets, totalHt, sansMontant, nombre \} = regrouperFacturesFg\(filtrees\);/);
  assert.match(fgSrc, /const tranche = trancherGroupes\(groupesComplets, nbAffiches, "factures"\);/);
  assert.match(fgSrc, /useEffect\(\(\) => \{ setNbAffiches\(TAILLE_TRANCHE\); \}, \[filtres\.mois, filtres\.categorie, filtres\.fournisseurId, filtreStatut\]\);/);
  assert.match(fgSrc, /<BoutonAfficherSuivants T=\{T\} restants=\{tranche\.restants\}/);
  const tkSrc = sansCommentaires(lire("src/Renovation/OngletTicketsCaisse.jsx"));
  assert.match(tkSrc, /const \{ groupes: groupesComplets, totalTtc, sansTtc, nombre \} = regrouperTickets\(filtres_\);/);
  assert.match(tkSrc, /const tranche = trancherGroupes\(groupesComplets, nbAffiches, "tickets"\);/);
  assert.match(tkSrc, /useEffect\(\(\) => \{ setNbAffiches\(TAILLE_TRANCHE\); \}, \[filtres\.mois, filtres\.nature\]\);/);
  assert.match(tkSrc, /<BoutonAfficherSuivants T=\{T\} restants=\{tranche\.restants\}/);
  assert.match(lire("src/Renovation/BoutonAfficherSuivants.jsx"), /Afficher les suivants \(\{restants\} restant/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`ok   ${nom}`); } catch (e) { ko++; console.error(`KO   ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications`);
process.exit(ko ? 1 : 0);
