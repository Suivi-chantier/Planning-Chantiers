#!/usr/bin/env node
// scripts/verif-invest-blocage-commerciaux.mjs — Blocage réel de la partie
// Invest pour les commerciaux + consultation d'urgence en lecture seule
// (projet docs/projets/crm-rigueur-commerciaux.md, tâche 3b).
//
// Contrôles :
//   - module pur _partage/prospectionSuivi.mjs : date de bascule (réglage,
//     défaut 2027-01-04, réglage illisible), blocage en vigueur (commercial
//     seulement, à partir de la date), état du blocage (essai / vérification /
//     impossible / bloqué / libre) avec la MÊME file que l'écran « À mettre à
//     jour » (fileMiseAJourCommercial) ;
//   - module pur consultationUrgence.mjs : motif obligatoire, recherche,
//     journal (table absente = impossibilité claire), fiche en lecture ;
//   - écrans : sans « Plus tard » ni croix en mode bloquant, « Réessayer » en
//     cas d'impossibilité, aucun menu pendant le blocage, consultation notée
//     AVANT l'ouverture de la fiche, aucune écriture depuis la consultation ;
//   - réglage admin, migration (additive, droits limités et décrits),
//     workflow, journal des mises à jour.
// Exemples issus des tests, données fictives ; aucune base, aucun réseau.
//   node scripts/verif-invest-blocage-commerciaux.mjs

import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import * as S from "../supabase/functions/_partage/prospectionSuivi.mjs";
import * as C from "../src/Invest/consultationUrgence.mjs";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const sansCommentaires = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/^\s*--.*$/gm, "");

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };

// Exemple issu des tests, données fictives.
const VEILLE = "2027-01-03";
const BASCULE = "2027-01-04";
const APRES = "2027-01-05";
const PROSPECTS = [
  { id: "t1", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: "2027-01-02" },
  { id: "t2", statut: "contact", responsable: "TOM FOURMOND", prochaine_action: "", date_prochaine_action: null },
  { id: "t3", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "Relancer", date_prochaine_action: "2027-02-01" },
  { id: "b1", statut: "contact", responsable: "Benjamin Suaudeau", prochaine_action: "Appeler", date_prochaine_action: "2027-03-01" },
  { id: "x1", statut: "perdu", responsable: "Benjamin Suaudeau", prochaine_action: "", date_prochaine_action: null },
  { id: "crm-1", _depuisCrm: true, statut: "nouveau", responsable: "Benjamin Suaudeau", prochaine_action: "", date_prochaine_action: null },
];
const base = (o) => ({ role: "commercial", nom: "Tom Fourmond", prospects: PROSPECTS, jour: BASCULE, chargement: "ok", dateBascule: BASCULE, ...o });

console.log("Module pur — date de bascule");
ok("aucun réglage : date par défaut 04/01/2027 (décision de Matthieu)", () => {
  assert.equal(S.DATE_BASCULE_DEFAUT, "2027-01-04");
  assert.deepEqual(S.dateBasculeDepuisReglage({ value: null, error: null }), { date: "2027-01-04", source: "defaut", avertissement: "" });
});
ok("réglage enregistré : sa date fait foi", () => {
  assert.equal(S.dateBasculeDepuisReglage({ value: { date_bascule: "2027-02-01" } }).date, "2027-02-01");
  assert.equal(S.dateBasculeDepuisReglage({ value: { date_bascule: "2027-02-01" } }).source, "reglage");
});
ok("réglage illisible ou en erreur : date par défaut + avertissement (jamais « pas de blocage »)", () => {
  const e = S.dateBasculeDepuisReglage({ value: null, error: { message: "réseau" } });
  assert.equal(e.date, "2027-01-04"); assert.equal(e.source, "illisible"); assert.match(e.avertissement, /réseau/);
  const i = S.dateBasculeDepuisReglage({ value: { date_bascule: "bientôt" } });
  assert.equal(i.date, "2027-01-04"); assert.equal(i.source, "illisible");
});
ok("valeur enregistrée par l'admin : { date_bascule } seulement si la date est valide", () => {
  assert.deepEqual(S.valeurReglageBlocage("2027-01-11"), { date_bascule: "2027-01-11" });
  assert.equal(S.valeurReglageBlocage(""), null);
  assert.equal(S.valeurReglageBlocage("11/01/2027"), null);
  assert.equal(S.CLE_CONFIG_BLOCAGE, "invest_blocage_commerciaux");
});
ok("blocage en vigueur : commercial seulement, à partir du jour de bascule inclus", () => {
  assert.equal(S.blocageEnVigueur({ role: "commercial", jour: VEILLE, dateBascule: BASCULE }), false);
  assert.equal(S.blocageEnVigueur({ role: "commercial", jour: BASCULE, dateBascule: BASCULE }), true);
  assert.equal(S.blocageEnVigueur({ role: "commercial", jour: APRES, dateBascule: BASCULE }), true);
  for (const role of ["admin", "direction", "conseiller", "comptable", "agent_edl", undefined]) {
    assert.equal(S.blocageEnVigueur({ role, jour: APRES, dateBascule: BASCULE }), false, role);
  }
  assert.equal(S.blocageEnVigueur({ role: "commercial", jour: APRES, dateBascule: null }), false);
});

console.log("Module pur — état du blocage");
ok("avant la date : période d'essai (3a inchangée), rien n'est bloqué", () => {
  const e = S.etatBlocageInvest(base({ jour: VEILLE }));
  assert.equal(e.etat, "essai"); assert.equal(e.bloque, false);
  assert.equal(S.etatMiseAJour({ role: "commercial", nom: "Tom Fourmond", prospects: PROSPECTS, jour: VEILLE, chargement: "ok" }).ouvrir, true, "l'écran fermable s'ouvre toujours");
});
ok("à partir de la date : bloqué, file = fileMiseAJourCommercial (même règle, même module)", () => {
  const e = S.etatBlocageInvest(base());
  assert.equal(e.etat, "bloque"); assert.equal(e.bloque, true);
  assert.deepEqual(e.file.map((p) => p.id), S.fileMiseAJourCommercial(PROSPECTS, BASCULE, "Tom Fourmond").map((p) => p.id));
  assert.deepEqual(e.file.map((p) => p.id).sort(), ["t1", "t2"]);
});
ok("dès le premier jour de retard (action prévue la veille)", () => {
  const p = [{ id: "a", statut: "contact", responsable: "Tom Fourmond", prochaine_action: "Appeler", date_prochaine_action: VEILLE }];
  assert.equal(S.etatBlocageInvest(base({ prospects: p })).etat, "bloque");
  const aJour = [{ ...p[0], date_prochaine_action: BASCULE }];
  assert.equal(S.etatBlocageInvest(base({ prospects: aJour })).etat, "libre");
});
ok("liste vide : accès normal ; prospects d'autrui, perdus et fiches du CRM n'entrent pas en compte", () => {
  const e = S.etatBlocageInvest(base({ nom: "Benjamin Suaudeau" }));
  assert.equal(e.etat, "libre"); assert.equal(e.bloque, false);
});
ok("liste en cours de chargement : fermé le temps de vérifier (jamais ouvert sans savoir)", () => {
  const e = S.etatBlocageInvest(base({ chargement: "en_cours", prospects: [] }));
  assert.equal(e.etat, "verification"); assert.equal(e.bloque, true);
});
ok("liste impossible à charger : fermé, avec la raison (jamais « tout est à jour »)", () => {
  const e = S.etatBlocageInvest(base({ chargement: "erreur", prospects: [] }));
  assert.equal(e.etat, "impossible"); assert.equal(e.bloque, true); assert.match(e.raison, /pas pu être chargée/);
});
ok("nom absent du compte : fermé, avec la raison", () => {
  const e = S.etatBlocageInvest(base({ nom: "" }));
  assert.equal(e.etat, "impossible"); assert.equal(e.bloque, true); assert.match(e.raison, /nom/);
});
ok("autres rôles : jamais bloqués, même avec des prospects en retard", () => {
  for (const role of ["admin", "direction", "conseiller"]) {
    const e = S.etatBlocageInvest(base({ role }));
    assert.equal(e.etat, "non_concerne"); assert.equal(e.bloque, false);
  }
});

console.log("Module pur — consultation d'urgence");
ok("motif court obligatoire (5 à 200 caractères)", () => {
  assert.equal(C.validerMotifConsultation("").ok, false);
  assert.equal(C.validerMotifConsultation("   ab  ").ok, false);
  assert.equal(C.validerMotifConsultation("x".repeat(201)).ok, false);
  const v = C.validerMotifConsultation("  Client   au téléphone ");
  assert.equal(v.ok, true); assert.equal(v.motif, "Client au téléphone");
});
ok("recherche : prospects non supprimés et clients, par nom (sans accents), téléphone ou e-mail", () => {
  const prospects = [
    { id: "p1", prenom: "Élodie", nom: "Martin", telephone: "06 11 22 33 44", email: "e.martin@exemple.fr" },
    { id: "p2", prenom: "Paul", nom: "Martin", is_deleted: true },
  ];
  const clients = [{ id: "c1", prenom: "Jean", nom: "Dupont", telephone: "0711223344", email: "jd@exemple.fr" }];
  assert.deepEqual(C.rechercherFiches({ prospects, clients, texte: "m" }), [], "moins de 2 caractères : rien");
  assert.deepEqual(C.rechercherFiches({ prospects, clients, texte: "elodie" }).map((f) => `${f.type}:${f.id}`), ["prospect:p1"]);
  assert.deepEqual(C.rechercherFiches({ prospects, clients, texte: "martin" }).map((f) => f.id), ["p1"], "prospect supprimé exclu");
  assert.deepEqual(C.rechercherFiches({ prospects, clients, texte: "1122 33" }).map((f) => f.id).sort(), ["c1", "p1"]);
  assert.deepEqual(C.rechercherFiches({ prospects, clients, texte: "jd@" }).map((f) => `${f.type}:${f.id}`), ["client:c1"]);
});
ok("journal : ligne inscrite (type, fiche, nom, motif, auteur affiché) — l'e-mail est fixé par la base", () => {
  const l = C.ligneJournalConsultation({ fiche: { type: "client", id: "c1", nom: "Jean Dupont" }, motif: " Client  au téléphone ", auteurNom: "Tom Fourmond" });
  assert.deepEqual(l, { fiche_type: "client", fiche_id: "c1", fiche_nom: "Jean Dupont", motif: "Client au téléphone", auteur_nom: "Tom Fourmond" });
  assert.ok(!("auteur_email" in l));
  assert.equal(C.TABLE_CONSULTATIONS, "invest_consultations_urgence");
});
ok("journal : table absente (migration pas encore appliquée) = impossibilité claire, fiche non ouverte", () => {
  for (const err of [{ code: "42P01", message: "relation does not exist" }, { code: "PGRST205", message: "Could not find the table in the schema cache" }]) {
    const r = C.resultatJournalConsultation(err);
    assert.equal(r.ok, false); assert.equal(r.indisponible, true); assert.match(r.message, /pas encore installée/);
  }
  const refus = C.resultatJournalConsultation({ code: "42501", message: "new row violates row-level security policy" });
  assert.equal(refus.ok, false); assert.match(refus.message, /pas autorisé/);
  const autre = C.resultatJournalConsultation({ code: "08006", message: "réseau" });
  assert.equal(autre.ok, false); assert.match(autre.message, /pas n'est|n'est pas ouverte/);
  assert.equal(C.resultatJournalConsultation(null).ok, true);
});
ok("fiche en lecture : champs renseignés seulement, rien d'inventé", () => {
  const f = C.ficheEnLecture("prospect", { prenom: "Élodie", nom: "Martin", telephone: "0611", email: "", date_prochaine_action: "2027-01-02", donnees: { x: 1 } });
  assert.equal(f.titre, "Élodie Martin"); assert.equal(f.type, "Prospect");
  assert.deepEqual(f.champs, [{ label: "Téléphone", valeur: "0611" }, { label: "Prévue le", valeur: "02/01/2027" }]);
  assert.equal(C.ficheEnLecture("client", { nom: "Dupont" }).type, "Client (CRM)");
  assert.deepEqual(C.ficheEnLecture("client", null).champs, []);
});
ok("modules purs : aucun accès Supabase, aucune horloge ; façades .js", () => {
  const cu = sansCommentaires(lire("src/Invest/consultationUrgence.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(|fetch\(|sessionStorage|localStorage/.test(cu));
  const ps = lire("supabase/functions/_partage/prospectionSuivi.mjs");
  const bloc = sansCommentaires(ps.slice(ps.indexOf("Blocage réel de la partie Invest"), ps.indexOf("« Ma journée »", ps.indexOf("Blocage réel de la partie Invest"))));
  assert.ok(bloc.includes("etatBlocageInvest") && !/supabase\.|Date\.now|new Date\(/.test(bloc));
  assert.match(lire("src/Invest/consultationUrgence.js"), /export \* from "\.\/consultationUrgence\.mjs"/);
});

console.log("Écrans");
const page = lire("src/Invest/PageInvest.jsx");
const prosp = lire("src/Invest/Prospection.jsx");
const consult = lire("src/Invest/ConsultationUrgence.jsx");
ok("PageInvest : date lue dans le réglage, blocage = Prospection en mode blocage seule (ni menu, ni onglets, ni Copilote)", () => {
  assert.match(page, /\.eq\("key", CLE_CONFIG_BLOCAGE\)/);
  assert.match(page, /dateBasculeDepuisReglage\(/);
  assert.match(page, /blocageEnVigueur\(\{ role, jour: jourBlocage, dateBascule: reglageBlocage\.date \}\)/);
  const i = page.indexOf("if (investFerme) {");
  assert.ok(i > 0);
  const bloc = page.slice(i, page.indexOf("\n  }\n", i));
  assert.match(bloc, /<Prospection profil=\{profil\} T=\{T\} modeBlocage \{\.\.\.propsBlocage\} \/>/);
  assert.ok(!/SidebarInvest|BarreOnglets|PanneauAI|BoutonAIFlottant|BarreBasInvest/.test(bloc), "rien d'autre que l'écran");
  assert.match(bloc, /onRetourPortail/, "retour au portail (Rénovation jamais bloquée)");
  assert.match(page, /peutOpportunites=\{canSee\("opportunites"\)\} onNavigate=\{naviguer\} \{\.\.\.propsBlocage\} \/>/, "la page normale remonte aussi l'état");
});
ok("PageInvest : la liste vide rouvre l'accès sans recharger ; une relecture en cours ne referme pas", () => {
  assert.match(page, /const investFerme = blocageApplique && \(!etatBlocage \|\| etatBlocage\.jour !== jourBlocage \|\| etatBlocage\.bloque\)/);
  assert.match(page, /if \(prev && prev\.jour === e\.jour && !prev\.bloque && e\.etat !== "bloque"\) return prev\.etat === "libre" \? prev : e;/);
  assert.ok(!/window\.location\.reload/.test(page.slice(page.indexOf("Blocage de la partie Invest pour les commerciaux"))));
});
ok("Prospection : l'état vient de etatBlocageInvest ; l'écran fermable 3a ne s'ouvre plus après la date", () => {
  assert.match(prosp, /etatBlocageInvest\(\{ role: profil\?\.role, nom: profil\?\.nom, prospects, jour: jourSuivi, chargement: chargementListe, dateBascule \}\)/);
  assert.match(prosp, /if \(etatBlocage\.etat !== "essai"\) return;/);
  assert.match(prosp, /sessionStorage\.setItem\(CLE_MISE_A_JOUR_PLUS_TARD, jourSuivi\)/, "« Plus tard » de la période d'essai conservé");
});
ok("Écran bloquant : ni « Plus tard » ni croix ; « Continuer » relit la liste", () => {
  assert.match(prosp, /\{bloquant \? null : obligatoire \? \(/);
  assert.match(prosp, /onFermer=\{bloquant \? null : onFermer\} largeur=\{560\}/);
  assert.match(prosp, /onMouseDown=\{\(e\) => \{ if \(onFermer && e\.target === e\.currentTarget\) onFermer\(\); \}\}/);
  assert.match(prosp, /\{onFermer && \(\s*<button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick=\{onFermer\} aria-label="Fermer">/);
  const i = prosp.indexOf("if (modeBlocage) {");
  const bloc = prosp.slice(i, prosp.indexOf("\n  }\n", i));
  assert.match(bloc, /obligatoire\s+bloquant\s+urgence=\{boutonUrgence\}/);
  assert.match(bloc, /onFermer=\{continuerBlocage\}/);
  assert.match(bloc, /etatBlocage\.etat === "impossible"[\s\S]*Réessayer[\s\S]*boutonUrgence/, "erreur : raison, Réessayer, consultation d'urgence");
  assert.match(bloc, /la partie Invest reste fermée tant que la vérification n'a pas abouti/);
  assert.match(bloc, /<ConsultationUrgence profil=\{profil\}/);
  assert.match(prosp, /const continuerBlocage = \(\) => \{ setSeanceBlocage\(null\); loadProspects\(\); \};/);
});
ok("Consultation d'urgence : notée AVANT d'ouvrir la fiche, aucune écriture sur les fiches", () => {
  const iJournal = consult.indexOf(".from(TABLE_CONSULTATIONS)");
  const iFiche = consult.indexOf('.from(table).select("*")');
  assert.ok(iJournal > 0 && iFiche > iJournal, "journal avant lecture");
  assert.match(consult, /if \(!r\.ok\) \{ setEnvoi\(false\); setErreur\(r\.message\); return; \}/);
  assert.ok(!/\.update\(|\.delete\(|\.upsert\(|\.rpc\(/.test(sansCommentaires(consult)), "aucune écriture hors journal");
  assert.equal((sansCommentaires(consult).match(/\.insert\(/g) || []).length, 1, "une seule insertion : le journal");
  assert.ok(!/\.insert\([\s\S]{0,200}\.select\(/.test(consult), "insertion sans relecture (le commercial ne lit pas le journal)");
});
ok("Réglage admin : Réglages Invest → Utilisateurs, même clé et mêmes règles", () => {
  const adm = lire("src/Invest/Admin.jsx");
  assert.match(adm, /import ReglageBlocageCommerciaux from "\.\/ReglageBlocageCommerciaux";/);
  assert.match(adm, /onglet === "utilisateurs" && <ReglageBlocageCommerciaux T=\{T\} \/>/);
  const r = lire("src/Invest/ReglageBlocageCommerciaux.jsx");
  assert.match(r, /CLE_CONFIG_BLOCAGE/); assert.match(r, /valeurReglageBlocage\(choix\)/); assert.match(r, /dateBasculeDepuisReglage\(/);
});

console.log("Migration, workflow, journal");
const MIG = "supabase/migrations/20261215170000_invest_consultations_urgence.sql";
ok("migration : une table, policy RESTRICTIVE, droits limités (insertion par le commercial, lecture admin / direction)", () => {
  assert.ok(existsSync(path.join(racine, MIG)));
  const sql = sansCommentaires(lire(MIG)).toLowerCase();
  assert.match(sql, /create table public\.invest_consultations_urgence/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.invest_consultations_urgence\s+as restrictive for all to authenticated/);
  assert.match(sql, /for insert to authenticated\s+with check \(\s*lower\(auteur_email\) = lower\(coalesce\(\(select auth\.email\(\)\), ''\)\)\s+and \(select public\.invest_role_courant\(\)\) = 'commercial'/);
  assert.match(sql, /for select to authenticated\s+using \(\(select public\.invest_role_courant\(\)\) in \('admin', 'super_admin', 'direction'\)\)/);
  assert.equal((sql.match(/create policy/g) || []).length, 3);
  assert.ok(!/for update|for delete|alter policy|drop policy|security definer|create (or replace )?function|invest_dossier_etapes|alter table public\.(?!invest_consultations_urgence)/.test(sql));
  assert.match(sql, /grant select, insert on public\.invest_consultations_urgence to authenticated;/);
  assert.match(sql, /on conflict \(key\) do nothing/);
  assert.match(sql, /'\{"date_bascule": "2027-01-04"\}'/);
});
ok("workflow : étape branchée dans un lot rapide", () => {
  const w = lire(".github/workflows/verifications.yml");
  assert.equal((w.match(/node scripts\/verif-invest-blocage-commerciaux\.mjs/g) || []).length, 1);
  assert.match(w, /- name: '.+'\n\s+if: \$\{\{ !cancelled\(\) \}\}\n\s+run: node scripts\/verif-invest-blocage-commerciaux\.mjs/);
});
ok("journal des mises à jour : entrée présente, en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const debut = j.indexOf("export const JOURNAL_MAJ = [");
  const i = j.indexOf("à partir du 4 janvier 2027, un commercial doit mettre à jour");
  // Entrée en tête à sa livraison (CRM 3b) ; des entrées plus récentes passent
  // devant depuis (même règle que verif-invest-notifications).
  assert.ok(debut >= 0 && i > debut, "entrée présente dans le journal");
  const e = j.slice(i, j.indexOf("\n  },", i));
  assert.ok(!/\.mjs|\.jsx|supabase|policy|planning_config|rls/i.test(e), "langage métier");
});

console.log(`\n${n} vérifications OK`);
