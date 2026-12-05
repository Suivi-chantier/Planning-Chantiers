#!/usr/bin/env node
// Vérifie les propositions automatiques de liaison débit bancaire ↔ pièces
// (projet banque-et-factures, tâche 9) : module pur
// src/Renovation/banquePropositions.mjs (réutilise banqueLiaison.mjs et
// fournisseursNoms.mjs), migrations (table des propositions ignorées +
// ouverture admin séparée), page Banque (Lier / Ignorer, onglet « Avec
// proposition », jamais de liaison sans clic).
// Aucun réseau, aucune base. Exemples issus des tests, données fictives :
// fournisseurs, numéros, montants et dates inventés.
//   node scripts/verif-banque-propositions.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { piecesDepuisDonnees, indexerLiens, clePiece } from "../src/Renovation/banqueLiaison.mjs";
import {
  proposerPourDebit, proposerLiaisons, lignesPourProposition, refusPourProposition, indexerRefus, texteResultat,
  dateCompatible, aEcheance, numeroReconnu, fournisseurReconnu, NIVEAUX,
  proposerPourPiece, pourFenetreScan, libelleFenetreScan, paiementsPourPieceScannee, debitsProposables, messageLienScan, ETATS_PROPOSABLES, RECHERCHE_SCAN,
} from "../src/Renovation/banquePropositions.mjs";
import { ETATS } from "../src/Renovation/classementMouvements.mjs";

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

// ─── FIXTURES (exemple issu des tests, données fictives) ─────────────────────
const FOURNISSEURS = [
  { id: "fo-neg", nom: "NEGOCE FICTIF", regles_numero: {} },
  { id: "fo-pei", nom: "PEINTURES FICTIVES", regles_numero: { alias: ["COULEURS IMAGINAIRES"] } },
  { id: "fo-mag", nom: "BRICOLAGE FICTIF", regles_numero: {} },
];
const FOURN_PAR_ID = new Map(FOURNISSEURS.map((f) => [f.id, f]));
const fac = (id, fid, nom, numero, date, ttc, extra = {}) => ({
  id, nature: "chantier", type_document: "facture", fournisseur_id: fid, fournisseur_nom: nom, numero, date_facture: date,
  date_echeance: extra.echeance || null, montant_ht: ttc == null ? 10 : ttc / 1.2, montant_ttc: ttc, ...extra,
});
const FACTURES = [
  fac("f1", "fo-neg", "NEGOCE FICTIF", "FA-10001", "2026-12-01", 120),
  fac("f2", "fo-neg", "NEGOCE FICTIF", "FA-10002", "2026-12-02", 60),
  fac("f3", "fo-neg", "NEGOCE FICTIF", "FA-10003", "2026-12-02", 40),
  fac("f4", "fo-pei", "PEINTURES FICTIVES", "P-777001", "2026-11-20", 250.5, { echeance: "2026-12-20" }),
  fac("f5", null, "LOYER FICTIF", "L-2026-12", "2026-12-01", 999.99, { nature: "frais_generaux", categorie_fg: "loyer" }),
  fac("f6", null, "LOYER FICTIF", "L-2026-13", "2026-12-01", 999.99, { nature: "frais_generaux", categorie_fg: "loyer" }),
  fac("f7", "fo-neg", "NEGOCE FICTIF", "FA-10009", "2026-12-01", 75), // entièrement payée (lien ci-dessous)
  fac("f8", "fo-neg", "NEGOCE FICTIF", "FA-10010", "2026-12-01", 300), // payée en partie : reste 100
];
const COMMANDES = [
  { id: "c1", doc_type: "ticket", remplace_par_id: null, fournisseur_id: "fo-mag", fournisseur_nom: "BRICOLAGE FICTIF", doc_numero: "T-55501", date_doc: "2026-12-03", montant_ht: 20, montant_ttc: null },
  { id: "c2", doc_type: "ticket", remplace_par_id: null, fournisseur_id: "fo-mag", fournisseur_nom: "BRICOLAGE FICTIF", doc_numero: "T-55502", date_doc: "2026-11-01", montant_ht: 20, montant_ttc: null },
];
const PIECES = piecesDepuisDonnees({ factures: FACTURES, commandes: COMMANDES });
const piece = (type, id) => PIECES.find((p) => p.cle === clePiece(type, id));
const mvt = (id, montant, jour, extra = {}) => ({
  id, qonto_transaction_id: `q-${id}`, compte_id: "A", montant, sens: montant < 0 ? "debit" : "credit",
  settled_at: `${jour}T10:00:00Z`, emitted_at: null, contrepartie: extra.contrepartie ?? "", libelle: extra.libelle ?? "", reference: extra.reference ?? "",
});
const LIENS = [
  { id: "l1", qonto_transaction_id: "q-ancien", facture_id: "f7", commande_id: null, montant_affecte: 75 },
  { id: "l2", qonto_transaction_id: "q-ancien2", facture_id: "f8", commande_id: null, montant_affecte: 200 },
];
const contexte = (extra = {}) => {
  const idx = indexerLiens(extra.liens || LIENS);
  return { pieces: PIECES, liensParMouvement: idx.parMouvement, liensParPiece: idx.parPiece, fournisseursParId: FOURN_PAR_ID, refus: indexerRefus(extra.refus || []) };
};
const cles = (r) => r.propositions.map((p) => p.pieces.map((x) => x.cle).sort().join("+"));

// ─── INDICES ─────────────────────────────────────────────────────────────────
test("1. indices : n° dans la référence, fournisseur (nom ou autre nom), fenêtre de date −5 / +60, échéance ±3", () => {
  const m = mvt("a", -120, "2026-12-04", { contrepartie: "NEGOCE FICTIF SAS", reference: "Reglement FA 10001" });
  assert.equal(numeroReconnu("FA-10001", m), true);
  assert.equal(numeroReconnu("FA-10002", m), false);
  assert.equal(numeroReconnu("12", mvt("b", -1, "2026-12-01", { reference: "12" })), false, "n° trop court : jamais reconnu");
  assert.equal(numeroReconnu("FAC-000123456", mvt("b", -1, "2026-12-01", { reference: "VIR 123456" })), true, "même suite de chiffres");
  assert.equal(fournisseurReconnu(piece("facture", "f1"), m, FOURN_PAR_ID), true);
  assert.equal(fournisseurReconnu(piece("facture", "f4"), mvt("c", -1, "2026-12-01", { contrepartie: "COULEURS IMAGINAIRES OUEST" }), FOURN_PAR_ID), true, "autre nom (regles_numero.alias)");
  assert.equal(fournisseurReconnu(piece("facture", "f4"), mvt("c", -1, "2026-12-01", { contrepartie: "AUTRE MAGASIN" }), FOURN_PAR_ID), false);
  const p = piece("facture", "f1"); // 01/12
  assert.equal(dateCompatible("2026-11-26", p), true);
  assert.equal(dateCompatible("2026-11-25", p), false, "6 jours avant : hors fenêtre");
  assert.equal(dateCompatible("2027-01-30", p), true);
  assert.equal(dateCompatible("2027-01-31", p), false, "61 jours après : hors fenêtre");
  assert.equal(aEcheance("2026-12-22", piece("facture", "f4")), true);
  assert.equal(aEcheance("2026-12-24", piece("facture", "f4")), false);
  // TTC inconnu : fenêtre serrée (veille → 5 jours après).
  assert.equal(dateCompatible("2026-12-08", piece("commande", "c1")), true);
  assert.equal(dateCompatible("2026-12-09", piece("commande", "c1")), false);
});

// ─── NIVEAUX ─────────────────────────────────────────────────────────────────
test("2. sûr : montant + fournisseur + n° ; texte lisible avec fournisseur, n°, montant et niveau", () => {
  const m = mvt("a", -120, "2026-12-04", { contrepartie: "NEGOCE FICTIF", reference: "FA-10001" });
  const r = proposerPourDebit(m, contexte());
  assert.equal(r.niveau, NIVEAUX.SUR);
  assert.equal(r.unique, true);
  const p = r.propositions[0];
  assert.deepEqual(cles(r), ["facture:f1"]);
  assert.equal(p.confiance, "sûr : montant + fournisseur + n° + date");
  assert.match(p.texte, /^Proposition : NEGOCE FICTIF n° FA-10001 du 01\/12\/2026 — 120,00 €.* \(sûr\)$/);
  assert.equal(p.montantCts, 12000);
  assert.equal(p.ttcInconnu, false);
});

test("3. probable : montant + fournisseur + date ; montant + échéance (effet domicilié) ; possible : montant + date seulement", () => {
  const r1 = proposerPourDebit(mvt("a", -120, "2026-12-10", { contrepartie: "NEGOCE FICTIF" }), contexte());
  assert.equal(r1.niveau, NIVEAUX.PROBABLE);
  assert.deepEqual(cles(r1), ["facture:f1"]);
  const r2 = proposerPourDebit(mvt("b", -250.5, "2026-12-20", { libelle: "EFFETS DOMICILIES" }), contexte());
  assert.equal(r2.niveau, NIVEAUX.PROBABLE);
  assert.match(r2.propositions[0].confiance, /montant \+ échéance/);
  const r3 = proposerPourDebit(mvt("c", -120, "2026-12-10", { libelle: "PRLV SEPA DIVERS" }), contexte());
  assert.equal(r3.niveau, NIVEAUX.POSSIBLE);
  assert.equal(r3.propositions[0].confiance, "possible : montant + date");
  // Montant différent d'un centime : rien.
  assert.equal(proposerPourDebit(mvt("d", -120.01, "2026-12-04", { contrepartie: "NEGOCE FICTIF", reference: "FA-10001" }), contexte()), null);
  // Hors fenêtre, ni fournisseur ni n° : rien.
  assert.equal(proposerPourDebit(mvt("e", -120, "2027-03-01", { libelle: "DIVERS" }), contexte()), null);
});

test("4. plusieurs pièces aussi probables : toutes rendues, « 2 pièces possibles », aucune choisie", () => {
  const r = proposerPourDebit(mvt("a", -999.99, "2026-12-05", { libelle: "VIREMENT" }), contexte());
  assert.equal(r.unique, false);
  assert.equal(r.niveau, NIVEAUX.POSSIBLE);
  assert.deepEqual(cles(r).sort(), ["facture:f5", "facture:f6"]);
  assert.equal(texteResultat(r), "2 pièces possibles (possible) : à vous de choisir");
  // Le n° départage : une seule, de niveau supérieur.
  const r2 = proposerPourDebit(mvt("b", -999.99, "2026-12-05", { reference: "LOYER L-2026-13" }), contexte());
  assert.equal(r2.unique, true);
  assert.deepEqual(cles(r2), ["facture:f6"]);
  assert.equal(r2.niveau, NIVEAUX.PROBABLE);
});

test("5. pièce déjà entièrement payée jamais proposée ; payée en partie : son reste compte", () => {
  assert.equal(proposerPourDebit(mvt("a", -75, "2026-12-04", { contrepartie: "NEGOCE FICTIF", reference: "FA-10009" }), contexte()), null);
  const r = proposerPourDebit(mvt("b", -100, "2026-12-04", { contrepartie: "NEGOCE FICTIF", reference: "FA-10010" }), contexte());
  assert.deepEqual(cles(r), ["facture:f8"]);
  assert.equal(r.niveau, NIVEAUX.SUR);
  assert.equal(r.propositions[0].montantCts, 10000);
  assert.equal(proposerPourDebit(mvt("c", -300, "2026-12-04", { contrepartie: "NEGOCE FICTIF", reference: "FA-10010" }), contexte()), null, "TTC complet ≠ reste : pas de proposition");
});

test("6. TTC inconnu : proposée seulement par le n° ou fournisseur + date, mention « TTC inconnu », jamais comptée à 0", () => {
  const r = proposerPourDebit(mvt("a", -23.9, "2026-12-04", { contrepartie: "BRICOLAGE FICTIF 49" }), contexte());
  assert.deepEqual(cles(r), ["commande:c1"]);
  assert.equal(r.niveau, NIVEAUX.POSSIBLE);
  const p = r.propositions[0];
  assert.equal(p.ttcInconnu, true);
  assert.equal(p.montantCts, null);
  assert.match(p.texte, /— TTC inconnu \(possible\)$/);
  assert.match(p.confiance, /TTC inconnu/);
  // Seulement la date (pas de fournisseur, pas de n°) : rien.
  assert.equal(proposerPourDebit(mvt("b", -23.9, "2026-12-04", { contrepartie: "CARTE X" }), contexte()), null);
  // n° + fournisseur : probable.
  const r2 = proposerPourDebit(mvt("c", -23.9, "2026-12-30", { contrepartie: "BRICOLAGE FICTIF", reference: "T-55501" }), contexte());
  assert.equal(r2.niveau, NIVEAUX.PROBABLE);
});

test("7. virement groupé : somme exacte de 2 ou 3 pièces du même fournisseur reconnu ; jamais de fournisseurs mêlés", () => {
  const r = proposerPourDebit(mvt("a", -100, "2026-12-06", { contrepartie: "NEGOCE FICTIF" }), contexte({ liens: [LIENS[0]] }));
  // 60 + 40 = 100 (f2 + f3) ; f8 entier (300) ne compte pas.
  assert.ok(cles(r).includes("facture:f2+facture:f3"));
  const g = r.propositions.find((p) => p.groupe === 2);
  assert.equal(g.niveau, NIVEAUX.PROBABLE);
  assert.equal(g.montantCts, 10000);
  assert.match(g.texte, /NEGOCE FICTIF n° FA-10002 \+ FA-10003 — 100,00 €/);
  const r3 = proposerPourDebit(mvt("b", -220, "2026-12-06", { contrepartie: "NEGOCE FICTIF", reference: "FA10001 FA10002 FA10003" }), contexte({ liens: [] }));
  assert.equal(r3.niveau, NIVEAUX.SUR);
  assert.ok(cles(r3).includes("facture:f1+facture:f2+facture:f3"));
  // Fournisseur absent du libellé : pas de groupe.
  assert.equal(proposerPourDebit(mvt("c", -100, "2026-12-06", { libelle: "VIREMENT" }), contexte({ liens: [] })), null);
  // 120 + 250,50 (deux fournisseurs différents) : jamais combinés.
  assert.equal(proposerPourDebit(mvt("d", -370.5, "2026-12-06", { contrepartie: "NEGOCE FICTIF COULEURS IMAGINAIRES" }), contexte({ liens: [] })), null);
});

test("8. proposition ignorée : ne revient pas pour ce débit, reste proposée ailleurs", () => {
  const m = mvt("a", -120, "2026-12-04", { contrepartie: "NEGOCE FICTIF", reference: "FA-10001" });
  const r = proposerPourDebit(m, contexte());
  const lignes = refusPourProposition(r.propositions[0]);
  assert.deepEqual(lignes, [{ qonto_transaction_id: "q-a", facture_id: "f1", commande_id: null }]);
  assert.equal(proposerPourDebit(m, contexte({ refus: lignes })), null);
  assert.ok(proposerPourDebit(mvt("b", -120, "2026-12-04", { contrepartie: "NEGOCE FICTIF", reference: "FA-10001" }), contexte({ refus: lignes })));
  assert.deepEqual(refusPourProposition(proposerPourDebit(mvt("c", -23.9, "2026-12-04", { contrepartie: "BRICOLAGE FICTIF" }), contexte()).propositions[0]),
    [{ qonto_transaction_id: "q-c", facture_id: null, commande_id: "c1" }]);
});

test("9. débit partiellement justifié : seul le reste compte ; pièces déjà liées à ce débit exclues ; crédit jamais proposé", () => {
  const liens = [{ id: "x", qonto_transaction_id: "q-a", facture_id: "f1", commande_id: null, montant_affecte: 120 }];
  const r = proposerPourDebit(mvt("a", -180, "2026-12-04", { contrepartie: "NEGOCE FICTIF", reference: "FA-10002" }), contexte({ liens }));
  assert.deepEqual(cles(r), ["facture:f2"]);
  assert.equal(r.resteCts, 6000);
  assert.equal(proposerPourDebit(mvt("b", 120, "2026-12-04", { contrepartie: "NEGOCE FICTIF", reference: "FA-10001" }), contexte()), null);
  const justifie = [{ id: "y", qonto_transaction_id: "q-c", facture_id: "f1", commande_id: null, montant_affecte: 120 }];
  assert.equal(proposerPourDebit(mvt("c", -120, "2026-12-04", { contrepartie: "NEGOCE FICTIF" }), contexte({ liens: justifie })), null);
});

// ─── CONFIRMATION : même circuit que la liaison manuelle ────────────────────
test("10. « Lier » : lignes préparées par controlerLien (tâche 8), montants = reste, jamais au-delà du débit", () => {
  const m = mvt("a", -100, "2026-12-06", { contrepartie: "NEGOCE FICTIF" });
  const ctx = contexte({ liens: [] });
  const r = proposerPourDebit(m, ctx);
  const g = r.propositions.find((p) => p.groupe === 2);
  const prep = lignesPourProposition(g, m, [], ctx.liensParPiece);
  assert.equal(prep.ok, true);
  assert.deepEqual(prep.lignes.map((l) => [l.facture_id, l.montant_affecte]).sort(), [["f2", 60], ["f3", 40]]);
  assert.ok(prep.lignes.every((l) => l.qonto_transaction_id === "q-a" && l.ecart_accepte === false && l.motif_ecart === null));
  // TTC inconnu : montant = reste du débit.
  const mt = mvt("t", -23.9, "2026-12-04", { contrepartie: "BRICOLAGE FICTIF" });
  const pt = proposerPourDebit(mt, ctx).propositions[0];
  assert.deepEqual(lignesPourProposition(pt, mt, [], ctx.liensParPiece).lignes, [{ qonto_transaction_id: "q-t", facture_id: null, commande_id: "c1", montant_affecte: 23.9, ecart_accepte: false, motif_ecart: null }]);
  // Débit déjà couvert entre-temps : refus du contrôle, rien à écrire.
  const plein = [{ id: "z", qonto_transaction_id: "q-a", facture_id: "f5", commande_id: null, montant_affecte: 100 }];
  const ko = lignesPourProposition(g, m, plein, ctx.liensParPiece);
  assert.equal(ko.ok, false);
  assert.equal(lignesPourProposition(null, m).ok, false);
});

test("11. une pièce proposée pour plusieurs débits : signalé sur chacun ; compteurs par niveau", () => {
  const d1 = mvt("a", -120, "2026-12-04", { contrepartie: "NEGOCE FICTIF", reference: "FA-10001" });
  const d2 = mvt("b", -120, "2026-12-05", { contrepartie: "NEGOCE FICTIF" });
  const d3 = mvt("c", -999.99, "2026-12-05", { libelle: "VIREMENT" });
  const { parId, compteurs } = proposerLiaisons([d1, d2, d3], contexte());
  assert.equal(parId.get("a").propositions[0].autresDebits, 1);
  assert.equal(parId.get("b").propositions[0].autresDebits, 1);
  assert.deepEqual(compteurs, { total: 3, sur: 1, probable: 1, possible: 1, plusieurs: 1 });
});

// ─── CODE ────────────────────────────────────────────────────────────────────
test("12. module pur, façade navigateur, réutilise banqueLiaison et fournisseursNoms (aucune recherche dupliquée)", () => {
  const src = sansCommentaires(lire("src/Renovation/banquePropositions.mjs"));
  assert.ok(!/supabase|fetch\(|Date\.now|new Date\(|Math\.random|localStorage/.test(src));
  assert.equal(lire("src/Renovation/banquePropositions.js").trim().split("\n").pop(), 'export * from "./banquePropositions.mjs";');
  assert.match(src, /from "\.\/banqueLiaison\.mjs";/);
  for (const f of ["resumePiece", "controlerLien", "montantPropose", "correspondanceFournisseur", "normaliser"]) assert.match(src, new RegExp(`\\b${f}\\b`));
  assert.match(src, /import \{ nomsFournisseur \} from "\.\.\/fournisseursNoms\.mjs";/);
  assert.ok(!/function (normaliser|correspondanceFournisseur|controlerLien|resumePiece)\b/.test(src), "pas de copie");
  assert.ok(!/insert|upsert|\.from\(/.test(src), "le module ne lie rien");
});

test("13. migration A : table additive fermée au navigateur, couple débit + pièce unique, aucune fonction", () => {
  const sql = sansCommentairesSql(migration("banque_propositions_ignorees")).toLowerCase();
  assert.match(sql, /create table public\.banque_propositions_ignorees/);
  assert.match(sql, /qonto_transaction_id\s+text not null\s+references public\.transactions_bancaires \(qonto_transaction_id\)/);
  assert.match(sql, /check \(num_nonnulls\(facture_id, commande_id\) = 1\)/);
  assert.match(sql, /create unique index banque_propositions_ignorees_facture_unique on public\.banque_propositions_ignorees \(qonto_transaction_id, facture_id\)/);
  assert.match(sql, /create unique index banque_propositions_ignorees_commande_unique on public\.banque_propositions_ignorees \(qonto_transaction_id, commande_id\)/);
  assert.match(sql, /alter table public\.banque_propositions_ignorees enable row level security/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.banque_propositions_ignorees as restrictive for all to authenticated/);
  assert.match(sql, /revoke all on table public\.banque_propositions_ignorees from anon, authenticated/);
  assert.doesNotMatch(sql, /as permissive|grant |drop |delete from|update public\.|security definer|create (or replace )?function|alter table public\.(factures|commandes|transactions_bancaires|banque_justificatif_decisions)/);
  assert.ok(existsSync(new URL("../sql/202612_banque_propositions_ignorees_rollback.sql", import.meta.url)));
});

test("14. migration B : admins seulement (is_admin existante), chacun signe en son nom, pas de modification", () => {
  const sql = sansCommentairesSql(migration("banque_propositions_ecriture_admin")).toLowerCase();
  const policies = [...sql.matchAll(/create policy (\w+) on public\.(\w+)\s+as permissive for (\w+) to authenticated/g)].map((x) => `${x[1]}:${x[2]}:${x[3]}`);
  assert.deepEqual(policies, [
    "banque_propositions_lecture_admin:banque_propositions_ignorees:select",
    "banque_propositions_ajout_admin:banque_propositions_ignorees:insert",
    "banque_propositions_suppression_admin:banque_propositions_ignorees:delete",
  ]);
  assert.equal((sql.match(/\(select public\.is_admin\(\)\)/g) || []).length, 3);
  assert.equal((sql.match(/ignore_par = \(select auth\.uid\(\)\)/g) || []).length, 1);
  assert.match(sql, /grant select, insert, delete on table public\.banque_propositions_ignorees to authenticated;/);
  assert.doesNotMatch(sql, /anon|security definer|create (or replace )?function|for update|grant update|transactions_bancaires|banque_liens_justificatifs|on public\.factures|on public\.commandes/);
  assert.match(lire("sql/202612_banque_propositions_ecriture_admin_rollback.sql"), /revoke all on table public\.banque_propositions_ignorees from authenticated;/);
});

test("15. écritures : « Ignorer » dans la seule table des refus ; « Lier » par ajouterLien (circuit de la tâche 8)", () => {
  const d = sansCommentaires(lire("src/Renovation/banquePropositionsDonnees.js"));
  const ecritures = [...d.matchAll(/from\("(\w+)"\)\s*\.(insert|update|upsert|delete)\(/g)].map((x) => x[1]);
  assert.deepEqual(ecritures, ["banque_propositions_ignorees"]);
  assert.ok(!/\.rpc\(/.test(d));
  assert.match(d, /ignore_par, ignore_le/);
  const page = sansCommentaires(lire("src/Renovation/PageBanque.jsx"));
  assert.match(page, /for \(const l of prep\.lignes\) await ajouterLien\(l\);/);
  assert.match(page, /lignesPourProposition\(prop, m, /);
  assert.match(page, /ignorerProposition\(refusPourProposition\(prop\)\)/);
});

test("16. page Banque : proposer jamais imposer (Lier au clic seulement), onglet « Avec proposition », refus illisibles visibles", () => {
  const page = sansCommentaires(lire("src/Renovation/PageBanque.jsx"));
  // confirmerProposition : définie une fois, appelée seulement par le bouton « Lier ».
  assert.equal((page.match(/\bconfirmerProposition\b/g) || []).length, 2);
  assert.match(page, /data-banque-proposition-lier onClick=\{\(\) => confirmerProposition\(m, p\)\}/);
  assert.match(page, /data-banque-proposition-ignorer onClick=\{\(\) => ignorer\(m, p\)\}/);
  // Débits proposables : sélection du module partagée avec Scanner un document.
  assert.match(page, /const debits = debitsProposables\(affiches\.mouvements, classements\.parId\);/);
  assert.deepEqual([...ETATS_PROPOSABLES].sort(), [ETATS.A_JUSTIFIER, ETATS.PARTIEL].sort());
  assert.match(page, /\[AVEC_PROPOSITION, "Avec proposition"\]/);
  assert.match(page, /data-banque-propositions-refus-erreur/);
  assert.match(page, /const propositionsDispo = liaison\.charge && !liaison\.erreur && !piecesLues\.erreur;/);
  assert.match(page, /texteResultat\(r\)/);
  assert.ok(!/useEffect\([^)]*ajouterLien/.test(page), "aucune liaison au chargement");
});

test("17. aucun chiffre financier ne lit les propositions ; aucune nouvelle page ; journal des mises à jour", () => {
  for (const f of ["src/chantierFinance.mjs", "src/Renovation/lignesCoutChantier.mjs", "api/_partage/donneesFinanceChantiers.js", "src/Renovation/encoursFournisseursLecture.mjs"]) {
    if (!existsSync(new URL(`../${f}`, import.meta.url))) continue;
    assert.ok(!/banquePropositions|banque_propositions/.test(sansCommentaires(lire(f))), `${f} ne lit pas les propositions`);
  }
  assert.ok(!/proposition/i.test(lire("src/access.js")), "aucune nouvelle page");
  assert.match(lire("src/Renovation/journalMaj.js"), /Banque : l'application propose la facture ou le ticket/);
});


// ─── SENS INVERSE : UNE PIÈCE → SES DÉBITS (Scanner un document, 05/12/2026) ──
// Exemple issu des tests, données fictives.
const FAC_SCAN = fac("s1", "fo-neg", "NEGOCE FICTIF", "FA-20001", "2026-12-03", 84.5);
const PIECE_SCAN = piecesDepuisDonnees({ factures: [FAC_SCAN] })[0];
const D = {
  sur: mvt("d-sur", -84.5, "2026-12-04", { contrepartie: "NEGOCE FICTIF", reference: "FA-20001" }),
  probable: mvt("d-prob", -84.5, "2026-12-05", { contrepartie: "NEGOCE FICTIF" }),
  possible: mvt("d-poss", -84.5, "2026-12-04", { libelle: "CARTE 1234 MAGASIN" }),
  autreMontant: mvt("d-diff", -84.51, "2026-12-04", { contrepartie: "NEGOCE FICTIF" }),
  tropLoin: mvt("d-loin", -84.5, "2027-03-01", { contrepartie: "NEGOCE FICTIF" }),
  surSansDate: mvt("d-surloin", -84.5, "2027-03-01", { contrepartie: "NEGOCE FICTIF", reference: "FA-20001" }),
  avantSuivi: mvt("d-avant", -84.5, "2026-11-30", { contrepartie: "NEGOCE FICTIF" }),
  justifie: mvt("d-just", -84.5, "2026-12-04", { contrepartie: "NEGOCE FICTIF" }),
  clos: { ...mvt("d-clos", -84.5, "2026-12-04", { contrepartie: "NEGOCE FICTIF" }), compte_id: "Z" },
};
const LIEN_JUSTIFIE = { id: "lj", qonto_transaction_id: "q-d-just", facture_id: "f5", commande_id: null, montant_affecte: 84.5 };
const ctxPiece = (extra = {}) => {
  const idx = indexerLiens(extra.liens || []);
  return { liensParMouvement: idx.parMouvement, liensParPiece: idx.parPiece, fournisseursParId: FOURN_PAR_ID, refus: indexerRefus(extra.refus || []) };
};
const donneesScan = (extra = {}) => ({
  erreur: null,
  comptes: [{ id: "A", nom: "Compte courant fictif", actif: true }, { id: "Z", nom: "Compte clos fictif", actif: false }],
  mouvements: Object.values(D), regles: [], decisions: [], debutSuivi: "2026-12-01",
  liens: [LIEN_JUSTIFIE], refus: [], fournisseurs: FOURNISSEURS, ...extra,
});
const ids = (cs) => cs.map((c) => c.mouvement.id);

test("18. pièce → débits : sûre, probable, possible montant + date (fenêtre), montant différent et date trop loin exclus", () => {
  const cs = proposerPourPiece(PIECE_SCAN, [D.sur, D.probable, D.possible, D.autreMontant, D.tropLoin, D.surSansDate], ctxPiece());
  assert.deepEqual(cs.map((c) => [c.mouvement.id, c.niveau]), [["d-sur", "sur"], ["d-surloin", "sur"], ["d-prob", "probable"], ["d-poss", "possible"]]);
  const fen = cs.filter(pourFenetreScan);
  assert.deepEqual(ids(fen), ["d-sur", "d-prob", "d-poss"], "possible montant + date proche montré en dernier ; sûr sans date proche exclu ; montant ≠ et trop loin absents");
  assert.equal(cs.find((c) => c.mouvement.id === "d-sur").proposition.qontoId, "q-d-sur");
});

test("19. pièce → débits : MÊME score que le sens débit → pièces (règle partagée evaluerCouple)", () => {
  const ctx = ctxPiece();
  for (const c of proposerPourPiece(PIECE_SCAN, Object.values(D), ctx)) {
    const r = proposerPourDebit(c.mouvement, { ...ctx, pieces: [PIECE_SCAN] });
    assert.ok(r, c.mouvement.id);
    assert.equal(r.niveau, c.niveau, c.mouvement.id);
    assert.deepEqual(r.propositions[0].signaux, c.signaux, c.mouvement.id);
    assert.equal(r.propositions[0].confiance, c.proposition.confiance);
  }
  // Et réciproquement : un débit sans proposition pour cette pièce n'en a pas non plus dans l'autre sens.
  for (const m of [D.autreMontant, D.tropLoin]) {
    assert.equal(proposerPourDebit(m, { ...ctx, pieces: [PIECE_SCAN] }), null);
    assert.deepEqual(proposerPourPiece(PIECE_SCAN, [m], ctx), []);
  }
  const src = sansCommentaires(lire("src/Renovation/banquePropositions.mjs"));
  assert.equal((src.match(/evaluerCouple\(/g) || []).length, 3, "définie une fois, appelée par les deux sens");
  assert.equal((src.match(/niveauSeul\(/g) || []).length, 2, "une seule notation");
});

test("20. pièce → débits : déjà justifié, ignorée pour cette pièce, déjà liée à ce débit exclus", () => {
  assert.deepEqual(proposerPourPiece(PIECE_SCAN, [D.justifie], ctxPiece({ liens: [LIEN_JUSTIFIE] })), [], "reste à justifier nul");
  assert.deepEqual(ids(proposerPourPiece(PIECE_SCAN, [D.sur, D.probable], ctxPiece({ refus: [{ qonto_transaction_id: "q-d-prob", facture_id: "s1" }] }))), ["d-sur"]);
  assert.deepEqual(ids(proposerPourPiece(PIECE_SCAN, [D.probable], ctxPiece({ refus: [{ qonto_transaction_id: "q-d-prob", facture_id: "autre" }] }))), ["d-prob"], "refus d'une autre pièce : sans effet");
  // Débit partiellement justifié dont le reste = montant de la pièce : proposé, avec le reste.
  const partiel = [{ id: "lp", qonto_transaction_id: "q-d-big", facture_id: "f5", commande_id: null, montant_affecte: 15.5 }];
  const big = mvt("d-big", -100, "2026-12-04", { contrepartie: "NEGOCE FICTIF" });
  const [c] = proposerPourPiece(PIECE_SCAN, [big], ctxPiece({ liens: partiel }));
  assert.equal(c.niveau, "probable"); assert.equal(c.resteMouvementCts, 8450);
  // Reste du débit inférieur au montant de la pièce : jamais « même montant ».
  const petit = [{ ...partiel[0], montant_affecte: 20 }];
  assert.ok(!proposerPourPiece(PIECE_SCAN, [big], ctxPiece({ liens: petit })).some(pourFenetreScan));
  // Pièce déjà liée à ce débit / pièce payée : rien.
  assert.deepEqual(proposerPourPiece(PIECE_SCAN, [D.sur], ctxPiece({ liens: [{ id: "x", qonto_transaction_id: "q-d-sur", facture_id: "s1", commande_id: null, montant_affecte: 10 }] })), []);
  assert.deepEqual(proposerPourPiece(PIECE_SCAN, [D.probable], ctxPiece({ liens: [{ id: "x", qonto_transaction_id: "q-autre", facture_id: "s1", commande_id: null, montant_affecte: 84.5 }] })), []);
});

test("21. recherche après scan : début du suivi, comptes clos, plusieurs candidats, ticket de chantier", () => {
  const r = paiementsPourPieceScannee({ type: "facture", row: FAC_SCAN }, donneesScan());
  assert.equal(r.etat, RECHERCHE_SCAN.TROUVE);
  assert.deepEqual(ids(r.candidats), ["d-sur", "d-prob", "d-poss"], "antérieur au 01/12, déjà justifié, compte clos : exclus ; même montant + date proche sans nom : montré en dernier");
  assert.ok(r.candidats.every(pourFenetreScan));
  const ignore = paiementsPourPieceScannee({ type: "facture", row: FAC_SCAN }, donneesScan({ refus: [{ qonto_transaction_id: "q-d-sur", facture_id: "s1" }, { qonto_transaction_id: "q-d-prob", facture_id: "s1" }, { qonto_transaction_id: "q-d-poss", facture_id: "s1" }] }));
  assert.equal(ignore.etat, RECHERCHE_SCAN.AUCUN);
  // Débit avant le suivi : seul candidat possible → aucun (jamais proposé).
  assert.equal(paiementsPourPieceScannee({ type: "facture", row: FAC_SCAN }, donneesScan({ mouvements: [D.avantSuivi] })).etat, RECHERCHE_SCAN.AUCUN);
  // Ticket de chantier (commandes), TTC payé.
  const ticket = { id: "c9", doc_type: "ticket", remplace_par_id: null, fournisseur_id: "fo-mag", fournisseur_nom: "BRICOLAGE FICTIF", doc_numero: null, date_doc: "2026-12-04", montant_ht: 10, montant_ttc: 12 };
  const dt = mvt("d-t", -12, "2026-12-05", { libelle: "CB BRICOLAGE FICTIF 04/12" });
  const rt = paiementsPourPieceScannee({ type: "commande", row: ticket }, donneesScan({ mouvements: [dt], liens: [] }));
  assert.deepEqual([rt.etat, ids(rt.candidats), rt.candidats[0].niveau], [RECHERCHE_SCAN.TROUVE, ["d-t"], "probable"]);
  assert.deepEqual(debitsProposables([D.sur, mvt("cr", 50, "2026-12-04")], new Map([["d-sur", { etat: ETATS.A_JUSTIFIER }], ["cr", { etat: ETATS.A_JUSTIFIER }]])).map((m) => m.id), ["d-sur"]);
});

test("24. fenêtre du scan : montant exact + date proche suffit (fournisseur absent du libellé) ; niveaux Banque inchangés", () => {
  // Exemple issu des tests, données fictives.
  const sansNom = mvt("d-sn", -84.5, "2026-12-05", { libelle: "PRLV SEPA REF 99887" });
  const sansNomLoin = mvt("d-snl", -84.5, "2027-03-01", { libelle: "PRLV SEPA REF 99887" });
  const sansNomAutreMontant = mvt("d-snm", -84.49, "2026-12-05", { libelle: "PRLV SEPA REF 99887" });
  const ctx = ctxPiece();
  const cs = proposerPourPiece(PIECE_SCAN, [sansNom, sansNomLoin, sansNomAutreMontant], ctx);
  assert.deepEqual(cs.map((c) => [c.mouvement.id, c.niveau]), [["d-sn", "possible"]], "date lointaine ou montant ≠ : aucun niveau");
  assert.deepEqual(ids(cs.filter(pourFenetreScan)), ["d-sn"], "montant exact + date proche sans nom : montré");
  assert.equal(libelleFenetreScan(cs[0]), "Même montant et date proche — fournisseur non retrouvé dans le libellé bancaire : vérifiez");
  assert.equal(libelleFenetreScan({ niveau: "sur" }), "Correspondance sûre");
  assert.equal(libelleFenetreScan({ niveau: "probable" }), "Correspondance probable");
  // Un « possible » sans montant exact (TTC inconnu : n° seul) reste exclu.
  assert.equal(pourFenetreScan({ niveau: "possible", signaux: { montant: false, numero: true, date: true } }), false);
  assert.equal(pourFenetreScan({ niveau: "possible", signaux: { montant: true, date: false, echeance: false } }), false);
  // Niveaux de la règle partagée : mêmes valeurs qu'avant, dans les deux sens (page Banque inchangée).
  const attendu = { "d-sur": "sur", "d-prob": "probable", "d-poss": "possible", "d-surloin": "sur", "d-avant": "probable", "d-just": "probable", "d-clos": "probable", "d-sn": "possible" };
  const tous = [...Object.values(D), sansNom, sansNomLoin, sansNomAutreMontant];
  const versDebits = Object.fromEntries(proposerPourPiece(PIECE_SCAN, tous, ctx).map((c) => [c.mouvement.id, c.niveau]));
  assert.deepEqual(versDebits, attendu);
  const versPieces = Object.fromEntries(tous.map((m) => [m.id, proposerPourDebit(m, { ...ctx, pieces: [PIECE_SCAN] })?.niveau]).filter(([, n]) => n));
  assert.deepEqual(versPieces, attendu);
  const ui = sansCommentaires(lire("src/Renovation/PropositionPaiementScan.jsx"));
  assert.match(ui, /libelleFenetreScan\(c\)/, "libellé honnête du niveau dans la fenêtre");
});

test("22. échec de lecture ≠ aucun résultat ; TTC inconnu ou début du suivi illisible : impossible, dit comme tel", () => {
  const ko = paiementsPourPieceScannee({ type: "facture", row: FAC_SCAN }, donneesScan({ erreur: "mouvements bancaires illisibles : réseau" }));
  assert.equal(ko.etat, RECHERCHE_SCAN.IMPOSSIBLE);
  assert.notEqual(ko.etat, RECHERCHE_SCAN.AUCUN);
  assert.match(ko.raison, /réseau/);
  assert.deepEqual(ko.candidats, []);
  assert.equal(paiementsPourPieceScannee({ type: "facture", row: FAC_SCAN }, donneesScan({ debutSuivi: null })).etat, RECHERCHE_SCAN.IMPOSSIBLE);
  assert.equal(paiementsPourPieceScannee(null, donneesScan()).etat, RECHERCHE_SCAN.IMPOSSIBLE);
  assert.equal(paiementsPourPieceScannee({ type: "facture", row: { ...FAC_SCAN, montant_ttc: null } }, donneesScan()).etat, RECHERCHE_SCAN.SANS_TTC);
  // Chargement : une lecture ratée (hors fournisseurs) rend `erreur`.
  const d = sansCommentaires(lire("src/Renovation/banquePropositionsDonnees.js"));
  assert.match(d, /\[\[b, "mouvements bancaires"\], \[j, "règles du justificatif"\], \[s, "début du suivi"\], \[l, "liens bancaires"\], \[r, "propositions ignorées"\]\]/);
});

test("23. « Lier » depuis le scan : mêmes lignes que la page Banque (montant de la pièce, plafonné), message justifié / partiel", () => {
  const ctx = ctxPiece();
  const [c] = proposerPourPiece(PIECE_SCAN, [D.sur], ctx);
  const prep = lignesPourProposition(c.proposition, D.sur, [], ctx.liensParPiece);
  assert.deepEqual(prep.lignes, [{ qonto_transaction_id: "q-d-sur", facture_id: "s1", commande_id: null, montant_affecte: 84.5, ecart_accepte: false, motif_ecart: null }]);
  assert.equal(messageLienScan(D.sur, [], prep.lignes), "Lié au paiement du 04/12 — le mouvement est justifié");
  const big = mvt("d-big", -100, "2026-12-04", { contrepartie: "NEGOCE FICTIF" });
  const deja = [{ id: "lp", qonto_transaction_id: "q-d-big", facture_id: "f5", commande_id: null, montant_affecte: 10 }];
  assert.equal(messageLienScan(big, deja, prep.lignes.map((l) => ({ ...l, qonto_transaction_id: "q-d-big" }))), "Lié au paiement du 04/12 — le mouvement est partiellement justifié");
  // Débit couvert entre-temps (liens relus avant d'écrire) : refus du contrôle.
  assert.equal(lignesPourProposition(c.proposition, D.sur, [{ id: "z", qonto_transaction_id: "q-d-sur", facture_id: "f5", commande_id: null, montant_affecte: 84.5 }], ctx.liensParPiece).ok, false);
  const ui = sansCommentaires(lire("src/Renovation/PropositionPaiementScan.jsx"));
  assert.match(ui, /const l = await chargerLiens\(\);/);
  assert.match(ui, /lignesPourProposition\(c\.proposition, c\.mouvement, liensM, idx\.parPiece\)/);
  assert.match(ui, /for \(const ligne of prep\.lignes\) await ajouterLien\(ligne\);/);
  assert.match(ui, /ignorerProposition\(refusPourProposition\(c\.proposition\)\)/);
  assert.equal((ui.match(/\blier\(/g) || []).length, 1, "lier appelé par le seul bouton « Lier »");
  assert.equal((ui.match(/const lier = async \(c\) =>/g) || []).length, 1);
  assert.match(ui, /data-scan-paiement-lier onClick=\{\(\) => lier\(c\)\}/);
  assert.ok(!/\.from\(|\.rpc\(/.test(ui), "aucune écriture directe");
  assert.match(ui, /if \(!estAdmin \|\| !piece\?\.id\) return null;/);
  assert.match(ui, /Recherche de paiement bancaire impossible/);
  assert.match(ui, /Aucun paiement bancaire correspondant pour l'instant/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`ok   ${nom}`); } catch (e) { ko++; console.error(`KO   ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications`);
process.exit(ko ? 1 : 0);
