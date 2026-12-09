#!/usr/bin/env node
// Vérifie les TICKETS DE CAISSE (projet banque-et-factures, tâche 7) :
//   - module pur src/Renovation/ticketsCaisse.mjs (lecture, valeurs illisibles
//     jamais à 0, contrôle, en-tête et lignes d'un ticket de chantier, ligne
//     d'un ticket de frais généraux, liste, filtres, regroupements, doublons) ;
//   - un ticket de chantier suit EXACTEMENT les règles de « Saisie commande »
//     (CaptureCommandeMobile.jsx) et entre dans le coût chantier comme un
//     ticket saisi là-bas ;
//   - un ticket de frais généraux n'entre ni dans un coût chantier, ni dans le
//     rapprochement, ni dans l'encours fournisseurs ;
//   - migration purement additive, lecture `analyse-commande` étendue au TTC,
//     écran dans la page existante (aucune nouvelle page, aucun droit nouveau) ;
//   - projet scanner-un-document, tâche 3 : l'onglet Tickets de caisse est en
//     consultation seule ; un ticket de frais généraux se scanne dans « Scanner
//     un document » (admins) par le MÊME circuit et les mêmes règles.
// Aucun réseau, aucune base. Exemples issus des tests, données fictives :
// commerçants, chantiers, montants et dates inventés.
//   node scripts/verif-tickets-caisse.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  TYPE_TICKET, NATURE_CHANTIER, NATURE_FRAIS_GENERAUX, NATURES_TICKET,
  nombreSaisi, ticketVide, champsIllisibles, valeursDepuisLectureChantier, valeursDepuisLectureFg,
  controlerTicket, commandeTicketChantier, lignesTicketChantier, factureTicketFg, prixLigne,
  categorieProposeeTicket, ticketsDepuisDonnees, filtrerTickets, moisDisponiblesTickets, regrouperTickets, doublonsTicket, messageDoublonTicket,
} from "../src/Renovation/ticketsCaisse.mjs";
import { lignesDeCout } from "../src/Renovation/lignesCoutChantier.mjs";
import { natureSaisie } from "../src/Renovation/saisieLotNature.mjs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const sansCommentairesSql = (src) => src.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
const migration = (suffixe) => {
  const f = readdirSync(new URL("../supabase/migrations/", import.meta.url)).filter((x) => x.endsWith(`_${suffixe}.sql`));
  assert.equal(f.length, 1, suffixe);
  return lire(`supabase/migrations/${f[0]}`);
};
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// ─── FIXTURES (données fictives) ─────────────────────────────────────────────
const LECTURE_CHANTIER = {
  fournisseur: "QUINCAILLERIE FICTIVE", doc_numero: "T-0042", date_doc: "2026-11-28",
  montant_ht: 25, montant_tva: 5, montant_ttc: 30,
  lignes: [
    { designation: "Vis inox", reference: "V1", quantite: "2", prix_unitaire: 5, prix_total: 10 },
    { designation: "Colle carrelage", reference: "", quantite: "1", prix_unitaire: 15, prix_total: 15 },
  ],
};
const TICKET_CHANTIER = {
  ...valeursDepuisLectureChantier(LECTURE_CHANTIER, { devinerLot: (l) => (/colle/i.test(l) ? "carrelage" : "plomberie"), lotsConnus: ["carrelage", "plomberie"] }),
  chantier_id: "ch-fictif",
};

// ─── MODULE PUR ──────────────────────────────────────────────────────────────
test("module pur : aucun accès Supabase, aucune horloge ; façade .js", () => {
  const src = sansCommentaires(lire("src/Renovation/ticketsCaisse.mjs"));
  assert.ok(!/supabase/i.test(src));
  assert.ok(!/new Date\s*\(|Date\.now\s*\(/.test(src));
  assert.match(lire("src/Renovation/ticketsCaisse.js"), /export \* from "\.\/ticketsCaisse\.mjs"/);
  assert.deepEqual(NATURES_TICKET.map((n) => n.id), [NATURE_CHANTIER, NATURE_FRAIS_GENERAUX]);
});

test("lecture des nombres = copie exacte de « Saisie commande » (toNum)", () => {
  const capture = lire("src/Renovation/CaptureCommandeMobile.jsx");
  assert.ok(capture.includes(`const n = parseFloat(String(v).replace(",", ".").replace(/[^0-9.]/g, ""));`), "toNum de CaptureCommandeMobile inchangé");
  assert.ok(lire("src/Renovation/ticketsCaisse.mjs").includes(`const n = parseFloat(String(v).replace(",", ".").replace(/[^0-9.]/g, ""));`));
  assert.equal(nombreSaisi("12,5 m²"), 12.5);
  assert.equal(nombreSaisi(""), null);
  assert.equal(nombreSaisi("abc"), null);
});

test("lecture chantier : en-tête, lignes, lot deviné ; TTC/TVA lus", () => {
  const v = TICKET_CHANTIER;
  assert.equal(v.nature, NATURE_CHANTIER);
  assert.equal(v.commercant, "QUINCAILLERIE FICTIVE");
  assert.equal(v.numero, "T-0042");
  assert.equal(v.date, "2026-11-28");
  assert.equal(v.montant_ttc, "30");
  assert.deepEqual(v.lignes.map((l) => [l.libelle, l.prix_total, l.lot_id, l.nature]), [["Vis inox", "10", "plomberie", "materiaux"], ["Colle carrelage", "15", "carrelage", "materiaux"]]);
  assert.deepEqual(champsIllisibles(v), []);
});

test("valeur illisible : signalée, jamais remplacée par 0", () => {
  const v = valeursDepuisLectureChantier({ fournisseur: "STATION FICTIVE", date_doc: null, montant_ht: null, montant_tva: null, montant_ttc: null, lignes: [] });
  assert.equal(v.montant_ttc, "");
  assert.equal(v.montant_ht, "");
  assert.equal(v.date, "");
  assert.deepEqual(champsIllisibles(v), ["date", "montant_ttc", "montant_ht", "montant_tva"]);
  assert.equal(v.lignes.length, 1, "une ligne vide à remplir, pas de ligne à 0 €");
  assert.equal(prixLigne(v.lignes[0]), null);
  const c = controlerTicket({ ...v, chantier_id: "ch-fictif" });
  assert.ok(!c.ok);
  assert.ok(c.erreurs.some((e) => /TTC illisible/.test(e)));
  assert.ok(c.erreurs.some((e) => /Date du ticket illisible/.test(e)));
  const fg = valeursDepuisLectureFg({ fournisseur: "RESTAURANT FICTIF", date_facture: "2026-11-20", montant_ttc: 18.5, montant_ht: null });
  assert.deepEqual(champsIllisibles(fg), ["montant_ht", "montant_tva"]);
  const ligne = factureTicketFg({ ...fg, categorie_fg: "autre" });
  assert.equal(ligne.montant_ht, null, "HT illisible : vide, pas 0");
  assert.equal(ligne.montant_tva, null);
  assert.equal(ligne.montant_ttc, 18.5);
});

test("contrôle : commerçant, date, TTC ; chantier, prix et lot par ligne ; catégorie FG", () => {
  assert.ok(controlerTicket(TICKET_CHANTIER).ok, controlerTicket(TICKET_CHANTIER).erreurs.join(" "));
  assert.ok(!controlerTicket({ ...TICKET_CHANTIER, chantier_id: "" }).ok);
  const sansLot = controlerTicket({ ...TICKET_CHANTIER, lignes: TICKET_CHANTIER.lignes.map((l, i) => (i ? l : { ...l, lot_id: "" })) });
  assert.ok(sansLot.erreurs.some((e) => /sans lot/.test(e)));
  const sansPrix = controlerTicket({ ...TICKET_CHANTIER, lignes: [{ ...TICKET_CHANTIER.lignes[0], prix_total: "", prix_unitaire: "" }] });
  assert.ok(sansPrix.erreurs.some((e) => /sans prix HT/.test(e)));
  assert.ok(!controlerTicket({ ...TICKET_CHANTIER, commercant: " " }).ok);
  const fg = { ...valeursDepuisLectureFg({ fournisseur: "STATION FICTIVE", date_facture: "2026-11-21", montant_ht: 50, montant_tva: 10, montant_ttc: 60 }) };
  assert.ok(controlerTicket(fg).erreurs.some((e) => /catégorie/.test(e)));
  assert.ok(controlerTicket({ ...fg, categorie_fg: "carburant" }).ok);
  assert.ok(!controlerTicket({ ...fg, categorie_fg: "inventee" }).ok);
  assert.ok(controlerTicket({ ...fg, categorie_fg: "carburant", montant_ttc: "61" }).avertissements.some((a) => /ne fait pas le TTC/.test(a)));
  assert.ok(!controlerTicket({ ...fg, nature: "autre" }).ok);
});

test("ticket de chantier : en-tête = achat comptoir payé de « Saisie commande »", () => {
  const e = commandeTicketChantier(TICKET_CHANTIER, { saisiPar: "Admin fictif", photoUrl: "https://exemple.invalid/p.jpg" });
  assert.equal(e.doc_type, "ticket");
  assert.equal(e.type_evenement, "comptoir");
  assert.equal(e.statut_facturation, "facture", "payé : le ticket fait office de facture");
  assert.equal(e.source, "mobile");
  assert.equal(e.montant_ht, 25);
  assert.equal(e.montant_ttc, 30);
  assert.equal(e.montant_tva, 5);
  assert.equal(e.fournisseur_id, null, "commerçant ponctuel : aucun fournisseur créé");
  assert.equal(e.fournisseur_nom, "QUINCAILLERIE FICTIVE");
  assert.equal(e.statut_completude, "complete");
  assert.equal(e.livre_bon_commande_id, null);
  const reconnu = commandeTicketChantier(TICKET_CHANTIER, { fournisseur: { id: "f-1", nom: "QUINCAILLERIE", regles_numero: {} } });
  assert.equal(reconnu.fournisseur_id, "f-1");
  assert.equal(reconnu.fournisseur_nom, "QUINCAILLERIE");
  assert.throws(() => commandeTicketChantier({ ...TICKET_CHANTIER, montant_ttc: "" }), /TTC/);
  // Mêmes règles que l'écran existant (garde-fou contre une dérive).
  const capture = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  assert.ok(capture.includes(`statut_facturation: (dejaPaye && !estAccuse) ? "facture" : "en_attente_facture"`));
  assert.ok(capture.includes(`source: "mobile"`));
});

test("ticket de chantier : lignes identiques à celles de « Saisie commande » (payé)", () => {
  const lignes = lignesTicketChantier(TICKET_CHANTIER, { commandeId: "cmd-1", phasageId: "ph-1" });
  assert.deepEqual(lignes, [
    { commande_id: "cmd-1", libelle: "Vis inox", reference: "V1", quantite: 2, unite: "U", prix_unitaire: 5, prix_total: 10, prix_verrouille: true, chantier_id: "ch-fictif", phasage_id: "ph-1", lot_id: "plomberie", nature: "materiaux" },
    { commande_id: "cmd-1", libelle: "Colle carrelage", reference: null, quantite: 1, unite: "U", prix_unitaire: 15, prix_total: 15, prix_verrouille: true, chantier_id: "ch-fictif", phasage_id: "ph-1", lot_id: "carrelage", nature: "materiaux" },
  ]);
  // Prix total absent : PU × quantité, comme l'écran existant.
  const [l] = lignesTicketChantier({ ...TICKET_CHANTIER, lignes: [{ libelle: "Joint", reference: "", quantite: "3", prix_unitaire: "2,5", prix_total: "", lot_id: "plomberie", nature: "inconnue" }] }, { commandeId: "c" });
  assert.equal(l.prix_total, 7.5);
  assert.equal(l.nature, natureSaisie("inconnue"));
  // Garde-fou : les règles de CaptureCommandeMobile.jsx sont toujours celles-ci.
  const capture = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  for (const extrait of [
    "prix_total: pt != null ? pt : (pu != null && q != null ? pu * q : null),",
    "prix_verrouille: dejaPaye,",
    "nature: natureSaisie(l.nature),",
    "reference: l.reference.trim() || null,",
    `unite: l.unite || "U",`,
    ".filter(l => l.libelle.trim() || toNum(l.quantite) != null || toNum(l.prix_total) != null)",
  ]) assert.ok(capture.includes(extrait), `Saisie commande : ${extrait}`);
});

test("coût chantier : un ticket saisi ici compte comme un ticket de « Saisie commande »", () => {
  const ici = lignesTicketChantier(TICKET_CHANTIER, { commandeId: "a" }).map((l) => ({ ...l, commande: { doc_type: "ticket", date_doc: "2026-11-28" } }));
  // Même ticket saisi par l'écran existant (mêmes valeurs, dejaPaye coché).
  const existant = TICKET_CHANTIER.lignes.map((l) => {
    const pu = nombreSaisi(l.prix_unitaire); const pt = nombreSaisi(l.prix_total); const q = nombreSaisi(l.quantite);
    return { commande_id: "b", libelle: l.libelle.trim() || "", reference: l.reference.trim() || null, quantite: q, unite: l.unite || "U", prix_unitaire: pu,
      prix_total: pt != null ? pt : (pu != null && q != null ? pu * q : null), prix_verrouille: true, chantier_id: "ch-fictif", phasage_id: null, lot_id: l.lot_id || null,
      nature: natureSaisie(l.nature), commande: { doc_type: "ticket", date_doc: "2026-11-28" } };
  });
  const cout = (ls) => lignesDeCout(ls).reduce((s, l) => s + Number(l.prix_total), 0);
  assert.equal(lignesDeCout(ici).length, 2, "un ticket n'est pas un engagement : il entre dans le coût");
  assert.equal(cout(ici), 25);
  assert.equal(cout(ici), cout(existant));
  const sansIds = (ls) => ls.map(({ commande_id, phasage_id, ...r }) => r);
  assert.deepEqual(sansIds(ici), sansIds(existant));
  // Le TTC n'est jamais une ligne de coût.
  assert.ok(!sansCommentaires(lire("api/_partage/donneesFinanceChantiers.js")).includes("montant_ttc"));
});

test("ticket de frais généraux : facture nature FG, type ticket, aucun coût chantier", () => {
  const v = { ...valeursDepuisLectureFg({ fournisseur: "STATION FICTIVE", numero: "", date_facture: "2026-11-21", montant_ht: 50, montant_tva: 10, montant_ttc: 60 }), categorie_fg: "carburant", notes: " plein " };
  const f = factureTicketFg(v, { saisiPar: "Admin fictif", fichiers: ["factures/x.jpg"] });
  assert.equal(f.nature, NATURE_FRAIS_GENERAUX);
  assert.equal(f.type_document, TYPE_TICKET);
  assert.equal(f.categorie_fg, "carburant");
  assert.equal(f.frais_ht, null);
  assert.equal(f.numero, null, "n° illisible : vide");
  assert.equal(f.fournisseur_id, null, "aucun fournisseur créé");
  assert.equal(f.fournisseur_nom, "STATION FICTIVE");
  assert.equal(f.statut, "rapprochee");
  assert.equal(f.notes, "plein");
  assert.deepEqual(f.fichiers, ["factures/x.jpg"]);
  assert.ok(!("chantier_id" in f));
  assert.throws(() => factureTicketFg({ ...v, categorie_fg: "" }), /catégorie/);
});

test("catégorie proposée : dernier ticket / facture FG du même fournisseur, sinon du même nom", () => {
  const factures = [
    { nature: NATURE_FRAIS_GENERAUX, fournisseur_id: null, fournisseur_nom: "Station Fictive", categorie_fg: "vehicule", date_facture: "2026-10-01" },
    { nature: NATURE_FRAIS_GENERAUX, fournisseur_id: null, fournisseur_nom: "STATION FICTIVE", categorie_fg: "carburant", date_facture: "2026-11-01" },
    { nature: NATURE_CHANTIER, fournisseur_id: "f-1", fournisseur_nom: "X", categorie_fg: null, date_facture: "2026-11-02" },
    { nature: NATURE_FRAIS_GENERAUX, fournisseur_id: "f-1", fournisseur_nom: "X", categorie_fg: "outillage", date_facture: "2026-09-02" },
  ];
  assert.equal(categorieProposeeTicket({ commercant: "station fictive", factures }).categorie, "carburant");
  assert.equal(categorieProposeeTicket({ fournisseurId: "f-1", commercant: "autre nom", factures }).categorie, "outillage");
  assert.equal(categorieProposeeTicket({ commercant: "inconnu", factures }), null);
});

test("liste : tickets de chantier (Saisie commande ou ici) et de frais généraux, TTC inconnu compté à part", () => {
  const commandes = [
    { id: "1", doc_type: "ticket", fournisseur_nom: "QUINCAILLERIE FICTIVE", date_doc: "2026-11-28", montant_ht: 25, montant_ttc: 30, lignes: [{ chantier_id: "ch-a", prix_total: 10 }, { chantier_id: "ch-a", prix_total: 15 }] },
    { id: "2", doc_type: "ticket", fournisseur_nom: "NEGOCE FICTIF", date_doc: "2026-10-05", montant_ht: 40, montant_ttc: null, lignes: [{ chantier_id: "ch-b", prix_total: 40 }, { chantier_id: "ch-b", prix_total: null }] },
    { id: "3", doc_type: "bl", fournisseur_nom: "AUTRE", date_doc: "2026-11-01", lignes: [] },
    { id: "4", doc_type: "ticket", fournisseur_nom: "DOUBLON RETIRÉ", date_doc: "2026-11-02", remplace_par_id: "1", lignes: [] },
  ];
  const factures = [
    { id: "9", type_document: "ticket", nature: NATURE_FRAIS_GENERAUX, categorie_fg: "carburant", fournisseur_nom: "STATION FICTIVE", date_facture: "2026-11-21", montant_ht: 50, montant_ttc: 60, fichiers: ["factures/a.jpg"] },
    { id: "8", type_document: "facture", nature: NATURE_FRAIS_GENERAUX, categorie_fg: "loyer", fournisseur_nom: "BAILLEUR", date_facture: "2026-11-01" },
    { id: "7", type_document: "ticket", nature: NATURE_FRAIS_GENERAUX, categorie_fg: "autre", fournisseur_nom: "SANS DATE", date_facture: null, montant_ttc: null },
  ];
  const t = ticketsDepuisDonnees({ commandes, factures });
  assert.deepEqual(t.map((x) => x.id), ["c-1", "f-9", "c-2", "f-7"]);
  const t1 = t.find((x) => x.id === "c-1");
  assert.equal(t1.coutChantier, 25);
  assert.deepEqual(t1.chantiers, ["ch-a"]);
  const t2 = t.find((x) => x.id === "c-2");
  assert.equal(t2.montantTtc, null);
  assert.equal(t2.lignesSansPrix, 1);
  assert.equal(t2.coutChantier, 40);
  assert.deepEqual(moisDisponiblesTickets(t), ["2026-11", "2026-10", "sans_date"]);
  assert.deepEqual(filtrerTickets(t, { nature: NATURE_FRAIS_GENERAUX }).map((x) => x.id), ["f-9", "f-7"]);
  assert.deepEqual(filtrerTickets(t, { mois: "2026-11" }).map((x) => x.id), ["c-1", "f-9"]);
  assert.deepEqual(filtrerTickets(t, { mois: "sans_date" }).map((x) => x.id), ["f-7"]);
  const r = regrouperTickets(t);
  assert.equal(r.nombre, 4);
  assert.equal(r.totalTtc, 90);
  assert.equal(r.sansTtc, 2, "TTC inconnu : compté à part, jamais 0 €");
  assert.deepEqual(r.groupes.map((g) => [g.mois, g.totalTtc, g.sansTtc, g.nbChantier, g.nbFraisGeneraux]), [["2026-11", 90, 0, 1, 1], ["2026-10", 0, 1, 1, 0], ["sans_date", 0, 1, 0, 1]]);
});

test("doublons : même n° chez le même commerçant, ou même date + même montant", () => {
  const t = ticketsDepuisDonnees({ commandes: [{ id: "1", doc_type: "ticket", doc_numero: "T-0042", fournisseur_nom: "Quincaillerie Fictive", date_doc: "2026-11-28", montant_ttc: 30, lignes: [] }] });
  assert.equal(doublonsTicket(TICKET_CHANTIER, t).length, 1);
  assert.equal(doublonsTicket({ ...TICKET_CHANTIER, numero: "", montant_ttc: "30" }, t).length, 1);
  assert.equal(doublonsTicket({ ...TICKET_CHANTIER, numero: "", montant_ttc: "31", montant_ht: "" }, t).length, 0);
  assert.equal(doublonsTicket({ ...TICKET_CHANTIER, commercant: "AUTRE" }, t).length, 0);
});

// ─── BASE ET LECTURE ─────────────────────────────────────────────────────────
test("migration purement additive : 2 colonnes + 1 contrainte, rien d'autre", () => {
  const sql = sansCommentairesSql(migration("tickets_caisse")).toLowerCase();
  assert.match(sql, /add column montant_ttc numeric/);
  assert.match(sql, /add column montant_tva numeric/);
  assert.match(sql, /check \(type_document <> 'ticket' or nature = 'frais_generaux'\)/);
  for (const interdit of ["create table", "create policy", "drop ", "security definer", "grant ", "revoke ", "update ", "delete ", "insert ", "storage."]) {
    assert.ok(!sql.includes(interdit), interdit);
  }
  assert.match(lire("sql/202612_tickets_caisse_rollback.sql"), /drop column if exists montant_ttc/);
  assert.match(lire("supabase/migrations/README.md"), /tickets_caisse/);
});

test("lecture analyse-commande : TTC et TVA recopiés, jamais 0 ; reste inchangé", () => {
  const fn = lire("supabase/functions/analyse-commande/index.ts");
  assert.match(fn, /"montant_ttc": nombre \(total TTC du document = montant payé\) ou null/);
  assert.match(fn, /"montant_tva": nombre \(total de la TVA du document\) ou null/);
  assert.match(fn, /ne mets jamais 0 à la place/);
  assert.match(fn, /Pour montant_ht, prends le "Total HT" du document/);
  const donnees = sansCommentaires(lire("src/Renovation/ticketsCaisseDonnees.js"));
  assert.match(donnees, /invoquerFonction\("analyse-commande", \{ images \}\)/);
  assert.ok(!donnees.includes("functions/v1/"), "aucune URL en dur");
});

test("écritures : seulement commandes / commande_lignes / factures et les buckets existants", () => {
  const donnees = sansCommentaires(lire("src/Renovation/ticketsCaisseDonnees.js"));
  const tables = [...donnees.matchAll(/\.from\("([a-z_-]+)"\)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(tables)].sort(), ["commande_lignes", "commandes", "factures", "factures-privees", "phasages", "photos"]);
  for (const interdit of ["facture_bl", "facture_frais", "facture_couts_chantiers", "fournisseurs", ".rpc("]) assert.ok(!donnees.includes(interdit), interdit);
});

test("hors chantier : les écrans existants excluent toujours les frais généraux (donc les tickets FG)", () => {
  assert.match(lire("src/Renovation/encoursFournisseursLecture.mjs"), /\.neq\("nature", "frais_generaux"\)/);
  assert.match(lire("src/Renovation/rapprochementDonnees.js"), /\.neq\("nature", "frais_generaux"\)/);
  assert.match(lire("src/Renovation/VueAchatsParMois.jsx"), /\.neq\("nature", "frais_generaux"\)/);
});

// ─── ÉCRAN ET ACCÈS ──────────────────────────────────────────────────────────
test("écran : onglet Tickets de caisse de Rapprochement factures en CONSULTATION seule, renvoi vers Scanner un document", () => {
  const page = lire("src/Renovation/RapprochementFactures.jsx");
  assert.match(page, /import OngletTicketsCaisse from "\.\/OngletTicketsCaisse\.jsx"/);
  assert.match(page, /"Tickets de caisse"/);
  assert.match(lire("src/App.jsx"), /<PageRapprochementFactures [^>]*chantiers=\{chantiersExploitation\}/);
  const onglet = sansCommentaires(lire("src/Renovation/OngletTicketsCaisse.jsx"));
  // Plus de bouton de scan ni d'écriture : liste et détail seulement.
  for (const interdit of ['capture="environment"', 'type="file"', "enregistrerTicketFg", "enregistrerTicketChantier", "archiverPhotoFg", "envoyerPhotoChantier", "Prendre le ticket en photo", "> Ticket de caisse"]) {
    assert.ok(!onglet.includes(interdit), `onglet : ${interdit}`);
  }
  assert.match(onglet, /export const RENVOI_SCANNER = "Pour enregistrer un ticket : Scanner un document";/);
  assert.match(onglet, /\{RENVOI_SCANNER\}/);
  assert.match(onglet, /lireTickets\(\)/, "la liste lit toujours tous les tickets");
});

test("scan d'un ticket de frais généraux : dans Scanner un document (admins), MÊME circuit et mêmes règles", () => {
  const saisie = sansCommentaires(lire("src/Renovation/SaisieTicketFraisGeneraux.jsx"));
  // Même enregistrement, même archivage, même lecture que l'ancien bouton de l'onglet.
  assert.match(saisie, /import \{ lireTickets, archiverPhotoFg, enregistrerTicketFg \} from "\.\/ticketsCaisseDonnees"/);
  assert.match(saisie, /enregistrerTicketFg\(valeurs, \{ fournisseur, saisiPar, fichiers, extraction \}\)/);
  assert.match(saisie, /archiverPhotoFg\(p\.file\)/);
  assert.match(saisie, /analyserFactureAvecRepli\(files, "", \{\}\)/);
  // Mêmes règles (module pur ticketsCaisse.mjs) : lecture, illisible jamais 0, contrôle (TTC obligatoire), catégorie proposée, doublons.
  for (const regle of ["valeursDepuisLectureFg(p)", "champsIllisibles(v)", "controlerTicket(valeurs)", "categorieProposeeTicket(", "doublonsTicket(valeurs, tickets)", "messageDoublonTicket("]) {
    assert.ok(saisie.includes(regle), `règle : ${regle}`);
  }
  assert.match(saisie, /const bloque = enCours \|\| !controle\.ok \|\| !Array\.isArray\(fichiers\);/, "contrôle bloquant + photo archivée avant d'enregistrer");
  assert.match(saisie, /if \(message && doublonVu !== message\) \{ setDoublonVu\(message\); return; \}/, "doublon : message, rien créé sans second appui");
  assert.ok(!/from\("/.test(saisie), "aucun accès direct à la base dans l'écran");
  // Un seul circuit : enregistrerTicketFg n'est appelé que par cet écran.
  const appelants = ["src/Renovation/CaptureCommandeMobile.jsx", "src/Renovation/RapprochementFactures.jsx", "src/Renovation/OngletTicketsCaisse.jsx", "src/Renovation/OngletFacturesFraisGeneraux.jsx"]
    .filter((f) => lire(f).includes("enregistrerTicketFg"));
  assert.deepEqual(appelants, []);
  // Scanner un document : écran réservé aux administrateurs, appareil photo du téléphone.
  const capture = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  assert.match(capture, /import SaisieTicketFraisGeneraux from "\.\/SaisieTicketFraisGeneraux\.jsx"/);
  assert.match(capture, /if \(step === "ticket-fg" && estAdmin\) \{/);
  assert.match(capture, /if \(circuit === CIRCUIT_TICKET_FG\) \{/);
  assert.match(capture, /const circuit = circuitScan\(\{ profil, typeScan, destination \}\);/);
  // Source brute : le retrait des commentaires /* */ mangerait « image/* ».
  assert.match(lire("src/Renovation/CaptureCommandeMobile.jsx"), /accept="image\/\*" capture="environment"/);
});

test("doublon de ticket : message clair, le commerçant, la date et le TTC du ticket déjà enregistré", () => {
  const t = ticketsDepuisDonnees({ factures: [{ id: "9", type_document: "ticket", nature: NATURE_FRAIS_GENERAUX, categorie_fg: "carburant", fournisseur_nom: "STATION FICTIVE", date_facture: "2026-11-21", montant_ttc: 60 }] });
  const v = { ...valeursDepuisLectureFg({ fournisseur: "Station fictive", date_facture: "2026-11-21", montant_ttc: 60 }), categorie_fg: "carburant" };
  const d = doublonsTicket(v, t);
  assert.equal(d.length, 1);
  const m = messageDoublonTicket(d);
  assert.match(m, /Doublon possible : un ticket STATION FICTIVE du 21\/11\/2026 \(60,00\s€ TTC\)/);
  assert.match(m, /Rien n'a été créé\./);
  assert.equal(messageDoublonTicket([]), "");
});

test("accès : aucune nouvelle page ; Rapprochement factures reste dans la liste admin", () => {
  const access = lire("src/access.js");
  assert.ok(!/tickets-caisse|ticket-caisse/.test(access), "aucune nouvelle page");
  assert.match(access, /admin: \[[\s\S]*?"rapprochement"/);
});

test("journal des mises à jour : entrée de la tâche", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /Tickets de caisse/);
});

// ─── EXÉCUTION ───────────────────────────────────────────────────────────────
let echecs = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`ok   ${nom}`); } catch (e) { echecs += 1; console.error(`ÉCHEC ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} vérifications réussies`);
if (echecs) process.exit(1);
