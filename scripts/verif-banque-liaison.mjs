#!/usr/bin/env node
// Vérifie la liaison débit bancaire ↔ factures / tickets (projet
// banque-et-factures, tâche 8) : module pur src/Renovation/banqueLiaison.mjs,
// son branchement dans le classement (classementMouvements.mjs), les
// migrations (table additive fermée + ouverture admin séparée), la page Banque,
// les onglets de Rapprochement factures et la Saisie commande (TTC du ticket).
// Aucun réseau, aucune base. Exemples issus des tests, données fictives :
// comptes, fournisseurs, numéros, montants et dates inventés.
//   node scripts/verif-banque-liaison.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import {
  piecesDepuisDonnees, indexerLiens, resumeMouvement, resumePiece, mentionPaiements, montantPropose,
  controlerLien, controlerEcartApresCoup, rechercherPieces, correspondanceFournisseur, centimes, clePiece,
  TYPES_PIECE, SORTES_PIECE, ETATS_LIAISON, ETATS_PIECE,
} from "../src/Renovation/banqueLiaison.mjs";
import { classerMouvements, compterEtats, ETATS, SOURCES, LIBELLES_ETATS } from "../src/Renovation/classementMouvements.mjs";
import { totauxSelection } from "../src/Renovation/banquePage.mjs";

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
const COMPTES = [{ id: "A", nom: "COURANT FICTIF", iban: "FR7600000000000000000000111" }];
const mvt = (id, montant, jour, extra = {}) => ({
  id, qonto_transaction_id: `q-${id}`, compte_id: "A", montant, sens: montant < 0 ? "debit" : "credit",
  settled_at: `${jour}T10:00:00Z`, emitted_at: null, contrepartie: extra.contrepartie || "FOURNISSEUR FICTIF", libelle: extra.libelle || "",
  reference: "", type_operation: extra.type_operation || "card", attachment_ids: extra.attachment_ids || [], categorie_qonto: null,
});
const FACTURES = [
  { id: "f1", nature: "chantier", type_document: "facture", fournisseur_nom: "NEGOCE FICTIF", numero: "F-001", date_facture: "2026-12-01", montant_ht: 100, montant_ttc: 120 },
  { id: "f2", nature: "chantier", type_document: "facture", fournisseur_nom: "NEGOCE FICTIF", numero: "F-002", date_facture: "2026-12-02", montant_ht: 50, montant_ttc: 60 },
  { id: "f3", nature: "frais_generaux", type_document: "facture", categorie_fg: "loyer", fournisseur_nom: "BAILLEUR FICTIF", numero: "L-12", date_facture: "2026-12-01", montant_ht: 1000, montant_ttc: 1200 },
  { id: "f4", nature: "frais_generaux", type_document: "ticket", categorie_fg: "carburant", fournisseur_nom: "STATION FICTIVE", numero: "", date_facture: "2026-12-03", montant_ht: 50, montant_ttc: 60 },
  { id: "f5", nature: "chantier", type_document: "avoir", fournisseur_nom: "NEGOCE FICTIF", numero: "AV-1", date_facture: "2026-12-02", montant_ht: -20, montant_ttc: -24 },
  { id: "f6", nature: "chantier", type_document: "facture", fournisseur_nom: "ANCIEN FICTIF", numero: "F-OLD", date_facture: "2026-06-01", montant_ht: 80, montant_ttc: null },
  { id: "f7", nature: "chantier", type_document: "facture", fournisseur_nom: "ZERO FICTIF", numero: "Z", date_facture: "2026-06-01", montant_ht: 80, montant_ttc: 0 },
];
const COMMANDES = [
  { id: "c1", doc_type: "ticket", remplace_par_id: null, fournisseur_nom: "QUINCAILLERIE FICTIVE", doc_numero: "T-9", date_doc: "2026-12-03", montant_ht: 25, montant_ttc: 30 },
  { id: "c2", doc_type: "ticket", remplace_par_id: null, fournisseur_nom: "QUINCAILLERIE FICTIVE", doc_numero: "T-10", date_doc: "2026-12-03", montant_ht: 25, montant_ttc: null },
  { id: "c3", doc_type: "ticket", remplace_par_id: "c4", fournisseur_nom: "REMPLACE FICTIF", doc_numero: "T-11", date_doc: "2026-12-03", montant_ht: 25, montant_ttc: 30 },
  { id: "c4", doc_type: "bl", remplace_par_id: null, fournisseur_nom: "NEGOCE FICTIF", doc_numero: "BL-1", date_doc: "2026-12-03", montant_ht: 25, montant_ttc: null },
];
const PIECES = piecesDepuisDonnees({ factures: FACTURES, commandes: COMMANDES });
const piece = (type, id) => PIECES.find((p) => p.cle === clePiece(type, id));
const lien = (qid, type, id, montant, extra = {}) => ({
  id: `l-${qid}-${id}`, qonto_transaction_id: qid, facture_id: type === "facture" ? id : null, commande_id: type === "commande" ? id : null,
  montant_affecte: montant, ecart_accepte: false, motif_ecart: null, lie_le: "2026-12-04T09:00:00Z", ...extra,
});

// ─── PIÈCES ──────────────────────────────────────────────────────────────────
test("1. pièces : factures (chantier, frais généraux, ticket FG) et tickets de chantier ; jamais avoir, ticket remplacé ni BL", () => {
  assert.deepEqual(PIECES.map((p) => p.cle).sort(), ["commande:c1", "commande:c2", "facture:f1", "facture:f2", "facture:f3", "facture:f4", "facture:f6", "facture:f7"]);
  assert.equal(piece("facture", "f1").sorte, SORTES_PIECE.FACTURE_CHANTIER);
  assert.equal(piece("facture", "f3").sorte, SORTES_PIECE.FACTURE_FG);
  assert.equal(piece("facture", "f4").sorte, SORTES_PIECE.TICKET_FG);
  assert.equal(piece("commande", "c1").sorte, SORTES_PIECE.TICKET_CHANTIER);
  assert.equal(piece("facture", "f1").ttcCts, 12000);
  assert.equal(piece("facture", "f6").ttcCts, null, "TTC absent → inconnu");
  assert.equal(piece("facture", "f7").ttcCts, null, "TTC à 0 → inconnu, jamais 0");
  assert.equal(piece("commande", "c2").ttcCts, null);
  assert.equal(centimes("1 234,56"), 123456);
  assert.equal(centimes(""), null);
});

// ─── ÉTATS D'UN MOUVEMENT ────────────────────────────────────────────────────
test("2. mouvement : justifié au centime ; partiel avec reste ; écart accepté avec motif ; dépassement jamais justifié", () => {
  const m = mvt("m1", -180, "2026-12-03");
  const juste = resumeMouvement(m, [lien("q-m1", "facture", "f1", 120), lien("q-m1", "facture", "f2", 60)]);
  assert.equal(juste.etat, ETATS_LIAISON.JUSTIFIE, "plusieurs factures payées par un seul virement");
  assert.equal(juste.nbPieces, 2);
  assert.equal(juste.resteCts, 0);
  const partiel = resumeMouvement(m, [lien("q-m1", "facture", "f1", 120)]);
  assert.equal(partiel.etat, ETATS_LIAISON.PARTIEL);
  assert.equal(partiel.resteCts, 6000);
  assert.match(partiel.texte, /reste 60,00\s€ à justifier/);
  const presque = resumeMouvement(m, [lien("q-m1", "facture", "f1", 179.99)]);
  assert.equal(presque.etat, ETATS_LIAISON.PARTIEL, "un centime d'écart non accepté : partiel");
  const ecart = resumeMouvement(m, [lien("q-m1", "facture", "f1", 175, { ecart_accepte: true, motif_ecart: "escompte fictif" })]);
  assert.equal(ecart.etat, ETATS_LIAISON.JUSTIFIE);
  assert.equal(ecart.ecartAccepte, true);
  assert.match(ecart.texte, /écart de 5,00\s€ accepté : escompte fictif/);
  const trop = resumeMouvement(m, [lien("q-m1", "facture", "f1", 200)]);
  assert.equal(trop.etat, ETATS_LIAISON.PARTIEL, "plus lié que débité : jamais justifié");
  assert.equal(trop.depasseCts, 2000);
  assert.equal(resumeMouvement(m, []), null);
});

test("3. pièce : payée en plusieurs fois (acomptes) ; TTC inconnu jamais compté à 0", () => {
  const f3 = piece("facture", "f3");
  assert.equal(resumePiece(f3, []).etat, ETATS_PIECE.NON_LIEE);
  const acompte = resumePiece(f3, [lien("q-a", "facture", "f3", 400)]);
  assert.equal(acompte.etat, ETATS_PIECE.PARTIELLE);
  assert.equal(acompte.resteCts, 80000);
  const solde = resumePiece(f3, [lien("q-a", "facture", "f3", 400), lien("q-b", "facture", "f3", 800)]);
  assert.equal(solde.etat, ETATS_PIECE.PAYEE);
  const escompte = resumePiece(f3, [lien("q-a", "facture", "f3", 1190, { ecart_accepte: true, motif_ecart: "escompte" })]);
  assert.equal(escompte.etat, ETATS_PIECE.PAYEE);
  const inconnu = resumePiece(piece("commande", "c2"), [lien("q-a", "commande", "c2", 30)]);
  assert.equal(inconnu.etat, ETATS_PIECE.TTC_INCONNU);
  assert.equal(inconnu.resteCts, null, "solde non calculé");
  assert.match(inconnu.texte, /TTC inconnu/);
});

test("4. « payée le … (compte) » / « non liée » ; plusieurs paiements listés", () => {
  const mouvements = new Map([["q-m1", mvt("m1", -120, "2026-12-03")], ["q-m2", mvt("m2", -800, "2026-12-10")]]);
  const noms = { A: "COURANT FICTIF" };
  assert.equal(mentionPaiements(piece("facture", "f1"), [], mouvements, noms).texte, "Non liée à un paiement bancaire");
  assert.equal(mentionPaiements(piece("facture", "f1"), [lien("q-m1", "facture", "f1", 120)], mouvements, noms).texte, "Payée le 03/12/2026 (COURANT FICTIF)");
  const deux = mentionPaiements(piece("facture", "f3"), [lien("q-m2", "facture", "f3", 800), lien("q-m1", "facture", "f3", 400)], mouvements, noms);
  assert.equal(deux.etat, ETATS_PIECE.PAYEE);
  assert.match(deux.texte, /^Payée : 400,00\s€ le 03\/12\/2026 \(COURANT FICTIF\) ; 800,00\s€ le 10\/12\/2026 \(COURANT FICTIF\)$/);
  const part = mentionPaiements(piece("facture", "f3"), [lien("q-m1", "facture", "f3", 400)], mouvements, noms);
  assert.match(part.texte, /^Payée en partie : .* reste 800,00\s€$/);
});

// ─── CONTRÔLE AVANT ÉCRITURE ─────────────────────────────────────────────────
test("5. contrôle d'un lien : débit seulement, montant au centime, jamais plus que le reste du débit ou de la pièce", () => {
  const m = mvt("m1", -180, "2026-12-03");
  const f1 = piece("facture", "f1");
  const ok = controlerLien({ mouvement: m, piece: f1, montant: "120,00" });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.ligne, { qonto_transaction_id: "q-m1", facture_id: "f1", commande_id: null, montant_affecte: 120, ecart_accepte: false, motif_ecart: null });
  const t = controlerLien({ mouvement: m, piece: piece("commande", "c1"), montant: 30 });
  assert.equal(t.ligne.commande_id, "c1");
  assert.equal(t.ligne.facture_id, null, "exactement une pièce");
  const refus = (p, re) => { const r = controlerLien(p); assert.equal(r.ok, false, re.source); assert.match(r.raison, re); };
  refus({ mouvement: mvt("cr", 500, "2026-12-03"), piece: f1, montant: 10 }, /débits/);
  refus({ mouvement: { ...m, qonto_transaction_id: null }, piece: f1, montant: 10 }, /identifiant Qonto/);
  refus({ mouvement: m, piece: null, montant: 10 }, /Choisissez/);
  refus({ mouvement: m, piece: f1, montant: "" }, /montant payé/);
  refus({ mouvement: m, piece: f1, montant: "0" }, /supérieur à 0/);
  refus({ mouvement: m, piece: f1, montant: "-5" }, /centime|supérieur/);
  refus({ mouvement: m, piece: f1, montant: "10,555" }, /2 décimales/);
  refus({ mouvement: m, piece: f1, montant: 121 }, /reste à payer sur cette pièce/);
  refus({ mouvement: m, piece: piece("facture", "f3"), montant: 181 }, /reste à justifier sur ce mouvement/);
  refus({ mouvement: m, piece: f1, montant: 10, liensMouvement: [lien("q-m1", "facture", "f1", 10)] }, /déjà liée/);
  refus({ mouvement: m, piece: f1, montant: 120, liensPiece: [lien("q-x", "facture", "f1", 100)] }, /20,00\s€ sur 120,00\s€ TTC/);
  // TTC inconnu : le montant saisi n'est plafonné que par le débit.
  assert.equal(controlerLien({ mouvement: m, piece: piece("commande", "c2"), montant: "180" }).ok, true);
});

test("6. écart : motif obligatoire, refusé s'il n'y a rien à accepter ; acceptation après coup", () => {
  const m = mvt("m1", -125, "2026-12-03");
  const f1 = piece("facture", "f1");
  const sansMotif = controlerLien({ mouvement: m, piece: f1, montant: 120, accepterEcart: true, motifEcart: " " });
  assert.equal(sansMotif.ok, false);
  const ok = controlerLien({ mouvement: m, piece: f1, montant: 120, accepterEcart: true, motifEcart: "frais bancaires fictifs" });
  assert.equal(ok.ok, true);
  assert.equal(ok.ligne.ecart_accepte, true);
  assert.equal(ok.ligne.motif_ecart, "frais bancaires fictifs");
  assert.equal(ok.resteMouvementCts, 500);
  const rien = controlerLien({ mouvement: mvt("m2", -120, "2026-12-03"), piece: f1, montant: 120, accepterEcart: true, motifEcart: "inutile" });
  assert.equal(rien.ok, false);
  assert.match(rien.raison, /Aucun écart/);
  const apres = controlerEcartApresCoup(m, [lien("q-m1", "facture", "f1", 120)], "escompte fictif");
  assert.deepEqual(apres, { ok: true, champs: { ecart_accepte: true, motif_ecart: "escompte fictif" } });
  assert.equal(controlerEcartApresCoup(m, [lien("q-m1", "facture", "f1", 120)], "").ok, false);
  assert.equal(controlerEcartApresCoup(m, [lien("q-m1", "facture", "f1", 125)], "ok ok").ok, false, "déjà justifié");
  assert.equal(montantPropose(m, f1, [], []), 12000, "plafonné au TTC de la pièce");
  assert.equal(montantPropose(m, piece("commande", "c2"), [], []), 12500, "TTC inconnu : reste du débit");
});

// ─── CLASSEMENT ──────────────────────────────────────────────────────────────
test("7. classement : justifie / partiel sans casser l'ordre (crédit → Qonto → liens → décision → avant le suivi → …)", () => {
  const mouvements = [
    mvt("lie", -180, "2026-12-03"),
    mvt("partiel", -180, "2026-12-03"),
    mvt("ancien", -60, "2026-06-03"),
    mvt("ancien-partiel", -60, "2026-06-03"),
    mvt("qonto", -60, "2026-12-03", { attachment_ids: ["pj"] }),
    mvt("decide", -60, "2026-12-03"),
    mvt("credit", 300, "2026-12-03"),
    mvt("seul", -42, "2026-12-03"),
  ];
  const liens = [
    lien("q-lie", "facture", "f1", 120), lien("q-lie", "facture", "f2", 60),
    lien("q-partiel", "facture", "f1", 100),
    lien("q-ancien", "facture", "f4", 60),
    lien("q-ancien-partiel", "commande", "c2", 10),
    lien("q-qonto", "facture", "f2", 60),
    lien("q-decide", "facture", "f4", 60),
  ];
  const decisions = [{ qonto_transaction_id: "q-decide", decision: "non_requis", motif: "remboursement fictif" }];
  const base = { mouvements, comptes: COMPTES, regles: [], decisions, debutSuivi: "2026-12-01" };
  const { parId } = classerMouvements({ ...base, liens });
  const e = (id) => parId.get(id).etat;
  assert.equal(e("lie"), ETATS.JUSTIFIE);
  assert.equal(parId.get("lie").source, SOURCES.LIAISON);
  assert.equal(e("partiel"), ETATS.PARTIEL);
  assert.match(parId.get("partiel").motif, /reste 80,00\s€/);
  assert.equal(e("ancien"), ETATS.JUSTIFIE, "un débit avant le suivi peut être lié : il passe justifié");
  assert.equal(e("ancien-partiel"), ETATS.PARTIEL);
  assert.equal(e("qonto"), ETATS.JUSTIFIE_QONTO, "justificatif Qonto d'abord");
  assert.equal(parId.get("qonto").liaison.etat, ETATS_LIAISON.JUSTIFIE, "le résumé des liens reste joint");
  assert.equal(e("decide"), ETATS.JUSTIFIE, "les pièces liées passent avant la décision « pas de justificatif »");
  assert.equal(e("credit"), ETATS.SANS_OBJET);
  assert.equal(e("seul"), ETATS.A_JUSTIFIER);
  // Sans lien : classement strictement identique à celui de la tâche 5.
  const sans = classerMouvements(base).parId;
  const vide = classerMouvements({ ...base, liens: [] }).parId;
  assert.deepEqual([...vide], [...sans]);
  assert.equal(sans.get("ancien").etat, ETATS.AVANT_SUIVI);
  assert.equal(sans.get("decide").etat, ETATS.NON_REQUIS);
  // Comptages : deux nouveaux états, montants en centimes.
  const n = compterEtats(mouvements, parId);
  assert.deepEqual(n.justifie, { nb: 3, cts: 18000 + 6000 + 6000 });
  assert.deepEqual(n.partiel, { nb: 2, cts: 18000 + 6000 });
  assert.equal(totauxSelection(mouvements, parId).parEtat.justifie.nb, 3);
  assert.equal(LIBELLES_ETATS.justifie, "justifié");
  assert.equal(LIBELLES_ETATS.partiel, "partiellement justifié");
});

// ─── RECHERCHE ───────────────────────────────────────────────────────────────
test("8. recherche : même montant, date proche, fournisseur reconnu d'abord ; pièces payées masquées ; aucune liaison automatique", () => {
  const m = mvt("m1", -60, "2026-12-03", { contrepartie: "STATION FICTIVE 49" });
  const { parPiece } = indexerLiens([lien("q-autre", "facture", "f1", 120)]);
  const r = rechercherPieces(PIECES, {}, { mouvement: m, liensMouvement: [], liensParPiece: parPiece });
  assert.equal(r[0].piece.cle, "facture:f4", "même TTC, même jour, commerçant dans le libellé");
  assert.ok(r[0].raisons.includes("même montant") && r[0].raisons.includes("fournisseur reconnu dans le libellé"));
  assert.ok(!r.some((x) => x.piece.cle === "facture:f1"), "f1 déjà entièrement payée : masquée");
  assert.ok(rechercherPieces(PIECES, { inclurePayees: true }, { mouvement: m, liensParPiece: parPiece }).some((x) => x.piece.cle === "facture:f1"));
  assert.deepEqual(rechercherPieces(PIECES, { texte: "t-9" }, { mouvement: m }).map((x) => x.piece.cle), ["commande:c1"], "recherche par n°");
  assert.deepEqual(rechercherPieces(PIECES, { texte: "bailleur" }, { mouvement: m }).map((x) => x.piece.cle), ["facture:f3"]);
  assert.ok(rechercherPieces(PIECES, { sorte: SORTES_PIECE.TICKET_CHANTIER }, { mouvement: m }).every((x) => x.piece.sorte === SORTES_PIECE.TICKET_CHANTIER));
  const montant = rechercherPieces(PIECES, { montant: "1200" }, { mouvement: m });
  assert.equal(montant[0].piece.cle, "facture:f3", "montant saisi prioritaire sur le reste du débit");
  const deja = rechercherPieces(PIECES, {}, { mouvement: m, liensMouvement: [lien("q-m1", "facture", "f4", 60)] });
  assert.ok(!deja.some((x) => x.piece.cle === "facture:f4"), "pièce déjà liée à ce débit : absente");
  assert.equal(correspondanceFournisseur("SAS NEGOCE FICTIF", { contrepartie: "PRLV NEGOCE FICTIF" }), 1);
  assert.equal(correspondanceFournisseur("SARL", { contrepartie: "SARL" }), 0, "mots vides ignorés");
  // Le module ne fait que trier : il ne renvoie jamais de lien à écrire.
  assert.ok(r.every((x) => !("ligne" in x)));
});

// ─── PURETÉ ──────────────────────────────────────────────────────────────────
test("9. module pur : aucun accès Supabase, aucune horloge ; façade navigateur", () => {
  const src = sansCommentaires(lire("src/Renovation/banqueLiaison.mjs"));
  assert.ok(!/supabase|fetch\(|Date\.now|new Date\(\)|Math\.random|localStorage/.test(src));
  assert.equal(lire("src/Renovation/banqueLiaison.js").trim().split("\n").pop(), 'export * from "./banqueLiaison.mjs";');
  const cl = sansCommentaires(lire("src/Renovation/classementMouvements.mjs"));
  assert.match(cl, /import \{ resumeMouvement, ETATS_LIAISON \} from "\.\/banqueLiaison\.mjs";/);
});

// ─── MIGRATIONS ──────────────────────────────────────────────────────────────
test("10. migration A : table additive fermée au navigateur, identifiant Qonto, une seule pièce, contrôles, pas de SECURITY DEFINER", () => {
  const sql = sansCommentairesSql(migration("banque_liens_justificatifs")).toLowerCase();
  assert.match(sql, /create table public\.banque_liens_justificatifs/);
  assert.match(sql, /qonto_transaction_id\s+text not null\s+references public\.transactions_bancaires \(qonto_transaction_id\)/, "jamais l'id interne");
  assert.match(sql, /facture_id\s+uuid references public\.factures \(id\) on delete restrict/);
  assert.match(sql, /commande_id\s+uuid references public\.commandes \(id\) on delete restrict/);
  assert.match(sql, /check \(num_nonnulls\(facture_id, commande_id\) = 1\)/);
  assert.match(sql, /montant_affecte\s+numeric\(12, 2\) not null check \(montant_affecte > 0\)/);
  assert.match(sql, /create unique index banque_liens_facture_unique on public\.banque_liens_justificatifs \(qonto_transaction_id, facture_id\)/);
  assert.match(sql, /create unique index banque_liens_commande_unique on public\.banque_liens_justificatifs \(qonto_transaction_id, commande_id\)/);
  assert.match(sql, /security invoker/);
  assert.doesNotMatch(sql, /security definer/);
  assert.match(sql, /alter table public\.banque_liens_justificatifs enable row level security/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.banque_liens_justificatifs as restrictive for all to authenticated/);
  assert.match(sql, /revoke all on table public\.banque_liens_justificatifs from anon, authenticated/);
  assert.doesNotMatch(sql, /as permissive|grant |drop |delete from|update public\.|alter table public\.(factures|commandes|transactions_bancaires)/);
  assert.ok(existsSync(new URL("../sql/202612_banque_liens_justificatifs_rollback.sql", import.meta.url)));
});

test("11. migration B : admins seulement (is_admin existante), chacun signe en son nom, mise à jour limitée à l'écart", () => {
  const sql = sansCommentairesSql(migration("banque_liens_ecriture_admin")).toLowerCase();
  const policies = [...sql.matchAll(/create policy (\w+) on public\.(\w+)\s+as permissive for (\w+) to authenticated/g)].map((x) => `${x[1]}:${x[2]}:${x[3]}`);
  assert.deepEqual(policies, [
    "banque_liens_lecture_admin:banque_liens_justificatifs:select",
    "banque_liens_ajout_admin:banque_liens_justificatifs:insert",
    "banque_liens_modification_admin:banque_liens_justificatifs:update",
    "banque_liens_suppression_admin:banque_liens_justificatifs:delete",
  ]);
  assert.equal((sql.match(/\(select public\.is_admin\(\)\)/g) || []).length, 5);
  assert.equal((sql.match(/lie_par = \(select auth\.uid\(\)\)/g) || []).length, 2);
  assert.match(sql, /grant select, insert, delete on table public\.banque_liens_justificatifs to authenticated;/);
  assert.match(sql, /grant update \(ecart_accepte, motif_ecart, lie_par, lie_le\) on table public\.banque_liens_justificatifs to authenticated;/);
  assert.doesNotMatch(sql, /anon|security definer|create (or replace )?function|transactions_bancaires|comptes_bancaires|on public\.factures|on public\.commandes/);
  assert.match(lire("sql/202612_banque_liens_ecriture_admin_rollback.sql"), /revoke all on table public\.banque_liens_justificatifs from authenticated;/);
});

// ─── ÉCRANS ──────────────────────────────────────────────────────────────────
test("12. écritures : seulement la table des liens ; jamais une pièce ni un mouvement", () => {
  const d = sansCommentaires(lire("src/Renovation/banqueLiaisonDonnees.js"));
  const ecritures = [...d.matchAll(/from\("(\w+)"\)\s*\.(insert|update|upsert|delete)\(/g)].map((x) => x[1]);
  assert.deepEqual([...new Set(ecritures)], ["banque_liens_justificatifs"]);
  assert.equal(ecritures.length, 3, "ajout, acceptation d'écart, suppression");
  assert.ok(!/\.rpc\(/.test(d));
  assert.match(d, /insert\(\{ \.\.\.ligne, lie_par, lie_le/);
});

test("13. page Banque : liens dans le classement, panneau de liaison, onglets et bandeau « liaisons illisibles »", () => {
  const page = lire("src/Renovation/PageBanque.jsx");
  assert.match(page, /liens: liaison\.erreur \? \[\] : liaison\.liens/);
  assert.match(page, /\[ETATS\.PARTIEL, "Partiellement justifiés"\]/);
  assert.match(page, /\[ETATS\.JUSTIFIE, "Justifiés"\]/);
  assert.match(page, /data-banque-liaison-erreur/);
  assert.match(page, /data-banque-lier/);
  assert.match(page, /<PanneauLiaisonBanque /);
  const panneau = lire("src/Renovation/PanneauLiaisonBanque.jsx");
  assert.match(panneau, /TTC inconnu/);
  assert.match(panneau, /Rien n'est lié sans votre choix/);
  assert.ok(!/supabase/.test(sansCommentaires(panneau)), "le panneau passe par la page et le module de données");
});

test("14. onglets Factures / Frais généraux / Tickets : « payée le … » ou « non liée » ; lecture ratée = « illisible »", () => {
  const p = lire("src/Renovation/PaiementsBanque.jsx");
  assert.match(p, /Paiement bancaire illisible/);
  assert.match(p, /if \(paiements\.erreur\)/);
  const rf = lire("src/Renovation/RapprochementFactures.jsx");
  assert.match(rf, /const paiements = usePaiementsBanque\(\);/);
  assert.match(rf, /<MentionPaiement T=\{T\} paiements=\{paiements\} type=\{it\.kind === "facture" \? "facture" : "commande"\}/);
  assert.match(lire("src/Renovation/OngletFacturesFraisGeneraux.jsx"), /<MentionPaiement T=\{T\} paiements=\{paiements\} type="facture" id=\{f\.id\} \/>/);
  assert.match(lire("src/Renovation/OngletTicketsCaisse.jsx"), /<MentionPaiement T=\{T\} paiements=\{paiements\} type=\{t\.origine === "commande" \? "commande" : "facture"\} id=\{t\.sourceId\} \/>/);
});

test("15. Saisie commande : TTC enregistré pour un ticket seulement, jamais 0 ; coût chantier sans TTC ni liaison", () => {
  const c = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  assert.match(c, /montant_ttc: form\.doc_type === "ticket" && toNum\(form\.montant_ttc\) > 0 \? toNum\(form\.montant_ttc\) : null,/);
  assert.match(c, /\{form\.doc_type === "ticket" && \(/);
  // Les coûts chantier ne lisent ni le TTC des achats ni les liens bancaires.
  // (L'encours fournisseurs les lit depuis la tâche 11 — factures payées par la
  // banque — : contrôlé par scripts/verif-factures-payees.mjs.)
  for (const f of ["src/chantierFinance.mjs", "src/Renovation/lignesCoutChantier.mjs", "api/_partage/donneesFinanceChantiers.js"]) {
    if (!existsSync(new URL(`../${f}`, import.meta.url))) continue;
    const s = sansCommentaires(lire(f));
    assert.ok(!/banque_liens|banqueLiaison/.test(s), `${f} ne lit pas la liaison`);
  }
  assert.ok(!/montant_ttc/.test(sansCommentaires(lire("api/_partage/donneesFinanceChantiers.js"))));
});

test("16. accès : aucune nouvelle page ; journal des mises à jour", () => {
  const access = lire("src/access.js");
  assert.ok(!/liaison/i.test(access), "aucune nouvelle page");
  assert.match(lire("src/Renovation/journalMaj.js"), /Lier un paiement bancaire à ses factures et tickets/);
});

// ─── « Voir le document » (demande du 05/12/2026) ─────────────────────────────
// Exemples issus des tests, données fictives (chemins et liens inventés).
const DOC = await import("../src/Renovation/documentPiece.mjs");
test("17. document d'une pièce : pages archivées (lien signé) d'abord, sinon photo, sinon « aucun document archivé »", () => {
  const archive = DOC.documentDePiece({ fichiers: ["factures/fictif-1.pdf", "", "factures/fictif-2.jpg"], photo_url: "https://exemple.invalid/photo.jpg" });
  assert.equal(archive.mode, DOC.MODES_DOCUMENT.ARCHIVE, "facture / facture FG / ticket FG : bucket privé");
  assert.deepEqual(archive.pages, [{ chemin: "factures/fictif-1.pdf" }, { chemin: "factures/fictif-2.jpg" }], "chemin vide ignoré");
  assert.equal(DOC.libelleBoutonDocument(archive, 1), "Voir la page 2");
  const photo = DOC.documentDePiece({ fichiers: [], photo_url: "https://exemple.invalid/ticket.jpg" });
  assert.equal(photo.mode, DOC.MODES_DOCUMENT.PHOTO, "ticket de chantier : sa photo");
  assert.deepEqual(photo.pages, [{ url: "https://exemple.invalid/ticket.jpg" }]);
  assert.equal(DOC.libelleBoutonDocument(photo), "Voir le document");
  for (const vide of [{}, { fichiers: null, photo_url: "" }, { fichiers: [""], photo_url: "pas-une-url" }, null]) {
    const d = DOC.documentDePiece(vide || undefined);
    assert.equal(d.mode, DOC.MODES_DOCUMENT.AUCUN);
    assert.equal(DOC.aUnDocument(d), false, "jamais un bouton qui ouvre une page vide");
    assert.equal(DOC.libelleBoutonDocument(d), "Aucun document archivé");
  }
  assert.equal(DOC.BUCKET_DOCUMENTS_PRIVES, "factures-privees");
  assert.equal(DOC.DUREE_LIEN_SIGNE_S, 900);
  // Pièces de la page Banque : même règle, par type de pièce.
  const P = piecesDepuisDonnees({
    factures: [
      { id: "d1", nature: "chantier", type_document: "facture", montant_ttc: 10, fichiers: ["factures/d1.pdf"] },
      { id: "d2", nature: "frais_generaux", type_document: "ticket", montant_ttc: 10, fichiers: ["factures/d2.jpg"] },
      { id: "d3", nature: "frais_generaux", type_document: "facture", montant_ttc: 10, fichiers: [] },
    ],
    commandes: [{ id: "d4", doc_type: "ticket", remplace_par_id: null, montant_ttc: 5, photo_url: "https://exemple.invalid/d4.jpg" }],
  });
  const doc = (cle) => P.find((p) => p.cle === cle).document;
  assert.equal(doc("facture:d1").mode, "archive");
  assert.equal(doc("facture:d2").mode, "archive");
  assert.equal(doc("facture:d3").mode, "aucun");
  assert.equal(doc("commande:d4").mode, "photo");
  // Module pur ; façade ; ouverture seule à lire le stockage, sans écriture.
  assert.ok(!/supabase|fetch\(|Date\.now|new Date\(/.test(sansCommentaires(lire("src/Renovation/documentPiece.mjs"))));
  assert.equal(lire("src/Renovation/documentPiece.js").trim().split("\n").pop(), 'export * from "./documentPiece.mjs";');
  const ouv = sansCommentaires(lire("src/Renovation/documentPieceDonnees.js"));
  assert.match(ouv, /supabase\.storage\.from\(BUCKET_DOCUMENTS_PRIVES\)\.createSignedUrl\(page\.chemin, DUREE_LIEN_SIGNE_S\)/);
  assert.ok(!/\.(insert|update|upsert|delete|remove|upload|rpc)\(/.test(ouv), "lecture seule");
  assert.match(ouv, /Document introuvable : /, "échec d'ouverture : message clair");
  assert.match(sansCommentaires(lire("src/Renovation/banqueLiaisonDonnees.js")), /montant_ttc, fichiers, photo_url"/);
});

test("18. panneau de liaison : « Voir le document » sur chaque pièce liée, aperçu des pièces candidates, même module que Scanner un document", () => {
  const pan = sansCommentaires(lire("src/Renovation/PanneauLiaisonBanque.jsx"));
  assert.match(pan, /import \{ ouvrirDocumentPiece \} from "\.\/documentPieceDonnees";/);
  assert.match(pan, /data-banque-voir-document/);
  assert.match(pan, /data-banque-aucun-document/);
  assert.match(pan, /<button type="button" disabled data-banque-aucun-document/, "aucun document : bouton désactivé");
  assert.match(pan, /data-banque-apercu-document/);
  assert.match(pan, /data-banque-apercu-aucun/);
  assert.match(pan, /Document non ouvert/);
  const cm = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  assert.match(cm, /import \{ ouvrirDocumentPiece \} from "\.\/documentPieceDonnees";/, "Scanner un document : même ouverture");
  // Le justificatif Qonto reste à part.
  assert.ok(!/qonto-justificatif/.test(sansCommentaires(lire("src/Renovation/documentPieceDonnees.js"))));
  assert.match(lire("src/Renovation/journalMaj.js"), /Banque : voir le document d'une pièce liée/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`ok   ${nom}`); } catch (e) { ko++; console.error(`KO   ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications`);
process.exit(ko ? 1 : 0);
