#!/usr/bin/env node
// Pôle Énergie, tâche 1.1 — parc d'équipements clim (table, module pur, page
// « Parc d'équipements » de l'espace Énergie). docs/projets/pole-energie.md.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-energie-parc.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
//
// Contrôles (aucun réseau, aucune base Supabase ; DONNÉES FICTIVES générées ici,
// exemple issu des tests) :
//   1. module pur parcEquipements.mjs : pas d'import ni d'horloge ; PRP ;
//      exemple du plan (1 kg de R32 = 0,675 t, aucun contrôle) ; seuils 5, 50,
//      500 t ; cas non calculables (fluide inconnu, charge non renseignée) ;
//      prochain contrôle ; garantie ; saisie ↔ ligne ; filtres ; façade .js ;
//   2. module pur pagesEnergie.mjs : page visible seulement dans Énergie, pour
//      les rôles déclarés pour la page qui entrent dans l'espace (admin et
//      conducteur, décision du 17/12/2026) ; retirée dans Rénovation ;
//   3. migration, lecture du fichier : une seule table créée, rien supprimé ni
//      modifié d'existant, aucune fonction ni SECURITY DEFINER, policies et
//      droits ; retour arrière ;
//   4. migration appliquée sur PostgreSQL embarqué (PGlite) : RLS, policy
//      RESTRICTIVE, policy bureau, droits ; bureau oui, ouvrier / sans fiche /
//      anon non ; aucune suppression ; contraintes ; existant inchangé ;
//   5. branchement : App.jsx, Navigation.jsx, access.js non touché, page et
//      module de données ; entrée du journal.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  PRP_FLUIDES, prpFluide, normaliserFluide, teqCo2, frequenceControle, prochainControle, statutGarantie, ajouterMois,
  syntheseEquipement, equipementVide, depuisLigne, versLigne, erreursSaisie, filtrerEquipements, lireNombre, NON_CALCULABLE,
} from "../src/Energie/parcEquipements.mjs";
import { PAGE_PARC, PAGES_ENERGIE, ROLES_PAGE_ENERGIE_PAR_DEFAUT, estPageEnergie, peutOuvrirPageEnergie, rolePagesPourEspace, rolesPageEnergie } from "../src/Energie/pagesEnergie.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesSql = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const sansCommentairesJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

let nb = 0;
async function test(nom, f) {
  try { await f(); nb += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}
const proche = (a, b) => Math.abs(a - b) < 1e-9;

// ─── 1. Module pur du parc ─────────────────────────────────────────────────
const MODULE = lire("src/Energie/parcEquipements.mjs");
await test("1. module pur : aucun import, aucune horloge, aucun accès Supabase ; façade .js", () => {
  const code = sansCommentairesJs(MODULE);
  assert.doesNotMatch(code, /^\s*import\s/m, "aucun import");
  assert.doesNotMatch(code, /\bnew Date\b|Date\.now|Date\.UTC|performance\.now|supabase|fetch\(|localStorage|Math\.random/, "ni horloge, ni réseau, ni hasard");
  assert.match(lire("src/Energie/parcEquipements.js"), /export \* from "\.\/parcEquipements\.mjs";/);
  assert.match(MODULE, /règlement \(UE\) n° 517\/2014/, "source des PRP citée");
});
await test("1. PRP du règlement F-Gas : R32 675, R410A 2088, R290 3, R454B, R134a, R407C ; écritures tolérées", () => {
  assert.equal(PRP_FLUIDES.R32, 675);
  assert.equal(PRP_FLUIDES.R410A, 2088);
  assert.equal(PRP_FLUIDES.R290, 3);
  assert.equal(PRP_FLUIDES.R454B, 466);
  assert.equal(PRP_FLUIDES.R134A, 1430);
  assert.equal(PRP_FLUIDES.R407C, 1774);
  assert.equal(prpFluide("r-410a"), 2088);
  assert.equal(prpFluide(" R 32 "), 675);
  assert.equal(prpFluide("R134a"), 1430);
  assert.equal(normaliserFluide("r-1234yf"), "R1234YF");
  assert.equal(prpFluide("R22"), null, "hors table : inconnu");
  assert.equal(prpFluide(""), null);
});
await test("1. exemple du plan : 1 kg de R32 = 0,675 t éq. CO₂, donc aucun contrôle", () => {
  const r = teqCo2({ fluide: "R32", chargeKg: "1" });
  assert.ok(r.calculable && proche(r.tonnes, 0.675));
  assert.equal(r.texte, "0,675 t éq. CO₂");
  const f = frequenceControle(r.tonnes);
  assert.equal(f.code, "aucun");
  assert.equal(prochainControle({ frequence: f, dateMiseEnService: "2026-12-17", aujourdhui: "2027-06-01" }).etat, "aucun");
});
await test("1. seuils du plan : < 5 t aucun ; 5 t annuel ; 50 t semestriel ; 500 t trimestriel", () => {
  assert.equal(frequenceControle(4.999).code, "aucun");
  assert.deepEqual([frequenceControle(5).code, frequenceControle(5).mois], ["annuel", 12]);
  assert.equal(frequenceControle(49.99).code, "annuel");
  assert.deepEqual([frequenceControle(50).code, frequenceControle(50).mois], ["semestriel", 6]);
  assert.equal(frequenceControle(499.9).code, "semestriel");
  assert.deepEqual([frequenceControle(500).code, frequenceControle(500).mois], ["trimestriel", 3]);
  assert.equal(frequenceControle(0).code, "aucun", "charge 0 saisie : 0 t, aucun contrôle");
  // charges fictives : 7,41 kg de R32 ≈ 5,0 t ; 2,4 kg de R410A ≈ 5,01 t ; 24 kg de R410A ≈ 50,1 t
  assert.equal(frequenceControle(teqCo2({ fluide: "R32", chargeKg: "7,41" }).tonnes).code, "annuel");
  assert.equal(frequenceControle(teqCo2({ fluide: "R32", chargeKg: "7,4" }).tonnes).code, "aucun");
  assert.equal(frequenceControle(teqCo2({ fluide: "R410A", chargeKg: "2,4" }).tonnes).code, "annuel");
  assert.equal(frequenceControle(teqCo2({ fluide: "R410A", chargeKg: "24" }).tonnes).code, "semestriel");
  assert.equal(frequenceControle(teqCo2({ fluide: "R404A", chargeKg: "130" }).tonnes).code, "trimestriel");
  assert.equal(frequenceControle(teqCo2({ fluide: "R290", chargeKg: "1000" }).tonnes).code, "aucun", "R290 : 3 t pour 1 000 kg");
});
await test("1. non calculable : fluide inconnu ou vide, charge non renseignée → jamais 0 ni « aucun contrôle »", () => {
  for (const [fluide, charge] of [["R999", "1"], ["", "1"], ["R32", ""], ["R32", null], ["R32", "abc"], [null, undefined]]) {
    const r = teqCo2({ fluide, chargeKg: charge });
    assert.equal(r.tonnes, null, `${fluide}/${charge}`);
    assert.equal(r.calculable, false);
    assert.ok(r.texte.startsWith(NON_CALCULABLE), r.texte);
    const f = frequenceControle(r.tonnes);
    assert.equal(f.code, "non_calculable");
    assert.notEqual(f.code, "aucun");
    const p = prochainControle({ frequence: f, dateMiseEnService: "2026-01-01", aujourdhui: "2027-06-01" });
    assert.equal(p.etat, "non_calculable");
    assert.equal(p.du, null, "ni dû ni à jour : inconnu");
  }
  assert.match(teqCo2({ fluide: "R999", chargeKg: "1" }).texte, /fluide « R999 » inconnu/);
  assert.match(teqCo2({ fluide: "R32", chargeKg: "", typeUnite: "interieure" }).texte, /unité extérieure/);
  assert.equal(lireNombre(""), null);
  assert.equal(lireNombre("0"), 0);
});
await test("1. prochain contrôle : mise en service ou date de référence + intervalle ; dû à la date donnée", () => {
  const annuel = frequenceControle(5);
  assert.deepEqual(prochainControle({ frequence: annuel, dateMiseEnService: "2026-03-15", aujourdhui: "2026-12-17" }),
    { etat: "a_venir", date: "2027-03-15", du: false, texte: "Prochain contrôle le 15/03/2027" });
  assert.equal(prochainControle({ frequence: annuel, dateMiseEnService: "2025-03-15", aujourdhui: "2026-12-17" }).texte, "Contrôle dû depuis le 15/03/2026");
  assert.equal(prochainControle({ frequence: annuel, dateMiseEnService: "2025-12-17", aujourdhui: "2026-12-17" }).etat, "du", "le jour même : dû");
  assert.equal(prochainControle({ frequence: annuel, dateMiseEnService: "2025-03-15", dateReference: "2026-06-01", aujourdhui: "2026-12-17" }).date, "2027-06-01", "date de référence prioritaire");
  assert.equal(prochainControle({ frequence: frequenceControle(50), dateMiseEnService: "2026-08-31", aujourdhui: "2026-12-17" }).date, "2027-02-28");
  assert.equal(prochainControle({ frequence: frequenceControle(500), dateMiseEnService: "2026-11-30", aujourdhui: "2026-12-17" }).date, "2027-02-28");
  const sansDate = prochainControle({ frequence: annuel, dateMiseEnService: "", aujourdhui: "2026-12-17" });
  assert.equal(sansDate.etat, "date_inconnue");
  assert.equal(sansDate.date, null, "aucune date inventée");
  assert.equal(prochainControle({ frequence: annuel, dateMiseEnService: "2026-03-15" }).du, null, "sans date du jour : dû inconnu");
  assert.equal(ajouterMois("2024-01-31", 1), "2024-02-29");
  assert.equal(ajouterMois("2026-13-01", 1), null);
});
await test("1. garantie à une date donnée : sous garantie, terminée, non renseignée", () => {
  assert.deepEqual(statutGarantie("2029-12-31", "2026-12-17"), { etat: "sous_garantie", texte: "Sous garantie jusqu'au 31/12/2029" });
  assert.equal(statutGarantie("2026-12-17", "2026-12-17").etat, "sous_garantie", "dernier jour inclus");
  assert.deepEqual(statutGarantie("2026-12-16", "2026-12-17"), { etat: "terminee", texte: "Garantie terminée le 16/12/2026" });
  assert.equal(statutGarantie("", "2026-12-17").etat, "inconnue");
  assert.equal(statutGarantie("2029-12-31", null).etat, "inconnue");
});
await test("1. synthèse : équipement retiré → plus de contrôle ; saisie ↔ ligne sans 0 inventé ; erreurs de saisie", () => {
  const e = { client_nom: "CLIENT FICTIF", type_unite: "exterieure", fluide: "R410A", charge_kg: 3, date_mise_en_service: "2025-01-10", fin_garantie: "2028-01-10" };
  const s = syntheseEquipement(e, "2026-12-17");
  assert.equal(s.frequence.code, "annuel");
  assert.equal(s.controle.etat, "du");
  assert.equal(s.garantie.etat, "sous_garantie");
  const r = syntheseEquipement({ ...e, retire_le: "2026-11-01", retrait_motif: "Remplacé (fictif)" }, "2026-12-17");
  assert.equal(r.controle.etat, "retire");
  assert.equal(r.retrait, "Retiré du parc le 01/11/2026 — Remplacé (fictif)");
  const vide = versLigne(equipementVide());
  assert.equal(vide.charge_kg, null);
  assert.equal(vide.puissance_kw, null);
  assert.equal(vide.date_mise_en_service, null);
  assert.equal(vide.retire_le, null);
  const ligne = versLigne({ ...equipementVide(), client_nom: " CLIENT FICTIF ", fluide: "R32", charge_kg: "1,25", puissance_kw: "3.5", date_mise_en_service: "2026-12-01" });
  assert.equal(ligne.client_nom, "CLIENT FICTIF");
  assert.equal(ligne.charge_kg, 1.25);
  assert.equal(ligne.puissance_kw, 3.5);
  assert.deepEqual(versLigne(depuisLigne(ligne)), ligne, "aller-retour stable");
  assert.equal(depuisLigne({ type_unite: "inconnu" }).type_unite, "exterieure");
  assert.deepEqual(erreursSaisie(equipementVide()), ["client"]);
  assert.ok(erreursSaisie({ ...equipementVide(), client_nom: "X", charge_kg: "-1" }).some((m) => m.startsWith("charge")));
  assert.ok(erreursSaisie({ ...equipementVide(), client_nom: "X", puissance_kw: "0" }).some((m) => m.startsWith("puissance")));
  assert.deepEqual(erreursSaisie({ ...equipementVide(), client_nom: "X", retire: true }), ["date de retrait du parc", "motif du retrait du parc"]);
  assert.equal(versLigne({ ...equipementVide(), client_nom: "X", retire: false, retire_le: "2026-01-01", retrait_motif: "m" }).retire_le, null, "case décochée : plus retiré");
});
await test("1. filtres : client ou adresse, fluide (dont inconnu), contrôle dû, retirés masqués par défaut", () => {
  const parc = [
    { id: 1, client_nom: "Client Fictif Éa", adresse: "1 rue Test", type_unite: "exterieure", fluide: "R410A", charge_kg: 3, date_mise_en_service: "2025-01-10" },
    { id: 2, client_nom: "Autre Fictif", adresse: "2 avenue Essai", type_unite: "exterieure", fluide: "R32", charge_kg: 1, date_mise_en_service: "2025-01-10" },
    { id: 3, client_nom: "Client Fictif Éa", adresse: "1 rue Test", type_unite: "interieure", fluide: "R999", charge_kg: null },
    { id: 4, client_nom: "Retiré Fictif", adresse: "", type_unite: "monobloc", fluide: "R32", charge_kg: 1, retire_le: "2026-01-01", retrait_motif: "déposé" },
  ];
  const ids = (l) => l.map((e) => e.id);
  assert.deepEqual(ids(filtrerEquipements(parc, {}, "2026-12-17")), [1, 2, 3]);
  assert.deepEqual(ids(filtrerEquipements(parc, { inclureRetires: true }, "2026-12-17")), [1, 2, 3, 4]);
  assert.deepEqual(ids(filtrerEquipements(parc, { client: "client fictif ea" }, "2026-12-17")), [1, 3], "sans accents ni majuscules");
  assert.deepEqual(ids(filtrerEquipements(parc, { client: "essai" }, "2026-12-17")), [2], "adresse");
  assert.deepEqual(ids(filtrerEquipements(parc, { fluide: "r32" }, "2026-12-17")), [2]);
  assert.deepEqual(ids(filtrerEquipements(parc, { fluide: "inconnu" }, "2026-12-17")), [3]);
  assert.deepEqual(ids(filtrerEquipements(parc, { controleDu: true }, "2026-12-17")), [1], "non calculable : pas compté comme dû ni comme à jour");
  assert.deepEqual(filtrerEquipements(null, {}, "2026-12-17"), []);
});

// ─── 2. Page visible seulement dans Énergie ─────────────────────────────────
await test("2. pagesEnergie.mjs : module pur (seul import : espacesPortail.mjs) ; façade .js", () => {
  const code = sansCommentairesJs(lire("src/Energie/pagesEnergie.mjs"));
  const imports = [...code.matchAll(/^\s*import\s[^;]*from\s+"([^"]+)"/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ["../espacesPortail.mjs"]);
  assert.doesNotMatch(code, /\bnew Date\b|Date\.now|supabase|fetch\(|localStorage/);
  assert.match(lire("src/Energie/pagesEnergie.js"), /export \* from "\.\/pagesEnergie\.mjs";/);
  assert.equal(PAGE_PARC, "energie-parc");
  assert.ok(PAGES_ENERGIE.map((p) => p.id).includes("energie-parc"), "page du parc déclarée (d'autres pages Énergie peuvent s'ajouter)");
  assert.ok(estPageEnergie("energie-parc") && !estPageEnergie("dashboard"));
});
await test("2. droits (rôles fictifs) : admin et conducteur dans Énergie oui ; Rénovation jamais ; autres rôles non", () => {
  assert.equal(peutOuvrirPageEnergie("admin", PAGE_PARC, "energie"), true);
  assert.equal(peutOuvrirPageEnergie("Admin", PAGE_PARC, "energie"), true);
  assert.equal(peutOuvrirPageEnergie("conducteur", PAGE_PARC, "energie"), true, "décision de François du 17/12/2026");
  assert.equal(peutOuvrirPageEnergie(" Conducteur ", PAGE_PARC, "energie"), true, "rôle normalisé");
  assert.equal(peutOuvrirPageEnergie("admin", PAGE_PARC, "renovation"), false, "jamais dans Rénovation");
  assert.equal(peutOuvrirPageEnergie("conducteur", PAGE_PARC, "renovation"), false, "jamais dans Rénovation");
  for (const r of ["commercial", "comptable", "charge_affaires", "ouvrier", "super_admin", "agent_edl", "", null]) {
    assert.equal(peutOuvrirPageEnergie(r, PAGE_PARC, "energie"), false, `rôle ${r}`);
  }
  assert.equal(peutOuvrirPageEnergie("admin", "dashboard", "energie"), false, "les pages de Rénovation restent régies par access.js");
});
await test("2. rôles par page : Parc = [admin, conducteur] ; page sans liste `roles` = admin seul ; liste dans l'espace", () => {
  assert.deepEqual([...rolesPageEnergie(PAGE_PARC)], ["admin", "conducteur"]);
  assert.deepEqual([...ROLES_PAGE_ENERGIE_PAR_DEFAUT], ["admin"]);
  assert.deepEqual(rolesPageEnergie("dashboard"), [], "page inconnue : personne");
  for (const page of ["energie-interventions", "energie-habilitations", "energie-coffre"]) {
    assert.deepEqual([...rolesPageEnergie(page)], ["admin"], `${page} : administrateur seul (décision de François du 17/12/2026)`);
    assert.equal(peutOuvrirPageEnergie("conducteur", page, "energie"), false, `${page} : pas pour le conducteur`);
  }
  for (const page of PAGES_ENERGIE) {
    const roles = rolesPageEnergie(page.id);
    assert.ok(roles.length > 0, page.id);
    for (const r of roles) assert.ok(["admin", "conducteur"].includes(r), `${page.id} : rôle ${r} hors de l'espace Énergie`);
    for (const r of ["commercial", "comptable", "charge_affaires", "ouvrier"]) {
      assert.equal(peutOuvrirPageEnergie(r, page.id, "energie"), false, `${page.id} / ${r}`);
    }
  }
  const src = lire("src/Energie/pagesEnergie.mjs");
  assert.match(src, /return Array\.isArray\(decl\.roles\) \? decl\.roles : ROLES_PAGE_ENERGIE_PAR_DEFAUT;/, "page déclarée sans roles → admin seul");
  assert.match(src, /&& rolesPageEnergie\(page\)\.includes\(normaliserRole\(role\)\)/, "les deux conditions sont cumulées");
});
await test("2. menu : ajouté pour admin et conducteur dans Énergie ; retiré partout dans Rénovation, même s'il était en base", () => {
  const enBase = { admin: ["dashboard", "operations"], conducteur: ["dashboard", "chantiers", "energie-parc"], commercial: ["dashboard", "energie-parc"], comptable: ["dashboard"], charge_affaires: ["operations"], ouvrier: ["ouvrier-dashboard"] }; // configuration fictive
  const gele = JSON.stringify(enBase);
  const energie = rolePagesPourEspace(enBase, "energie");
  assert.deepEqual(energie.admin, ["dashboard", "operations", ...PAGES_ENERGIE.map((p) => p.id)], "admin : toutes les pages Énergie ajoutées en fin de liste");
  assert.ok(energie.admin.includes("energie-parc"));
  assert.deepEqual(energie.conducteur, ["dashboard", "chantiers", "energie-parc"], "conducteur : ses pages de Rénovation + Parc seulement, sans doublon");
  assert.deepEqual(energie.commercial, ["dashboard"], "rôle hors espace Énergie : retirée, même enregistrée en base");
  assert.deepEqual(energie.comptable, ["dashboard"]);
  assert.deepEqual(energie.charge_affaires, ["operations"]);
  assert.deepEqual(energie.ouvrier, ["ouvrier-dashboard"]);
  const reno = rolePagesPourEspace(enBase, "renovation");
  assert.deepEqual(reno.admin, ["dashboard", "operations"]);
  assert.deepEqual(reno.conducteur, ["dashboard", "chantiers"]);
  assert.deepEqual(reno.commercial, ["dashboard"]);
  assert.equal(JSON.stringify(enBase), gele, "objet reçu non modifié");
  assert.deepEqual(rolePagesPourEspace(rolePagesPourEspace(enBase, "energie"), "energie"), energie, "idempotent");
  assert.deepEqual(rolePagesPourEspace(null, "energie"), {});
});

// ─── 3. Migration : lecture du fichier ──────────────────────────────────────
const fichiers = readdirSync(join(racine, "supabase/migrations")).filter((f) => /^\d{14}_energie_parc_equipements\.sql$/.test(f));
const MIGRATION = fichiers.length === 1 ? lire(`supabase/migrations/${fichiers[0]}`) : "";
const ROLLBACK = lire("sql/202612_energie_parc_equipements_rollback.sql");
const sql = sansCommentairesSql(MIGRATION).toLowerCase().replace(/\s+/g, " ");
await test("3. une seule migration <horodatage>_energie_parc_equipements.sql, postérieure à la fiche de mise en service", () => {
  assert.equal(fichiers.length, 1);
  const mes = readdirSync(join(racine, "supabase/migrations")).find((f) => /_energie_mise_en_service_clim\.sql$/.test(f));
  assert.ok(fichiers[0] > mes, "la table référencée existe déjà");
});
await test("3. création seule : une table, rien de supprimé ni de modifié d'existant", () => {
  const creees = [...sql.matchAll(/create table (?:if not exists )?(?:public\.)?(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(creees, ["energie_equipements"]);
  for (const interdit of [/\bdrop\b/, /\bdelete from\b/, /\btruncate\b/, /\brename\b/, /\bupdate public\./, /\binsert into\b/, /security definer/, /create (or replace )?function/, /alter policy/, /storage\./, /on delete cascade/, /on delete set null/]) {
    assert.doesNotMatch(sql, interdit, `interdit : ${interdit}`);
  }
  const alters = [...sql.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]);
  assert.ok(alters.every((t) => t === "public.energie_equipements"), "seul alter : la nouvelle table (RLS)");
  const grants = [...sql.matchAll(/\b(grant|revoke) [^;]*;/g)].map((m) => m[0]);
  assert.ok(grants.length === 2 && grants.every((g) => g.includes("public.energie_equipements")), "droits : seulement sur la nouvelle table");
  assert.match(sql, /references public\.chantiers\(id\) on delete restrict/);
  assert.match(sql, /references public\.clients\(id\) on delete restrict/);
  assert.match(sql, /references public\.chantier_mises_en_service_clim\(id\) on delete restrict/);
  assert.match(sql, /type_unite text not null check \(type_unite in \('interieure', 'exterieure', 'monobloc'\)\)/);
  assert.match(sql, /execute function public\.set_updated_at\(\)/, "fonction de date existante");
  assert.doesNotMatch(sql, /charge_kg numeric[^,]*default/, "charge : pas de valeur par défaut (non renseignée = null)");
});
await test("3. policy RESTRICTIVE profero_collaborateurs_seulement + policy bureau ; droits sans DELETE ; rien pour anon", () => {
  assert.match(sql, /alter table public\.energie_equipements enable row level security/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.energie_equipements as restrictive for all to authenticated using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.match(sql, /create policy "parc equipements bureau" on public\.energie_equipements for all to authenticated using \(\(select not public\.est_ouvrier\(\)\)\) with check \(\(select not public\.est_ouvrier\(\)\)\);/);
  assert.equal([...sql.matchAll(/create policy/g)].length, 2, "deux policies, pas d'autre");
  assert.match(sql, /revoke all on public\.energie_equipements from anon, authenticated;/);
  assert.match(sql, /grant select, insert, update on public\.energie_equipements to authenticated;/);
  assert.doesNotMatch(sql, /grant [^;]*\b(delete|truncate|all)\b[^;]*;/);
  assert.doesNotMatch(sql, /to anon\b/);
});
await test("3. retour arrière : supprime la seule table créée", () => {
  assert.deepEqual(sansCommentairesSql(ROLLBACK).trim().toLowerCase().split(";").map((s) => s.trim()).filter(Boolean),
    ["drop table if exists public.energie_equipements"]);
});

// ─── 4. Base embarquée ──────────────────────────────────────────────────────
let PGlite = null;
try {
  ({ PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"));
} catch (e) {
  console.error("ÉCHEC PGlite introuvable : npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8");
  process.exitCode = 1;
}
if (PGlite) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    grant usage on schema auth, public to anon, authenticated, service_role;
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
    create table public.chantiers (id text primary key, nom text, est_clim boolean not null default false);
    create table public.clients (id uuid primary key default gen_random_uuid(), nom text);
    create table public.chantier_mises_en_service_clim (id uuid primary key default gen_random_uuid(), chantier_id text references public.chantiers(id));
    alter table public.chantiers enable row level security;
    create policy lecture on public.chantiers for select to authenticated using (true);
    grant select on public.chantiers to authenticated;
    insert into public.chantiers values ('CH-CLIM-FICTIF', 'Chantier clim fictif', true);
    insert into public.clients (id, nom) values ('00000000-0000-0000-0000-00000000c11e', 'CLIENT FICTIF');
    insert into public.chantier_mises_en_service_clim (id, chantier_id) values ('00000000-0000-0000-0000-000000000f1c', 'CH-CLIM-FICTIF');
  `);
  const empreinte = async () => JSON.stringify((await db.query(`
    select 'table' k, c.relname n, c.relrowsecurity::text || coalesce(c.relacl::text, '') d from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname in ('public','auth') and c.relkind = 'r' and c.relname <> 'energie_equipements'
    union all select 'policy', tablename || '.' || policyname, permissive || cmd || coalesce(qual,'') || coalesce(with_check,'') from pg_policies
     where tablename <> 'energie_equipements'
    union all select 'fonction', p.proname, md5(p.prosrc) || p.prosecdef::text from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname in ('public','auth')
    order by 1, 2`)).rows);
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
  const COLS_INSERT = Object.keys(versLigne(equipementVide()));
  const inserer = (qui, saisie) => {
    const l = versLigne(saisie);
    return en(qui, `insert into public.energie_equipements (${COLS_INSERT.join(", ")}) values (${COLS_INSERT.map((_, i) => `$${i + 1}`).join(", ")}) returning *`,
      COLS_INSERT.map((k) => l[k]));
  };

  await test("4. table créée, RLS, policies et droits conformes", async () => {
    const t = (await db.query(`select relrowsecurity, relacl::text acl from pg_class where relname = 'energie_equipements'`)).rows[0];
    assert.ok(t && t.relrowsecurity, "RLS activée");
    assert.doesNotMatch(t.acl, /(^|[{,])anon=/, "rien pour anon");
    assert.equal(t.acl.match(/authenticated=([a-zA-Z]*)\//)[1], "arw", "authenticated : lecture, ajout, modification seulement");
    const pol = (await db.query(`select policyname, permissive, cmd, roles::text roles, qual, with_check from pg_policies where tablename = 'energie_equipements' order by 1`)).rows;
    assert.equal(pol.length, 2);
    const r = pol.find((p) => p.policyname === "profero_collaborateurs_seulement");
    assert.ok(r && r.permissive === "RESTRICTIVE" && r.cmd === "ALL" && r.roles === "{authenticated}"
      && /est_collaborateur_actif\(\)/.test(r.qual) && /est_collaborateur_actif\(\)/.test(r.with_check), "policy RESTRICTIVE");
    const b = pol.find((p) => p.policyname === "parc equipements bureau");
    assert.ok(b && b.permissive === "PERMISSIVE" && b.cmd === "ALL" && /not\s+(public\.)?est_ouvrier\(\)/i.test(b.qual), "policy bureau");
    const fks = (await db.query(`select confrelid::regclass::text t, confdeltype from pg_constraint where conrelid = 'public.energie_equipements'::regclass and contype = 'f' order by 1`)).rows;
    assert.deepEqual(fks, [{ t: "chantier_mises_en_service_clim", confdeltype: "r" }, { t: "chantiers", confdeltype: "r" }, { t: "clients", confdeltype: "r" }]);
    const secdef = (await db.query(`select count(*)::int n from pg_proc where prosecdef`)).rows[0].n;
    assert.equal(secdef, 0, "aucune fonction SECURITY DEFINER");
  });
  await test("4. objets existants (tables, droits, policies, fonctions) inchangés", async () => {
    assert.equal(await empreinte(), avant);
  });
  await test("4. bureau (admin, conducteur) : crée, relit, modifie, retire du parc (données fictives)", async () => {
    const ins = await inserer("bureau", { ...equipementVide(), client_id: "00000000-0000-0000-0000-00000000c11e", client_nom: "CLIENT FICTIF", adresse: "1 rue Fictive",
      chantier_id: "CH-CLIM-FICTIF", marque: "MARQUE-FICTIVE", modele: "EXT-1", numero_serie: "SN-FICTIF", puissance_kw: "3,5", fluide: "R32", charge_kg: "1", date_mise_en_service: "2026-12-01", fin_garantie: "2029-12-01" });
    const l = ins.rows[0];
    assert.equal(Number(l.charge_kg), 1);
    assert.equal(syntheseEquipement({ ...l, date_mise_en_service: "2026-12-01" }, "2026-12-17").co2.texte, "0,675 t éq. CO₂", "exemple du plan sur une ligne relue");
    await inserer("conducteur", { ...equipementVide(), client_nom: "AUTRE CLIENT FICTIF", type_unite: "monobloc" });
    const lues = (await en("conducteur", `select id, charge_kg, puissance_kw from public.energie_equipements order by created_at`)).rows;
    assert.equal(lues.length, 2);
    assert.equal(lues[1].charge_kg, null, "charge non saisie : null, pas 0");
    const maj = await en("bureau", `update public.energie_equipements set retire_le = '2026-12-17', retrait_motif = 'Remplacé (fictif)' where id = $1 returning retire_le::text r`, [l.id]);
    assert.equal(maj.rows[0].r, "2026-12-17");
  });
  await test("4. contraintes : client, type d'unité, charge négative, retrait sans motif, unité de fiche unique", async () => {
    await refuse("bureau", `insert into public.energie_equipements (type_unite) values ('exterieure')`);
    await refuse("bureau", `insert into public.energie_equipements (client_nom, type_unite) values ('  ', 'exterieure')`);
    await refuse("bureau", `insert into public.energie_equipements (client_nom, type_unite) values ('X fictif', 'cassette')`);
    await refuse("bureau", `insert into public.energie_equipements (client_nom, type_unite, charge_kg) values ('X fictif', 'exterieure', -1)`);
    await refuse("bureau", `insert into public.energie_equipements (client_nom, type_unite, puissance_kw) values ('X fictif', 'exterieure', 0)`);
    await refuse("bureau", `insert into public.energie_equipements (client_nom, type_unite, retire_le) values ('X fictif', 'exterieure', '2026-12-17')`);
    await refuse("bureau", `insert into public.energie_equipements (client_nom, type_unite, chantier_id) values ('X fictif', 'exterieure', 'INCONNU')`);
    await refuse("bureau", `insert into public.energie_equipements (client_nom, type_unite, mise_en_service_id) values ('X fictif', 'exterieure', '00000000-0000-0000-0000-000000000f1c')`);
    await en("bureau", `insert into public.energie_equipements (client_nom, type_unite, mise_en_service_id, mise_en_service_unite) values ('X fictif', 'exterieure', '00000000-0000-0000-0000-000000000f1c', 0)`);
    await refuse("bureau", `insert into public.energie_equipements (client_nom, type_unite, mise_en_service_id, mise_en_service_unite) values ('X fictif', 'exterieure', '00000000-0000-0000-0000-000000000f1c', 0)`);
    await en("bureau", `insert into public.energie_equipements (client_nom, type_unite, mise_en_service_id, mise_en_service_unite) values ('X fictif', 'interieure', '00000000-0000-0000-0000-000000000f1c', 1)`);
    await refuse("postgres", `delete from public.chantiers where id = 'CH-CLIM-FICTIF'`);
    await refuse("postgres", `delete from public.clients`);
  });
  await test("4. aucune suppression, même pour le bureau", async () => {
    await refuse("bureau", `delete from public.energie_equipements`);
    await refuse("bureau", `truncate public.energie_equipements`);
  });
  await test("4. ouvrier, compte sans fiche collaborateur, anon : aucun accès", async () => {
    for (const qui of ["ouvrier", "sans_fiche"]) {
      assert.equal((await en(qui, `select id from public.energie_equipements`)).rows.length, 0, `${qui} : ne voit rien`);
      await refuse(qui, `insert into public.energie_equipements (client_nom, type_unite) values ('X fictif', 'exterieure')`);
      assert.equal((await en(qui, `update public.energie_equipements set marque = 'piratée' returning id`)).rows.length, 0, `${qui} : ne modifie rien`);
    }
    await refuse("anon", `select id from public.energie_equipements`);
  });
  await test("4. retour arrière : plus de table, existant identique", async () => {
    await db.exec(ROLLBACK);
    assert.equal((await db.query(`select count(*)::int n from pg_class where relname like 'energie_equipements%'`)).rows[0].n, 0);
    assert.equal(await empreinte(), avant);
  });
}

// ─── 5. Branchement ─────────────────────────────────────────────────────────
await test("5. App.jsx : page rendue seulement si canAccess ; canAccess Énergie via pagesEnergie ; menu de l'espace", () => {
  const app = lire("src/App.jsx");
  assert.match(app, /import \{ estPageEnergie, peutOuvrirPageEnergie, rolePagesPourEspace, PAGE_PARC \} from "\.\/Energie\/pagesEnergie\.js";/);
  assert.match(app, /const PageParcEquipements\s*= lazy\(\(\) => import\("\.\/Energie\/PageParcEquipements"\)\);/);
  assert.match(app, /const rolePages = useMemo\(\(\) => rolePagesPourEspace\(rolePagesEnBase, espace\), \[rolePagesEnBase, espace\]\);/);
  assert.match(app, /const canAccess = \(r, p\) => estPageEnergie\(p\)\s*\? peutOuvrirPageEnergie\(r, p, espace\)\s*: estPageRenovation\(p\) && _canAccess\(rolePages, r, p\);/);
  assert.match(app, /\{p===PAGE_PARC\s*&& \(canAccess\(role,PAGE_PARC\)\s*\? <PageParcEquipements T=\{T\} profil=\{profil\} chantiers=\{chantiersExploitation\}(?: pageAutorisee=\{\(id\)=>canAccess\(role,id\)\} onOuvrirPage=\{\(cible\)=>\{ if \(canAccess\(role,cible\)\) setPage\(cible\); \}\})?\/> : <AccesRefuse/);
  assert.equal([...app.matchAll(/<PageParcEquipements\b/g)].length, 1, "un seul emplacement");
  assert.doesNotMatch(app, /setRolePages\([^)]*energie-parc/, "rien de propre à Énergie écrit dans la configuration");
});
await test("5. Navigation.jsx : entrée « Parc » dans les deux menus, filtrée par rolePages (donc absente de Rénovation)", () => {
  const nav = lire("src/Renovation/Navigation.jsx");
  assert.match(nav, /\{ id:"energie-parc",\s+icon:Snowflake,\s+label:"Parc",\s+longLabel:"Parc d'équipements"\s+\}/);
  assert.match(nav, /\{ id:"energie-parc",\s+icon:Snowflake,\s+label:"Parc d'équipements" \}/);
  assert.match(nav, /allowedNav = allNav\.filter\(n => allowed\.includes\(n\.id\) && estPageDuMenu\(n\.id\)\)/);
});
await test("5. access.js non touché ; page et module de données sans suppression", () => {
  assert.doesNotMatch(lire("src/access.js"), /energie|parc/i, "access.js ne connaît pas la page");
  const page = lire("src/Energie/PageParcEquipements.jsx");
  assert.match(page, /TITRE_PAGE_PARC = "Parc d'équipements"/);
  assert.doesNotMatch(sansCommentairesJs(page), /supabase/, "la page passe par le module de données");
  assert.match(page, /filtrerEquipements\(liste \|\| \[\], filtres, aujourdhui(, \{ datesDernierControle \})?\)/);
  assert.match(page, /Retiré du parc/);
  const donnees = sansCommentairesJs(lire("src/Energie/parcEquipementsDonnees.js"));
  assert.match(donnees, /TABLE_PARC = "energie_equipements"/);
  assert.doesNotMatch(donnees, /\.delete\(|\.upsert\(/, "ni suppression ni écrasement");
  assert.match(donnees, /if \(updatedAt\) q = q\.eq\("updated_at", updatedAt\);/, "pas d'écrasement silencieux");
});
await test("5. entrée du journal des mises à jour", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /titre: "Profero Énergie : parc d'équipements clim"/);
  assert.match(j, /pages: \[\{ id: "energie-parc", label: "Parc d'équipements" \}\]/);
});

if (process.exitCode) console.error(`verif-energie-parc : ÉCHEC`);
else console.log(`verif-energie-parc : OK (${nb} contrôles — exemple issu des tests, données fictives)`);
