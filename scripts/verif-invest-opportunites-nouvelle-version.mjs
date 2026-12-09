#!/usr/bin/env node
// Vérifie la tâche 3e du projet « Opportunités — réseaux sociaux » : « Préparer
// une nouvelle version » à la demande (sans changement du bien) depuis une
// opportunité validée ou en commercialisation, réservé à admin / super_admin /
// direction ; le cas « à actualiser » reste ouvert comme avant ; statut
// résultant « en préparation » (page publique et diffusions bloquées) ; version
// validée jamais modifiée ; événement « nouvelle_version » avec son motif.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-nouvelle-version.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  STATUTS, STATUTS_NOUVELLE_VERSION, STATUT_APRES_NOUVELLE_VERSION, verifierNouvelleVersion, peutPreparerNouvelleVersion,
  detailEvenementNouvelleVersion, confirmationNouvelleVersion, rappelsNouvelleVersion, LIBELLES_MOTIFS_NOUVELLE_VERSION,
} from "../src/Invest/opportunites/transitions.mjs";
import { nomsInteretsActifs } from "../src/Invest/opportunites/interets.mjs";
import { peutDiffuser } from "../src/Invest/opportunites/registre.mjs";
import { peutActiverPagePublique } from "../src/Invest/opportunites/pagePubliqueFigee.mjs";

let ok = 0;
const test = (nom, f) => { f(); ok++; console.log(`  ok  ${nom}`); };
const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const JOUR = "2026-12-09";
const opp = (statut, patch = {}) => ({ id: "opp-fictive-3e", statut, version_courante_id: "v1", a_actualiser: false, ecarts: [], ...patch });
const VALIDATEURS = ["admin", "direction", "super_admin", "Super Admin"];
const AUTRES = ["commercial", "conseiller", "", null];

test("1. à la demande : autorisé depuis « validée » et « en commercialisation » pour admin, direction, super_admin", () => {
  assert.deepEqual([...STATUTS_NOUVELLE_VERSION], ["validee", "en_commercialisation"]);
  for (const statut of STATUTS_NOUVELLE_VERSION) for (const role of VALIDATEURS) {
    const r = verifierNouvelleVersion(opp(statut), { role });
    assert.equal(r.ok, true, `${statut} / ${role}`);
    assert.equal(r.motif, "a_la_demande");
    assert.equal(peutPreparerNouvelleVersion(opp(statut), { role }), true);
  }
});

test("2. à la demande : refusé pour commercial, conseiller, rôle absent (raison lisible)", () => {
  for (const statut of STATUTS_NOUVELLE_VERSION) for (const role of AUTRES) {
    const r = verifierNouvelleVersion(opp(statut), { role });
    assert.equal(r.ok, false, `${statut} / ${role}`);
    assert.match(r.raisons.join(" "), /administrateur et à la direction/);
  }
  assert.equal(peutPreparerNouvelleVersion(opp("validee")), false, "sans rôle : rien à la demande");
});

test("3. refusé depuis tout autre statut (réservée, convertie, suspendue, archivée, en préparation…), même pour l'admin et même « à actualiser »", () => {
  const refuses = STATUTS.filter((s) => !STATUTS_NOUVELLE_VERSION.includes(s));
  for (const s of ["reservee", "convertie", "suspendue", "archivee", "en_preparation", "a_preparer", "en_attente_validation"]) assert.ok(refuses.includes(s));
  for (const statut of refuses) for (const a_actualiser of [false, true]) {
    const r = verifierNouvelleVersion(opp(statut, { a_actualiser }), { role: "admin" });
    assert.equal(r.ok, false, statut);
    assert.match(r.raisons[0], /validée ou en commercialisation/);
  }
  assert.equal(verifierNouvelleVersion(null, { role: "admin" }).ok, false);
});

test("4. cas « à actualiser » toujours autorisé, comme avant (tous rôles, motif « actualisation »)", () => {
  for (const statut of STATUTS_NOUVELLE_VERSION) for (const role of [...VALIDATEURS, ...AUTRES]) {
    const r = verifierNouvelleVersion(opp(statut, { a_actualiser: true }), { role });
    assert.equal(r.ok, true, `${statut} / ${role}`);
    assert.equal(r.motif, "actualisation");
  }
  assert.equal(peutPreparerNouvelleVersion(opp("validee", { a_actualiser: true })), true, "ancien appel sans rôle inchangé");
});

test("5. statut résultant « en préparation » : diffusion et page publique bloquées jusqu'à la validation", () => {
  assert.equal(STATUT_APRES_NOUVELLE_VERSION, "en_preparation");
  const apres = opp(STATUT_APRES_NOUVELLE_VERSION);
  const supports = [{ id: "s1", version_id: "v1", diffusable: true }];
  const d = peutDiffuser({ opportunite: apres, supports, aujourdhui: JOUR, version: { valide_jusquau: "2026-12-31" } });
  assert.equal(d.ok, false);
  assert.match(d.raisons.join(" "), /validée ou en commercialisation/);
  const p = peutActiverPagePublique({ opportunite: apres, version: { id: "v1", donnees_publiques: { titre: "Fictif" }, validee_le: "2026-12-01T10:00:00Z", valide_jusquau: "2026-12-31" }, aujourdhui: JOUR });
  assert.equal(p.ok, false);
  assert.match(p.raisons.join(" "), /en commercialisation/);
  const api = lire("api/_lib/opportunitePublique.js");
  assert.ok(api.includes(`opp.statut !== "en_commercialisation") return INTROUVABLE`), "la page publique ne sert qu'une opportunité en commercialisation");
});

test("6. événement du journal : motif « à la demande » ou « actualisation », statut de départ", () => {
  const e = detailEvenementNouvelleVersion({ opp: opp("en_commercialisation"), numero: 2, depuis: 1, motif: "a_la_demande" });
  assert.deepEqual(e, { version: 2, depuis: 1, motif: "a_la_demande", statut_avant: "en_commercialisation" });
  assert.equal(e.de, undefined, "pas de clés de/vers : le journal ne l'affiche pas comme un changement de statut");
  assert.equal(LIBELLES_MOTIFS_NOUVELLE_VERSION.a_la_demande, "à la demande");
  assert.match(LIBELLES_MOTIFS_NOUVELLE_VERSION.actualisation, /actualisation/);
});

test("7. confirmation : interruption de la commercialisation et intéressés actifs (liste illisible dite, jamais « aucun »)", () => {
  const cv = confirmationNouvelleVersion(opp("validee"));
  assert.match(cv, /version validée reste intacte/);
  assert.ok(!/commercialisation est interrompue/.test(cv));
  const interets = [
    { prospect_id: "p1", statut_commercial: "qualifie" }, { client_id: "c1", statut_commercial: "reserve" },
    { prospect_id: "p2", statut_commercial: "perdu" }, { client_id: "c2", statut_commercial: "converti" },
  ];
  const prospects = new Map([["p1", { prenom: "Alice", nom: "Fictive" }], ["p2", { prenom: "Bob", nom: "Fictif" }]]);
  const clients = new Map([["c1", { prenom: "Chloé", nom: "Exemple" }], ["c2", { prenom: "David", nom: "Exemple" }]]);
  const noms = nomsInteretsActifs(interets, prospects, clients);
  assert.deepEqual(noms, ["Alice Fictive", "Chloé Exemple"]);
  const cc = confirmationNouvelleVersion(opp("en_commercialisation"), { nomsInteressesActifs: noms });
  assert.match(cc, /commercialisation est interrompue/);
  assert.match(cc, /Intéressés actifs \(2\) : Alice Fictive, Chloé Exemple/);
  assert.match(confirmationNouvelleVersion(opp("en_commercialisation"), { nomsInteressesActifs: null }), /illisible/);
  assert.match(confirmationNouvelleVersion(opp("en_commercialisation"), { nomsInteressesActifs: [] }), /Aucun intéressé actif/);
  assert.equal(rappelsNouvelleVersion(opp("validee"), 2).length, 1);
  assert.match(rappelsNouvelleVersion(opp("en_commercialisation"), 2).join(" "), /Commercialisation interrompue/);
});

test("8. écriture : nouvelle ligne de version, la version validée n'est jamais modifiée ; contrôle avant écriture", () => {
  const d = lire("src/Invest/opportunites/detailOpportunite.js");
  const corps = d.slice(d.indexOf("export async function preparerNouvelleVersion"), d.indexOf("export async function validerVersion"));
  assert.ok(/const autorisation = verifierNouvelleVersion\(opp, \{ role: utilisateur\?\.role \}\);\s*if \(!autorisation\.ok\) return/.test(corps), "refus avant toute écriture");
  assert.ok(corps.includes(`.from("invest_opportunite_versions")\n    .insert(`), "nouvelle version insérée");
  assert.ok(!/invest_opportunite_versions"\)[\s\S]{0,40}\.update\(/.test(corps), "aucune mise à jour d'une version existante");
  assert.ok(corps.includes(".update({ statut: STATUT_APRES_NOUVELLE_VERSION })"), "seul le statut de l'opportunité change");
  assert.ok(corps.includes("motif: autorisation.motif"), "motif inscrit au journal");
});

test("9. écran : bouton « à la demande » dans « Statut et actions », sans doublon avec le bandeau « à actualiser »", () => {
  const jsx = lire("src/Invest/opportunites/DetailOpportunite.jsx");
  assert.ok(jsx.includes(`const boutonNvDemande = nvDemande.ok && nvDemande.motif === "a_la_demande";`), "jamais affiché quand le bien a changé");
  assert.ok(jsx.includes("onClick={nouvelleVersionDemande}>Préparer une nouvelle version</button>"));
  assert.ok(jsx.includes("window.confirm(confirmationNouvelleVersion(opp, { nomsInteressesActifs: noms }))"), "confirmation");
  const statut = jsx.slice(jsx.indexOf(`titre="Statut et actions"`), jsx.indexOf(`data-section="photos"`));
  assert.ok(statut.includes("boutonNvDemande &&"));
  assert.ok(jsx.includes("LIBELLES_MOTIFS_NOUVELLE_VERSION[e.detail?.motif]"), "motif lisible au journal");
});

test("10. aucune migration ajoutée, aucun changement de droits", () => {
  const fichiers = readdirSync(new URL("../supabase/migrations", import.meta.url));
  assert.deepEqual(fichiers.filter((f) => /nouvelle_version|nouvelle-version/.test(f)), []);
});

console.log(`\n${ok} contrôles réussis (exemple issu des tests, données fictives).`);
