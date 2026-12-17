#!/usr/bin/env node
// Pôle Énergie, tâche 4.1 — contrats d'entretien rattachés au parc.
// docs/projets/pole-energie.md.
//
//   npm install --no-save --no-package-lock @electric-sql/pglite@0.5.8   (une fois)
//   node scripts/verif-energie-contrats-entretien.mjs
// PGLITE_MODULE=<chemin> permet d'utiliser un PGlite installé ailleurs.
//
// Contrôles (aucun réseau, aucune base Supabase ; DONNÉES FICTIVES générées ici,
// exemple issu des tests ; aucun nom de chantier ni de client réel) :
//   1. module pur contratsEntretien.mjs : échéance (reconduction tacite ou
//      non, « à reconduire » un mois avant, échu, résilié), prochaine visite
//      (dernier entretien VALIDÉ, sinon début du contrat ; un entretien saisi
//      ne compte pas), « non renseigné » quand une donnée manque (jamais une
//      date ou un montant inventés), total HT des contrats en cours, saisie ↔
//      ligne, rattachements sans suppression ; sans horloge ;
//   2. migration, lecture du fichier : création seule (deux tables), droits
//      et règles d'accès du modèle « bureau » sur les seules tables nouvelles,
//      aucune fonction SECURITY DEFINER, aucun bucket ; retour arrière ;
//   3. base embarquée (PGlite) : tâches précédentes puis cette migration ;
//      bureau oui, ouvriers / comptes sans fiche / anonymes non ; aucune
//      suppression ; contraintes ; calcul sur les lignes de la base ; retour
//      arrière ;
//   4. branchement de la page et journal des mises à jour.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  echeanceContrat, prochaineVisite, totalContrats, filtrerContrats, syntheseContrat, prixAnnuelTexte, periodiciteTexte, texteFormule,
  contratVide, depuisLigne, versLigne, erreursSaisie, changementsRattachements, equipementsProposes, liaisonsActives, estTermine,
  FORMULES_CONTRAT,
} from "../src/Energie/contratsEntretien.mjs";
import { PAGE_CONTRATS, PAGES_ENERGIE, peutOuvrirPageEnergie, rolePagesPourEspace, rolesPageEnergie } from "../src/Energie/pagesEnergie.mjs";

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
const C = (o = {}) => ({ id: "ct-fictif-1", client_nom: "Client fictif", formule: "annuelle", depannage_prioritaire: false, prix_annuel_ht: 150, date_debut: "2025-01-15", duree_mois: 12, reconduction_tacite: true, periodicite_mois: 12, ...o });
const PARC = [
  { id: "eq-1", client_id: "cl-1", client_nom: "Client fictif", marque: "MARQUE FICTIVE", modele: "M1", type_unite: "exterieure" },
  { id: "eq-2", client_id: "cl-1", client_nom: "Client fictif", marque: "MARQUE FICTIVE", modele: "M2", type_unite: "interieure" },
  { id: "eq-3", client_id: null, client_nom: "Autre client fictif", type_unite: "monobloc" },
  { id: "eq-4", client_id: "cl-1", client_nom: "Client fictif", type_unite: "interieure", retire_le: "2026-06-01", retrait_motif: "déposé (fictif)" },
];
const LIAISONS = [
  { id: "l1", contrat_id: "ct-fictif-1", equipement_id: "eq-1" },
  { id: "l2", contrat_id: "ct-fictif-1", equipement_id: "eq-2" },
  { id: "l3", contrat_id: "ct-fictif-1", equipement_id: "eq-3", retire_le: "2026-02-01" },
  { id: "l4", contrat_id: "ct-fictif-1", equipement_id: "eq-4" },
];
const E = (o) => ({ type: "entretien", statut: "validee", validee_par: "BUREAU FICTIF", ...o });
const INTERVENTIONS = [
  E({ id: "i1", equipement_id: "eq-1", date_intervention: "2026-03-01" }),
  E({ id: "i2", equipement_id: "eq-1", date_intervention: "2026-11-20", statut: "saisie", validee_par: null }),
  E({ id: "i3", equipement_id: "eq-2", date_intervention: "2026-05-10", statut: "rejetee", validee_par: null }),
  E({ id: "i4", equipement_id: "eq-2", date_intervention: "2026-07-01", type: "depannage" }),
];
const CTX = { equipements: PARC, liaisons: LIAISONS, interventions: INTERVENTIONS };

await test("1. module pur : aucun accès Supabase ni horloge ; façade .js ; imports purs seulement", () => {
  const code = sansCommentairesJs(lire("src/Energie/contratsEntretien.mjs"));
  assert.doesNotMatch(code, /\bnew Date\b|Date\.now|supabase|fetch\(|localStorage|performance\.now/);
  assert.deepEqual([...code.matchAll(/from "([^"]+)"/g)].map((m) => m[1]), ["./parcEquipements.mjs", "./interventions.mjs"]);
  assert.match(lire("src/Energie/contratsEntretien.js"), /^export \* from "\.\/contratsEntretien\.mjs";\s*$/);
});
await test("1. formules du plan : visite tous les 2 ans (obligatoire), option annuelle, dépannage prioritaire", () => {
  assert.deepEqual(FORMULES_CONTRAT.map((f) => [f.id, f.periodiciteMois]), [["biennale", 24], ["annuelle", 12]]);
  assert.equal(texteFormule(C({ depannage_prioritaire: true })), "Visite annuelle (option) + dépannage prioritaire");
  assert.equal(periodiciteTexte(24), "Une visite tous les 2 ans");
  assert.equal(periodiciteTexte(null), "Périodicité des visites non renseignée");
});
await test("1. échéance avec reconduction tacite : fin de la période en cours ; « à reconduire » dans le mois qui précède", () => {
  assert.deepEqual(echeanceContrat(C(), "2026-11-01"), { etat: "en_cours", date: "2027-01-15", texte: "Échéance le 15/01/2027, reconduction tacite" });
  assert.deepEqual(echeanceContrat(C(), "2026-12-17"), { etat: "a_reconduire", date: "2027-01-15", texte: "Reconduction tacite le 15/01/2027 (dans moins d'un mois)" });
  assert.equal(echeanceContrat(C(), "2027-01-15").date, "2027-01-15", "le jour de l'échéance : encore cette échéance");
  assert.equal(echeanceContrat(C(), "2027-01-16").date, "2028-01-15", "le lendemain : période suivante");
  assert.equal(echeanceContrat(C({ date_debut: "2024-01-31", duree_mois: 1 }), "2024-02-10").date, "2024-02-29", "31/01 + 1 mois = 29/02 (année bissextile)");
  assert.equal(echeanceContrat(C({ date_debut: "2024-01-31", duree_mois: 1 }), "2024-03-05").date, "2024-03-31", "chaque échéance part de la date de début (pas de dérive)");
});
await test("1. échéance sans reconduction : échu une fois passée ; à venir ; résilié ; données manquantes « non renseignée »", () => {
  assert.deepEqual(echeanceContrat(C({ reconduction_tacite: false }), "2026-12-17"), { etat: "echu", date: "2026-01-15", texte: "Échu le 15/01/2026 (sans reconduction tacite)" });
  assert.equal(echeanceContrat(C({ reconduction_tacite: false }), "2025-12-20").etat, "a_reconduire");
  assert.equal(echeanceContrat(C({ date_debut: "2027-02-01" }), "2026-12-17").texte, "Commence le 01/02/2027, échéance le 01/02/2028");
  assert.deepEqual(echeanceContrat(C({ resilie_le: "2026-06-30", motif_resiliation: "fictif" }), "2026-12-17"), { etat: "resilie", date: "2026-06-30", texte: "Résilié le 30/06/2026" });
  assert.equal(echeanceContrat(C({ resilie_le: "2027-06-30", motif_resiliation: "fictif" }), "2026-12-17").texte, "Résiliation au 30/06/2027");
  assert.deepEqual(echeanceContrat(C({ date_debut: null }), "2026-12-17"), { etat: "non_renseignee", date: null, texte: "Échéance non renseignée (date de début non renseignée)" });
  assert.equal(echeanceContrat(C({ date_debut: "", duree_mois: null }), "2026-12-17").texte, "Échéance non renseignée (date de début non renseignée, durée non renseignée)");
  assert.equal(estTermine(C({ reconduction_tacite: false }), "2026-12-17"), true);
  assert.equal(estTermine(C({ date_debut: null }), "2026-12-17"), false, "inconnu ≠ terminé");
});
await test("1. prochaine visite : dernier entretien VALIDÉ + périodicité, sinon début du contrat ; saisi signalé, rejeté et dépannage ignorés", () => {
  const v = prochaineVisite(C(), CTX, "2026-12-17");
  assert.equal(v.parEquipement.length, 2, "eq-3 retiré du contrat, eq-4 retiré du parc : non suivis");
  assert.equal(v.retiresDuParc, 1);
  const [p1, p2] = v.parEquipement;
  assert.equal(p1.base, "dernier_entretien"); assert.equal(p1.date, "2027-03-01");
  assert.equal(p1.texte, "Prochaine visite le 01/03/2027 (dernier entretien le 01/03/2026) — entretien du 20/11/2026 en attente de validation par le bureau");
  assert.equal(p2.base, "debut_contrat"); assert.equal(p2.date, "2026-01-15"); assert.equal(p2.etat, "due");
  assert.equal(p2.texte, "Visite due depuis le 15/01/2026 (début du contrat le 15/01/2025, aucun entretien validé)");
  assert.equal(v.etat, "due"); assert.equal(v.date, "2026-01-15");
  assert.equal(v.texte, "Visite due depuis le 15/01/2026 — 1 équipement retiré du parc non suivi — un entretien est en attente de validation par le bureau");
  const valide = INTERVENTIONS.map((i) => (i.id === "i2" ? { ...i, statut: "validee", validee_par: "BUREAU FICTIF" } : i));
  assert.equal(prochaineVisite(C(), { ...CTX, interventions: valide }, "2026-12-17").parEquipement[0].date, "2027-11-20", "validé : il devient la base");
});
await test("1. prochaine visite impossible à calculer : dit pourquoi, jamais une date inventée", () => {
  assert.equal(prochaineVisite(C(), { ...CTX, liaisons: [] }, "2026-12-17").texte, "Prochaine visite non calculable (aucun équipement rattaché)");
  assert.equal(prochaineVisite(C({ periodicite_mois: null }), CTX, "2026-12-17").texte, "Prochaine visite non renseignée (périodicité non renseignée) — 1 équipement retiré du parc non suivi");
  const sansDebut = prochaineVisite(C({ date_debut: null }), CTX, "2026-12-17");
  assert.equal(sansDebut.etat, "a_venir", "eq-1 a un entretien validé");
  assert.match(sansDebut.texte, /^Prochaine visite le 01\/03\/2027 — 1 équipement sans date de départ/);
  const rien = prochaineVisite(C({ date_debut: null }), { ...CTX, interventions: [] }, "2026-12-17");
  assert.equal(rien.etat, "date_inconnue"); assert.equal(rien.date, null);
  assert.equal(prochaineVisite(C({ resilie_le: "2026-01-01", motif_resiliation: "fictif" }), CTX, "2026-12-17").texte, "Aucune visite à planifier (contrat résilié)");
});
await test("1. prix annuel HT et total : sans prix « non renseigné », compté à part (jamais 0 €) ; contrats terminés exclus", () => {
  assert.equal(prixAnnuelTexte(1234.5), "1\u202f234,50 € HT / an", "séparateur des milliers : espace fine insécable (comme nombreFr)");
  assert.equal(prixAnnuelTexte(null), "Prix annuel non renseigné");
  assert.equal(prixAnnuelTexte(0), "0 € HT / an", "0 saisi reste 0");
  const t = totalContrats([C(), C({ id: "b", prix_annuel_ht: 99.9 }), C({ id: "c", prix_annuel_ht: null }), C({ id: "d", resilie_le: "2026-01-01", motif_resiliation: "x" }), C({ id: "e", reconduction_tacite: false })], "2026-12-17");
  assert.deepEqual(t, { nbContrats: 3, totalHt: 249.9, sansPrix: 1, texte: "3 contrats en cours : 249,90 € HT / an (1 sans prix renseigné, non compté)" });
  assert.equal(totalContrats([], "2026-12-17").texte, "Aucun contrat en cours");
  assert.equal(syntheseContrat(C(), CTX, "2026-12-17").prix, prixAnnuelTexte(150), "même fonction pour la ligne et le total");
});
await test("1. filtres : terminés masqués, client, visite due, à reconduire", () => {
  const liste = [C(), C({ id: "x", client_nom: "Société Fictive", reconduction_tacite: false }), C({ id: "y", client_nom: "Durand fictif", date_debut: "2026-06-01" })];
  assert.deepEqual(filtrerContrats(liste, {}, CTX, "2026-12-17").map((c) => c.id), ["ct-fictif-1", "y"]);
  assert.deepEqual(filtrerContrats(liste, { inclureTermines: true }, CTX, "2026-12-17").map((c) => c.id), ["ct-fictif-1", "x", "y"]);
  assert.deepEqual(filtrerContrats(liste, { client: "durand" }, CTX, "2026-12-17").map((c) => c.id), ["y"]);
  assert.deepEqual(filtrerContrats(liste, { aReconduire: true }, CTX, "2026-12-17").map((c) => c.id), ["ct-fictif-1"]);
  assert.deepEqual(filtrerContrats(liste, { visiteDue: true }, CTX, "2026-12-17").map((c) => c.id), ["ct-fictif-1"], "y n'a aucun équipement : pas « due », non calculable");
});
await test("1. saisie ↔ ligne : vide → null (jamais 0 ni date inventée) ; erreurs ; résiliation datée et motivée", () => {
  const v = contratVide();
  assert.equal(v.formule, "biennale"); assert.equal(v.periodicite_mois, "24"); assert.equal(v.duree_mois, "12"); assert.equal(v.reconduction_tacite, true);
  const l = versLigne({ ...v, client_nom: " Client fictif ", prix_annuel_ht: "", date_debut: "", periodicite_mois: "", duree_mois: "" });
  assert.deepEqual([l.prix_annuel_ht, l.date_debut, l.periodicite_mois, l.duree_mois, l.client_nom], [null, null, null, null, "Client fictif"]);
  assert.equal(versLigne({ ...v, prix_annuel_ht: "1 234,5" }).prix_annuel_ht, 1234.5);
  assert.equal(versLigne({ ...v, resilie: false, resilie_le: "2026-01-01", motif_resiliation: "x" }).resilie_le, null);
  assert.deepEqual(erreursSaisie({}), ["client", "formule"]);
  assert.deepEqual(erreursSaisie({ ...v, client_nom: "X", periodicite_mois: "25", prix_annuel_ht: "-3", duree_mois: "0" }),
    ["prix annuel HT (montant en euros, 0 ou plus)", "durée (nombre entier de mois, de 1 à 120)", "périodicité des visites (de 1 à 24 mois : 2 ans au plus)"]);
  assert.deepEqual(erreursSaisie({ ...v, client_nom: "X", resilie: true }), ["date de résiliation", "motif de la résiliation"]);
  const d = depuisLigne({ id: "ct-fictif-1", ...versLigne({ ...v, client_nom: "X", prix_annuel_ht: "12.5" }) }, LIAISONS);
  assert.deepEqual(d.equipement_ids, ["eq-1", "eq-2", "eq-4"], "rattachements en cours seulement");
  assert.equal(d.prix_annuel_ht, "12,5");
});
await test("1. rattachements : ajout, retrait daté (jamais de suppression), réactivation ; équipements proposés", () => {
  assert.deepEqual(changementsRattachements("ct-fictif-1", LIAISONS, ["eq-1", "eq-3", "eq-9"]), { ajouter: ["eq-9"], retirer: ["l2", "l4"], reactiver: ["l3"] });
  assert.deepEqual(changementsRattachements("neuf", [], ["eq-1"]), { ajouter: ["eq-1"], retirer: [], reactiver: [] });
  assert.deepEqual(liaisonsActives("ct-fictif-1", LIAISONS).map((l) => l.id), ["l1", "l2", "l4"]);
  assert.deepEqual(equipementsProposes(PARC, { client_id: "cl-1" }).map((e) => e.id), ["eq-1", "eq-2"], "même client, retirés du parc exclus");
  assert.deepEqual(equipementsProposes(PARC, { client_nom: "autre CLIENT fictif" }).map((e) => e.id), ["eq-3"]);
  assert.deepEqual(equipementsProposes(PARC, {}, ["eq-4"], { tous: true }).map((e) => e.id), ["eq-1", "eq-2", "eq-3", "eq-4"], "déjà coché : toujours visible");
});

// ─── 2. Migration : lecture du fichier ──────────────────────────────────────
const dirMig = join(racine, "supabase/migrations");
const fichiers = readdirSync(dirMig);
const trouve = (re) => fichiers.filter((f) => re.test(f));
const fMes = trouve(/^\d{14}_energie_mise_en_service_clim\.sql$/);
const fSig = trouve(/^\d{14}_energie_mise_en_service_signature\.sql$/);
const fParc = trouve(/^\d{14}_energie_parc_equipements\.sql$/);
const fAli = trouve(/^\d{14}_energie_parc_alimentation\.sql$/);
const fInt = trouve(/^\d{14}_energie_interventions\.sql$/);
const fCtr = trouve(/^\d{14}_energie_contrats_entretien\.sql$/);
const charger = (f) => (f.length === 1 ? lire(`supabase/migrations/${f[0]}`) : "");
const MIGRATION = charger(fCtr);
const ROLLBACK = lire("sql/202612_energie_contrats_entretien_rollback.sql");
const sql = sansCommentairesSql(MIGRATION).toLowerCase().replace(/\s+/g, " ");
await test("2. une seule migration <horodatage>_energie_contrats_entretien.sql, horodatage unique, après les interventions", () => {
  assert.equal(fCtr.length, 1);
  assert.equal(fichiers.filter((f) => f.slice(0, 14) === fCtr[0].slice(0, 14)).length, 1, "aucune autre migration ne porte cet horodatage");
  assert.ok(fCtr[0] > fInt[0]);
});
await test("2. création seule : deux tables nouvelles ; aucune fonction, aucun SECURITY DEFINER, aucun bucket, rien d'existant modifié", () => {
  for (const interdit of [/create or replace/, /create function/, /\bdrop\b/, /security definer/, /alter policy/, /storage\./, /bucket/, /\btruncate\b/, /\bdelete from\b/, /\brename\b/,
    /disable row level security/, /set role/, /on delete cascade/, /on delete set null/, /update public\./, /insert into/]) {
    assert.doesNotMatch(sql, interdit, `interdit : ${interdit}`);
  }
  assert.deepEqual([...sql.matchAll(/create table (?:public\.)?(\w+)/g)].map((m) => m[1]), ["energie_contrats_entretien", "energie_contrats_equipements"]);
  assert.deepEqual([...sql.matchAll(/alter table ([\w.]+)/g)].map((m) => m[1]), ["public.energie_contrats_entretien", "public.energie_contrats_equipements"], "seuls alter : RLS des tables nouvelles");
  assert.deepEqual([...sql.matchAll(/create trigger (\w+)/g)].map((m) => m[1]), ["energie_contrats_entretien_updated_at", "energie_contrats_equipements_updated_at"]);
  assert.equal([...sql.matchAll(/execute function public\.set_updated_at\(\)/g)].length, 2, "fonction de date existante");
  assert.match(sql, /references public\.clients\(id\) on delete restrict/);
  assert.match(sql, /references public\.chantiers\(id\) on delete restrict/);
  assert.match(sql, /references public\.energie_equipements\(id\) on delete restrict/);
  assert.match(sql, /references public\.energie_contrats_entretien\(id\) on delete restrict/);
  assert.match(sql, /formule text not null check \(formule in \('biennale', 'annuelle'\)\)/);
  assert.match(sql, /periodicite_mois integer check \(periodicite_mois between 1 and 24\)/);
  assert.doesNotMatch(sql, /(prix_annuel_ht|date_debut|duree_mois|periodicite_mois) [a-z]+[^,]*default/, "aucune valeur par défaut inventée");
});
await test("2. droits et règles d'accès : seulement sur les tables nouvelles, modèle « bureau » (RESTRICTIVE + bureau), rien pour anon, pas de DELETE", () => {
  const grants = [...sql.matchAll(/\b(grant|revoke) [^;]*;/g)].map((m) => m[0]);
  assert.deepEqual(grants, [
    "revoke all on public.energie_contrats_entretien from anon, authenticated;",
    "grant select, insert, update on public.energie_contrats_entretien to authenticated;",
    "revoke all on public.energie_contrats_equipements from anon, authenticated;",
    "grant select, insert, update on public.energie_contrats_equipements to authenticated;",
  ]);
  for (const t of ["energie_contrats_entretien", "energie_contrats_equipements"]) {
    assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`));
    assert.match(sql, new RegExp(`create policy profero_collaborateurs_seulement on public\\.${t} as restrictive for all to authenticated using \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\) with check \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\);`));
  }
  assert.match(sql, /create policy "contrats entretien bureau" on public\.energie_contrats_entretien for all to authenticated using \(\(select not public\.est_ouvrier\(\)\)\) with check \(\(select not public\.est_ouvrier\(\)\)\);/);
  assert.match(sql, /create policy "contrats equipements bureau" on public\.energie_contrats_equipements for all to authenticated using \(\(select not public\.est_ouvrier\(\)\)\) with check \(\(select not public\.est_ouvrier\(\)\)\);/);
  assert.equal([...sql.matchAll(/create policy/g)].length, 4);
});
await test("2. retour arrière : les deux tables nouvelles seulement", () => {
  assert.deepEqual(sansCommentairesSql(ROLLBACK).trim().toLowerCase().split(";").map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean), [
    "drop table if exists public.energie_contrats_equipements",
    "drop table if exists public.energie_contrats_entretien",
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

const CLIENT_FICTIF = "00000000-0000-0000-0000-00000000c11e";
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
  insert into public.clients (id, type, prenom, nom) values ('${CLIENT_FICTIF}', 'particulier', 'Camille', 'FICTIF');
  insert into public.operations values ('OP-FICTIVE', '9 avenue Fictive, 00000 Testville', null);
  insert into public.chantiers values ('CH-CLIM-FICTIF', 'Chantier clim fictif', true, '${CLIENT_FICTIF}', 'OP-FICTIVE');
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
  for (const [nom, f] of [["fiche de mise en service", fMes], ["signature", fSig], ["parc", fParc], ["alimentation", fAli], ["interventions", fInt], ["contrats", fCtr]]) {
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
  const COLS_INS = ["client_id", "client_nom", "adresse", "chantier_id", "formule", "depannage_prioritaire", "prix_annuel_ht", "date_debut", "duree_mois", "reconduction_tacite", "periodicite_mois", "observations", "resilie_le", "motif_resiliation"];
  const insererContrat = (qui, saisie) => {
    const l = versLigne(saisie);
    return en(qui, `insert into public.energie_contrats_entretien (${COLS_INS.join(", ")}, created_by) values (${COLS_INS.map((_, i) => `$${i + 1}`).join(", ")}, 'BUREAU FICTIF') returning *`,
      COLS_INS.map((k) => l[k]));
  };

  await test("3. tables créées : RLS, deux règles chacune (RESTRICTIVE + bureau), droits arw pour authenticated, rien pour anon ; aucune fonction nouvelle", async () => {
    for (const [t, bureau] of [["energie_contrats_entretien", "contrats entretien bureau"], ["energie_contrats_equipements", "contrats equipements bureau"]]) {
      const r = (await db.query(`select relrowsecurity, relacl::text acl from pg_class where relname = $1`, [t])).rows[0];
      assert.ok(r.relrowsecurity, t);
      assert.doesNotMatch(r.acl, /(^|[{,])anon=/);
      assert.equal(r.acl.match(/authenticated=([a-zA-Z]*)\//)[1], "arw", t);
      assert.deepEqual((await db.query(`select policyname, permissive from pg_policies where tablename = $1 order by 1`, [t])).rows,
        [{ policyname: bureau, permissive: "PERMISSIVE" }, { policyname: "profero_collaborateurs_seulement", permissive: "RESTRICTIVE" }].sort((a, b) => a.policyname.localeCompare(b.policyname)));
    }
    assert.equal((await db.query(`select count(*)::int n from pg_proc where proname like '%contrat%'`)).rows[0].n, 0);
  });

  let ct = null; let eq1 = null; let eq2 = null;
  await test("3. le bureau crée un contrat et rattache deux équipements ; le conducteur (bureau) le lit", async () => {
    eq1 = (await en("bureau", `insert into public.energie_equipements (client_id, client_nom, type_unite, fluide, charge_kg, date_mise_en_service) values ($1, 'Camille FICTIF', 'exterieure', 'R32', 1, '2025-01-10') returning id`, [CLIENT_FICTIF])).rows[0].id;
    eq2 = (await en("bureau", `insert into public.energie_equipements (client_id, client_nom, type_unite) values ($1, 'Camille FICTIF', 'interieure') returning id`, [CLIENT_FICTIF])).rows[0].id;
    const r = await insererContrat("bureau", { ...contratVide(), client_id: CLIENT_FICTIF, client_nom: "Camille FICTIF", chantier_id: "CH-CLIM-FICTIF", formule: "annuelle", periodicite_mois: "12", prix_annuel_ht: "180", date_debut: "2025-01-15" });
    ct = r.rows[0];
    assert.equal(Number(ct.prix_annuel_ht), 180);
    for (const e of [eq1, eq2]) await en("bureau", `insert into public.energie_contrats_equipements (contrat_id, equipement_id) values ($1, $2)`, [ct.id, e]);
    assert.equal((await en("conducteur", `select count(*)::int n from public.energie_contrats_equipements where contrat_id = $1`, [ct.id])).rows[0].n, 2);
    assert.match(await refuse("bureau", `insert into public.energie_contrats_equipements (contrat_id, equipement_id) values ($1, $2)`, [ct.id, eq1]), /duplicate key|unique/i);
  });
  await test("3. contraintes : client obligatoire, formule connue, prix ≥ 0, périodicité 1 à 24 mois, résiliation datée ET motivée ; vide = NULL", async () => {
    assert.match(await refuse("bureau", `insert into public.energie_contrats_entretien (formule) values ('biennale')`), /client_renseigne/);
    assert.match(await refuse("bureau", `insert into public.energie_contrats_entretien (client_nom, formule) values ('X', 'mensuelle')`), /formule/);
    assert.match(await refuse("bureau", `insert into public.energie_contrats_entretien (client_nom, formule, prix_annuel_ht) values ('X', 'biennale', -1)`), /prix_annuel_ht/);
    assert.match(await refuse("bureau", `insert into public.energie_contrats_entretien (client_nom, formule, periodicite_mois) values ('X', 'biennale', 25)`), /periodicite_mois/);
    assert.match(await refuse("bureau", `update public.energie_contrats_entretien set resilie_le = '2026-06-30' where id = $1`, [ct.id]), /resiliation_motivee/);
    const vide = (await en("bureau", `insert into public.energie_contrats_entretien (client_nom, formule) values ('Client fictif', 'biennale') returning prix_annuel_ht, date_debut, duree_mois, periodicite_mois`)).rows[0];
    assert.deepEqual(vide, { prix_annuel_ht: null, date_debut: null, duree_mois: null, periodicite_mois: null }, "aucune valeur inventée");
  });
  await test("3. aucune suppression : ni contrat, ni rattachement (retrait = date) ; équipement couvert protégé", async () => {
    assert.match(await refuse("bureau", `delete from public.energie_contrats_entretien where id = $1`, [ct.id]), /permission denied/);
    assert.match(await refuse("bureau", `delete from public.energie_contrats_equipements where contrat_id = $1`, [ct.id]), /permission denied/);
    await refuse("bureau", `truncate public.energie_contrats_equipements`);
    await en("bureau", `update public.energie_contrats_equipements set retire_le = '2026-12-17' where contrat_id = $1 and equipement_id = $2`, [ct.id, eq2]);
    await en("bureau", `update public.energie_contrats_equipements set retire_le = null where contrat_id = $1 and equipement_id = $2`, [ct.id, eq2]);
    assert.match(await refuse("postgres", `delete from public.energie_equipements where id = $1`, [eq1]), /foreign key|violates/i);
    assert.match(await refuse("postgres", `delete from public.energie_contrats_entretien where id = $1`, [ct.id]), /foreign key|violates/i);
  });
  await test("3. ouvrier, compte sans fiche collaborateur, anonyme : ni lecture ni écriture", async () => {
    for (const qui of ["ouvrier", "sans_fiche"]) {
      for (const t of ["energie_contrats_entretien", "energie_contrats_equipements"]) {
        assert.equal((await en(qui, `select count(*)::int n from public.${t}`)).rows[0].n, 0, `${qui} / ${t}`);
      }
      await refuse(qui, `insert into public.energie_contrats_entretien (client_nom, formule) values ('X', 'biennale')`);
      await refuse(qui, `insert into public.energie_contrats_equipements (contrat_id, equipement_id) values ($1, $2)`, [ct.id, eq1]);
      assert.equal((await en(qui, `update public.energie_contrats_entretien set prix_annuel_ht = 1 where id = $1 returning id`, [ct.id])).rows.length, 0, `${qui} : aucune ligne modifiable`);
    }
    await refuse("anon", `select count(*) from public.energie_contrats_entretien`);
    await refuse("anon", `select count(*) from public.energie_contrats_equipements`);
  });
  await test("3. calcul sur les lignes de la base : l'entretien VALIDÉ devient la base de la prochaine visite, le saisi reste « en attente »", async () => {
    const i1 = (await en("bureau", `insert into public.energie_interventions (equipement_id, type, date_intervention) values ($1, 'entretien', '2026-02-10') returning id`, [eq1])).rows[0].id;
    await en("bureau", `update public.energie_interventions set statut = 'validee', validee_par = 'BUREAU FICTIF' where id = $1`, [i1]);
    await en("bureau", `insert into public.energie_interventions (equipement_id, type, date_intervention) values ($1, 'entretien', '2026-12-01')`, [eq2]);
    const contrat = (await en("bureau", `select id::text, client_nom, formule, depannage_prioritaire, prix_annuel_ht::float8, date_debut::text, duree_mois, reconduction_tacite, periodicite_mois, resilie_le::text from public.energie_contrats_entretien where id = $1`, [ct.id])).rows[0];
    const ctx = {
      equipements: (await en("bureau", `select id::text, client_id::text, client_nom, type_unite, retire_le::text from public.energie_equipements`)).rows,
      liaisons: (await en("bureau", `select id::text, contrat_id::text, equipement_id::text, retire_le::text from public.energie_contrats_equipements`)).rows,
      interventions: (await en("bureau", `select equipement_id::text, type, date_intervention::text, statut from public.energie_interventions`)).rows,
    };
    const v = prochaineVisite(contrat, ctx, "2026-12-17");
    const p = Object.fromEntries(v.parEquipement.map((x) => [x.equipementId, x]));
    assert.equal(p[eq1].date, "2027-02-10", "entretien validé du 10/02/2026 + 12 mois");
    assert.equal(p[eq2].date, "2026-01-15", "début du contrat + 12 mois : l'entretien saisi ne compte pas");
    assert.equal(p[eq2].enAttente.length, 1);
    assert.equal(v.etat, "due");
    assert.equal(echeanceContrat(contrat, "2026-12-17").texte, "Reconduction tacite le 15/01/2027 (dans moins d'un mois)");
    assert.equal(syntheseContrat(contrat, ctx, "2026-12-17").prix, "180 € HT / an");
  });
  await test("3. retour arrière : les deux tables retirées ; parc et interventions intacts", async () => {
    const avant = (await db.query(`select (select count(*) from public.energie_equipements)::int eq, (select count(*) from public.energie_interventions)::int i`)).rows[0];
    await db.exec(ROLLBACK);
    assert.equal((await db.query(`select to_regclass('public.energie_contrats_entretien') a, to_regclass('public.energie_contrats_equipements') b`)).rows[0].a, null);
    assert.equal((await db.query(`select to_regclass('public.energie_contrats_equipements') b`)).rows[0].b, null);
    assert.deepEqual((await db.query(`select (select count(*) from public.energie_equipements)::int eq, (select count(*) from public.energie_interventions)::int i`)).rows[0], avant);
    await db.exec(MIGRATION);
    assert.equal((await db.query(`select count(*)::int n from pg_policies where tablename like 'energie_contrats%'`)).rows[0].n, 4, "la migration se rejoue après le retour arrière");
  });
}

// ─── 4. Branchement ─────────────────────────────────────────────────────────
await test("4. page « Contrats d'entretien » déclarée dans pagesEnergie.mjs : Énergie seulement, administrateur seul, jamais Rénovation", () => {
  assert.equal(PAGE_CONTRATS, "energie-contrats");
  assert.ok(PAGES_ENERGIE.some((p) => p.id === PAGE_CONTRATS && p.label === "Contrats d'entretien"));
  assert.deepEqual([...rolesPageEnergie(PAGE_CONTRATS)], ["admin"]);
  assert.equal(peutOuvrirPageEnergie("admin", PAGE_CONTRATS, "energie"), true);
  assert.equal(peutOuvrirPageEnergie("admin", PAGE_CONTRATS, "renovation"), false);
  for (const r of ["conducteur", "commercial", "comptable", "charge_affaires", "ouvrier"]) assert.equal(peutOuvrirPageEnergie(r, PAGE_CONTRATS, "energie"), false, r);
  assert.ok(!rolePagesPourEspace({ admin: ["dashboard", PAGE_CONTRATS] }, "renovation").admin.includes(PAGE_CONTRATS));
  assert.doesNotMatch(lire("src/access.js"), /energie-contrats|contrats_entretien/i, "access.js non touché");
});
await test("4. App.jsx et menu : page rendue seulement si canAccess ; deux entrées de menu", () => {
  const app = lire("src/App.jsx");
  assert.match(app, /const PageContratsEntretien\s*= lazy\(\(\) => import\("\.\/Energie\/PageContratsEntretien"\)\);/);
  assert.match(app, /\{p===PAGE_CONTRATS\s*&& \(canAccess\(role,PAGE_CONTRATS\)\s*\? <PageContratsEntretien T=\{T\} profil=\{profil\} chantiers=\{chantiersExploitation\}\/> : <AccesRefuse T=\{T\} page=\{PAGE_CONTRATS\}\/>\)\}/);
  assert.equal([...lire("src/Renovation/Navigation.jsx").matchAll(/id:"energie-contrats"/g)].length, 2);
});
await test("4. page et données : mêmes calculs que le module, aucune suppression, lecture en échec jamais confondue avec « aucun contrat »", () => {
  const page = lire("src/Energie/PageContratsEntretien.jsx");
  assert.match(page, /TITRE_PAGE_CONTRATS = "Contrats d'entretien"/);
  assert.match(page, /syntheseContrat\(c, contexte, aujourdhui\)/);
  assert.match(page, /totalContrats\(donnees\.contrats \|\| \[\], aujourdhui\)/);
  assert.match(page, /const aujourdhui = dateDuJour\(\);/);
  assert.match(page, /la liste n'est pas vide, elle n'a pas pu être lue/);
  assert.match(page, /data-alerte="calcul-incomplet"/);
  const donnees = lire("src/Energie/contratsEntretienDonnees.js");
  assert.doesNotMatch(donnees, /\.delete\(|\.upsert\(/, "aucune suppression");
  assert.match(donnees, /changementsRattachements\(contratId, liaisons, choisis\)/);
  assert.match(donnees, /if \(updatedAt\) q = q\.eq\("updated_at", updatedAt\);/, "jamais d'écrasement silencieux");
  assert.doesNotMatch(page + donnees, /energie_interventions"\)\.(insert|update)/, "les interventions sont lues, jamais écrites ici");
});
await test("4. entrée du journal des mises à jour", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Profero Énergie : contrats d'entretien rattachés au parc",\s*pages: \[\{ id: "energie-contrats", label: "Contrats d'entretien" \}\]/);
});

if (process.exitCode) console.error(`verif-energie-contrats-entretien : ÉCHEC`);
else console.log(`verif-energie-contrats-entretien : OK (${nb} contrôles — exemple issu des tests, données fictives)`);
