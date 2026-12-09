#!/usr/bin/env node
// Vérifie les factures de FRAIS GÉNÉRAUX (projet banque-et-factures, tâche 6) :
// module pur src/Renovation/facturesFraisGeneraux.mjs (catégorie proposée,
// contrôle, ligne enregistrée, filtres, regroupements), migration additive
// (liste fermée identique, déclencheurs « jamais de coût chantier »), et
// branchements : une facture de frais généraux n'apparaît ni dans le
// rapprochement, ni dans l'encours fournisseurs, ni dans les achats par mois,
// et n'écrit jamais de BL, de frais ni de coût chantier.
// Aucun réseau, aucune base. Exemples issus des tests, données fictives :
// fournisseurs, numéros, montants et dates inventés.
//   node scripts/verif-factures-frais-generaux.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  CATEGORIES_FG, IDS_CATEGORIES_FG, STATUT_FG, NATURE_CHANTIER, NATURE_FRAIS_GENERAUX,
  libelleCategorieFg, libelleStatutFg, estFactureFraisGeneraux, categorieProposee, controlerFactureFg,
  ligneFactureFg, filtrerFacturesFg, moisDisponiblesFg, regrouperFacturesFg, moisFacture,
} from "../src/Renovation/facturesFraisGeneraux.mjs";
import { construireHistoriqueRapprochement } from "../src/Renovation/historiqueRapprochementV1.mjs";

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
const FG = (o) => ({ nature: NATURE_FRAIS_GENERAUX, statut: STATUT_FG.enregistree, ...o });
const FACTURES = [
  FG({ id: "1", fournisseur_id: "bailleur", fournisseur_nom: "BAILLEUR FICTIF", numero: "L-01", date_facture: "2026-10-01", montant_ht: 1000, montant_ttc: 1200, categorie_fg: "loyer", created_at: "2026-10-02T08:00:00Z" }),
  FG({ id: "2", fournisseur_id: "bailleur", fournisseur_nom: "BAILLEUR FICTIF", numero: "L-02", date_facture: "2026-11-01", montant_ht: 1000, montant_ttc: 1200, categorie_fg: "autre", created_at: "2026-11-02T08:00:00Z" }),
  FG({ id: "3", fournisseur_id: "operateur", fournisseur_nom: "OPÉRATEUR FICTIF", numero: "T-9", date_facture: "2026-11-15", montant_ht: "45,50", montant_ttc: "54,60", categorie_fg: "telephone_internet", statut: STATUT_FG.validee }),
  FG({ id: "4", fournisseur_id: "assureur", fournisseur_nom: "ASSUREUR FICTIF", numero: "A-1", date_facture: null, montant_ht: null, categorie_fg: "assurance" }),
  { id: "5", nature: NATURE_CHANTIER, fournisseur_id: "bailleur", numero: "C-1", date_facture: "2026-11-20", montant_ht: 300, statut: "a_rapprocher", categorie_fg: null },
  { id: "6", fournisseur_id: "negoce", numero: "N-1", date_facture: "2026-11-21", montant_ht: 80, statut: "rapprochee" }, // ancienne ligne sans nature
];

// ─── MODULE PUR ──────────────────────────────────────────────────────────────
test("catégories : liste fermée, ids uniques, libellés, inconnue visible", () => {
  assert.equal(new Set(IDS_CATEGORIES_FG).size, CATEGORIES_FG.length);
  for (const id of ["loyer", "assurance", "telephone_internet", "carburant", "logiciel_abonnement", "banque", "honoraires", "vehicule", "energie", "fournitures_bureau", "formation", "publicite", "autre"]) {
    assert.ok(IDS_CATEGORIES_FG.includes(id), id);
  }
  assert.equal(libelleCategorieFg("loyer"), "Loyer");
  assert.equal(libelleCategorieFg("xyz"), "Catégorie inconnue (xyz)");
  assert.equal(libelleCategorieFg(null), "Sans catégorie");
  assert.ok(Object.isFrozen(CATEGORIES_FG));
});

test("statuts : enregistrée = a_rapprocher, validée = rapprochee ; inconnu visible", () => {
  assert.deepEqual({ ...STATUT_FG }, { enregistree: "a_rapprocher", validee: "rapprochee" });
  assert.equal(libelleStatutFg("a_rapprocher"), "Enregistrée");
  assert.equal(libelleStatutFg("rapprochee"), "Validée");
  assert.match(libelleStatutFg("bizarre"), /inconnu/);
});

test("nature : seule 'frais_generaux' est hors chantier (absente = chantier)", () => {
  assert.ok(estFactureFraisGeneraux(FACTURES[0]));
  assert.ok(!estFactureFraisGeneraux(FACTURES[4]));
  assert.ok(!estFactureFraisGeneraux(FACTURES[5]));
  assert.ok(!estFactureFraisGeneraux(null));
});

test("catégorie proposée = celle de la DERNIÈRE facture de frais généraux du fournisseur", () => {
  assert.deepEqual(categorieProposee({ fournisseurId: "bailleur", factures: FACTURES }), { categorie: "autre", numero: "L-02", date: "2026-11-01" });
  // ordre d'entrée sans importance
  assert.equal(categorieProposee({ fournisseurId: "bailleur", factures: [...FACTURES].reverse() }).categorie, "autre");
  // une facture de chantier du même fournisseur ne compte pas
  assert.equal(categorieProposee({ fournisseurId: "operateur", factures: FACTURES }).categorie, "telephone_internet");
  assert.equal(categorieProposee({ fournisseurId: "negoce", factures: FACTURES }), null);
  assert.equal(categorieProposee({ fournisseurId: "", factures: FACTURES }), null);
  // même date : la plus récemment saisie gagne
  const memeJour = [FG({ fournisseur_id: "x", date_facture: "2026-11-01", created_at: "2026-11-01T08:00:00Z", categorie_fg: "banque" }),
    FG({ fournisseur_id: "x", date_facture: "2026-11-01", created_at: "2026-11-01T09:00:00Z", categorie_fg: "honoraires" })];
  assert.equal(categorieProposee({ fournisseurId: "x", factures: memeJour }).categorie, "honoraires");
  // catégorie inconnue en base : jamais proposée
  assert.equal(categorieProposee({ fournisseurId: "y", factures: [FG({ fournisseur_id: "y", categorie_fg: "zzz" })] }), null);
});

test("contrôle : champs obligatoires bloquants, incohérences en avertissement", () => {
  const ok = { fournisseur_id: "f", numero: "N1", date_facture: "2026-11-03", categorie_fg: "carburant", montant_ht: "100", montant_tva: "20", montant_ttc: "120" };
  assert.deepEqual(controlerFactureFg(ok), { ok: true, erreurs: [], avertissements: [] });
  const vide = controlerFactureFg({});
  assert.equal(vide.ok, false);
  assert.equal(vide.erreurs.length, 5);
  assert.equal(controlerFactureFg({ ...ok, categorie_fg: "zzz" }).ok, false);
  assert.equal(controlerFactureFg({ ...ok, date_facture: "03/11/2026" }).ok, false);
  assert.equal(controlerFactureFg({ ...ok, montant_ht: "" }).ok, false);
  const ttc = controlerFactureFg({ ...ok, montant_ttc: "125" });
  assert.equal(ttc.ok, true);
  assert.match(ttc.avertissements[0], /TTC/);
  assert.equal(controlerFactureFg({ ...ok, montant_ttc: "120,04" }).avertissements.length, 0, "tolérance 0,05 €");
  assert.match(controlerFactureFg({ ...ok, date_echeance: "2026-10-01" }).avertissements.join(), /échéance/);
  assert.match(controlerFactureFg({ ...ok, montant_ht: "-10", montant_tva: "", montant_ttc: "" }).avertissements.join(), /avoir/);
});

test("ligne enregistrée : nature frais généraux, aucun frais, statut simple", () => {
  const l = ligneFactureFg({ fournisseur_id: "f", fournisseur_nom: "F", numero: " N1 ", date_facture: "2026-11-03", categorie_fg: "loyer", montant_ht: "1 000,50", montant_tva: "200,10", montant_ttc: "1200,60", fichiers: ["factures/a.pdf"], notes: "  " }, { saisiPar: "Testeur" });
  assert.equal(l.nature, "frais_generaux");
  assert.equal(l.categorie_fg, "loyer");
  assert.equal(l.numero, "N1");
  assert.equal(l.montant_ht, 1000.5);
  assert.equal(l.montant_tva, 200.1);
  assert.equal(l.montant_ttc, 1200.6);
  assert.equal(l.frais_ht, null);
  assert.equal(l.notes, null);
  assert.equal(l.date_echeance, null);
  assert.equal(l.statut, "a_rapprocher");
  assert.equal(l.statut_rapprochement, "a_rapprocher");
  assert.deepEqual(l.fichiers, ["factures/a.pdf"]);
  assert.equal(l.saisi_par, "Testeur");
  assert.ok(!("chantier_id" in l), "aucun chantier");
  assert.equal(ligneFactureFg({ fournisseur_id: "f", numero: "N1", date_facture: "2026-11-03", categorie_fg: "loyer", montant_ht: 1 }, { valider: true }).statut, "rapprochee");
  assert.throws(() => ligneFactureFg({ fournisseur_id: "f", numero: "N1" }), /obligatoire/);
});

test("filtres : frais généraux seulement, mois / sans date / catégorie / fournisseur", () => {
  assert.deepEqual(filtrerFacturesFg(FACTURES).map((f) => f.id), ["1", "2", "3", "4"]);
  assert.deepEqual(filtrerFacturesFg(FACTURES, { mois: "2026-11" }).map((f) => f.id), ["2", "3"]);
  assert.deepEqual(filtrerFacturesFg(FACTURES, { mois: "sans_date" }).map((f) => f.id), ["4"]);
  assert.deepEqual(filtrerFacturesFg(FACTURES, { categorie: "loyer" }).map((f) => f.id), ["1"]);
  assert.deepEqual(filtrerFacturesFg(FACTURES, { fournisseurId: "bailleur" }).map((f) => f.id), ["1", "2"]);
  assert.deepEqual(filtrerFacturesFg(FACTURES, { fournisseurId: "bailleur", mois: "2026-11" }).map((f) => f.id), ["2"]);
  assert.deepEqual(moisDisponiblesFg(FACTURES), ["2026-11", "2026-10", "sans_date"]);
  assert.equal(moisFacture({ date_facture: "2026-11-15" }), "2026-11");
  assert.equal(moisFacture({ date_facture: null }), null);
});

test("regroupement : totaux au centime, par catégorie, sans montant jamais compté 0 €", () => {
  const r = regrouperFacturesFg(FACTURES);
  assert.equal(r.nombre, 4, "les factures de chantier sont ignorées");
  assert.deepEqual(r.groupes.map((g) => g.mois), ["2026-11", "2026-10", "sans_date"]);
  const nov = r.groupes[0];
  assert.equal(nov.totalHt, 1045.5);
  assert.equal(nov.totalTtc, 1254.6);
  assert.deepEqual(nov.parCategorie.map((c) => [c.categorie, c.totalHt]), [["autre", 1000], ["telephone_internet", 45.5]]);
  assert.deepEqual(nov.factures.map((f) => f.id), ["3", "2"], "plus récente d'abord");
  assert.equal(r.groupes[2].sansMontant, 1);
  assert.equal(r.groupes[2].totalHt, 0);
  assert.equal(r.sansMontant, 1);
  assert.equal(r.totalHt, 2045.5);
  const centimes = regrouperFacturesFg([FG({ date_facture: "2026-01-02", montant_ht: 0.1, categorie_fg: "banque" }), FG({ date_facture: "2026-01-03", montant_ht: 0.2, categorie_fg: "banque" })]);
  assert.equal(centimes.totalHt, 0.3);
  assert.deepEqual(regrouperFacturesFg([]), { groupes: [], totalHt: 0, sansMontant: 0, nombre: 0 });
});

test("historique du rapprochement : une facture de frais généraux n'y est jamais (ni « à rapprocher »)", () => {
  const h = construireHistoriqueRapprochement({ factures: FACTURES });
  assert.deepEqual(h.map((x) => x.id).sort(), ["5", "6"]);
});

// ─── MIGRATION ───────────────────────────────────────────────────────────────
test("migration : additive, liste fermée identique au module, déclencheurs sans coût chantier", () => {
  const sql = sansCommentairesSql(migration("factures_frais_generaux"));
  assert.match(sql, /add column if not exists nature text not null default 'chantier'/);
  assert.match(sql, /add column if not exists categorie_fg text;/);
  assert.match(sql, /check \(nature in \('chantier', 'frais_generaux'\)\)/);
  assert.match(sql, /check \(\(nature = 'frais_generaux'\) = \(categorie_fg is not null\)\)/);
  const liste = sql.match(/categorie_fg is null or categorie_fg in \(([\s\S]*?)\)\)/);
  assert.ok(liste, "liste SQL des catégories");
  const idsSql = [...liste[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual([...idsSql].sort(), [...IDS_CATEGORIES_FG].sort(), "même liste fermée en base et dans le module");
  for (const t of ["facture_bl", "facture_frais", "facture_couts_chantiers", "avoirs_fournisseurs_imputations"]) {
    assert.match(sql, new RegExp(`before insert or update of facture_id on public\\.${t}\\s+for each row execute function public\\.refuser_cout_facture_frais_generaux\\(\\)`), t);
  }
  assert.match(sql, /before update of nature on public\.factures/);
  assert.ok(!/security definer/i.test(sql), "aucun SECURITY DEFINER");
  assert.ok(!/\b(drop|delete|truncate|grant|revoke)\b/i.test(sql), "rien de supprimé, aucun droit modifié");
  assert.ok(!/\bupdate\s+public\.\w+\s+set\b/i.test(sql), "aucune donnée réécrite");
  assert.ok(!/create policy|alter policy|create table/i.test(sql), "aucune table ni policy nouvelle");
  const rollback = lire("sql/202612_factures_frais_generaux_rollback.sql");
  assert.match(rollback, /drop column if exists nature/);
});

// ─── BRANCHEMENTS ────────────────────────────────────────────────────────────
test("écrans existants : frais généraux exclus du rapprochement, de l'encours, des achats par mois", () => {
  assert.match(sansCommentaires(lire("src/Renovation/rapprochementDonnees.js")), /from\("factures"\)[\s\S]*?\.neq\("nature", "frais_generaux"\)[\s\S]*?\.limit\(1000\)/);
  assert.match(sansCommentaires(lire("src/Renovation/encoursFournisseursLecture.mjs")), /from\("factures"\)[\s\S]*?\.neq\("nature", "frais_generaux"\)\.limit\(2000\)/);
  assert.match(sansCommentaires(lire("src/Renovation/VueAchatsParMois.jsx")), /from\("factures"\)[\s\S]*?\.neq\("nature", "frais_generaux"\)[\s\S]*?\.order\("id"\)/);
});

test("données frais généraux : seule la table factures est écrite, jamais BL / frais / coûts", () => {
  const d = sansCommentaires(lire("src/Renovation/facturesFraisGenerauxDonnees.js"));
  assert.ok(!/facture_bl|facture_frais|facture_couts_chantiers|avoirs_fournisseurs|commande_lignes|\.rpc\(/.test(d));
  assert.match(d, /\.eq\("nature", NATURE_FRAIS_GENERAUX\)/);
  assert.match(d, /ligneFactureFg\(facture, \{ saisiPar, valider \}\)/);
  assert.match(d, /ilike\("numero", ligne\.numero\)/, "doublon refusé");
  const onglet = sansCommentaires(lire("src/Renovation/OngletFacturesFraisGeneraux.jsx"));
  assert.ok(!/supabase/.test(onglet), "l'écran passe par le module de données");
});

test("page Rapprochement : choix au début, pas de rapprochement BL en frais généraux, pas de nouvelle page", () => {
  const page = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  assert.match(page, /"Facture de chantier"/);
  assert.match(page, /"Frais généraux"/);
  assert.match(page, /if \(nature === NATURE_FRAIS_GENERAUX\) \{ setFgValeurs\(v => proposerCategorieFg\(id, v\)\); return; \}\s*if \(extraction\) await rapprocherLecture\(extraction, f\);/);
  assert.match(page, /if \(nature === NATURE_FRAIS_GENERAUX\) \{[\s\S]*?\} else \{\s*await rapprocherLecture\(p, reco\.fournisseur\);\s*\}/);
  assert.match(page, /enregistrerFactureFraisGeneraux\(/);
  // Le flux chantier existant reste en place.
  assert.match(page, /supabase\.from\("facture_bl"\)\.insert\(liens\)/);
  assert.match(page, /const lectures = await chargerHistoriqueRapprochement\(\);\s*setHistorique\(construireHistoriqueRapprochement\(lectures\)\);/);
  const access = lire("src/access.js");
  assert.ok(!/frais-generaux|factures-fg/.test(access), "aucune nouvelle page");
});

test("journal des mises à jour : entrée de la tâche", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /frais généraux/i);
  assert.match(lire("src/Renovation/journalMaj.js"), /Factures hors chantier/);
});

// ─── EXÉCUTION ───────────────────────────────────────────────────────────────
let echecs = 0;
for (const [nom, fn] of cas) {
  try { fn(); console.log(`ok   ${nom}`); } catch (e) { echecs += 1; console.error(`ÉCHEC ${nom}\n     ${e.message}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} vérifications réussies`);
if (echecs) process.exit(1);
