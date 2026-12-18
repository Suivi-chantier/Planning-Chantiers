#!/usr/bin/env node
// Projet fiche-client-salesforce, tâche 7 : onglet « Profil » de la fiche client (saisie conseiller).
//
//   node scripts/verif-fiche-client-profil.mjs
//
// Sans base (Node pur), exemple issu des tests, données fictives :
//   1. module pur, écran sans calcul, écriture sans suppression (une seule table : invest_clients) ;
//   2. « non renseigné » visible (jamais 0 €) ; lecture impossible ≠ vide ;
//   3. budget / apport / capacité d'emprunt = MÊMES champs que l'en-tête (enTeteFiche) ; capacité structurée,
//      repli sur le texte libre de l'étude affiché tel quel ; une saisie dans le Profil change l'en-tête ;
//   4. écriture d'un champ : seule la clé visée change dans strategie_data, source « conseiller » tracée, vide refusé ;
//   5. validation : « Profil validé le … par … », puis « modifié depuis la validation » avec la liste des champs ;
//   6. situation lue (étude / patrimoine), jamais recopiée ;
//   7. patrimoine repris dans Profil (ancre conservée) ; aucune fonction de l'ancien Suivi perdue (Nouvelle mission,
//      préconisations, étude, lecture des étapes, relation client) ; anciens liens redirigés ;
//   8. migration purement additive, aucun droit touché, rien ouvert au client ; journal ; une étape d'un lot rapides-*.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as P from "../src/Invest/crm/ficheProfilVue.mjs";
import { enTeteFiche } from "../src/Invest/crm/ficheClientVue.mjs";
import { capaciteEmprunt, champsOffre2 } from "../src/Invest/crm/ficheOffres.mjs";
import { ONGLETS_CLIENT, cibleOnglet } from "../src/Invest/crm/crmV2Vue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (src) => src.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.stack || e.message}`); }
};

// ── Exemple issu des tests, données fictives ────────────────────────────────
const AUJ = "2026-12-18";
const MAINTENANT = "2026-12-18T10:00:00.000Z";
const UTIL = [{ id: "u1", nom: "Conseiller Fictif" }, { id: "u2", nom: "Autre Fictif" }];
const VIDE = { id: "c0", nom: "VIDE", strategie_data: {}, budget: 0, profil_valide_le: null, profil_valide_par_id: null, profil_valide_contenu: null, profil_sources: null };
const PLEIN = { id: "c1", nom: "PLEIN", budget: 150000, strategie_data: { budget_max: 280000, apport: "30000", capacite_emprunt: 250000, objectif: "Cash-flow", horizon: "10 à 20 ans",
  documents_checklist: { cni: "recu" } }, profil_valide_le: null, profil_valide_par_id: null, profil_valide_contenu: null, profil_sources: { apport: { source: "conseiller", le: "2026-12-01T09:00:00Z", par_id: "u1" } } };
const ETUDE = { id: "s1", donnees: { analyse: { analyse_bancaire: "Environ 200 k€ sur 25 ans (texte libre fictif)" },
  collecte: { profil: { situation_familiale: "Marié(e)", regime_matrimonial: "Séparation de biens", statut_pro: "Salarié CDI", profession: "Profession fictive", revenus_nets_mois: "4800" },
    patrimoine_financier: { liquidites: "12000" } } } };
const PAT_VIDE = { vide: true, incomplet: false, revenusMensuels: null, epargneDisponible: null };
const ligne = (p, cle) => p.lignes.find((l) => l.cle === cle);
const chiffre = (t, cle) => t.chiffres.find((c) => c.cle === cle);

test("1. module pur, écran sans calcul, écriture sans suppression (une seule table : invest_clients)", () => {
  const code = sansCommentaires(lire("src/Invest/crm/ficheProfilVue.mjs"));
  assert.ok(!/supabase/i.test(code), "aucun accès Supabase");
  assert.ok(!/new Date\(|Date\.now\(/.test(code), "aucune horloge");
  assert.ok(!/import[^;]*from\s+"[^"]*\.js"/.test(code), "modules .mjs seulement");
  assert.equal(lire("src/Invest/crm/ficheProfilVue.js").trim(), 'export * from "./ficheProfilVue.mjs";', "façade .js");
  const ecran = sansCommentaires(lire("src/Invest/crm/OngletProfilFiche.jsx"));
  assert.ok(!/supabase|besoinClient|capaciteBancaire|capaciteEmprunt|calculerSituation/.test(ecran), "l'écran ne lit ni ne calcule rien");
  const ecr = sansCommentaires(lire("src/Invest/crm/profilEcriture.js"));
  assert.ok(!/\.delete\(/.test(ecr + ecran), "aucune suppression");
  for (const t of ecr.match(/from\("([a-z_]+)"\)/g) || []) assert.equal(t, 'from("invest_clients")', t);
  assert.match(ecr, /select\("id,budget,strategie_data,profil_sources"\)[\s\S]*?preparerChampProfil\(\{ client: r\.data/, "ligne fraîche relue avant d'écrire");
});

test("2. « non renseigné » visible, jamais 0 € ; lecture impossible ≠ vide", () => {
  const p = P.profilInvestisseur({ client: VIDE, patrimoine: PAT_VIDE, utilisateurs: UTIL });
  for (const l of p.lignes) {
    assert.equal(l.renseigne, false, l.cle);
    assert.equal(l.texte, "non renseigné", `${l.cle} : « non renseigné »`);
    assert.ok(!/0 €/.test(l.texte), `${l.cle} : jamais 0 €`);
  }
  assert.equal(p.renseignes, 0);
  const illis = P.profilInvestisseur({ client: VIDE, structurationIllisible: true, patrimoineIllisible: true, utilisateurs: UTIL });
  for (const cle of ["capacite", "situation_familiale", "revenus", "epargne"]) assert.equal(ligne(illis, cle).texte, "lecture impossible", cle);
  // Lecture de la fiche sans les colonnes de validation : « lecture impossible », pas « jamais validé ».
  const sansColonnes = P.profilInvestisseur({ client: { id: "x", strategie_data: {} }, patrimoine: PAT_VIDE });
  assert.equal(sansColonnes.validation.etat, "indisponible");
  assert.match(sansColonnes.validation.texte, /lecture impossible/);
  // Écran : la valeur absente en orange, l'illisible en rouge.
  const ecran = lire("src/Invest/crm/OngletProfilFiche.jsx");
  assert.match(ecran, /l\.illisible\s*\?\s*<span style=\{\{ color: ROUGE/);
});

test("3. budget / apport / capacité d'emprunt : les MÊMES champs que l'en-tête", () => {
  for (const [client, etude] of [[PLEIN, null], [VIDE, null], [VIDE, ETUDE], [{ ...PLEIN, strategie_data: { ...PLEIN.strategie_data, capacite_emprunt: null } }, ETUDE]]) {
    const p = P.profilInvestisseur({ client, structuration: etude, patrimoine: PAT_VIDE, utilisateurs: UTIL });
    const t = enTeteFiche({ client, ligne: null, structuration: etude }, AUJ);
    for (const cle of ["budget", "apport", "capacite"]) {
      assert.equal(ligne(p, cle).texte, chiffre(t, cle).texte, `${cle} : même texte que l'en-tête`);
      assert.equal(ligne(p, cle).renseigne, chiffre(t, cle).renseigne, `${cle} : même état que l'en-tête`);
    }
  }
  const p = P.profilInvestisseur({ client: PLEIN, structuration: ETUDE, patrimoine: PAT_VIDE });
  assert.equal(ligne(p, "budget").texte, "280 000 €", "budget_max d'abord (besoinClient)");
  assert.equal(ligne(p, "apport").texte, "30 000 €");
  assert.equal(ligne(p, "capacite").texte, "250 000 €", "capacité structurée prioritaire sur le texte de l'étude");
  // Repli : texte libre de l'étude, affiché tel quel, en lecture seule côté montant (saisir un montant le remplace).
  const repli = capaciteEmprunt(VIDE, ETUDE.donnees);
  assert.deepEqual([repli.texte, repli.structuree], ["Environ 200 k€ sur 25 ans (texte libre fictif)", false]);
  assert.equal(chiffre(enTeteFiche({ client: VIDE, structuration: ETUDE }, AUJ), "capacite").texte, "Environ 200 k€ sur 25 ans (texte libre fictif)");
  // La carte de mission lit aussi la capacité par capaciteEmprunt (une seule lecture).
  assert.equal(champsOffre2({ dossier: {}, client: PLEIN, structuration: ETUDE.donnees }).find((c) => c.cle === "capacite").valeur, "250 000 €");
  assert.match(lire("src/Invest/crm/ficheClientVue.mjs"), /const capacite = capaciteEmprunt\(client, structuration\?\.donnees \?\? null\);/);
  // Une saisie dans le Profil change l'en-tête (même champ, pas une copie).
  const r = P.preparerChampProfil({ client: VIDE, cle: "apport", saisie: "45 000", auteurId: "u1", maintenant: MAINTENANT });
  const apres = { ...VIDE, ...r.patch };
  assert.equal(chiffre(enTeteFiche({ client: apres }, AUJ), "apport").texte, "45 000 €");
  const rc = P.preparerChampProfil({ client: VIDE, cle: "capacite", saisie: "210000", auteurId: "u1", maintenant: MAINTENANT });
  assert.equal(chiffre(enTeteFiche({ client: { ...VIDE, ...rc.patch }, structuration: ETUDE }, AUJ), "capacite").texte, "210 000 €");
  const rb = P.preparerChampProfil({ client: VIDE, cle: "budget", saisie: "300000", auteurId: "u1", maintenant: MAINTENANT });
  assert.deepEqual([rb.patch.strategie_data.budget_max, rb.patch.budget], [300000, 300000], "budget : budget_max et la colonne budget, comme le Dossier investisseur");
});

test("4. écriture d'un champ : seule la clé visée change, source « conseiller » tracée, vide refusé", () => {
  const r = P.preparerChampProfil({ client: PLEIN, cle: "horizon", saisie: "Plus de 20 ans", auteurId: "u2", maintenant: MAINTENANT });
  assert.equal(r.patch.strategie_data.horizon, "Plus de 20 ans");
  for (const k of Object.keys(PLEIN.strategie_data).filter((k) => k !== "horizon")) assert.deepEqual(r.patch.strategie_data[k], PLEIN.strategie_data[k], `${k} conservé`);
  assert.deepEqual(r.patch.profil_sources.horizon, { source: "conseiller", le: MAINTENANT, par_id: "u2" });
  assert.deepEqual(r.patch.profil_sources.apport, PLEIN.profil_sources.apport, "les autres sources conservées");
  assert.ok(!("budget" in r.patch), "la colonne budget ne bouge que pour le budget");
  for (const saisie of ["", "   ", null]) assert.match(P.preparerChampProfil({ client: PLEIN, cle: "apport", saisie, auteurId: "u1", maintenant: MAINTENANT }).erreur, /rien n'est effacé/);
  assert.ok(P.preparerChampProfil({ client: PLEIN, cle: "apport", saisie: "0", maintenant: MAINTENANT }).erreur, "0 € refusé : absent = non renseigné");
  assert.ok(P.preparerChampProfil({ client: PLEIN, cle: "apport", saisie: "beaucoup", maintenant: MAINTENANT }).erreur);
  assert.ok(P.preparerChampProfil({ client: PLEIN, cle: "objectif", saisie: "Inventé", maintenant: MAINTENANT }).erreur, "choix hors liste refusé");
  assert.ok(P.preparerChampProfil({ client: PLEIN, cle: "rendement_min", saisie: "150", maintenant: MAINTENANT }).erreur);
  assert.equal(P.preparerChampProfil({ client: PLEIN, cle: "rendement_min", saisie: "6,5", maintenant: MAINTENANT }).patch.strategie_data.rendement_min, 6.5);
  assert.match(P.preparerChampProfil({ client: PLEIN, cle: "apport", saisie: "1", maintenant: MAINTENANT, source: "client" }).erreur, /Seul le conseiller/, "rien n'est ouvert au client");
  // Source affichée.
  const p = P.profilInvestisseur({ client: PLEIN, patrimoine: PAT_VIDE, utilisateurs: UTIL });
  assert.equal(ligne(p, "apport").source, "saisi par le conseiller (Conseiller Fictif), le 01/12/2026");
  assert.equal(P.texteSource({ source: "client", le: "2026-12-02T08:00:00Z" }), "saisi par le client dans son espace, le 02/12/2026", "préparé pour la tâche 8");
  // Situation : non modifiable ici.
  assert.equal(P.preparerChampProfil({ client: PLEIN, cle: "revenus", saisie: "1", maintenant: MAINTENANT }).erreur, "Champ du profil inconnu.");
});

test("5. validation : « Profil validé le … par … », puis « modifié depuis la validation »", () => {
  const p0 = P.profilInvestisseur({ client: PLEIN, structuration: ETUDE, patrimoine: PAT_VIDE, utilisateurs: UTIL });
  assert.equal(p0.validation.etat, "jamais");
  assert.equal(p0.validation.texte, "Profil jamais validé");
  assert.match(P.preparerValidation({ profil: p0, auteurId: null, maintenant: MAINTENANT }).erreur, /aucun utilisateur/);
  assert.match(P.preparerValidation({ profil: P.profilInvestisseur({ client: VIDE, patrimoine: PAT_VIDE }), auteurId: "u1", maintenant: MAINTENANT }).erreur, /Profil vide/);
  const v = P.preparerValidation({ profil: p0, auteurId: "u1", maintenant: MAINTENANT });
  assert.equal(v.patch.profil_valide_le, MAINTENANT);
  assert.equal(v.patch.profil_valide_par_id, "u1");
  const valide = { ...PLEIN, ...v.patch };
  const p1 = P.profilInvestisseur({ client: valide, structuration: ETUDE, patrimoine: PAT_VIDE, utilisateurs: UTIL });
  assert.equal(p1.validation.etat, "valide");
  assert.equal(p1.validation.texte, "Profil validé le 18/12/2026 par Conseiller Fictif");
  // Modification après validation (depuis le Profil… ou n'importe quel autre écran) : signalée, avec les champs.
  const r = P.preparerChampProfil({ client: valide, cle: "apport", saisie: "35000", auteurId: "u2", maintenant: "2026-12-19T08:00:00Z" });
  const modifie = { ...valide, ...r.patch };
  const p2 = P.profilInvestisseur({ client: modifie, structuration: ETUDE, patrimoine: PAT_VIDE, utilisateurs: UTIL });
  assert.equal(p2.validation.etat, "modifie");
  assert.equal(p2.validation.texte, "Profil validé le 18/12/2026 par Conseiller Fictif — modifié depuis la validation");
  assert.deepEqual(p2.validation.ecarts, ["Apport"]);
  const p3 = P.profilInvestisseur({ client: valide, structuration: { donnees: { ...ETUDE.donnees, collecte: { profil: { ...ETUDE.donnees.collecte.profil, situation_familiale: "Pacsé(e)" } } } }, patrimoine: PAT_VIDE, utilisateurs: UTIL });
  assert.ok(p3.validation.ecarts.includes("Situation familiale"), "une modification dans l'étude est aussi signalée");
  // Partie illisible : ni comptée comme modifiée, ni validable.
  const p4 = P.profilInvestisseur({ client: valide, structurationIllisible: true, patrimoine: PAT_VIDE, utilisateurs: UTIL });
  assert.ok(!p4.validation.ecarts.includes("Situation familiale"));
  assert.match(P.preparerValidation({ profil: p4, auteurId: "u1", maintenant: MAINTENANT }).erreur, /illisible/);
  const ecran = sansCommentaires(lire("src/Invest/crm/OngletProfilFiche.jsx"));
  assert.match(ecran, /Modifié depuis : \{v\.ecarts\.join\(", "\)\}/);
  assert.match(ecran, /"Valider le profil"/);
});

test("6. situation lue (étude, patrimoine), jamais recopiée ni modifiable ici", () => {
  const p = P.profilInvestisseur({ client: VIDE, structuration: ETUDE, patrimoine: PAT_VIDE });
  assert.equal(ligne(p, "situation_familiale").texte, "Marié(e) · Séparation de biens");
  assert.equal(ligne(p, "situation_pro").texte, "Salarié CDI · Profession fictive");
  assert.equal(ligne(p, "revenus").texte, "4 800 € / mois nets (déclarés)");
  assert.equal(ligne(p, "epargne").texte, "12 000 € (liquidités déclarées)");
  for (const cle of ["situation_familiale", "situation_pro", "revenus", "epargne"]) assert.equal(ligne(p, cle).modifiable, false, cle);
  // Patrimoine renseigné : mêmes montants que le bloc Patrimoine (vue.patrimoine), prioritaires.
  const pat = P.profilInvestisseur({ client: VIDE, structuration: ETUDE, patrimoine: { vide: false, incomplet: false, revenusMensuels: 5200, epargneDisponible: 18000 } });
  assert.equal(ligne(pat, "revenus").texte, "5 200 € / mois");
  assert.equal(ligne(pat, "epargne").texte, "18 000 €");
  const inc = P.profilInvestisseur({ client: VIDE, patrimoine: { vide: false, incomplet: true, revenusMensuels: 100, epargneDisponible: null } });
  assert.equal(ligne(inc, "revenus").texte, "total incomplet (une donnée manque)", "total incomplet jamais présenté comme exact");
  const pers = P.profilInvestisseur({ client: VIDE, patrimoine: PAT_VIDE, personnes: [{ lien: "client", statut_professionnel: "TNS", profession: "Artisan fictif" }] });
  assert.equal(ligne(pers, "situation_pro").texte, "TNS · Artisan fictif");
  const ecr = sansCommentaires(lire("src/Invest/crm/profilEcriture.js"));
  assert.ok(!/invest_personnes|invest_postes_financiers|invest_structuration_patrimoniale/.test(ecr), "aucune recopie dans le patrimoine ou l'étude");
});

test("7. patrimoine repris ; aucune fonction de l'ancien Suivi perdue ; anciens liens redirigés", () => {
  assert.deepEqual(ONGLETS_CLIENT.map((o) => o.libelle), ["Dossier", "Biens", "Documents", "Profil"]);
  assert.deepEqual(cibleOnglet("patrimoine"), { onglet: "profil", ancre: "patrimoine" });
  assert.deepEqual(cibleOnglet("patrimoine_documents"), { onglet: "profil", ancre: null });
  assert.deepEqual(cibleOnglet("ensemble"), { onglet: "dossier", ancre: null });
  assert.deepEqual(cibleOnglet("missions"), { onglet: "dossier", ancre: "missions" });
  const op = sansCommentaires(lire("src/Invest/crm/OngletProfilFiche.jsx"));
  assert.match(op, /<div id="fiche-patrimoine"[^>]*>\s*<FichePatrimoine T=\{T\} client=\{client\} vue=\{vue\} completude=\{completude\} dossierEnCours=\{dossierEnCours\} onNouvelleMission=\{onNouvelleMission\} \/>/, "patrimoine repris tel quel");
  const fiche = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
  assert.ok(!/onglet === "(ensemble|patrimoine_documents)"/.test(fiche), "plus d'onglet Suivi ni Patrimoine");
  assert.match(fiche, /onglet === "profil" && \(\s*<OngletProfilFiche /);
  // Suivi → Dossier : Nouvelle mission, préconisations, étude sans mission, mission introuvable, lecture des étapes, relation client.
  assert.match(fiche, /onglet === "dossier" && \(\s*<div id="fiche-missions"[^>]*>\s*<FicheMissions key=\{signalNouvelle\}[\s\S]*?ouvrirNouvelle=\{signalNouvelle > 0\}[\s\S]*?sansCartes \/>/);
  const fm = sansCommentaires(lire("src/Invest/crm/FicheMissions.jsx"));
  const compact = fm.slice(fm.indexOf("if (sansCartes) {"), fm.indexOf("return (", fm.indexOf("if (sansCartes) {") + 200));
  const bloc = fm.slice(fm.indexOf("if (sansCartes) {"));
  for (const m of ["<NouvelleMission ", "data-mission-introuvable", "<CarteMission ", "<Preconisations "]) assert.ok(bloc.indexOf(m) > 0 && bloc.indexOf(m) < bloc.indexOf("\n  return (\n"), `${m} sans les cartes`);
  assert.ok(compact.length > 0);
  const od = sansCommentaires(lire("src/Invest/crm/OngletDossierFiche.jsx"));
  assert.match(od, /titre="Étapes et résumé de la mission"[\s\S]*?<ChampsMission [\s\S]*?<MissionSurPlace /, "lecture des étapes et champs de la carte dans chaque mission");
  assert.match(od, /onClick=\{onNouvelleMission\}>＋ Nouvelle mission<\/button>/);
  const rel = fiche.slice(fiche.search(/onglet === "dossier" && \(\s*<div id="fiche-relation"/));
  for (const b of ["FicheEnsemble", "CarteOpportunitesCrm", "PropositionsEnvoyeesClient", "SansReponseClient", "MessagesClient", "RecapHebdoClient", "BlocRenovationInvest"]) assert.ok(rel.includes(`<${b} `), `${b} dans le Dossier`);
});

test("8. migration additive, aucun droit touché, rien ouvert au client ; journal ; une étape d'un lot rapides-*", () => {
  const migr = readdirSync(join(racine, "supabase/migrations")).filter((f) => /fiche_client_profil_validation\.sql$/.test(f));
  assert.equal(migr.length, 1);
  assert.ok(!/retour/i.test(migr[0]), "mot « retour » interdit dans le nom");
  const sql = lire(`supabase/migrations/${migr[0]}`).replace(/--.*$/gm, "");
  for (const c of ["profil_valide_le timestamptz", "profil_valide_par_id uuid", "profil_valide_contenu jsonb", "profil_sources jsonb"]) {
    assert.match(sql, new RegExp(`alter table public\\.invest_clients add column if not exists ${c};`), c);
  }
  assert.ok(!/\b(drop|delete|update|insert|truncate|policy|grant|revoke|security definer|create (or replace )?(function|view))\b/i.test(sql), "purement additive, aucun droit touché");
  assert.ok(!/src\/Portail/.test(lire("src/Invest/crm/OngletProfilFiche.jsx") + lire("src/Invest/crm/profilEcriture.js")), "rien côté portail");
  const j = lire("src/Renovation/journalMaj.js");
  const premiere = j.slice(j.indexOf("export const JOURNAL_MAJ = ["), j.indexOf("  },", j.indexOf("export const JOURNAL_MAJ = [")));
  assert.match(premiere, /onglet « Profil »/);
  assert.match(premiere, /pages: \[\{ id: "crm", label: "CRM Clients" \}\]/);
  const wf = lire(".github/workflows/verifications.yml");
  const i = wf.indexOf("run: node scripts/verif-fiche-client-profil.mjs");
  assert.ok(i > 0, "étape branchée");
  const avant = wf.slice(0, i);
  assert.match(avant.slice(avant.lastIndexOf("- name:")), /^- name: '[^\n]*'\n\s+if: \$\{\{ !cancelled\(\) \}\}\n\s+$/);
  assert.match(avant.slice(avant.lastIndexOf("\n  rapides-"), i), /^\n  rapides-\d+:/, "dans un lot rapides-*");
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec.`); process.exit(1); }
console.log("\nToutes les vérifications passent.");
