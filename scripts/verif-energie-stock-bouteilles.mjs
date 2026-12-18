#!/usr/bin/env node
// Pôle Énergie, tâche 3.4 — stock de bouteilles de fluide frigorigène.
// docs/projets/pole-energie.md.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-energie-stock-bouteilles.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
//
// Contrôles (aucun réseau, aucune base Supabase ; DONNÉES FICTIVES générées ici,
// exemple issu des tests ; aucun nom de chantier, de client ni d'ouvrier réel) :
//   1. module pur stockBouteilles.mjs : kg restant = dernière pesée − tare ;
//      tare, poids d'entrée ou pesée manquants → « non calculable », jamais 0 ;
//      kg sortis par sortie (neuve : chargés ; récupération : récupérés) ;
//      kg déclarés par l'intervention lus, écart affiché ; anomalies de
//      séquence ; écart entre deux pesées au dépôt ; stock par fluide
//      « partiel » ; saisie ↔ ligne ; sans horloge ni Supabase ;
//   2. migration, lecture du fichier : création seule (deux tables), clés
//      étrangères vers les tables existantes en RESTRICT, modèle d'accès
//      « bureau » ; aucune fonction, aucun bucket ; retour arrière ;
//   3. base embarquée (PGlite) : tâches précédentes puis cette migration ;
//      bureau lit / crée / modifie, ne supprime pas ; ouvriers, comptes sans
//      fiche et anonymes refusés ; contraintes de destination ; bilan calculé
//      sur les lignes de la base ; retour arrière ;
//   4. branchement de la page et journal des mises à jour.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  bilanBouteille, syntheseStock, filtrerBilans, mouvementsPossibles, mouvementsDeBouteille, rapprochementIntervention,
  bouteilleVide, versLigneBouteille, depuisLigneBouteille, erreursBouteille, avertissementsBouteille,
  mouvementVide, versLigneMouvement, depuisLigneMouvement, erreursMouvement, avertissementsMouvement, NON_CALCULABLE_KG,
} from "../src/Energie/stockBouteilles.mjs";
import { PAGE_STOCK_FLUIDES, PAGES_ENERGIE, peutOuvrirPageEnergie, rolesPageEnergie, rolePagesPourEspace } from "../src/Energie/pagesEnergie.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesSql = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const sansCommentairesJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:"'])\/\/.*$/, "$1")).join("\n");

let nb = 0;
async function test(nom, f) {
  try { await f(); nb += 1; console.log(`  ok  ${nom}`); }
  catch (e) { console.error(`ÉCHEC ${nom}\n${e.stack || e.message}`); process.exitCode = 1; }
}

// ─── 1. Module pur (données fictives) ───────────────────────────────────────
const B = (o) => ({ fluide: "R32", fournisseur: "FOURNISSEUR FICTIF", type: "neuve", tare_kg: 5, poids_entree_kg: 15, date_entree: "2026-11-20", ...o });
const M = (bouteille_id, type, date_mouvement, poids_kg, o = {}) => ({ id: `${bouteille_id}-${type}-${date_mouvement}-${o.n || 0}`, bouteille_id, type, date_mouvement, poids_kg, created_at: `${date_mouvement}T08:0${o.n || 0}:00Z`, ...o });
const INTERVENTIONS = [{ id: "int-fictive-1", equipement_id: "eq-fictif", kg_charges: 0.3, kg_recuperes: null, statut: "validee" },
  { id: "int-fictive-2", equipement_id: "eq-fictif", kg_charges: 0.5, statut: "saisie" }];
const MVTS = [
  M("b1", "sortie", "2026-12-01", 15, { chantier_id: "CH-FICTIF" }),
  M("b1", "retour", "2026-12-02", 13.2),
  M("b1", "sortie", "2026-12-05", 13.2, { intervention_id: "int-fictive-1", equipement_id: "eq-fictif" }),
  M("b1", "retour", "2026-12-05", 12.9, { n: 1 }),
];

await test("1. module pur : aucun accès Supabase ni horloge ; façade .js", () => {
  const code = sansCommentairesJs(lire("src/Energie/stockBouteilles.mjs"));
  assert.doesNotMatch(code, /\bnew Date\b|Date\.now|supabase|fetch\(|localStorage|performance\.now/);
  assert.deepEqual([...code.matchAll(/from "([^"]+)"/g)].map((m) => m[1]), ["./parcEquipements.mjs"]);
  assert.match(lire("src/Energie/stockBouteilles.js"), /^export \* from "\.\/stockBouteilles\.mjs";\s*$/);
});
await test("1. bouteille neuve : 10 kg achetés, 1,8 kg puis 0,3 kg sortis, 7,9 kg restants (12,9 − 5) ; kg de l'intervention lus et conformes", () => {
  const bl = bilanBouteille(B({ id: "b1" }), MVTS, { interventions: INTERVENTIONS });
  assert.equal(bl.etat, "en_stock");
  assert.equal(bl.kgAchetes, 10);
  assert.equal(bl.kgRestant, 7.9);
  assert.equal(bl.kgTexte, "7,9 kg restant (pesée du 05/12/2026, au retour)");
  assert.deepEqual(bl.sorties.map((s) => [s.sens, s.kg, s.calculable]), [["charge", 1.8, true], ["charge", 0.3, true]]);
  assert.equal(bl.sorties[0].texte, "1,8 kg sortis de la bouteille");
  assert.equal(bl.sorties[0].intervention, null, "sortie sans intervention : rien à rapprocher");
  assert.equal(bl.sorties[1].intervention, "Intervention : 0,3 kg chargés déclarés — conforme à la pesée");
  assert.deepEqual(bl.anomalies, []); assert.deepEqual(bl.ecarts, []);
  assert.deepEqual(mouvementsPossibles(bl), ["sortie", "pesee", "retour_fournisseur"]);
});
await test("1. écart avec l'intervention : affiché, jamais corrigé ; intervention en attente signalée ; intervention introuvable dite", () => {
  const s = { mouvement: { intervention_id: "int-fictive-2" }, sens: "charge", calculable: true, kg: 0.8 };
  assert.equal(rapprochementIntervention(s, INTERVENTIONS), "Intervention : 0,5 kg chargés déclarés — écart de 0,3 kg avec la pesée (intervention en attente de validation)");
  assert.equal(rapprochementIntervention({ ...s, mouvement: { intervention_id: "inconnue" } }, INTERVENTIONS), "Intervention rattachée illisible ou introuvable : kg déclarés inconnus");
  assert.equal(rapprochementIntervention({ ...s, mouvement: { intervention_id: "x" } }, [{ id: "x", kg_charges: null }]), "Intervention : kg chargés non renseignés");
});
await test("1. pesée manquante → « non calculable », jamais 0 : tare, poids d'entrée, retour non pesé", () => {
  const sansTare = bilanBouteille(B({ id: "b2", tare_kg: null }), []);
  assert.equal(sansTare.kgRestant, null); assert.equal(sansTare.calculable, false);
  assert.equal(sansTare.kgTexte, `${NON_CALCULABLE_KG} — tare non renseignée`);
  assert.equal(sansTare.kgAchetes, null);
  const sansEntree = bilanBouteille(B({ id: "b2", poids_entree_kg: null }), []);
  assert.equal(sansEntree.kgTexte, `${NON_CALCULABLE_KG} — poids à l'entrée non pesé`);
  const retourNonPese = bilanBouteille(B({ id: "b3" }), [M("b3", "sortie", "2026-12-01", 15, { chantier_id: "CH-FICTIF" }), M("b3", "retour", "2026-12-03", null)]);
  assert.equal(retourNonPese.kgRestant, null);
  assert.equal(retourNonPese.kgTexte, `${NON_CALCULABLE_KG} — pesée manquante (au retour, 03/12/2026)`);
  assert.equal(retourNonPese.sorties[0].texte, "non calculable — pesée manquante au retour du 03/12/2026");
  assert.equal(retourNonPese.sorties[0].kg, null);
  // une pesée de contrôle ultérieure rend le bilan calculable de nouveau
  const repese = bilanBouteille(B({ id: "b3" }), [...retourNonPese.mouvements, M("b3", "pesee", "2026-12-04", 14)]);
  assert.equal(repese.kgRestant, 9);
  assert.equal(repese.sorties[0].kg, null, "la sortie reste non calculable (pas de pesée au retour)");
  const sousTare = bilanBouteille(B({ id: "b9" }), [M("b9", "pesee", "2026-12-04", 4.2)]);
  assert.equal(sousTare.kgTexte, `${NON_CALCULABLE_KG} — poids pesé (4,2 kg) inférieur à la tare (5 kg) : pesée à vérifier`);
  const vide = bilanBouteille(B({ id: "b10" }), [M("b10", "pesee", "2026-12-04", 5)]);
  assert.equal(vide.kgRestant, 0, "bouteille vide pesée : 0 kg calculé, pas supposé");
});
await test("1. bouteille de récupération : la hausse de poids = kg récupérés ; retour fournisseur avec les kg rendus", () => {
  const b = B({ id: "b4", type: "recuperation", tare_kg: 6, poids_entree_kg: 6 });
  const bl = bilanBouteille(b, [M("b4", "sortie", "2026-12-01", 6, { equipement_id: "eq-fictif" }), M("b4", "retour", "2026-12-01", 7.5, { n: 1 }), M("b4", "retour_fournisseur", "2026-12-10", 7.5)]);
  assert.deepEqual(bl.sorties.map((s) => [s.sens, s.kg]), [["recupere", 1.5]]);
  assert.equal(bl.sorties[0].texte, "1,5 kg récupérés dans la bouteille");
  assert.equal(bl.kgAchetes, null, "une bouteille de récupération n'est pas du fluide acheté");
  assert.equal(bl.etat, "rendue");
  assert.equal(bl.kgRestant, null);
  assert.deepEqual(bl.renduFournisseur, { date: "2026-12-10", kg: 1.5, texte: "Rendue au fournisseur le 10/12/2026 avec 1,5 kg de fluide" });
  assert.deepEqual(mouvementsPossibles(bl), []);
  const nonPese = bilanBouteille(b, [M("b4", "retour_fournisseur", "2026-12-10", null)]);
  assert.equal(nonPese.renduFournisseur.texte, "Rendue au fournisseur le 10/12/2026 — poids non pesé : kg rendus non calculables");
  assert.equal(nonPese.renduFournisseur.kg, null);
});
await test("1. bouteille sortie : kg « au départ », à repeser ; sortie en cours sans kg", () => {
  const bl = bilanBouteille(B({ id: "b5" }), [M("b5", "sortie", "2026-12-15", 14.5, { chantier_id: "CH-FICTIF" })]);
  assert.equal(bl.etat, "sortie");
  assert.equal(bl.etatTexte, "Sortie depuis le 15/12/2026");
  assert.equal(bl.kgTexte, "9,5 kg au départ (pesée du 15/12/2026) — à repeser au retour");
  assert.deepEqual(bl.sorties.map((s) => [s.calculable, s.kg, s.texte]), [[false, null, "en cours (pas encore revenue)"]]);
  assert.deepEqual(mouvementsPossibles(bl), ["retour", "pesee"]);
  assert.deepEqual(bl.ecarts, ["Écart de 0,5 kg entre la pesée du 20/11/2026 et le départ du 15/12/2026 (bouteille au dépôt entre-temps)"]);
});
await test("1. anomalies visibles : retour sans sortie, deux sorties sans retour, hausse sur une neuve, mouvement après retour fournisseur", () => {
  const a = bilanBouteille(B({ id: "b6" }), [
    M("b6", "retour", "2026-12-01", 15),
    M("b6", "sortie", "2026-12-02", 15, { chantier_id: "CH-FICTIF" }),
    M("b6", "sortie", "2026-12-03", 15, { chantier_id: "CH-FICTIF" }),
    M("b6", "retour", "2026-12-04", 15.4),
    M("b6", "retour_fournisseur", "2026-12-05", 15.4),
    M("b6", "pesee", "2026-12-06", 15.4),
  ]);
  assert.deepEqual(a.anomalies, [
    "Retour du 01/12/2026 sans sortie enregistrée avant",
    "Sortie du 03/12/2026 alors que la sortie du 02/12/2026 n'a pas de retour enregistré",
    "Sortie du 03/12/2026 : poids en hausse de 0,4 kg sur une bouteille neuve (pesée à vérifier)",
    "Pesée de contrôle du 06/12/2026 enregistré(e) après le retour au fournisseur du 05/12/2026",
  ]);
  assert.deepEqual(a.sorties.map((s) => s.kg), [null, null], "aucun kg inventé pour une sortie incohérente");
});
await test("1. ordre chronologique (date puis heure de saisie) ; stock par fluide « partiel » si une bouteille n'est pas calculable ; filtres", () => {
  assert.deepEqual(mouvementsDeBouteille([...MVTS].reverse(), "b1").map((m) => m.id), MVTS.map((m) => m.id));
  const bouteilles = [B({ id: "b1", numero: "FICT-001" }), B({ id: "b2", numero: "FICT-002", tare_kg: null }),
    B({ id: "b4", numero: "FICT-004", fluide: "r-410a", type: "recuperation", tare_kg: 6, poids_entree_kg: 6, fournisseur: "AUTRE FICTIF" }),
    B({ id: "b7", numero: "FICT-007", fluide: "R410A", tare_kg: 6, poids_entree_kg: 16 })];
  const mv = [...MVTS, M("b4", "retour_fournisseur", "2026-12-10", 6)];
  const s = syntheseStock(bouteilles, mv, { interventions: INTERVENTIONS });
  assert.deepEqual(s.parFluide.map((c) => c.texte), [
    "R32 : au moins 7,9 kg — total partiel, 1 bouteille sur 2 non calculable",
    "R410A : 10 kg (1 bouteille)",
  ], "la bouteille rendue (b4) n'est plus en stock ; la b2 sans tare n'est pas comptée 0");
  const seule = syntheseStock([B({ id: "x", tare_kg: null })], []);
  assert.equal(seule.parFluide[0].texte, `R32 : ${NON_CALCULABLE_KG} (1 bouteille sans pesée exploitable)`);
  assert.deepEqual(filtrerBilans(s.bilans).map((b) => b.bouteille.id), ["b1", "b2", "b7"]);
  assert.deepEqual(filtrerBilans(s.bilans, { inclureRendues: true, fluide: "R410A" }).map((b) => b.bouteille.id), ["b4", "b7"]);
  assert.deepEqual(filtrerBilans(s.bilans, { inclureRendues: true, recherche: "autre" }).map((b) => b.bouteille.id), ["b4"]);
});
await test("1. saisie ↔ ligne : vide → null (jamais 0), destination gardée pour une sortie seulement ; erreurs et avertissements", () => {
  const v = bouteilleVide("2026-12-17");
  assert.equal(v.date_entree, "2026-12-17");
  assert.deepEqual(erreursBouteille(v), ["fluide", "n° ou identifiant de la bouteille"]);
  const l = versLigneBouteille({ ...v, fluide: "R32", numero: " FICT-9 ", tare_kg: "5,2", poids_entree_kg: "" });
  assert.equal(l.numero, "FICT-9"); assert.equal(l.tare_kg, 5.2); assert.equal(l.poids_entree_kg, null); assert.equal(l.fournisseur, null);
  assert.equal(depuisLigneBouteille({ ...l, tare_kg: 5.2 }).tare_kg, "5,2");
  assert.deepEqual(erreursBouteille({ ...v, fluide: "R32", numero: "x", tare_kg: "0" }), ["tare (nombre de kg, plus que 0)"]);
  assert.equal(avertissementsBouteille({ ...v, poids_entree_kg: "10" })[0], "Tare non renseignée : le kg restant ne pourra pas être calculé.");
  assert.deepEqual(avertissementsBouteille({ tare_kg: "6", poids_entree_kg: "5" }), ["Poids à l'entrée inférieur à la tare : pesée à vérifier."]);
  const m = mouvementVide("sortie", "2026-12-17");
  assert.deepEqual(erreursMouvement(m), ["destination (chantier, équipement ou intervention)"]);
  assert.deepEqual(erreursMouvement({ ...mouvementVide("pesee", "2026-12-17") }), ["poids pesé (une pesée de contrôle se pèse)"]);
  assert.deepEqual(erreursMouvement({ ...mouvementVide("retour", "2026-12-17") }), [], "retour non pesé accepté, mais signalé");
  assert.equal(avertissementsMouvement(mouvementVide("retour")).length, 1);
  const lr = versLigneMouvement({ ...mouvementVide("retour", "2026-12-17"), chantier_id: "CH-FICTIF", poids_kg: "" }, "b1");
  assert.deepEqual([lr.bouteille_id, lr.chantier_id, lr.poids_kg], ["b1", null, null]);
  const ls = versLigneMouvement({ ...m, chantier_id: "CH-FICTIF", poids_kg: "12,5" });
  assert.deepEqual([ls.chantier_id, ls.poids_kg, "bouteille_id" in ls], ["CH-FICTIF", 12.5, false]);
  assert.equal(depuisLigneMouvement(ls).poids_kg, "12,5");
});

// ─── 2. Migration : lecture du fichier ──────────────────────────────────────
const dirMig = join(racine, "supabase/migrations");
const trouve = (re) => readdirSync(dirMig).filter((f) => re.test(f));
const fMes = trouve(/^\d{14}_energie_mise_en_service_clim\.sql$/);
const fSig = trouve(/^\d{14}_energie_mise_en_service_signature\.sql$/);
const fParc = trouve(/^\d{14}_energie_parc_equipements\.sql$/);
const fAli = trouve(/^\d{14}_energie_parc_alimentation\.sql$/);
const fInt = trouve(/^\d{14}_energie_interventions\.sql$/);
const fStock = trouve(/^\d{14}_energie_stock_bouteilles\.sql$/);
const charger = (f) => (f.length === 1 ? lire(`supabase/migrations/${f[0]}`) : "");
const MIGRATION = charger(fStock);
const ROLLBACK = lire("sql/202612_energie_stock_bouteilles_rollback.sql");
const sql = sansCommentairesSql(MIGRATION).toLowerCase().replace(/\s+/g, " ");
await test("2. une seule migration <horodatage>_energie_stock_bouteilles.sql, après les interventions, horodatage unique", () => {
  assert.equal(fStock.length, 1);
  assert.equal(fInt.length, 1);
  assert.ok(fStock[0] > fInt[0]);
  const h = fStock[0].slice(0, 14);
  assert.equal(readdirSync(dirMig).filter((f) => f.startsWith(h)).length, 1, `horodatage ${h} porté par un seul fichier`);
});
await test("2. création seule : deux tables, aucune fonction, aucun bucket, rien d'existant modifié", () => {
  for (const interdit of [/create or replace/, /\bdrop\b/, /security definer/, /create function/, /alter policy/, /storage\./, /bucket/, /\btruncate\b/, /\bdelete from\b/, /on delete (?!restrict)/, /\brename\b/,
    /disable row level security/, /set role/, /on delete cascade/, /on delete set null/, /update public\./, /insert into/]) {
    assert.doesNotMatch(sql, interdit, `interdit : ${interdit}`);
  }
  assert.deepEqual([...sql.matchAll(/create table (?:public\.)?(\w+)/g)].map((m) => m[1]), ["energie_bouteilles", "energie_bouteilles_mouvements"]);
  assert.deepEqual([...sql.matchAll(/create trigger (\w+)/g)].map((m) => m[1]), ["energie_bouteilles_updated_at", "energie_bouteilles_mouvements_updated_at"]);
  assert.equal([...sql.matchAll(/execute function public\.set_updated_at\(\)/g)].length, 2, "fonction de date existante");
  assert.deepEqual([...sql.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]), ["public.energie_bouteilles", "public.energie_bouteilles_mouvements"], "seuls alter : RLS des nouvelles tables");
  assert.match(sql, /references public\.energie_bouteilles\(id\) on delete restrict/);
  assert.match(sql, /references public\.chantiers\(id\) on delete restrict/);
  assert.match(sql, /references public\.energie_equipements\(id\) on delete restrict/);
  assert.match(sql, /references public\.energie_interventions\(id\) on delete restrict/);
  assert.match(sql, /type text not null check \(type in \('neuve', 'recuperation'\)\)/);
  assert.match(sql, /type text not null check \(type in \('sortie', 'retour', 'pesee', 'retour_fournisseur'\)\)/);
  assert.doesNotMatch(sql, /(tare_kg|poids_entree_kg|poids_kg) numeric[^,]*default/, "poids : pas de valeur par défaut (non pesé = null)");
  assert.doesNotMatch(sql, /kg_restant|kg_charges/, "kg restant non stocké ; kg chargés lus dans energie_interventions");
});
await test("2. droits et règles d'accès : modèle « bureau » (RESTRICTIVE + bureau) sur chaque nouvelle table, rien pour anon, pas de DELETE", () => {
  for (const [t, nom] of [["energie_bouteilles", "bouteilles bureau"], ["energie_bouteilles_mouvements", "bouteilles mouvements bureau"]]) {
    assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`));
    assert.match(sql, new RegExp(`create policy profero_collaborateurs_seulement on public\\.${t} as restrictive for all to authenticated using \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\) with check \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\);`));
    assert.match(sql, new RegExp(`create policy "${nom}" on public\\.${t} for all to authenticated using \\(\\(select not public\\.est_ouvrier\\(\\)\\)\\) with check \\(\\(select not public\\.est_ouvrier\\(\\)\\)\\);`));
  }
  assert.equal([...sql.matchAll(/create policy/g)].length, 4);
  assert.deepEqual([...sql.matchAll(/\b(grant|revoke) [^;]*;/g)].map((m) => m[0]), [
    "revoke all on public.energie_bouteilles from anon, authenticated;",
    "grant select, insert, update on public.energie_bouteilles to authenticated;",
    "revoke all on public.energie_bouteilles_mouvements from anon, authenticated;",
    "grant select, insert, update on public.energie_bouteilles_mouvements to authenticated;",
  ]);
});
await test("2. retour arrière : les deux nouvelles tables seulement", () => {
  assert.deepEqual(sansCommentairesSql(ROLLBACK).trim().toLowerCase().split(";").map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean), [
    "drop table if exists public.energie_bouteilles_mouvements",
    "drop table if exists public.energie_bouteilles",
  ]);
});

// ─── 3. Base embarquée ──────────────────────────────────────────────────────
let PGlite = null;
try {
  ({ PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"));
} catch (e) {
  console.error("ÉCHEC PGlite introuvable : npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8");
  process.exitCode = 1;
}

const SOCLE = `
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
    begin new.updated_at = clock_timestamp(); return new; end; $$;
  grant execute on function public.est_collaborateur_actif(), public.est_ouvrier() to authenticated;
  create table public.clients (id uuid primary key default gen_random_uuid(), type text, raison_sociale text, prenom text, nom text);
  create table public.operations (id text primary key, adresse text, client_id uuid);
  create table public.chantiers (id text primary key, nom text, est_clim boolean not null default false, client_id uuid, operation_id text);
  grant select on public.clients, public.operations, public.chantiers to authenticated;
  insert into public.chantiers values ('CH-CLIM-FICTIF', 'Chantier clim fictif', true, null, null);
`;
const JETONS = {
  bureau: { sub: "00000000-0000-0000-0000-0000000000a1", collaborateur: true, role_metier: "admin" },
  conducteur: { sub: "00000000-0000-0000-0000-0000000000a2", collaborateur: true, role_metier: "conducteur" },
  ouvrier: { sub: "00000000-0000-0000-0000-0000000000b1", collaborateur: true, role_metier: "ouvrier" },
  sans_fiche: { sub: "00000000-0000-0000-0000-0000000000c1", collaborateur: false, role_metier: "admin" },
};

if (PGlite) {
  const db = new PGlite();
  await db.exec(SOCLE);
  for (const [nom, f] of [["fiche de mise en service", fMes], ["signature", fSig], ["parc", fParc], ["alimentation", fAli], ["interventions", fInt], ["stock de bouteilles", fStock]]) {
    assert.equal(f.length, 1, `migration ${nom} introuvable`);
    await db.exec(charger(f));
  }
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

  await test("3. tables créées : RLS, deux règles chacune (RESTRICTIVE + bureau), droits arw pour authenticated, rien pour anon ; aucune fonction nouvelle", async () => {
    for (const t of ["energie_bouteilles", "energie_bouteilles_mouvements"]) {
      const r = (await db.query(`select relrowsecurity, relacl::text acl from pg_class where relname = $1`, [t])).rows[0];
      assert.ok(r.relrowsecurity, t);
      assert.doesNotMatch(r.acl, /(^|[{,])anon=/, t);
      assert.equal(r.acl.match(/authenticated=([a-zA-Z]*)\//)[1], "arw", t);
      const pol = (await db.query(`select permissive from pg_policies where tablename = $1 order by permissive`, [t])).rows.map((p) => p.permissive);
      assert.deepEqual(pol, ["PERMISSIVE", "RESTRICTIVE"], t);
    }
    assert.equal((await db.query(`select count(*)::int n from pg_proc where proname like '%bouteille%'`)).rows[0].n, 0);
  });

  let idB = null; let idEq = null; let idInt = null;
  await test("3. le bureau (admin, conducteur) crée une bouteille, une sortie vers un équipement et son intervention, un retour pesé ; il corrige ; il ne supprime pas", async () => {
    idEq = (await en("bureau", `insert into public.energie_equipements (client_nom, type_unite, fluide, charge_kg, chantier_id) values ('Client fictif', 'exterieure', 'R32', 1.5, 'CH-CLIM-FICTIF') returning id`)).rows[0].id;
    idInt = (await en("bureau", `insert into public.energie_interventions (equipement_id, type, date_intervention, fluide, kg_charges) values ($1, 'depannage', '2026-12-05', 'R32', 0.3) returning id`, [idEq])).rows[0].id;
    idB = (await en("conducteur", `insert into public.energie_bouteilles (fluide, numero, fournisseur, type, tare_kg, poids_entree_kg, date_entree) values ('R32', 'FICT-001', 'FOURNISSEUR FICTIF', 'neuve', 5, 15, '2026-11-20') returning id`)).rows[0].id;
    await en("bureau", `insert into public.energie_bouteilles_mouvements (bouteille_id, type, date_mouvement, poids_kg, chantier_id) values ($1, 'sortie', '2026-12-01', 15, 'CH-CLIM-FICTIF')`, [idB]);
    await en("bureau", `insert into public.energie_bouteilles_mouvements (bouteille_id, type, date_mouvement, poids_kg) values ($1, 'retour', '2026-12-02', 13.2)`, [idB]);
    await en("bureau", `insert into public.energie_bouteilles_mouvements (bouteille_id, type, date_mouvement, poids_kg, equipement_id, intervention_id) values ($1, 'sortie', '2026-12-05', 13.2, $2, $3)`, [idB, idEq, idInt]);
    await en("bureau", `insert into public.energie_bouteilles_mouvements (bouteille_id, type, date_mouvement, poids_kg) values ($1, 'retour', '2026-12-05', null)`, [idB]);
    // correction de la pesée oubliée
    await en("bureau", `update public.energie_bouteilles_mouvements set poids_kg = 12.9 where bouteille_id = $1 and type = 'retour' and poids_kg is null`, [idB]);
    await refuse("bureau", `delete from public.energie_bouteilles_mouvements where bouteille_id = $1`, [idB]);
    await refuse("bureau", `delete from public.energie_bouteilles where id = $1`, [idB]);
    await refuse("bureau", `truncate public.energie_bouteilles_mouvements`);
    assert.match(await refuse("postgres", `delete from public.energie_interventions where id = $1`, [idInt]), /ne se supprime pas|foreign key|violates/i);
  });
  await test("3. contraintes : sortie sans destination refusée, destination sur un retour refusée, poids négatif refusé, type inconnu refusé", async () => {
    assert.match(await refuse("bureau", `insert into public.energie_bouteilles_mouvements (bouteille_id, type, date_mouvement, poids_kg) values ($1, 'sortie', '2026-12-06', 12)`, [idB]), /sortie_destination/);
    assert.match(await refuse("bureau", `insert into public.energie_bouteilles_mouvements (bouteille_id, type, date_mouvement, poids_kg, chantier_id) values ($1, 'retour', '2026-12-06', 12, 'CH-CLIM-FICTIF')`, [idB]), /destination_sortie_seule/);
    await refuse("bureau", `insert into public.energie_bouteilles_mouvements (bouteille_id, type, date_mouvement, poids_kg) values ($1, 'pesee', '2026-12-06', -1)`, [idB]);
    await refuse("bureau", `insert into public.energie_bouteilles (fluide, numero, type, date_entree) values ('R32', 'X', 'pleine', '2026-12-06')`);
    await refuse("bureau", `insert into public.energie_bouteilles (fluide, numero, type, date_entree, tare_kg) values ('R32', 'X', 'neuve', '2026-12-06', 0)`);
    await refuse("bureau", `insert into public.energie_bouteilles (fluide, numero, type, date_entree) values ('R32', '  ', 'neuve', '2026-12-06')`);
  });
  await test("3. ouvrier, compte sans fiche collaborateur, anonyme : ni lecture ni écriture", async () => {
    for (const qui of ["ouvrier", "sans_fiche"]) {
      for (const t of ["energie_bouteilles", "energie_bouteilles_mouvements"]) {
        assert.equal((await en(qui, `select count(*)::int n from public.${t}`)).rows[0].n, 0, `${qui} ${t}`);
      }
      await refuse(qui, `insert into public.energie_bouteilles (fluide, numero, type, date_entree) values ('R32', 'X', 'neuve', '2026-12-06')`);
      await refuse(qui, `insert into public.energie_bouteilles_mouvements (bouteille_id, type, date_mouvement, poids_kg) values ($1, 'pesee', '2026-12-06', 12)`, [idB]);
      const maj = await en(qui, `update public.energie_bouteilles set numero = 'pirate' where id = $1 returning id`, [idB]);
      assert.equal(maj.rows.length, 0, `${qui} : aucune modification`);
    }
    await refuse("anon", `select count(*) from public.energie_bouteilles`);
    await refuse("anon", `select count(*) from public.energie_bouteilles_mouvements`);
  });
  await test("3. bilan calculé sur les lignes lues en base : 7,9 kg restants, 1,8 kg et 0,3 kg sortis, intervention conforme (exemple issu des tests, données fictives)", async () => {
    const b = (await en("bureau", `select id::text, fluide, numero, fournisseur, type, tare_kg::float8, poids_entree_kg::float8, date_entree::text from public.energie_bouteilles`)).rows;
    const m = (await en("bureau", `select id::text, bouteille_id::text, type, date_mouvement::text, poids_kg::float8, chantier_id, equipement_id::text, intervention_id::text, created_at::text from public.energie_bouteilles_mouvements`)).rows;
    const i = (await en("bureau", `select id::text, equipement_id::text, kg_charges::float8, kg_recuperes::float8, statut from public.energie_interventions`)).rows;
    const s = syntheseStock(b, m, { interventions: i });
    const bl = s.bilans[0];
    assert.equal(bl.kgRestant, 7.9);
    assert.deepEqual(bl.sorties.map((x) => x.kg), [1.8, 0.3]);
    assert.equal(bl.sorties[1].intervention, "Intervention : 0,3 kg chargés déclarés — conforme à la pesée (intervention en attente de validation)");
    assert.deepEqual(s.parFluide.map((c) => c.texte), ["R32 : 7,9 kg (1 bouteille)"]);
  });
  await test("3. retour arrière : tables retirées ; parc et interventions intacts", async () => {
    const avant = (await db.query(`select count(*)::int n from public.energie_interventions`)).rows[0].n;
    await db.exec(ROLLBACK);
    for (const t of ["energie_bouteilles", "energie_bouteilles_mouvements"]) {
      assert.equal((await db.query(`select to_regclass($1) t`, [`public.${t}`])).rows[0].t, null, t);
    }
    assert.equal((await db.query(`select count(*)::int n from public.energie_interventions`)).rows[0].n, avant);
    assert.equal((await db.query(`select count(*)::int n from public.energie_equipements`)).rows[0].n, 1);
  });
}

// ─── 4. Branchement ─────────────────────────────────────────────────────────
await test("4. page « Stock fluides » déclarée dans pagesEnergie.mjs : Énergie seulement, administrateur seul, jamais Rénovation, access.js non touché", () => {
  assert.equal(PAGE_STOCK_FLUIDES, "energie-stock-fluides");
  assert.ok(PAGES_ENERGIE.some((p) => p.id === PAGE_STOCK_FLUIDES && p.label === "Stock fluides" && p.roles === undefined));
  assert.deepEqual([...rolesPageEnergie(PAGE_STOCK_FLUIDES)], ["admin"]);
  assert.equal(peutOuvrirPageEnergie("admin", PAGE_STOCK_FLUIDES, "energie"), true);
  assert.equal(peutOuvrirPageEnergie("admin", PAGE_STOCK_FLUIDES, "renovation"), false);
  for (const r of ["conducteur", "commercial", "comptable", "charge_affaires", "ouvrier", "super_admin", "", null]) {
    assert.equal(peutOuvrirPageEnergie(r, PAGE_STOCK_FLUIDES, "energie"), false, `rôle ${r}`);
  }
  const enBase = { admin: ["dashboard"], conducteur: ["dashboard", PAGE_STOCK_FLUIDES] }; // configuration fictive
  assert.ok(rolePagesPourEspace(enBase, "energie").admin.includes(PAGE_STOCK_FLUIDES));
  assert.ok(!rolePagesPourEspace(enBase, "energie").conducteur.includes(PAGE_STOCK_FLUIDES), "conducteur : non, même enregistré en base");
  assert.ok(!rolePagesPourEspace({ admin: ["dashboard", PAGE_STOCK_FLUIDES] }, "renovation").admin.includes(PAGE_STOCK_FLUIDES));
  assert.doesNotMatch(lire("src/access.js"), /stock-fluides|bouteille/i);
});
await test("4. App.jsx et menu : page rendue seulement si canAccess ; deux entrées de menu", () => {
  const app = lire("src/App.jsx");
  assert.match(app, /const PageStockFluides\s*= lazy\(\(\) => import\("\.\/Energie\/PageStockFluides"\)\);/);
  assert.match(app, /\{p===PAGE_STOCK_FLUIDES\s*&& \(canAccess\(role,PAGE_STOCK_FLUIDES\)\s*\? <PageStockFluides T=\{T\} profil=\{profil\} chantiers=\{chantiersExploitation\}\/> : <AccesRefuse/);
  const nav = lire("src/Renovation/Navigation.jsx");
  assert.equal([...nav.matchAll(/id:"energie-stock-fluides"/g)].length, 2);
  assert.match(nav, /\bCylinder\b,/);
});
await test("4. page et données : bilans du module pur, aucun bilan sans mouvements lisibles, aucune suppression, écriture réservée au bureau", () => {
  const page = lire("src/Energie/PageStockFluides.jsx");
  assert.match(page, /TITRE_PAGE_STOCK_FLUIDES = "Stock fluides"/);
  assert.match(page, /bouteilles && mouvements \? syntheseStock\(bouteilles, mouvements, \{ interventions \}\) : null/);
  assert.match(page, /String\(profil\.role \|\| ""\)\.toLowerCase\(\) !== "ouvrier"/);
  assert.match(page, /la liste n'est pas vide, elle n'a pas pu être lue/);
  const donnees = lire("src/Energie/stockBouteillesDonnees.js");
  assert.doesNotMatch(donnees, /\.delete\(/, "aucune suppression");
  assert.match(donnees, /TABLE_BOUTEILLES = "energie_bouteilles"/);
  assert.match(donnees, /TABLE_MOUVEMENTS = "energie_bouteilles_mouvements"/);
  assert.doesNotMatch(donnees, /energie_interventions"|kg_charges/, "les kg des interventions sont lus par interventionsDonnees.js, jamais écrits ici");
});
await test("4. entrée du journal des mises à jour", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Profero Énergie : stock de bouteilles de fluide frigorigène"/);
});

if (process.exitCode) console.error(`verif-energie-stock-bouteilles : ÉCHEC`);
else console.log(`verif-energie-stock-bouteilles : OK (${nb} contrôles — exemple issu des tests, données fictives)`);
