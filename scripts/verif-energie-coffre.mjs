#!/usr/bin/env node
// Pôle Énergie, tâche 3.3 — coffre administratif du pôle (table, bucket privé,
// module pur, page « Coffre administratif » de l'espace Énergie).
// docs/projets/pole-energie.md.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-energie-coffre.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
//
// Contrôles (aucun réseau, aucune base Supabase ; DONNÉES FICTIVES générées ici,
// exemple issu des tests) :
//   1. module pur coffreEntreprise.mjs : pas d'import ni d'horloge ; états
//      (valide, échéance proche à 60 jours / 6 mois, expiré, date non
//      renseignée jamais « valide », remplacé) ; plafond du 12/03/2029 ;
//      attestation de capacité en vigueur ; blocage de la mise en service ;
//      numéro pour la fiche avec repli sur la configuration ; saisie ↔ ligne ;
//   2. pagesEnergie.mjs : page « Coffre administratif » seulement dans Énergie ;
//   3. migration, lecture du fichier : une table et un bucket créés, policy
//      restrictive de Storage recréée à l'identique + energie-coffre, aucune
//      fonction ni SECURITY DEFINER ; retour arrière ;
//   4. migration appliquée sur PostgreSQL embarqué (PGlite, Storage simulé) :
//      garde-fou (bucket inconnu → rien appliqué), RLS, droits, bureau oui,
//      ouvrier / sans fiche / anon non, aucune suppression, fichiers ni
//      modifiés ni effacés ; existant inchangé ; retour arrière ;
//   5. branchement : App.jsx, Navigation.jsx, access.js non touché, page et
//      module de données ; entrée du journal.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  TYPES_DOCUMENT, DATE_LIMITE_ATTESTATION_CAPACITE, ETATS, DATE_NON_RENSEIGNEE, AUCUNE_ATTESTATION,
  etatDocument, finValiditeEffective, attestationCapaciteEnVigueur, peutMettreEnService, numeroAttestationPourFiche,
  syntheseCoffre, filtrerDocuments, documentVide, depuisLigne, versLigne, saisieRenouvellement, erreursSaisie,
  avertissementsSaisie, numeroJour, ajouterMois, ecartJours, estDateIso, cheminFichier, nomFichierSur, debutAlerte,
} from "../src/Energie/coffreEntreprise.mjs";
import { PAGE_COFFRE, PAGE_PARC, PAGES_ENERGIE, estPageEnergie, peutOuvrirPageEnergie, rolePagesPourEspace } from "../src/Energie/pagesEnergie.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesSql = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const sansCommentairesJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

let nb = 0;
async function test(nom, f) {
  try { await f(); nb += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// Documents fictifs (exemple issu des tests, données fictives).
const ATT = (champs = {}) => ({ id: "att-1", type_document: "attestation_capacite", numero: "ATT-FICTIVE-001", categorie: "A1 (FF + HC)", organisme: "ORGANISME FICTIF", date_delivrance: "2026-06-01", date_fin_validite: "2028-12-31", ...champs });
const ASSU = (champs = {}) => ({ id: "assu-1", type_document: "assurance_decennale", numero: "POLICE-FICTIVE", organisme: "ASSUREUR FICTIF", date_delivrance: "2026-01-01", date_fin_validite: "2026-12-31", ...champs });

// ─── 1. Module pur ─────────────────────────────────────────────────────────
const MODULE = lire("src/Energie/coffreEntreprise.mjs");
await test("1. module pur : aucun import, aucune horloge, aucun accès Supabase ; façade .js", () => {
  const code = sansCommentairesJs(MODULE);
  assert.doesNotMatch(code, /^\s*import\s/m, "aucun import");
  assert.doesNotMatch(code, /\bnew Date\b|Date\.now|Date\.UTC|performance\.now|supabase|fetch\(|localStorage|Math\.random|crypto/, "ni horloge, ni réseau, ni hasard");
  assert.match(lire("src/Energie/coffreEntreprise.js"), /export \* from "\.\/coffreEntreprise\.mjs";/);
});
await test("1. calendrier sans horloge : numéro de jour, ajout de mois, écarts, dates invalides", () => {
  assert.equal(numeroJour("1970-01-01"), 0);
  assert.equal(numeroJour("2000-03-01") - numeroJour("2000-02-28"), 2, "2000 bissextile");
  assert.equal(numeroJour("1900-03-01") - numeroJour("1900-02-28"), 1, "1900 non bissextile");
  assert.equal(ecartJours("2026-12-17", "2027-02-15"), 60);
  assert.equal(ajouterMois("2029-03-12", -6), "2028-09-12");
  assert.equal(ajouterMois("2027-08-31", -6), "2027-02-28");
  assert.equal(estDateIso("2027-02-29"), false);
  assert.equal(estDateIso("2028-02-29"), true);
  assert.equal(debutAlerte({ type_document: "kbis" }, "2027-03-01"), "2026-12-31");
  assert.equal(debutAlerte({ type_document: "attestation_capacite" }, "2029-03-12"), "2028-09-12");
});
await test("1. types du plan : attestation de capacité (6 mois), assurances, Kbis, qualification, étalonnage, autre (60 jours)", () => {
  assert.deepEqual(TYPES_DOCUMENT.map((t) => t.id), ["attestation_capacite", "assurance_decennale", "rc_pro", "kbis", "qualification", "certificat_etalonnage", "autre"]);
  assert.deepEqual(TYPES_DOCUMENT[0].alerte, { mois: 6 });
  assert.ok(TYPES_DOCUMENT.slice(1).every((t) => t.alerte.jours === 60));
  assert.equal(DATE_LIMITE_ATTESTATION_CAPACITE, "2029-03-12");
});
await test("1. assurance : valide, échéance proche à 60 jours (bornes), dernier jour inclus, expirée le lendemain", () => {
  const d = ASSU({ date_fin_validite: "2027-03-01" });
  assert.equal(etatDocument(d, "2026-12-30").etat, ETATS.valide, "61 jours avant");
  assert.equal(etatDocument(d, "2026-12-30").texte, "Valide jusqu'au 01/03/2027");
  assert.equal(etatDocument(d, "2026-12-31").etat, ETATS.echeance_proche, "60 jours avant");
  assert.equal(etatDocument(d, "2026-12-31").texte, "Échéance proche : expire le 01/03/2027, dans 60 jours");
  assert.equal(etatDocument(d, "2027-03-01").etat, ETATS.echeance_proche, "dernier jour : encore valable");
  assert.match(etatDocument(d, "2027-03-01").texte, /aujourd'hui \(dernier jour\)/);
  assert.equal(etatDocument(d, "2027-03-02").etat, ETATS.expire);
  assert.equal(etatDocument(d, "2027-03-02").texte, "Expiré depuis le 01/03/2027");
});
await test("1. date de fin non renseignée → « date d'échéance non renseignée », jamais « valide » ; date du jour absente → non calculable", () => {
  for (const fin of ["", null, undefined, "31/12/2027", "2027-02-30"]) {
    const e = etatDocument(ASSU({ date_fin_validite: fin }), "2026-12-17");
    assert.equal(e.etat, ETATS.date_inconnue, String(fin));
    assert.equal(e.texte, DATE_NON_RENSEIGNEE);
    assert.equal(e.enVigueur, false);
  }
  assert.equal(etatDocument(ASSU(), null).etat, ETATS.non_calculable);
  assert.equal(etatDocument(ASSU(), "").enVigueur, false);
});
await test("1. attestation de capacité : alerte 6 mois avant, plafond au 12/03/2029", () => {
  const a = ATT({ date_fin_validite: "2028-12-31" });
  assert.equal(etatDocument(a, "2028-06-29").etat, ETATS.valide, "plus de 6 mois avant");
  assert.equal(etatDocument(a, "2028-06-29").texte, "Valide jusqu'au 31/12/2028");
  assert.equal(etatDocument(a, "2028-06-30").etat, ETATS.echeance_proche, "6 mois avant jour pour jour");
  assert.equal(etatDocument(a, "2029-01-01").etat, ETATS.expire);
  const tard = ATT({ date_fin_validite: "2031-06-01" });
  assert.deepEqual(finValiditeEffective(tard), { date: "2029-03-12", plafonnee: true });
  assert.equal(etatDocument(tard, "2026-12-17").texte, "Valide jusqu'au 12/03/2029 (plafonnée au 12/03/2029)");
  assert.equal(etatDocument(tard, "2029-03-13").etat, ETATS.expire, "expirée après le 12/03/2029 quelle que soit la date saisie");
  assert.equal(finValiditeEffective(ASSU({ date_fin_validite: "2031-06-01" })).plafonnee, false, "plafond réservé à l'attestation de capacité");
});
await test("1. document remplacé : historique, hors synthèse ; document délivré dans le futur : pas encore en vigueur", () => {
  assert.equal(etatDocument(ASSU({ remplace_par: "assu-2", remplace_le: "2026-12-01" }), "2026-12-17").texte, "Remplacé le 01/12/2026 (historique)");
  assert.equal(etatDocument(ATT({ date_delivrance: "2027-01-10" }), "2026-12-17").etat, ETATS.pas_encore);
});
await test("1. attestationCapaciteEnVigueur : numéro et catégorie de l'attestation valide la plus lointaine", () => {
  const docs = [ATT({ id: "a", numero: "ATT-FICTIVE-ANCIENNE", date_fin_validite: "2027-06-30" }), ATT({ id: "b", numero: "ATT-FICTIVE-RECENTE", categorie: "A1 (FF + HC)", date_fin_validite: "2028-12-31" }), ASSU()];
  const r = attestationCapaciteEnVigueur(docs, "2026-12-17");
  assert.equal(r.valide, true);
  assert.equal(r.numero, "ATT-FICTIVE-RECENTE");
  assert.equal(r.categorie, "A1 (FF + HC)");
  assert.equal(r.fin, "2028-12-31");
  assert.equal(r.texte, "Attestation de capacité n° ATT-FICTIVE-RECENTE, catégorie A1 (FF + HC) — Valide jusqu'au 31/12/2028");
  assert.equal(attestationCapaciteEnVigueur(docs, "2028-08-01").etat, ETATS.echeance_proche, "échéance proche : toujours en vigueur");
  assert.equal(attestationCapaciteEnVigueur(docs, "2028-08-01").valide, true);
});
await test("1. aucune attestation valide : raison explicite pour chaque cas", () => {
  const cas = [
    [[], "aucune attestation de capacité enregistrée dans le coffre"],
    [[ASSU()], "aucune attestation de capacité enregistrée dans le coffre"],
    [[ATT({ date_fin_validite: "2026-11-30" })], "l'attestation n° ATT-FICTIVE-001 a expiré le 30/11/2026"],
    [[ATT({ date_fin_validite: "" })], `${DATE_NON_RENSEIGNEE} (attestation n° ATT-FICTIVE-001)`],
    [[ATT({ numero: "" })], "l'attestation en vigueur n'a pas de numéro renseigné"],
    [[ATT({ date_delivrance: "2027-01-10" })], "l'attestation n° ATT-FICTIVE-001 n'est pas encore en vigueur (délivrée le 10/01/2027)"],
    [[ATT({ remplace_par: "x", remplace_le: "2026-12-01" })], "toutes les attestations enregistrées sont marquées remplacées"],
  ];
  for (const [docs, raison] of cas) {
    const r = attestationCapaciteEnVigueur(docs, "2026-12-17");
    assert.equal(r.valide, false, raison);
    assert.equal(r.numero, "");
    assert.equal(r.raison, raison);
    assert.equal(r.texte, `${AUCUNE_ATTESTATION} : ${raison}`);
  }
  assert.equal(attestationCapaciteEnVigueur([ATT()], null).raison, "date du jour inconnue, validité non vérifiable");
  assert.equal(attestationCapaciteEnVigueur(null, "2026-12-17").valide, false);
});
await test("1. peutMettreEnService : autorisé avec une attestation valide, bloqué sinon (raison affichée)", () => {
  assert.equal(peutMettreEnService([ATT()], "2026-12-17").autorise, true);
  const b = peutMettreEnService([ATT({ date_fin_validite: "2026-11-30" })], "2026-12-17");
  assert.equal(b.autorise, false);
  assert.equal(b.raison, "Mise en service bloquée : aucune attestation de capacité valide : l'attestation n° ATT-FICTIVE-001 a expiré le 30/11/2026");
  assert.equal(peutMettreEnService([ATT({ date_fin_validite: "" })], "2026-12-17").autorise, false, "date non renseignée : bloqué");
  assert.equal(peutMettreEnService([], "2026-12-17").autorise, false);
});
await test("1. numéro pour la fiche de mise en service : coffre d'abord ; configuration seulement si le coffre n'a aucune attestation", () => {
  assert.deepEqual(numeroAttestationPourFiche([ATT()], "2026-12-17", "CONF-FICTIVE"), { numero: "ATT-FICTIVE-001", categorie: "A1 (FF + HC)", source: "coffre", raison: "" });
  assert.equal(numeroAttestationPourFiche([], "2026-12-17", "CONF-FICTIVE").source, "configuration");
  assert.equal(numeroAttestationPourFiche([], "2026-12-17", "CONF-FICTIVE").numero, "CONF-FICTIVE");
  const exp = numeroAttestationPourFiche([ATT({ date_fin_validite: "2026-11-30" })], "2026-12-17", "CONF-FICTIVE");
  assert.deepEqual([exp.numero, exp.source], ["", null], "attestation expirée dans le coffre : pas de repli, le blocage reste visible");
  assert.match(exp.raison, /a expiré le 30\/11\/2026/);
  assert.deepEqual([numeroAttestationPourFiche([], "2026-12-17", "").numero, numeroAttestationPourFiche([], "2026-12-17", "").source], ["", null]);
});
await test("1. synthèse : comptes par état, alertes triées (expiré, échéance proche, date non renseignée), remplacés ignorés", () => {
  const docs = [
    ATT({ id: "a" }),
    ASSU({ id: "b", date_fin_validite: "2027-01-31" }),
    ASSU({ id: "c", type_document: "kbis", date_fin_validite: "2026-12-01" }),
    ASSU({ id: "d", type_document: "rc_pro", date_fin_validite: "" }),
    ASSU({ id: "e", date_fin_validite: "2020-01-01", remplace_par: "b", remplace_le: "2026-01-01" }),
  ];
  const s = syntheseCoffre(docs, "2026-12-17");
  assert.deepEqual(s.compte, { valide: 1, echeance_proche: 1, expire: 1, date_inconnue: 1, pas_encore: 0, non_calculable: 0 });
  assert.deepEqual(s.alertes.map((a) => a.document.id), ["c", "b", "d"]);
  assert.equal(s.alertes[2].texte, "Attestation d'assurance RC pro : date d'échéance non renseignée");
  assert.equal(s.attestation.valide, true);
  assert.deepEqual(filtrerDocuments(docs).map((d) => d.id), ["a", "b", "d", "c"]);
  assert.deepEqual(filtrerDocuments(docs, { inclureRemplaces: true }).map((d) => d.id), ["a", "b", "e", "d", "c"]);
  assert.deepEqual(filtrerDocuments(docs, { type: "kbis" }).map((d) => d.id), ["c"]);
});
await test("1. saisie ↔ ligne : vide = null (jamais de date inventée), renouvellement, erreurs et avertissements", () => {
  const vide = versLigne(documentVide());
  assert.equal(vide.type_document, "attestation_capacite");
  assert.equal(vide.date_fin_validite, null);
  assert.equal(vide.numero, null);
  const l = versLigne({ ...documentVide("qualification"), libelle: " RGE QualiPAC (fictif) ", numero: "Q-FICTIF", date_fin_validite: "2027-05-01" });
  assert.deepEqual(versLigne(depuisLigne(l)), l, "aller-retour stable");
  assert.equal(l.libelle, "RGE QualiPAC (fictif)");
  const r = saisieRenouvellement({ ...ATT(), notes: "x" });
  assert.deepEqual([r.type_document, r.organisme, r.categorie, r.numero, r.date_fin_validite], ["attestation_capacite", "ORGANISME FICTIF", "A1 (FF + HC)", "", ""]);
  assert.deepEqual(erreursSaisie(documentVide()), [], "fin vide : pas une erreur, affichée « non renseignée »");
  assert.deepEqual(erreursSaisie(documentVide("autre")), ["précision du document (type « Autre »)"]);
  assert.deepEqual(erreursSaisie({ ...documentVide("kbis"), date_delivrance: "2027-01-02", date_fin_validite: "2027-01-01" }), ["fin de validité antérieure à la délivrance"]);
  assert.ok(erreursSaisie({ ...documentVide("kbis"), date_fin_validite: "31/12/2027" }).includes("date de fin de validité illisible"));
  const av = avertissementsSaisie({ ...documentVide(), date_fin_validite: "2030-01-01" });
  assert.ok(av.some((a) => a.startsWith("numéro non renseigné")));
  assert.ok(av.some((a) => a.includes("le coffre retient le 12/03/2029")));
  assert.ok(avertissementsSaisie(documentVide("kbis")).some((a) => a.startsWith(DATE_NON_RENSEIGNEE)));
});
await test("1. fichier : chemin {document}/{identifiant}-{nom sûr}", () => {
  assert.equal(cheminFichier("doc-1", "u-1", "Attestation capacité (2026).pdf"), "doc-1/u-1-Attestation-capacite-2026-.pdf");
  assert.equal(nomFichierSur("../../etc"), "etc");
  assert.equal(cheminFichier("", "u", "x.pdf"), null);
});

// ─── 2. Page visible seulement dans Énergie ─────────────────────────────────
await test("2. pagesEnergie.mjs : page « Coffre administratif » déclarée, visible seulement dans Énergie pour l'admin", () => {
  assert.equal(PAGE_COFFRE, "energie-coffre");
  assert.ok(estPageEnergie(PAGE_COFFRE) && estPageEnergie(PAGE_PARC));
  assert.equal(PAGES_ENERGIE.find((p) => p.id === PAGE_COFFRE)?.label, "Coffre administratif");
  assert.equal(peutOuvrirPageEnergie("admin", PAGE_COFFRE, "energie"), true);
  assert.equal(peutOuvrirPageEnergie("admin", PAGE_COFFRE, "renovation"), false, "jamais dans Rénovation");
  for (const r of ["conducteur", "commercial", "comptable", "charge_affaires", "ouvrier", "super_admin", "", null]) {
    assert.equal(peutOuvrirPageEnergie(r, PAGE_COFFRE, "energie"), false, `rôle ${r}`);
  }
  const enBase = { admin: ["dashboard"], conducteur: ["dashboard", "energie-coffre"] }; // configuration fictive
  assert.ok(rolePagesPourEspace(enBase, "energie").admin.includes(PAGE_COFFRE));
  assert.ok(!rolePagesPourEspace(enBase, "energie").conducteur.includes(PAGE_COFFRE), "conducteur : jamais le coffre (page sans liste de rôles = admin seul), même enregistré en base");
  assert.deepEqual(rolePagesPourEspace(enBase, "renovation").admin, ["dashboard"]);
});

// ─── 3. Migration : lecture du fichier ──────────────────────────────────────
const fichiers = readdirSync(join(racine, "supabase/migrations")).filter((f) => /^\d{14}_energie_coffre_entreprise\.sql$/.test(f));
const MIGRATION = fichiers.length === 1 ? lire(`supabase/migrations/${fichiers[0]}`) : "";
const ROLLBACK = lire("sql/202612_energie_coffre_entreprise_rollback.sql");
const sql = sansCommentairesSql(MIGRATION).toLowerCase().replace(/\s+/g, " ");
// Buckets couverts par la règle commune AVANT cette migration : les six d'origine
// + energie-habilitations (tâche 3.1, appliquée avant). Aucun ne doit disparaître.
const AVANT = "'chantier-documents', 'invest-documents', 'photos', 'securite-confidentiel', 'securite-preuves', 'invest-opportunites', 'energie-habilitations'";
await test("3. une seule migration <horodatage>_energie_coffre_entreprise.sql", () => {
  assert.equal(fichiers.length, 1);
});
await test("3. création seule : une table, un bucket ; seule réécriture : la policy restrictive de Storage, + energie-coffre", () => {
  const creees = [...sql.matchAll(/create table (?:if not exists )?(?:public\.)?(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(creees, ["energie_documents_entreprise"]);
  for (const interdit of [/\bdelete from\b/, /\btruncate\b/, /\brename\b/, /\bupdate public\./, /security definer/, /create (or replace )?function/, /alter policy/, /on delete cascade/, /on delete set null/, /drop table/, /drop function/]) {
    assert.doesNotMatch(sql, interdit, `interdit : ${interdit}`);
  }
  assert.deepEqual([...sql.matchAll(/\bdrop [^;]*;/g)].map((m) => m[0]), ["drop policy if exists profero_collaborateurs_seulement on storage.objects;"], "seul drop : la policy restrictive recréée");
  assert.deepEqual([...sql.matchAll(/insert into ([\w.]+)/g)].map((m) => m[1]), ["storage.buckets"]);
  assert.match(sql, /values \('energie-coffre', 'energie-coffre', false, 10485760, array\['application\/pdf', 'image\/jpeg', 'image\/png'\]\)/, "bucket PRIVÉ");
  assert.match(sql, new RegExp(`using \\(bucket_id not in \\(${AVANT}, 'energie-coffre'\\) or \\(select public\\.est_collaborateur_actif\\(\\)\\)\\) with check \\(bucket_id not in \\(${AVANT}, 'energie-coffre'\\)`), "sept buckets existants + energie-coffre");
  const alters = [...sql.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]);
  assert.deepEqual(alters, ["public.energie_documents_entreprise"]);
  const grants = [...sql.matchAll(/\b(grant|revoke) [^;]*;/g)].map((m) => m[0]);
  assert.deepEqual(grants, ["revoke all on public.energie_documents_entreprise from anon, authenticated;", "grant select, insert, update on public.energie_documents_entreprise to authenticated;"]);
  assert.match(sql, /execute function public\.set_updated_at\(\)/, "fonction de date existante");
  assert.match(sql, /remplace_par uuid references public\.energie_documents_entreprise\(id\) on delete restrict/);
});
await test("3. policies : RESTRICTIVE + bureau sur la table ; bucket : lecture et ajout bureau, ni modification ni suppression", () => {
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.energie_documents_entreprise as restrictive for all to authenticated using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.match(sql, /create policy "coffre entreprise bureau" on public\.energie_documents_entreprise for all to authenticated using \(\(select not public\.est_ouvrier\(\)\)\) with check \(\(select not public\.est_ouvrier\(\)\)\);/);
  assert.match(sql, /create policy "energie coffre bureau lecture" on storage\.objects for select to authenticated using \(bucket_id = 'energie-coffre' and \(select not public\.est_ouvrier\(\)\)\);/);
  assert.match(sql, /create policy "energie coffre bureau ajout" on storage\.objects for insert to authenticated with check \(bucket_id = 'energie-coffre' and \(select not public\.est_ouvrier\(\)\)\);/);
  assert.equal([...sql.matchAll(/create policy/g)].length, 5, "cinq policies, pas d'autre");
  assert.doesNotMatch(sql, /on storage\.objects for (update|delete|all)/);
  assert.doesNotMatch(sql, /to anon\b/);
});
await test("3. retour arrière : table, règles du bucket, policy restrictive d'avant (sept buckets), bucket s'il est vide", () => {
  const r = sansCommentairesSql(ROLLBACK).toLowerCase().replace(/\s+/g, " ");
  assert.match(r, /drop table if exists public\.energie_documents_entreprise;/);
  assert.match(r, new RegExp(`bucket_id not in \\(${AVANT}\\) or`));
  assert.doesNotMatch(r, /'energie-coffre'\) or/);
  assert.match(r, /delete from storage\.buckets where id = 'energie-coffre' and not exists/);
});

// ─── 4. Base embarquée ──────────────────────────────────────────────────────
let PGlite = null;
try {
  ({ PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"));
} catch (e) {
  console.error("ÉCHEC PGlite introuvable : npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8");
  process.exitCode = 1;
}
const PREPARATION = (buckets) => `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; create schema storage;
  grant usage on schema auth, public, storage to anon, authenticated, service_role;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on all functions in schema auth to anon, authenticated, service_role;
  -- Simplifications de test : la production lit public.utilisateurs ; ici le jeton fictif dit qui est qui.
  create function public.est_collaborateur_actif() returns boolean language sql stable as $$
    select coalesce((auth.jwt() ->> 'collaborateur')::boolean, false) $$;
  create function public.est_ouvrier() returns boolean language sql stable as $$
    select coalesce(auth.jwt() ->> 'role_metier', '') = 'ouvrier' $$;
  create function public.set_updated_at() returns trigger language plpgsql as $$
    begin new.updated_at = now(); return new; end; $$;
  grant execute on function public.est_collaborateur_actif(), public.est_ouvrier() to authenticated;
  -- Storage simulé (structure minimale de Supabase Storage).
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
  alter table storage.objects enable row level security;
  grant select, insert, update, delete on storage.objects to authenticated;
  insert into storage.buckets (id, name, public) values ('chantier-documents','chantier-documents',false), ('invest-documents','invest-documents',false),
    ('photos','photos',true), ('securite-confidentiel','securite-confidentiel',false), ('securite-preuves','securite-preuves',false),
    ('invest-opportunites','invest-opportunites',false), ('energie-habilitations','energie-habilitations',false);
  create policy profero_collaborateurs_seulement on storage.objects as restrictive for all to authenticated
    using (bucket_id not in (${buckets}) or (select public.est_collaborateur_actif()))
    with check (bucket_id not in (${buckets}) or (select public.est_collaborateur_actif()));
  create policy "photos tout" on storage.objects for all to authenticated using (bucket_id = 'photos') with check (bucket_id = 'photos');
`;
if (PGlite) {
  await test("4. garde-fou : si la policy de Storage couvre un autre bucket que les sept connus, rien n'est appliqué", async () => {
    const db = new PGlite();
    await db.exec(PREPARATION(`${AVANT}, 'bucket-ajoute-par-ailleurs'`));
    await assert.rejects(db.exec(MIGRATION), /ne couvre pas exactement les sept buckets attendus/);
    assert.equal((await db.query(`select count(*)::int n from pg_class where relname = 'energie_documents_entreprise'`)).rows[0].n, 0, "table non créée");
    assert.equal((await db.query(`select count(*)::int n from storage.buckets where id = 'energie-coffre'`)).rows[0].n, 0, "bucket non créé");
    assert.match((await db.query(`select qual from pg_policies where policyname = 'profero_collaborateurs_seulement'`)).rows[0].qual, /bucket-ajoute-par-ailleurs/, "policy intacte");
    const db2 = new PGlite();
    await db2.exec(PREPARATION(`'chantier-documents', 'photos'`));
    await assert.rejects(db2.exec(MIGRATION), /ne couvre pas exactement/);
    const db3 = new PGlite();
    await db3.exec(PREPARATION(AVANT.replace(", 'energie-habilitations'", "")));
    await assert.rejects(db3.exec(MIGRATION), /ne couvre pas exactement/, "règle sans energie-habilitations : la migration s'arrête plutôt que de le retirer");
  });

  const db = new PGlite();
  await db.exec(PREPARATION(AVANT));
  const empreinte = async () => JSON.stringify((await db.query(`
    select 'table' k, s.nspname || '.' || c.relname n, c.relrowsecurity::text || coalesce(c.relacl::text, '') d from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname in ('public','auth','storage') and c.relkind = 'r' and c.relname <> 'energie_documents_entreprise'
    union all select 'policy', tablename || '.' || policyname, permissive || cmd || coalesce(qual,'') || coalesce(with_check,'') from pg_policies
     where tablename <> 'energie_documents_entreprise' and policyname not like 'energie coffre%' and policyname <> 'profero_collaborateurs_seulement'
    union all select 'fonction', p.proname, md5(p.prosrc) || p.prosecdef::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname in ('public','auth','storage')
    union all select 'bucket', id, coalesce(public::text, '') from storage.buckets where id <> 'energie-coffre'
    order by 1, 2`)).rows);
  const qualAvant = (await db.query(`select qual, with_check from pg_policies where tablename = 'objects' and policyname = 'profero_collaborateurs_seulement'`)).rows[0];
  const avant = await empreinte();
  await db.exec(MIGRATION);

  const JETONS = {
    bureau: { sub: "00000000-0000-0000-0000-0000000000a1", collaborateur: true, role_metier: "admin" },
    conducteur: { sub: "00000000-0000-0000-0000-0000000000a2", collaborateur: true, role_metier: "conducteur" },
    ouvrier: { sub: "00000000-0000-0000-0000-0000000000b1", collaborateur: true, role_metier: "ouvrier" },
    sans_fiche: { sub: "00000000-0000-0000-0000-0000000000c1", collaborateur: false, role_metier: "admin" },
  };
  const en = (qui, q, params = []) => db.transaction(async (tx) => {
    if (qui === "postgres") return tx.query(q, params);
    await tx.exec(`set local role ${qui === "anon" ? "anon" : "authenticated"};`);
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(JETONS[qui] || {})]);
    return tx.query(q, params);
  });
  const refuse = async (qui, q, params = []) => {
    try { await en(qui, q, params); } catch (e) { return e.message; }
    throw new Error(`aurait dû être refusé pour ${qui} : ${q}`);
  };
  const COLS = Object.keys(versLigne(documentVide()));
  const inserer = (qui, saisie) => {
    const l = versLigne(saisie);
    return en(qui, `insert into public.energie_documents_entreprise (${COLS.join(", ")}) values (${COLS.map((_, i) => `$${i + 1}`).join(", ")}) returning *`, COLS.map((k) => l[k]));
  };

  await test("4. table créée, RLS, policies et droits conformes ; aucune fonction SECURITY DEFINER", async () => {
    const t = (await db.query(`select relrowsecurity, relacl::text acl from pg_class where relname = 'energie_documents_entreprise'`)).rows[0];
    assert.ok(t && t.relrowsecurity, "RLS activée");
    assert.doesNotMatch(t.acl, /(^|[{,])anon=/, "rien pour anon");
    assert.equal(t.acl.match(/authenticated=([a-zA-Z]*)\//)[1], "arw", "authenticated : lecture, ajout, modification seulement");
    const pol = (await db.query(`select policyname, permissive, cmd, qual from pg_policies where tablename = 'energie_documents_entreprise' order by 1`)).rows;
    assert.deepEqual(pol.map((p) => [p.policyname, p.permissive, p.cmd]), [["coffre entreprise bureau", "PERMISSIVE", "ALL"], ["profero_collaborateurs_seulement", "RESTRICTIVE", "ALL"]]);
    assert.equal((await db.query(`select count(*)::int n from pg_proc where prosecdef`)).rows[0].n, 0);
  });
  await test("4. Storage : bucket privé créé ; policy restrictive = ancienne définition + energie-coffre ; deux règles bureau", async () => {
    const b = (await db.query(`select public, file_size_limit::int l, allowed_mime_types::text m from storage.buckets where id = 'energie-coffre'`)).rows[0];
    assert.deepEqual(b, { public: false, l: 10485760, m: "{application/pdf,image/jpeg,image/png}" });
    const r = (await db.query(`select qual, with_check from pg_policies where tablename = 'objects' and policyname = 'profero_collaborateurs_seulement' and permissive = 'RESTRICTIVE'`)).rows[0];
    const sansCoffre = (q) => q.replace(", 'energie-coffre'::text", "");
    assert.match(r.qual, /'energie-coffre'::text/);
    assert.equal(sansCoffre(r.qual), qualAvant.qual, "rien d'autre ne change dans la policy restrictive");
    assert.equal(sansCoffre(r.with_check), qualAvant.with_check);
    const regles = (await db.query(`select policyname, cmd from pg_policies where tablename = 'objects' and policyname like 'energie coffre%' order by 1`)).rows;
    assert.deepEqual(regles, [{ policyname: "energie coffre bureau ajout", cmd: "INSERT" }, { policyname: "energie coffre bureau lecture", cmd: "SELECT" }]);
  });
  await test("4. objets existants (tables, droits, autres policies, fonctions, buckets) inchangés", async () => {
    assert.equal(await empreinte(), avant);
  });
  await test("4. bureau (admin, conducteur) : crée, relit, modifie, marque remplacé (données fictives)", async () => {
    const a = (await inserer("bureau", { ...documentVide(), numero: "ATT-FICTIVE-001", categorie: "A1 (FF + HC)", organisme: "ORGANISME FICTIF", date_delivrance: "2026-06-01", date_fin_validite: "2026-11-30" })).rows[0];
    const b = (await inserer("conducteur", { ...documentVide(), numero: "ATT-FICTIVE-002", categorie: "A1 (FF + HC)", date_delivrance: "2026-12-01", date_fin_validite: "2028-12-31" })).rows[0];
    await inserer("bureau", { ...documentVide("kbis"), numero: "KBIS-FICTIF" });
    const lues = (await en("conducteur", `select * from public.energie_documents_entreprise order by created_at`)).rows;
    assert.equal(lues.length, 3);
    assert.equal(lues[2].date_fin_validite, null, "fin non saisie : null");
    assert.equal(etatDocument({ ...lues[2], date_fin_validite: null }, "2026-12-17").etat, ETATS.date_inconnue);
    const dates = (l) => ({ ...l, date_delivrance: l.date_delivrance && (typeof l.date_delivrance === "string" ? l.date_delivrance : l.date_delivrance.toISOString().slice(0, 10)), date_fin_validite: l.date_fin_validite && (typeof l.date_fin_validite === "string" ? l.date_fin_validite : l.date_fin_validite.toISOString().slice(0, 10)) });
    assert.equal(attestationCapaciteEnVigueur(lues.map(dates), "2026-12-17").numero, "ATT-FICTIVE-002", "lignes relues : l'attestation valide est retenue");
    const m = await en("bureau", `update public.energie_documents_entreprise set remplace_par = $1, remplace_le = '2026-12-17' where id = $2 returning remplace_par`, [b.id, a.id]);
    assert.equal(m.rows[0].remplace_par, b.id);
    await en("bureau", `update public.energie_documents_entreprise set fichier_chemin = $1, fichier_nom = 'attestation.pdf' where id = $2`, [`${b.id}/u-attestation.pdf`, b.id]);
  });
  await test("4. contraintes : type, « autre » sans précision, dates incohérentes, remplacement sans date ou par soi-même", async () => {
    await refuse("bureau", `insert into public.energie_documents_entreprise (type_document) values ('passeport')`);
    await refuse("bureau", `insert into public.energie_documents_entreprise (type_document, libelle) values ('autre', '  ')`);
    await en("bureau", `insert into public.energie_documents_entreprise (type_document, libelle) values ('autre', 'Document fictif')`);
    await refuse("bureau", `insert into public.energie_documents_entreprise (type_document, date_delivrance, date_fin_validite) values ('kbis', '2027-01-02', '2027-01-01')`);
    const id = (await en("bureau", `insert into public.energie_documents_entreprise (type_document) values ('rc_pro') returning id`)).rows[0].id;
    await refuse("bureau", `update public.energie_documents_entreprise set remplace_par = id, remplace_le = '2026-12-17' where id = $1`, [id]);
    await refuse("bureau", `update public.energie_documents_entreprise set remplace_par = (select id from public.energie_documents_entreprise where type_document = 'kbis' limit 1) where id = $1`, [id]);
    await refuse("bureau", `update public.energie_documents_entreprise set remplace_par = '00000000-0000-0000-0000-000000000000', remplace_le = '2026-12-17' where id = $1`, [id]);
  });
  await test("4. aucune suppression, même pour le bureau ; un document remplaçant ne peut pas disparaître", async () => {
    await refuse("bureau", `delete from public.energie_documents_entreprise`);
    await refuse("bureau", `truncate public.energie_documents_entreprise`);
    await refuse("postgres", `delete from public.energie_documents_entreprise where numero = 'ATT-FICTIVE-002'`);
  });
  await test("4. ouvrier, compte sans fiche collaborateur, anon : aucun accès à la table", async () => {
    for (const qui of ["ouvrier", "sans_fiche"]) {
      assert.equal((await en(qui, `select id from public.energie_documents_entreprise`)).rows.length, 0, `${qui} : ne voit rien`);
      await refuse(qui, `insert into public.energie_documents_entreprise (type_document) values ('kbis')`);
      assert.equal((await en(qui, `update public.energie_documents_entreprise set numero = 'piraté' returning id`)).rows.length, 0, `${qui} : ne modifie rien`);
    }
    await refuse("anon", `select id from public.energie_documents_entreprise`);
  });
  await test("4. fichiers : bureau dépose et lit ; personne ne modifie ni n'efface ; ouvrier et sans fiche : rien", async () => {
    await en("bureau", `insert into storage.objects (bucket_id, name) values ('energie-coffre', 'doc-fictif/u-1-attestation.pdf')`);
    await en("conducteur", `insert into storage.objects (bucket_id, name) values ('energie-coffre', 'doc-fictif/u-2-kbis.pdf')`);
    assert.equal((await en("bureau", `select name from storage.objects where bucket_id = 'energie-coffre'`)).rows.length, 2);
    assert.equal((await en("bureau", `update storage.objects set name = 'ecrase.pdf' where bucket_id = 'energie-coffre' returning id`)).rows.length, 0, "aucune modification");
    assert.equal((await en("bureau", `delete from storage.objects where bucket_id = 'energie-coffre' returning id`)).rows.length, 0, "aucun effacement");
    for (const qui of ["ouvrier", "sans_fiche"]) {
      assert.equal((await en(qui, `select name from storage.objects where bucket_id = 'energie-coffre'`)).rows.length, 0, `${qui} : ne voit aucun fichier`);
      await refuse(qui, `insert into storage.objects (bucket_id, name) values ('energie-coffre', 'x/y.pdf')`);
    }
    assert.equal((await en("sans_fiche", `select count(*)::int n from storage.objects where bucket_id = 'photos'`)).rows[0].n, 0);
    await en("ouvrier", `insert into storage.objects (bucket_id, name) values ('photos', 'chantier-fictif/p.jpg')`);
  });
  await test("4. retour arrière : plus de table ni de règles, policy restrictive d'avant, bucket conservé tant qu'il contient des fichiers", async () => {
    await db.exec(ROLLBACK);
    assert.equal((await db.query(`select count(*)::int n from pg_class where relname like 'energie_documents_entreprise%'`)).rows[0].n, 0);
    const r = (await db.query(`select qual, with_check from pg_policies where tablename = 'objects' and policyname = 'profero_collaborateurs_seulement'`)).rows[0];
    assert.deepEqual(r, qualAvant);
    assert.equal((await db.query(`select count(*)::int n from pg_policies where policyname like 'energie coffre%'`)).rows[0].n, 0);
    assert.equal((await db.query(`select count(*)::int n from storage.buckets where id = 'energie-coffre'`)).rows[0].n, 1, "fichiers présents : bucket conservé");
    await db.exec(`delete from storage.objects where bucket_id = 'energie-coffre'`);
    await db.exec(ROLLBACK);
    assert.equal((await db.query(`select count(*)::int n from storage.buckets where id = 'energie-coffre'`)).rows[0].n, 0, "vide : bucket retiré");
    assert.equal(await empreinte(), avant);
  });
}

// ─── 5. Branchement ─────────────────────────────────────────────────────────
await test("5. App.jsx : page rendue seulement si canAccess, dans un seul emplacement", () => {
  const app = lire("src/App.jsx");
  assert.match(app, /const PageCoffreAdministratif = lazy\(\(\) => import\("\.\/Energie\/PageCoffreAdministratif"\)\);/);
  assert.match(app, /import \{ PAGE_COFFRE \} from "\.\/Energie\/pagesEnergie\.js";/);
  assert.match(app, /\{p===PAGE_COFFRE\s*&& \(canAccess\(role,PAGE_COFFRE\)\s*\? <PageCoffreAdministratif T=\{T\} profil=\{profil\}\/> : <AccesRefuse T=\{T\} page=\{PAGE_COFFRE\}\/>\)\}/);
  assert.equal([...app.matchAll(/<PageCoffreAdministratif\b/g)].length, 1);
  assert.match(app, /const canAccess = \(r, p\) => estPageEnergie\(p\)\s*\? peutOuvrirPageEnergie\(r, p, espace\)/, "règle des pages Énergie inchangée");
});
await test("5. Navigation.jsx : entrée « Coffre » dans les deux menus", () => {
  const nav = lire("src/Renovation/Navigation.jsx");
  assert.match(nav, /\{ id:"energie-coffre",\s+icon:FolderLock,\s+label:"Coffre",\s+longLabel:"Coffre administratif" \}/);
  assert.match(nav, /\{ id:"energie-coffre",\s+icon:FolderLock,\s+label:"Coffre administratif" \}/);
});
await test("5. access.js non touché ; page et module de données sans suppression ni écrasement", () => {
  assert.doesNotMatch(lire("src/access.js"), /energie|coffre/i, "access.js ne connaît pas la page");
  const page = lire("src/Energie/PageCoffreAdministratif.jsx");
  assert.match(page, /TITRE_PAGE_COFFRE = "Coffre administratif"/);
  assert.doesNotMatch(sansCommentairesJs(page), /supabase/, "la page passe par le module de données");
  assert.match(page, /etatDocument\(d, aujourdhui\)/);
  assert.match(page, /syntheseCoffre\(liste, aujourdhui\)/);
  assert.match(page, /Mises en service bloquées : /);
  const donnees = sansCommentairesJs(lire("src/Energie/coffreEntrepriseDonnees.js"));
  assert.match(donnees, /TABLE_COFFRE = "energie_documents_entreprise"/);
  assert.match(donnees, /BUCKET_COFFRE = "energie-coffre"/);
  assert.doesNotMatch(donnees, /\.delete\(|\.remove\(|\.upsert\(|upsert: true|getPublicUrl/, "ni suppression, ni écrasement, ni lien public");
  assert.match(donnees, /upsert: false/);
  assert.match(donnees, /if \(updatedAt\) q = q\.eq\("updated_at", updatedAt\);/, "pas d'écrasement silencieux");
});
await test("5. entrée du journal des mises à jour", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /titre: "Profero Énergie : coffre administratif du pôle"/);
  assert.match(j, /pages: \[\{ id: "energie-coffre", label: "Coffre administratif" \}\]/);
});

if (process.exitCode) console.error(`verif-energie-coffre : ÉCHEC`);
else console.log(`verif-energie-coffre : OK (${nb} contrôles — exemple issu des tests, données fictives)`);
