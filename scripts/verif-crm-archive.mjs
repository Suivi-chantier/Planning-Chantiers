#!/usr/bin/env node
// Projet crm-frise-4-phases, tâche 4 : « Clôturer le dossier » (motif obligatoire), « Rouvrir le dossier », et vue
// « Archives » du CRM Clients (dossiers clos et abandonnés, à part de la frise).
//
//   node scripts/verif-crm-archive.mjs
//
// Sans base (Node pur), sur des données fictives (exemple issu des tests, données fictives) :
//   1. clôturer : motif obligatoire (« Autre » avec précision), statut « clos » pour « Projet terminé », « abandonne »
//      pour les autres motifs, date_cloture = date du jour passée en paramètre, une seule écriture sans suppression ;
//      dossier décalé (suspendu) clôturable ; dossier déjà archivé refusé ; date avant l'ouverture refusée ;
//   2. rouvrir : motif obligatoire, statut d'avant la clôture lu dans le journal (sinon « actif »), motif noté dans
//      l'activité du client, motif de clôture gardé ;
//   3. archive = clos + abandonne seulement ; motif, catégorie (ancien motif libre = « clôture antérieure »), date
//      (« non renseignée » si absente, jamais inventée), filtres par motif / année / recherche ;
//   4. phase atteinte = jaugePhase (même module que la frise) ; acte = acteSigneVue (même source que la fiche) ;
//   5. frise : aucun dossier clos / abandonné n'y est une carte, le compteur ne compte que les dossiers en cours ;
//   6. vues du CRM : « Archives » en dernier, branchée dans CrmV2 ; gestes branchés (fiche ×2, panneau de la carte,
//      archive), écriture gardée par le statut lu, aucune suppression, aucune migration ; modules purs ; workflow.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as CL from "../src/Invest/crm/clotureDossier.mjs";
import { jaugePhase } from "../src/Invest/crm/phasesCrm.mjs";
import { acteSigneVue, CATEGORIE_ACTE } from "../src/Invest/dossiers/signatureNotaire.mjs";
import { donneesPhasesParDossier, SOURCES_PHASES } from "../src/Invest/crm/sourcesPhases.mjs";
import { lignesAvancement } from "../src/Invest/crm/avancementVue.mjs";
import { friseCartes } from "../src/Invest/crm/friseCartes.mjs";
import { VUES_CRM } from "../src/Invest/crm/crmV2Vue.mjs";
import { vuesOrdonnees, VUES_ORDRE } from "../src/Invest/crm/crmPresentation.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (src) => src.split("\n").filter((l) => !/^\s*(\/\/|--|\*|\/\*)/.test(l)).join("\n");

const cas = [];
const test = (nom, fn) => cas.push([nom, fn]);
const AUJ = "2026-12-17";
const actif = { id: "d-fictif", reference: "F-1", statut: "actif", date_ouverture: "2026-01-10", client_id: "c1" };

test("1. clôturer : motif obligatoire, clos vs abandonné selon le motif, date du jour posée, rien supprimé", () => {
  const sans = CL.preparerCloture(actif, "", AUJ);
  assert.equal(sans.patch, null); assert.match(sans.erreurs.join(), /motif/);
  assert.match(CL.preparerCloture(actif, { cle: "autre", precision: "  " }, AUJ).erreurs.join(), /Précisez/);
  const fin = CL.preparerCloture(actif, "termine", AUJ);
  assert.deepEqual(fin.patch, { statut: "clos", motif_cloture: "Projet terminé (bien loué / revendu)", date_cloture: AUJ });
  for (const cle of ["client_renonce", "projet_abandonne"]) {
    assert.equal(CL.preparerCloture(actif, cle, AUJ).patch.statut, "abandonne", cle);
  }
  const autre = CL.preparerCloture(actif, { cle: "autre", precision: "Déménagement à l'étranger" }, AUJ);
  assert.deepEqual(autre.patch, { statut: "abandonne", motif_cloture: "Autre : Déménagement à l'étranger", date_cloture: AUJ });
  assert.equal(CL.preparerCloture(actif, { cle: "client_renonce", precision: "budget" }, AUJ).patch.motif_cloture, "Client renonce — budget");
  // Une seule écriture, trois colonnes : aucune suppression, aucune autre colonne touchée.
  assert.deepEqual(Object.keys(fin.patch).sort(), ["date_cloture", "motif_cloture", "statut"]);
  // Dossier décalé : clôturable ; déjà archivé : refusé ; date du jour absente ou avant l'ouverture : refusé.
  assert.deepEqual(CL.preparerCloture({ ...actif, statut: "suspendu" }, "client_renonce", AUJ).erreurs, []);
  assert.match(CL.preparerCloture({ ...actif, statut: "clos" }, "termine", AUJ).erreurs.join(), /déjà clôturé/);
  assert.match(CL.preparerCloture(actif, "termine", "").erreurs.join(), /Date du jour/);
  assert.match(CL.preparerCloture({ ...actif, date_ouverture: "2027-01-01" }, "termine", AUJ).erreurs.join(), /avant/);
  assert.match(CL.preparerCloture(actif, { cle: "autre", precision: "x".repeat(600) }, AUJ).erreurs.join(), /trop long/);
  assert.match(CL.messageEchecCloture("cloture", "refus."), /^Clôturer le dossier : impossible \(refus\)\. Rien n'a été modifié\.$/);
});

test("2. rouvrir : motif obligatoire, statut d'avant lu dans le journal (sinon actif), motif noté, motif de clôture gardé", () => {
  const clos = { ...actif, statut: "abandonne", motif_cloture: "Client renonce", date_cloture: AUJ };
  assert.match(CL.preparerReouverture(clos, " ", null).erreurs.join(), /motif/);
  assert.match(CL.preparerReouverture(actif, "x", null).erreurs.join(), /pas clôturé/);
  const journal = [
    { dossier_id: "d-fictif", type: "dossier_statut_change", avant: { statut: "ouvert" }, apres: { statut: "actif" }, survenu_le: "2026-02-01T10:00:00Z" },
    { dossier_id: "d-fictif", type: "dossier_statut_change", avant: { statut: "suspendu" }, apres: { statut: "abandonne" }, survenu_le: "2026-12-17T09:00:00Z" },
    { dossier_id: "autre", type: "dossier_statut_change", avant: { statut: "ouvert" }, apres: { statut: "clos" }, survenu_le: "2026-12-18T09:00:00Z" },
  ];
  assert.equal(CL.statutAvantCloture(journal, "d-fictif"), "suspendu");
  assert.equal(CL.statutAvantCloture([], "d-fictif"), null);
  const r = CL.preparerReouverture(clos, "Financement obtenu finalement", CL.statutAvantCloture(journal, "d-fictif"));
  assert.deepEqual(r.patch, { statut: "suspendu" }, "seul le statut change : le motif de clôture reste (historique)");
  assert.match(r.note.contenu, /F-1 rouvert \(Abandonné → Suspendu\) : Financement obtenu finalement/);
  assert.equal(r.recap.deduit, true);
  const parDefaut = CL.preparerReouverture(clos, "Erreur de clôture", null);
  assert.equal(parDefaut.patch.statut, "actif"); assert.equal(parDefaut.recap.deduit, false);
});

// ── Archive : données fictives ───────────────────────────────────────────────
const clients = [{ id: "c1", nom: "FICTIF-A" }, { id: "c2", nom: "FICTIF-B" }, { id: "c3", nom: "FICTIF-C" }, { id: "c4", nom: "FICTIF-D" }];
const dossiers = [
  { id: "d1", client_id: "c1", reference: "F-1", libelle: "x", statut: "actif", lettre_mission_statut: "signee", lettre_mission_signee_le: "2026-01-10" },
  { id: "d2", client_id: "c2", reference: "F-2", libelle: "x", statut: "clos", motif_cloture: "Projet terminé (bien loué / revendu)", date_cloture: "2026-12-17", lettre_mission_statut: "signee", lettre_mission_signee_le: "2026-01-10" },
  { id: "d3", client_id: "c3", reference: "F-3", libelle: "x", statut: "abandonne", motif_cloture: "Autre : déménagement", date_cloture: "2025-06-01" },
  { id: "d4", client_id: "c4", reference: "F-4", libelle: "x", statut: "clos", motif_cloture: "Reprise : statut client « Terminé »", date_cloture: null },
  { id: "d5", client_id: "c1", reference: "F-5", libelle: "x", statut: "suspendu" },
];
const pieces = [{ dossier_id: "d2", categorie: CATEGORIE_ACTE, statut: "recu", recu_le: "2026-10-01", chemin: "fictif/acte.pdf", nom_fichier: "acte.pdf" }];
const etapes = [{ id: "e1", dossier_id: "d1", operation_id: null, etape: "recherche", statut: "en_cours", prochaine_action: "Relancer", echeance: "2027-06-01", balle: "profero" },
  { id: "e5", dossier_id: "d5", operation_id: null, etape: "recherche", statut: "en_cours", prochaine_action: "Relancer", echeance: "2027-06-01", balle: "profero" }];
const archives = CL.dossiersArchives(dossiers);
const parDossier = donneesPhasesParDossier({ dossiers: archives, etapes, sources: { pieces } });

test("3. archive = clos + abandonnés seulement ; motif, catégorie, date (« non renseignée » si absente) ; filtres", () => {
  assert.deepEqual(archives.map((d) => d.id), ["d2", "d3", "d4"]);
  const lignes = CL.lignesArchive({ dossiers, clients, parDossier });
  assert.deepEqual(lignes.map((l) => l.dossierId), ["d2", "d3", "d4"], "plus récente d'abord, sans date en dernier");
  const [l2, l3, l4] = lignes;
  assert.equal(l2.statutLibelle, "Clos"); assert.equal(l2.motifCategorie, "termine"); assert.equal(l2.dateClotureLibelle, "17/12/2026");
  assert.equal(l3.statutLibelle, "Abandonné"); assert.equal(l3.motifCategorie, "autre"); assert.equal(l3.annee, "2025");
  assert.equal(l4.motifCategorie, "anterieur", "ancien motif libre : gardé tel quel, classé « clôture antérieure »");
  assert.equal(l4.motif, "Reprise : statut client « Terminé »");
  assert.equal(l4.dateCloture, null); assert.equal(l4.dateClotureLibelle, "date de clôture non renseignée");
  assert.equal(CL.filtrerArchive(lignes, { motif: "termine" }).length, 1);
  assert.deepEqual(CL.filtrerArchive(lignes, { annee: "2025" }).map((l) => l.dossierId), ["d3"]);
  assert.deepEqual(CL.filtrerArchive(lignes, { annee: "sans" }).map((l) => l.dossierId), ["d4"]);
  assert.deepEqual(CL.filtrerArchive(lignes, { q: "déménagement" }).map((l) => l.dossierId), ["d3"]);
  const o = CL.optionsArchive(lignes);
  assert.deepEqual(o.motifs.map((m) => [m.cle, m.nombre]), [["termine", 1], ["autre", 1], ["anterieur", 1]]);
  assert.deepEqual(o.annees.map((a) => a.cle), ["2026", "2025", "sans"]);
  // Lecture des jalons pas encore faite / impossible : dite, jamais une phase inventée.
  assert.equal(CL.lignesArchive({ dossiers, clients, parDossier: null })[0].phase.etat, "chargement");
  assert.equal(CL.lignesArchive({ dossiers, clients, parDossier, illisible: true })[0].phase.etat, "illisible");
});

test("4. phase atteinte = jaugePhase (même module que la frise) ; acte = acteSigneVue (même source que la fiche)", () => {
  const lignes = CL.lignesArchive({ dossiers, clients, parDossier });
  for (const l of lignes) {
    const lu = parDossier.get(l.dossierId);
    const j = jaugePhase({ ...lu.donnees, dossier: { ...lu.donnees.dossier, statut: "actif" } }, lu.lignes);
    if (j.jauge) assert.deepEqual([l.phase.cle, l.phase.atteints, l.phase.total], [j.jauge.phase, j.jauge.atteints, j.jauge.total], l.dossierId);
    else assert.equal(l.phase.etat, "indeterminee", l.dossierId);
    assert.deepEqual(l.acte, acteSigneVue(lu.donnees.pieces), l.dossierId);
  }
  assert.equal(lignes[0].acte.libelle, "Acte signé le 01/10/2026");
  assert.equal(lignes[0].acte.chemin, "fictif/acte.pdf");
  assert.equal(lignes[1].acte, null, "pas d'acte rangé : pas de lien");
  const p = SOURCES_PHASES.find((s) => s.cle === "pieces");
  assert.match(p.colonnes, /chemin/); assert.match(p.colonnes, /nom_fichier/);
  assert.match(lire("src/Invest/crm/CrmArchive.jsx"), /chargerSourcesPhases\(archives\)/);
  assert.match(lire("src/Invest/crm/CrmArchive.jsx"), /import \{ BUCKET \} from "\.\.\/dossiers\/ActeSigne"/);
});

test("5. frise : aucun dossier clos / abandonné n'est une carte ; le compteur ne compte que les dossiers en cours", () => {
  const lignes = lignesAvancement({ dossiers, clients, etapes, taches: [], utilisateurs: [], aujourdhui: AUJ });
  const f = friseCartes({ lignes, clients, aujourdhui: AUJ, phases: { erreurs: [], parDossier: new Map() } });
  const ids = f.cartes.map((c) => c.dossierId).sort();
  assert.deepEqual(ids, ["d1", "d5"], "décalé compris, archivés exclus");
  for (const id of ["d2", "d3", "d4"]) assert.ok(!ids.includes(id), id);
  assert.equal(f.total, 2);
  assert.equal(f.colonnes.reduce((s, c) => s + c.nombre, 0) + f.cas.reduce((s, c) => s + c.nombre, 0), f.total);
  // Le compteur « dossiers en cours » de CrmV2 compte les lignes en cours, l'archive compte dossiersArchives.
  const v2 = lire("src/Invest/crm/CrmV2.jsx");
  assert.match(v2, /visiblesAvancement\.filter\(\(l\) => l\.enCours\)\.length/);
  assert.match(v2, /dossiersArchives\(donnees\.dossiers\)\.length/);
  // Après clôture (patch appliqué), le dossier quitte la frise et entre dans l'archive.
  const apres = dossiers.map((d) => (d.id === "d1" ? { ...d, ...CL.preparerCloture(d, "client_renonce", AUJ).patch } : d));
  const f2 = friseCartes({ lignes: lignesAvancement({ dossiers: apres, clients, etapes, taches: [], utilisateurs: [], aujourdhui: AUJ }), clients, aujourdhui: AUJ, phases: { erreurs: [], parDossier: new Map() } });
  assert.deepEqual(f2.cartes.map((c) => c.dossierId), ["d5"]);
  assert.ok(CL.dossiersArchives(apres).some((d) => d.id === "d1"));
});

test("6. vues, gestes branchés, écriture gardée, rien supprimé, aucune migration, modules purs, workflow", () => {
  assert.deepEqual(VUES_CRM.at(-1), { cle: "archive", libelle: "Archives" });
  assert.deepEqual(vuesOrdonnees(VUES_CRM).map((v) => v.cle), ["frise", "avancement", "synthese", "planning", "archive"]);
  assert.equal(VUES_ORDRE.at(-1), "archive");
  const v2 = lire("src/Invest/crm/CrmV2.jsx");
  assert.match(v2, /vue === "archive" && <CrmArchive /);
  assert.equal((lire("src/Invest/dossiers/FicheDossier.jsx").match(/<ClotureDossier /g) || []).length, 2, "les deux fiches dossier");
  assert.match(lire("src/Invest/crm/CrmFriseCartes.jsx"), /<ClotureDossier /);
  assert.match(lire("src/Invest/crm/CrmArchive.jsx"), /<ClotureDossier /);
  const comp = lire("src/Invest/crm/ClotureDossier.jsx");
  assert.match(comp, /from\("invest_dossiers"\)\.update\(prep\.patch\)\.eq\("id", dossier\.id\)\.eq\("statut", dossier\.statut\)\.select\("id"\)/);
  assert.match(comp, /data-cloture-recap/); assert.match(comp, /data-cloture-confirmer/);
  for (const f of ["src/Invest/crm/ClotureDossier.jsx", "src/Invest/crm/CrmArchive.jsx"]) assert.ok(!/\.delete\(|\.remove\(/.test(lire(f)), `${f} : rien supprimé`);
  assert.ok(!/supabase/.test(sansCommentaires(lire("src/Invest/crm/CrmFriseCartes.jsx"))), "la frise n'accède pas à la base");
  const src = sansCommentaires(lire("src/Invest/crm/clotureDossier.mjs"));
  assert.ok(!/supabase|new Date\(|Date\.now\(/.test(src), "clotureDossier.mjs : module pur, sans horloge");
  assert.match(lire("src/Invest/crm/clotureDossier.js"), /export \* from "\.\/clotureDossier\.mjs"/);
  assert.ok(!readdirSync(join(racine, "supabase/migrations")).some((f) => /cloture|archive/i.test(f)), "aucune migration pour l'archive");
  assert.ok(!/src\/access\.js/.test(v2));
  const wf = lire(".github/workflows/verifications.yml");
  const i = wf.indexOf("run: node scripts/verif-crm-archive.mjs");
  assert.ok(i > 0, "étape présente dans verifications.yml");
  const avant = wf.slice(0, i);
  assert.match(avant.slice(avant.lastIndexOf("- name:")), /if: \$\{\{ !cancelled\(\) \}\}/);
  assert.match([...avant.matchAll(/^ {2}([a-z0-9-]+):$/gm)].at(-1)[1], /^rapides-/);
});

let ok = 0;
for (const [nom, fn] of cas) {
  try { fn(); ok += 1; console.log(`  ✓ ${nom}`); } catch (e) { console.error(`  ✗ ${nom}\n    ${e.message}`); }
}
console.log(`\n${ok}/${cas.length} vérifications réussies (exemple issu des tests, données fictives)`);
if (ok !== cas.length) process.exit(1);
