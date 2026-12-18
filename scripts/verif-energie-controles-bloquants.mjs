#!/usr/bin/env node
// Pôle Énergie, tâche B.1 — contrôles bloquants avant la signature d'une fiche
// de mise en service clim : habilitation fluides du technicien (tâche 3.1),
// détecteur de fuites étalonné (tâche 3.2), attestation de capacité du coffre
// (tâche 3.3). docs/projets/pole-energie.md.
//
//   node scripts/verif-energie-controles-bloquants.mjs
//
// Contrôles (aucun réseau, aucune base ; DONNÉES FICTIVES écrites ici —
// exemple issu des tests, données fictives : techniciens « TECH-FICTIF-… »,
// détecteurs « DET-FICTIF-… », attestations « CAP-FICTIVE-… ») :
//   1. module pur : seuls imports les trois modules purs qui font foi, pas
//      d'horloge, pas de Supabase ; façade .js ;
//   2. tout conforme → signature permise ; chaque cas de blocage donne un
//      motif lisible ; une donnée absente est « non renseigné », jamais
//      « conforme » ; une lecture en échec bloque ;
//   3. les motifs viennent des modules 3.1, 3.2, 3.3 (aucun recalcul) ;
//   4. etatSignatureAvecControles : non vérifié = signature impossible ;
//   5. branchement dans BlocMiseEnServiceClim.jsx (affichage, revérification
//      au clic et avant l'enregistrement de la signature), module de données
//      en lecture seule, aucune migration, access.js non touché ; journal.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  controlesMiseEnService, controleHabilitation, controleOutillage, controleAttestation, ressourceDuTechnicien,
  etatSignatureAvecControles, VERIFICATION_EN_COURS, ETATS_CONTROLE,
} from "../src/Energie/controlesMiseEnService.mjs";
import { peutValiderMiseEnService } from "../src/Energie/habilitations.mjs";
import { peutMettreEnService as outillagePermet } from "../src/Energie/outillageFluides.mjs";
import { peutMettreEnService as coffrePermet } from "../src/Energie/coffreEntreprise.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
let nb = 0;
async function test(nom, f) {
  try { await f(); nb++; console.log(`  ok  ${nom}`); } catch (e) { process.exitCode = 1; console.error(`  ÉCHEC  ${nom}\n${e.stack || e}`); }
}

// ─── Données fictives (exemple issu des tests, données fictives) ────────────
const AUJ = "2026-12-17";
const RESSOURCES = [
  { id: "r1", nom: "TECH-FICTIF-A", nom_planning: "TECH-FICTIF-A", kind: "personne", actif: true },
  { id: "r2", nom: "TECH-FICTIF-B", nom_planning: "TECH-FICTIF-B", kind: "personne", actif: true },
  { id: "r3", nom: "HOMONYME-FICTIF", nom_planning: "HOMONYME-FICTIF", kind: "personne", actif: true },
  { id: "r4", nom: "HOMONYME-FICTIF", nom_planning: "HOMONYME-FICTIF", kind: "personne", actif: false },
  { id: "v1", nom: "TECH-FICTIF-A", nom_planning: "TECH-FICTIF-A", kind: "vehicule", actif: true },
];
const hab = (o) => ({ type: "aptitude_fluides", categorie: "A1", numero_attestation: "APT-FICTIVE-1", statut: "active", date_delivrance: "2025-01-10", date_fin_validite: "2028-01-01", ...o });
const HAB_OK = [hab({ resource_id: "r1" })];
const DET_OK = { id: "m1", code: "DET-FICTIF-1", nom: "Détecteur fictif", outillage_fluides: "detecteur_fuites", etat: "bon", manquant: false, date_dernier_etalonnage: "2026-06-01" };
const doc = (o) => ({ type_document: "attestation_capacite", numero: "CAP-FICTIVE-1", categorie: "A1 (FF + HC)", date_delivrance: "2024-01-15", date_fin_validite: "2028-12-31", remplace_par: null, ...o });
const DOC_OK = [doc({ id: "d1" })];
const base = { technicienNom: "TECH-FICTIF-A", ressources: RESSOURCES, habilitations: HAB_OK, outillage: [DET_OK], documents: DOC_OK, aujourdhui: AUJ, erreurs: {} };
const ctl = (o) => controlesMiseEnService({ ...base, ...o });
const etatDe = (r, id) => r.controles.find((c) => c.id === id);

console.log("verif-energie-controles-bloquants — exemple issu des tests, données fictives");

await test("1. module pur : imports limités, ni horloge ni Supabase, façade", () => {
  const src = lire("src/Energie/controlesMiseEnService.mjs");
  const code = sansCommentaires(src);
  const imports = [...code.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(imports, ["./coffreEntreprise.mjs", "./habilitations.mjs", "./outillageFluides.mjs"]);
  assert.doesNotMatch(code, /new Date|Date\.now|supabase|fetch\(|localStorage|window\./);
  assert.equal(lire("src/Energie/controlesMiseEnService.js").trim(), 'export * from "./controlesMiseEnService.mjs";');
});

await test("2a. tout conforme → signature permise, trois contrôles « conforme »", () => {
  const r = ctl({});
  assert.equal(r.possible, true);
  assert.deepEqual(r.controles.map((c) => c.etat), ["conforme", "conforme", "conforme"]);
  assert.deepEqual(r.blocages, []);
  assert.match(etatDe(r, "habilitation").motif, /TECH-FICTIF-A : Valide jusqu'au 01\/01\/2028/);
  assert.match(etatDe(r, "outillage").motif, /DET-FICTIF-1.*étalonnage à jour/);
  assert.match(etatDe(r, "attestation_capacite").motif, /CAP-FICTIVE-1/);
  for (const c of r.controles) assert.ok(ETATS_CONTROLE[c.etat]);
});

await test("2b. habilitation : technicien absent, inconnu, homonymes, sans attestation → non renseigné", () => {
  let c = etatDe(ctl({ technicienNom: "" }), "habilitation");
  assert.equal(c.etat, "non_renseigne"); assert.match(c.motif, /technicien non renseigné sur la fiche/);
  c = etatDe(ctl({ technicienNom: "INCONNU-FICTIF" }), "habilitation");
  assert.equal(c.etat, "non_renseigne"); assert.match(c.motif, /« INCONNU-FICTIF » ne figure pas parmi les collaborateurs du planning/);
  c = etatDe(ctl({ technicienNom: "HOMONYME-FICTIF" }), "habilitation");
  assert.equal(c.bloque, true); assert.match(c.motif, /plusieurs collaborateurs du planning s'appellent/);
  c = etatDe(ctl({ technicienNom: "TECH-FICTIF-B" }), "habilitation");
  assert.equal(c.etat, "non_renseigne");
  assert.match(c.motif, /Habilitation fluides de TECH-FICTIF-B non renseignée : aucune attestation d'aptitude fluides enregistrée/);
  // nom rapproché sans tenir compte des majuscules ni des espaces ; le véhicule homonyme est ignoré
  assert.equal(ressourceDuTechnicien("  tech-fictif-a ", RESSOURCES).ressource.id, "r1");
  // une attestation retirée ne compte pas : non renseignée
  c = etatDe(ctl({ habilitations: [hab({ resource_id: "r1", statut: "retiree", statut_motif: "fictif" })] }), "habilitation");
  assert.equal(c.etat, "non_renseigne");
});

await test("2c. habilitation : expirée, A2, sans date de fin, échéance proche", () => {
  let r = ctl({ habilitations: [hab({ resource_id: "r1", date_fin_validite: "2026-11-03" })] });
  let c = etatDe(r, "habilitation");
  assert.equal(r.possible, false); assert.equal(c.etat, "bloquant");
  assert.match(c.motif, /Habilitation de TECH-FICTIF-A : attestation d'aptitude A1 n° APT-FICTIVE-1 expirée \(fin de validité le 03\/11\/2026\)/);
  assert.ok(r.blocages.some((b) => /expirée \(fin de validité le 03\/11\/2026\)/.test(b)));
  c = etatDe(ctl({ habilitations: [hab({ resource_id: "r1", categorie: "A2" })] }), "habilitation");
  assert.equal(c.etat, "bloquant"); assert.match(c.motif, /catégorie A2 ; il faut la catégorie A1/);
  c = etatDe(ctl({ habilitations: [hab({ resource_id: "r1", date_fin_validite: null })] }), "habilitation");
  assert.equal(c.etat, "non_renseigne"); assert.match(c.motif, /date de validité non renseignée/);
  r = ctl({ habilitations: [hab({ resource_id: "r1", date_fin_validite: "2027-03-01" })] });
  c = etatDe(r, "habilitation");
  assert.equal(c.etat, "conforme"); assert.equal(r.possible, true);
  assert.match(c.avertissement, /échéance le 01\/03\/2027, à renouveler/);
  assert.ok(r.avertissements.length === 1);
});

await test("2d. outillage : aucun détecteur → non renseigné ; expiré, hors service, manquant → bloquant", () => {
  let c = etatDe(ctl({ outillage: [] }), "outillage");
  assert.equal(c.etat, "non_renseigne"); assert.match(c.motif, /aucun détecteur de fuites enregistré dans le module Matériel/);
  c = etatDe(ctl({ outillage: [{ ...DET_OK, outillage_fluides: "pompe_vide" }] }), "outillage");
  assert.equal(c.etat, "non_renseigne", "une pompe à vide ne remplace pas un détecteur");
  c = etatDe(ctl({ outillage: [{ ...DET_OK, date_dernier_etalonnage: null }] }), "outillage");
  assert.equal(c.etat, "non_renseigne"); assert.match(c.motif, /date d'étalonnage non renseignée/);
  c = etatDe(ctl({ outillage: [{ ...DET_OK, date_dernier_etalonnage: "2025-10-01" }] }), "outillage");
  assert.equal(c.etat, "bloquant"); assert.match(c.motif, /DET-FICTIF-1 Détecteur fictif \(étalonnage expiré depuis le 01\/10\/2026\)/);
  c = etatDe(ctl({ outillage: [{ ...DET_OK, etat: "hs" }] }), "outillage");
  assert.equal(c.etat, "bloquant"); assert.match(c.motif, /hors service/);
  c = etatDe(ctl({ outillage: [{ ...DET_OK, manquant: true }] }), "outillage");
  assert.equal(c.etat, "bloquant"); assert.match(c.motif, /manquant au dernier audit/);
  // un détecteur valable parmi d'autres suffit
  assert.equal(etatDe(ctl({ outillage: [{ ...DET_OK, etat: "hs", code: "DET-FICTIF-2" }, DET_OK] }), "outillage").etat, "conforme");
  // étalonnage à refaire bientôt : permis avec avertissement
  c = etatDe(ctl({ outillage: [{ ...DET_OK, date_dernier_etalonnage: "2026-01-01" }] }), "outillage");
  assert.equal(c.etat, "conforme"); assert.match(c.avertissement, /à refaire avant le 01\/01\/2027/);
});

await test("2e. attestation de capacité : absente → non renseigné ; expirée → « a expiré le 03/11/2026 »", () => {
  let c = etatDe(ctl({ documents: [] }), "attestation_capacite");
  assert.equal(c.etat, "non_renseigne"); assert.match(c.motif, /aucune attestation enregistrée dans le coffre administratif/);
  c = etatDe(ctl({ documents: [{ type_document: "kbis", numero: "KBIS-FICTIF", date_fin_validite: "2028-01-01" }] }), "attestation_capacite");
  assert.equal(c.etat, "non_renseigne", "un Kbis n'est pas une attestation de capacité");
  const r = ctl({ documents: [doc({ date_fin_validite: "2026-11-03" })] });
  c = etatDe(r, "attestation_capacite");
  assert.equal(r.possible, false); assert.equal(c.etat, "bloquant");
  assert.match(c.motif, /Attestation de capacité : l'attestation n° CAP-FICTIVE-1 a expiré le 03\/11\/2026/);
  c = etatDe(ctl({ documents: [doc({ date_fin_validite: null })] }), "attestation_capacite");
  assert.equal(c.etat, "non_renseigne"); assert.match(c.motif, /date d'échéance non renseignée/);
  c = etatDe(ctl({ documents: [doc({ numero: "" })] }), "attestation_capacite");
  assert.equal(c.etat, "non_renseigne"); assert.match(c.motif, /pas de numéro renseigné/);
  c = etatDe(ctl({ documents: [doc({ date_fin_validite: "2027-03-01" })] }), "attestation_capacite");
  assert.equal(c.etat, "conforme"); assert.match(c.avertissement, /à renouveler/);
});

await test("2f. lecture en échec ou date du jour absente → bloqué, jamais conforme", () => {
  const r = ctl({ ressources: [], habilitations: [], outillage: [], documents: [], erreurs: { habilitations: "réseau fictif", outillage: "réseau fictif", documents: "réseau fictif" } });
  assert.equal(r.possible, false);
  assert.deepEqual(r.controles.map((c) => c.etat), ["illisible", "illisible", "illisible"]);
  assert.match(r.blocages[0], /lecture impossible \(réseau fictif\)/);
  const sansDate = ctl({ aujourdhui: null });
  assert.equal(sansDate.possible, false);
  assert.ok(sansDate.controles.every((c) => c.bloque));
  // trois blocages en même temps : trois motifs
  assert.equal(ctl({ technicienNom: "TECH-FICTIF-B", outillage: [], documents: [] }).blocages.length, 3);
});

await test("3. motifs repris des modules 3.1, 3.2, 3.3 (aucun recalcul)", () => {
  const habs = [hab({ resource_id: "r1", date_fin_validite: "2026-11-03" })];
  assert.ok(controleHabilitation({ ...base, habilitations: habs }).motif.includes(peutValiderMiseEnService(habs, AUJ).raison.replace(/^Validation de la mise en service impossible : /, "").replace(/\.$/, "")));
  const outs = [{ ...DET_OK, date_dernier_etalonnage: "2025-10-01" }];
  assert.ok(controleOutillage({ outillage: outs, aujourdhui: AUJ }).motif.includes(outillagePermet(outs, AUJ).raison.replace(/^Mise en service bloquée : /, "").replace(/\.$/, "")));
  const docs = [doc({ date_fin_validite: "2026-11-03" })];
  assert.ok(controleAttestation({ documents: docs, aujourdhui: AUJ }).motif.includes(coffrePermet(docs, AUJ).attestation.raison));
});

await test("4. état de signature : non vérifié = impossible ; blocages ajoutés aux raisons", () => {
  const ok = { possible: true, raisons: [], manquants: [] };
  let e = etatSignatureAvecControles(ok, null);
  assert.equal(e.possible, false); assert.deepEqual(e.raisons, [VERIFICATION_EN_COURS]);
  e = etatSignatureAvecControles(ok, ctl({ documents: [] }));
  assert.equal(e.possible, false); assert.match(e.raisons[0], /^Attestation de capacité non renseignée/);
  e = etatSignatureAvecControles(ok, ctl({}));
  assert.equal(e.possible, true); assert.deepEqual(e.raisons, []);
  e = etatSignatureAvecControles({ possible: false, raisons: ["champs manquants : technicien"], manquants: ["technicien"] }, ctl({}));
  assert.equal(e.possible, false); assert.deepEqual(e.raisons, ["champs manquants : technicien"]);
  assert.equal(etatSignatureAvecControles(null, ctl({})), null);
});

await test("5. branchement : fiche, module de données en lecture seule, aucune migration, access.js, journal", () => {
  const bloc = lire("src/Renovation/BlocMiseEnServiceClim.jsx");
  assert.match(bloc, /import \{ controlesMiseEnService, etatSignatureAvecControles, ETATS_CONTROLE \} from "\.\.\/Energie\/controlesMiseEnService\.js";/);
  assert.match(bloc, /import \{ chargerDonneesControles \} from "\.\.\/Energie\/controlesMiseEnServiceDonnees\.js";/);
  assert.match(bloc, /import \{ dateDuJour \} from "\.\/dateDuJour\.js";/);
  assert.match(bloc, /etatSignatureAvecControles\(etatSignature\(\{ ligne: edition\.ligne, fiche: f, clientErreur \}\), controles\)/);
  assert.match(bloc, /technicienNom: nomTechnicienEnregistre/, "contrôle sur le technicien de la fiche ENREGISTRÉE");
  assert.match(bloc, /data-controles-bloquants/);
  assert.match(bloc, /Contrôles réglementaires avant signature/);
  assert.match(bloc, /onClick=\{faireSigner\}/, "revérification au clic sur « Faire signer le client »");
  assert.match(bloc, /const signerEnBase = async \(signatureClient, signatureTechnicien\) => \{\s*const ctl = await verifierControles\([^)]*\);\s*if \(!ctl\.possible\) return "Signature impossible : "/, "revérification juste avant l'enregistrement");
  assert.doesNotMatch(sansCommentaires(bloc), /supabase/);
  const donnees = sansCommentaires(lire("src/Energie/controlesMiseEnServiceDonnees.js"));
  assert.doesNotMatch(donnees, /\.insert\(|\.update\(|\.upsert\(|\.delete\(|\.rpc\(|storage/, "lecture seule");
  assert.match(donnees, /chargerRessources\(\), chargerHabilitations\(\), chargerOutillageFluides\(\), chargerDocuments\(\)/);
  assert.match(donnees, /\.from\("materiel"\)/);
  const migrations = readdirSync(join(racine, "supabase/migrations")).filter((f) => /controle|bloquant/i.test(f));
  assert.deepEqual(migrations, [], "aucune migration pour cette tâche (contrôle à l'écran)");
  assert.doesNotMatch(lire("src/access.js"), /controlesMiseEnService|controles-bloquants/);
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /titre: "Profero Énergie : une mise en service non conforme ne peut plus être signée"/);
});

if (process.exitCode) console.error("verif-energie-controles-bloquants : ÉCHEC");
else console.log(`verif-energie-controles-bloquants : OK (${nb} contrôles — exemple issu des tests, données fictives)`);
