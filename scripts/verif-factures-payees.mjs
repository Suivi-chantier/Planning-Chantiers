#!/usr/bin/env node
// Vérifie le statut « payée » des factures et tickets par la banque et son
// intégration dans l'encours fournisseurs (projet banque-et-factures,
// tâche 11) : module pur src/Renovation/facturesPayees.mjs, calcul de
// l'encours (encoursFournisseursPageV1.mjs), mail du vendredi
// (encoursFournisseursMailV2.mjs), lectures partagées et affichages.
// Aucun réseau, aucune base. Exemples issus des tests, données fictives :
// comptes, fournisseurs, numéros, montants et dates inventés.
//   node scripts/verif-factures-payees.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  statutPaiementPiece, statutPaiementFacture, reglementBancaireEncours, indexBanque, statutSansLien,
  STATUTS_PAIEMENT, LIBELLES_STATUT_PAIEMENT,
} from "../src/Renovation/facturesPayees.mjs";
import { piecesDepuisDonnees } from "../src/Renovation/banqueLiaison.mjs";
import {
  itemsEncoursFournisseurs, regrouperEncoursParMois, chiffresMoisCourant, aPayerOf, noteBanqueEncours,
} from "../src/Renovation/encoursFournisseursPageV1.mjs";
import { encoursDuMailV2 } from "../src/Renovation/encoursFournisseursMailV2.mjs";
import { lireDonneesEncoursFournisseurs } from "../src/Renovation/encoursFournisseursLecture.mjs";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");
const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);

// ─── FIXTURES (données fictives) ─────────────────────────────────────────────
const COMPTES = [{ id: "A", nom: "COURANT FICTIF" }, { id: "B", nom: "SECOND FICTIF" }];
const MOUVEMENTS = [
  { qonto_transaction_id: "q1", compte_id: "A", settled_at: "2026-12-03T10:00:00Z", montant: -120, sens: "debit" },
  { qonto_transaction_id: "q2", compte_id: "B", settled_at: "2026-12-10T10:00:00Z", montant: -600, sens: "debit" },
  { qonto_transaction_id: "q3", compte_id: "A", settled_at: "2026-12-12T10:00:00Z", montant: -50, sens: "debit" },
];
const fact = (id, ht, ttc, extra = {}) => ({
  id, numero: `F-${id}`, nature: "chantier", type_document: "facture", fournisseur_id: "s1", fournisseur_nom: "NEGOCE FICTIF",
  montant_ht: ht, montant_ttc: ttc, date_facture: "2026-11-05", date_echeance: null, created_at: "2026-11-05T08:00:00Z", statut: "a_rapprocher", ...extra,
});
const lien = (q, factureId, montant, extra = {}) => ({ qonto_transaction_id: q, facture_id: factureId, commande_id: null, montant_affecte: montant, ecart_accepte: false, motif_ecart: null, ...extra });
const piece = (f) => piecesDepuisDonnees({ factures: [f] })[0];
const banque = (liens) => ({ lisible: true, liens, mouvements: MOUVEMENTS, comptes: COMPTES });

// ═══ 1. Statut d'une pièce ════════════════════════════════════════════════════
test("1. non payée / payée (date + compte) / partiellement payée (reste dû) / payée sans montant de référence", () => {
  const idx = indexBanque(banque([]));
  const f = fact("1", 100, 120);
  const non = statutPaiementPiece(piece(f), [], idx.mouvementsParQid, idx.noms);
  assert.equal(non.statut, STATUTS_PAIEMENT.NON_PAYEE);
  assert.equal(non.texte, "Non payée (aucun paiement bancaire lié)");

  const p = statutPaiementPiece(piece(f), [lien("q1", "1", 120)], idx.mouvementsParQid, idx.noms);
  assert.equal(p.statut, STATUTS_PAIEMENT.PAYEE);
  assert.equal(p.libelle, "Payée");
  assert.equal(p.texte, "Payée le 03/12/2026 (COURANT FICTIF)");
  assert.equal(p.resteCts, 0);

  const part = statutPaiementPiece(piece(fact("2", 1000, 1200)), [lien("q2", "2", 600)], idx.mouvementsParQid, idx.noms);
  assert.equal(part.statut, STATUTS_PAIEMENT.PARTIELLE);
  assert.equal(part.resteCts, 60000);
  assert.match(part.texte, /Payée en partie : 600,00 € le 10\/12\/2026 \(SECOND FICTIF\)/);
  assert.match(part.texte, /reste 600,00 €/);

  const sansTtc = statutPaiementPiece(piece(fact("3", 40, null)), [lien("q3", "3", 50)], idx.mouvementsParQid, idx.noms);
  assert.equal(sansTtc.statut, STATUTS_PAIEMENT.PAYEE_REFERENCE_INCONNUE);
  assert.equal(sansTtc.libelle, "Payée (montant de référence inconnu)");
  assert.equal(sansTtc.resteCts, null, "jamais un reste calculé sur 0");
  assert.ok(!/soldée/i.test(sansTtc.texte), "jamais « soldée »");
  assert.match(sansTtc.texte, /solde impossible à vérifier/);
});

test("2. écart accepté avec motif = payée ; payée en deux fois ; sans mouvements : libellés seuls", () => {
  const idx = indexBanque(banque([]));
  const e = statutPaiementPiece(piece(fact("4", 100, 120)), [lien("q1", "4", 118, { ecart_accepte: true, motif_ecart: "escompte" })], idx.mouvementsParQid, idx.noms);
  assert.equal(e.statut, STATUTS_PAIEMENT.PAYEE);
  assert.match(e.texte, /écart accepté : escompte/);
  const deux = statutPaiementPiece(piece(fact("5", 140, 170)), [lien("q1", "5", 120), lien("q3", "5", 50)], idx.mouvementsParQid, idx.noms);
  assert.equal(deux.statut, STATUTS_PAIEMENT.PAYEE);
  assert.equal(deux.dernierPaiement.jour, "2026-12-12");
  const seul = statutPaiementPiece(piece(fact("6", 100, 120)), [lien("q1", "6", 60)]);
  assert.equal(seul.statut, STATUTS_PAIEMENT.PARTIELLE);
  assert.deepEqual(seul.paiements, []);
  assert.equal(Object.keys(LIBELLES_STATUT_PAIEMENT).length, 6);
});

test("2 bis. (11b) pièce sans lien d'avant le début du suivi : « non vérifié », jamais « non payée » ; date illisible = indisponible ; lien = statut normal", () => {
  const idx = indexBanque(banque([]));
  const ancienne = piece(fact("7", 100, 120, { date_facture: "2026-11-05" }));
  const recente = piece(fact("8", 100, 120, { date_facture: "2026-12-02" }));
  const ctx = { debutSuivi: "2026-12-01" };
  const a = statutPaiementPiece(ancienne, [], idx.mouvementsParQid, idx.noms, ctx);
  assert.equal(a.statut, STATUTS_PAIEMENT.AVANT_SUIVI);
  assert.equal(a.texte, "Paiement antérieur au suivi bancaire (01/12/2026) — non vérifié");
  assert.ok(!/non payée/i.test(a.texte));
  assert.equal(statutPaiementPiece(recente, [], idx.mouvementsParQid, idx.noms, ctx).texte, "Non payée (aucun paiement bancaire lié)");
  // Même paramètre sous ses deux formes (valeur brute, ou { date, erreur } de la page Banque).
  assert.equal(statutPaiementPiece(ancienne, [], null, {}, { debutSuivi: { date: "2026-12-01" } }).statut, STATUTS_PAIEMENT.AVANT_SUIVI);
  assert.equal(statutPaiementPiece(ancienne, [], null, {}, { debutSuivi: { date: "2026-12-01", erreur: null } }).statut, STATUTS_PAIEMENT.AVANT_SUIVI);
  assert.equal(statutPaiementPiece(ancienne, [], null, {}, { debutSuivi: "2026-11-01" }).statut, STATUTS_PAIEMENT.NON_PAYEE, "date réglable, pas en dur");
  for (const ko of [null, "", "n'importe quoi", { erreur: "lecture impossible (réseau)" }, { date: null, erreur: "x" }]) {
    const r = statutPaiementPiece(recente, [], null, {}, { debutSuivi: ko });
    assert.equal(r.statut, STATUTS_PAIEMENT.INDISPONIBLE, JSON.stringify(ko));
    assert.match(r.texte, /^Statut de paiement indisponible/);
  }
  assert.equal(statutSansLien({ date: null }, "2026-12-01").statut, STATUTS_PAIEMENT.INDISPONIBLE, "date de pièce inconnue");
  const liee = statutPaiementPiece(ancienne, [lien("q1", "7", 120)], idx.mouvementsParQid, idx.noms, ctx);
  assert.equal(liee.statut, STATUTS_PAIEMENT.PAYEE);
  assert.equal(liee.texte, "Payée le 03/12/2026 (COURANT FICTIF)");
  // Encours : ne dépend que des liens (inchangé par 11b).
  assert.deepEqual(reglementBancaireEncours(fact("7", 100, 120, { date_facture: "2026-11-05" }), idx), { statut: STATUTS_PAIEMENT.NON_PAYEE, regleHt: 0, resteHt: 100, mention: null });
});

// ═══ 2. Part réglée pour l'encours ═══════════════════════════════════════════
test("3. encours : payée = sort ; partielle = reste HT au prorata ; sans TTC = reste entière ; frais généraux / banque absente = rien", () => {
  const idx = indexBanque(banque([lien("q1", "1", 120), lien("q2", "2", 600), lien("q3", "3", 50), lien("q1", "fg", 120)]));
  assert.deepEqual([reglementBancaireEncours(fact("1", 100, 120), idx).regleHt, reglementBancaireEncours(fact("1", 100, 120), idx).resteHt], [100, 0]);
  const p = reglementBancaireEncours(fact("2", 1000, 1200), idx);
  assert.deepEqual([p.statut, p.regleHt, p.resteHt], [STATUTS_PAIEMENT.PARTIELLE, 500, 500]);
  assert.match(p.mention, /10\/12\/2026 \(SECOND FICTIF\)/);
  const s = reglementBancaireEncours(fact("3", 40, null), idx);
  assert.deepEqual([s.statut, s.regleHt, s.resteHt], [STATUTS_PAIEMENT.PAYEE_REFERENCE_INCONNUE, 0, 40]);
  assert.match(s.mention, /montant de référence inconnu/);
  const fg = reglementBancaireEncours(fact("fg", 100, 120, { nature: "frais_generaux" }), idx);
  assert.deepEqual([fg.regleHt, fg.mention], [0, null], "frais généraux : jamais dans l'encours");
  assert.deepEqual(reglementBancaireEncours(fact("1", 100, 120), null), { statut: STATUTS_PAIEMENT.NON_PAYEE, regleHt: 0, resteHt: 100, mention: null });
  assert.equal(statutPaiementFacture(fact("1", 100, 120), idx).texte, "Payée le 03/12/2026 (COURANT FICTIF)");
});

// ═══ 3. Calcul de l'encours ══════════════════════════════════════════════════
const DONNEES = (b) => ({
  fournisseurs: [{ id: "s1", nom: "NEGOCE FICTIF", mode_paiement: "" }, { id: "s2", nom: "BOIS FICTIF", mode_paiement: "" }],
  commandes: [{ id: "c1", fournisseur_id: "s2", fournisseur_nom: "BOIS FICTIF", doc_type: "bl", montant_ht: 30, date_doc: "2026-11-07", statut_facturation: null, source: null }],
  factures: [fact("1", 100, 120), fact("2", 1000, 1200), fact("3", 40, null)],
  facturesBl: [],
  ...(b === undefined ? {} : { banque: b }),
});
const chiffres = (d) => {
  const { moisMap, moisList } = regrouperEncoursParMois(itemsEncoursFournisseurs(d));
  const g = moisList[0];
  return { ceMois: chiffresMoisCourant(moisMap, "2026-11"), fourns: Object.fromEntries([...g.parFourn.values()].map((pf) => [pf.nom, aPayerOf(pf)])), total: g.total, payeBanque: g.payeBanque };
};

test("4. aucun lien = encours identique à l'encours sans banque (au centime)", () => {
  const sans = chiffres(DONNEES());
  const vide = chiffres(DONNEES(banque([])));
  assert.deepEqual(vide, sans);
  assert.equal(sans.ceMois.aPayer, 1170);
  assert.deepEqual(sans.fourns, { "NEGOCE FICTIF": 1140, "BOIS FICTIF": 30 });
});

test("5. liens : payée sort, partielle reste pour son reste dû, total du mois inchangé ; mention sur la facture", () => {
  const avec = chiffres(DONNEES(banque([lien("q1", "1", 120), lien("q2", "2", 600), lien("q3", "3", 50)])));
  assert.equal(avec.fourns["NEGOCE FICTIF"], 540, "1140 − 100 (payée) − 500 (moitié de la partielle) ; sans TTC : reste entière");
  assert.equal(avec.ceMois.aPayer, 570);
  assert.equal(avec.ceMois.payeBanque, 600);
  assert.equal(avec.ceMois.paye, 0, "« payé comptant » inchangé");
  assert.equal(avec.total, chiffres(DONNEES()).total, "total du mois = à payer + payé + payé par la banque");
  const it = itemsEncoursFournisseurs(DONNEES(banque([lien("q1", "1", 120)])));
  assert.equal(it.find((x) => x.doc.numero === "F-1").doc.paiementBanque.texte, "Payée le 03/12/2026 (COURANT FICTIF)");
  assert.equal(it.find((x) => x.doc.numero === "F-2").doc.paiementBanque, null);
});

test("6. banque non lisible (autre rôle) : rien retiré, et c'est dit", () => {
  const ferme = { lisible: false, liens: [lien("q1", "1", 120)], mouvements: MOUVEMENTS, comptes: [] };
  assert.deepEqual(chiffres(DONNEES(ferme)), chiffres(DONNEES()));
  assert.match(noteBanqueEncours(ferme), /non pris en compte/);
  assert.equal(noteBanqueEncours(banque([])), null);
});

test("7. mail du vendredi : même calcul, mentions de paiement par fournisseur", () => {
  const m = encoursDuMailV2({ donnees: DONNEES(banque([lien("q1", "1", 120)])), moisCourant: "2026-11" });
  assert.equal(m.moisCourant.aPayer, 1070);
  const n = m.mois[0].fourns.find((f) => f.nom === "NEGOCE FICTIF");
  assert.equal(n.payeBanque, 100);
  assert.deepEqual(n.paiementsBanque, ["Facture n° F-1 : Payée le 03/12/2026 (COURANT FICTIF)"]);
  assert.equal(m.noteBanque, null);
  assert.equal(encoursDuMailV2({ donnees: DONNEES(), moisCourant: "2026-11" }).moisCourant.aPayer, 1170);
});

// ═══ 4. Lectures (faux client) ═══════════════════════════════════════════════
function fauxClient(tables, { erreurs = {} } = {}) {
  return {
    from(table) {
      const q = {
        _f: [],
        select() { return q; }, is() { return q; }, neq() { return q; }, limit() { return q; },
        in(col, vs) { q._f.push((l) => vs.includes(l[col])); return q; },
        eq(col, v) { q._f.push((l) => l[col] === v); return q; },
        maybeSingle() {
          if (erreurs[table]) return Promise.resolve({ data: null, error: { message: erreurs[table] } });
          let d = tables[table] || [];
          for (const f of q._f) d = d.filter(f);
          return Promise.resolve({ data: d[0] || null, error: null });
        },
        then(ok, ko) {
          if (erreurs[table]) return Promise.resolve({ data: null, error: { message: erreurs[table] } }).then(ok, ko);
          let d = tables[table] || [];
          for (const f of q._f) d = d.filter(f);
          return Promise.resolve({ data: d, error: null }).then(ok, ko);
        },
      };
      return q;
    },
  };
}

test("8. lectures : banque lue (liens des factures seulement) ; 0 compte = non lisible ; lecture bancaire en échec = erreur", async () => {
  const base = { fournisseurs: [], commandes: [], factures: [], facture_bl: [] };
  const d = await lireDonneesEncoursFournisseurs(fauxClient({
    ...base, comptes_bancaires: COMPTES, transactions_bancaires: MOUVEMENTS,
    banque_liens_justificatifs: [lien("q1", "1", 120), { qonto_transaction_id: "q3", facture_id: null, commande_id: "t1", montant_affecte: 50 }],
  }));
  assert.equal(d.erreur, null);
  assert.equal(d.banque.lisible, true);
  assert.equal(d.banque.liens.length, 1);
  assert.deepEqual(d.banque.mouvements.map((m) => m.qonto_transaction_id), ["q1"]);
  const ferme = await lireDonneesEncoursFournisseurs(fauxClient({ ...base, banque_liens_justificatifs: [] }));
  assert.deepEqual([ferme.erreur, ferme.banque.lisible], [null, false]);
  const ko = await lireDonneesEncoursFournisseurs(fauxClient({ ...base, comptes_bancaires: COMPTES }, { erreurs: { banque_liens_justificatifs: "réseau coupé" } }));
  assert.match(ko.erreur, /paiements bancaires illisibles \(réseau coupé\)/);
  // Décision du 05/12/2026 : date de début du suivi bancaire lue avec l'encours
  // (planning_config), jamais bloquante : absente ou illisible = rien séparé, et dit.
  assert.deepEqual(d.debutSuivi, { valeur: null, erreur: null });
  const avecDebut = await lireDonneesEncoursFournisseurs(fauxClient({ ...base, planning_config: [{ key: "banque_debut_suivi_justificatifs", value: "2026-12-01" }] }));
  assert.deepEqual(avecDebut.debutSuivi, { valeur: "2026-12-01", erreur: null });
  const debutKo = await lireDonneesEncoursFournisseurs(fauxClient(base, { erreurs: { planning_config: "refusé" } }));
  assert.deepEqual([debutKo.erreur, debutKo.debutSuivi.erreur], [null, "refusé"], "les montants restent lisibles");
});

// ═══ 5. Statique ═════════════════════════════════════════════════════════════
test("9. module pur, façade, aucune colonne recopiée, mêmes affichages", () => {
  const src = sansCommentaires(lire("src/Renovation/facturesPayees.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(|localStorage|fetch\(/.test(src), "facturesPayees.mjs : pur");
  assert.match(src, /from "\.\/banqueLiaison\.mjs"/, "réutilise banqueLiaison.mjs");
  assert.equal(lire("src/Renovation/facturesPayees.js").trim().split("\n").pop(), 'export * from "./facturesPayees.mjs";');
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x >= "20261202160000")) {
    assert.ok(!/alter table[^;]*factures[^;]*(paye|statut_paiement)/i.test(lire(`supabase/migrations/${f}`)), `${f} : aucune colonne « payée » dans factures`);
  }
  const pb = sansCommentaires(lire("src/Renovation/PaiementsBanque.jsx"));
  assert.match(pb, /statutPaiementPiece\(/);
  assert.match(pb, /Paiement bancaire illisible/);
  assert.match(pb, /import \{ chargerDebutSuivi \} from "\.\/banqueDonnees";/, "même lecture que la page Banque");
  assert.match(pb, /\{ debutSuivi: etat\.debutSuivi \}/);
  assert.match(sansCommentaires(lire("src/Renovation/PageBanque.jsx")), /debutSuivi=\{debutSuivi\}/);
  assert.ok(!/2026-12-01/.test(sansCommentaires(lire("src/Renovation/facturesPayees.mjs"))), "pas de date en dur");
  const pan = sansCommentaires(lire("src/Renovation/PanneauLiaisonBanque.jsx"));
  assert.match(pan, /statutPaiementPiece\(/);
  const page = sansCommentaires(lire("src/Renovation/PageEncoursFournisseurs.jsx"));
  assert.match(page, /setNoteBanque\(noteBanqueEncours\(donnees\.banque\)\)/);
  assert.match(page, /d\.paiementBanque\.texte/);
  assert.match(sansCommentaires(lire("src/Renovation/blocsDuJour/BlocAdministratifFournisseurs.jsx")), /e\.noteBanque/);
  const cron = sansCommentaires(lire("api/cron-encours-fournisseurs.js"));
  assert.match(cron, /pf\.paiementsBanque/);
  assert.ok(!/from\("banque_liens_justificatifs"\)/.test(cron), "le mail lit la banque par les lectures de la page");
  const lecture = sansCommentaires(lire("src/Renovation/encoursFournisseursLecture.mjs"));
  assert.match(lecture, /from\("banque_liens_justificatifs"\)/);
  assert.ok(!/\.(insert|update|upsert|delete|rpc)\(/.test(lecture), "lecture seule");
  assert.match(lire("src/Renovation/journalMaj.js"), /Factures payées par la banque/);
});

let ko = 0;
for (const [nom, fn] of cas) {
  try { await fn(); console.log(`✓ ${nom}`); } catch (e) { ko++; console.error(`✗ ${nom}\n  ${e.stack || e.message}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} vérifications passées.`);
if (ko) process.exit(1);
