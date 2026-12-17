// Vérifie l'étude de découpe d'un bien AVANT l'achat et la reprise de la visite
// terrain dans Profero Plan (projet docs/projets/visite-terrain-plan-decoupe.md,
// tâche 5) :
//  - module pur src/Division/visite/repriseVisite.mjs : biens (recherche,
//    archivés exclus), nom d'étude « Découpe — <référence> », détection de la
//    colonne absente (base pas encore à jour) ;
//  - correspondance visite → étude : fiche du bâtiment (BUILDING), réponses
//    « tous niveaux » (LEVEL), niveaux du relevé laser ; JAMAIS d'écrasement
//    d'une saisie de l'étude ; hauteur non mesurée = inconnue (null) ;
//  - reprise de bout en bout (src/Division/donnees/repriseDonnees.js) sur un
//    client Supabase factice en mémoire : chemins d'écriture de Profero Plan,
//    nouvelle version de fiche (ajout seul), rien d'écrasé, deuxième reprise
//    sans effet ;
//  - branchements : Profero Plan (choix « Un bien (avant achat) », message
//    d'attente de la base), fiche du bien (bouton réservé aux rôles de Profero
//    Plan), App.jsx, import DXF présélectionné sans lancement automatique,
//    journal des MAJ.
//
// Exemples issus des tests, données fictives : biens, références, adresses,
// niveaux et fichiers ci-dessous sont inventés. Aucun réseau, aucune base,
// aucune dépendance npm.
//   node scripts/verif-plan-reprise-visite.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as R from "../src/Division/visite/repriseVisite.mjs";
import * as EP from "../src/espacesPortail.mjs";
import { FIELDS } from "../src/Division/releve/catalogue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
let n = 0;
const test = async (nom, f) => { await f(); n++; console.log("ok -", nom); };

// Exemple issu des tests, données fictives.
const BIEN_ID = "11111111-2222-4333-8444-555555555555";
const chemin = (niv, ext = "dxf") => `biens/${BIEN_ID}/releve/${niv}_1797416571000.${ext}`;
const bienFictif = (mv = {}) => ({
  id: BIEN_ID, reference_interne: "REF-FICTIVE-7", adresse: "3 rue Imaginaire", code_postal: "75000", ville: "Ville-Test",
  visite_data: { mode_visite_terrain: mv },
});
const VISITE = {
  releve_technique: {
    version: 1, catalogue: "1.0.0",
    batiment: {
      building_type: { value: "IMMEUBLE_COLLECTIF", status: "KNOWN" },
      ownership: { value: "MONOPROPRIETE", status: "TO_CONFIRM" },
      levels_count: { value: 3, status: "KNOWN" },
      heating: { value: "COLLECTIF", status: "KNOWN" },
    },
    niveaux: { tous: { floor_structure: { value: "BOIS", status: "KNOWN" }, target_units: { value: 4, status: "TO_CONFIRM" } } },
  },
  releve_laser: {
    version: 1,
    niveaux: [
      { id: "n1797416571000", libelle: "RDC", ordre: 0, hsp_m: 2.55, hsp_statut: "mesuree",
        fichiers: { dxf: { chemin: chemin("n1797416571000"), nom: "rdc.dxf" }, pdf: null } },
      { id: "n1797416572000", libelle: "R+1", ordre: 1, hsp_m: null, hsp_statut: "inconnue",
        fichiers: { dxf: { chemin: chemin("n1797416572000"), nom: "r1.dxf" }, pdf: null } },
      { id: "n1797416573000", libelle: "Combles", ordre: 2, hsp_m: 2.5, hsp_statut: "inconnue", fichiers: { dxf: null, pdf: null } },
    ],
  },
};

// ── 1. Biens, nom d'étude, base pas encore à jour ────────────────────────────
await test("colonne invest_bien_id absente reconnue (42703, PGRST204, message) ; autres erreurs non", () => {
  assert.ok(R.colonneBienAbsente({ code: "42703", erreur: "column division_etudes.invest_bien_id does not exist" }));
  assert.ok(R.colonneBienAbsente({ code: "PGRST204", erreur: "Could not find the 'invest_bien_id' column" }));
  assert.ok(R.colonneBienAbsente({ code: null, erreur: "column division_etudes.invest_bien_id does not exist" }));
  assert.ok(!R.colonneBienAbsente({ code: "42501", erreur: "permission denied" }));
  assert.ok(!R.colonneBienAbsente({}));
  assert.equal(R.MSG_BASE_A_METTRE_A_JOUR, "Étude avant achat : en attente de mise à jour de la base");
});
await test("biens : archivés exclus, recherche par référence / adresse / ville sans accents, tri", () => {
  const biens = [
    { id: "a", reference_interne: "REF-B", adresse: "1 rue des Écoles", ville: "Lyon" },
    { id: "b", reference_interne: "REF-A", adresse: "2 place Fictive", ville: "Évry" },
    { id: "c", reference_interne: "REF-C", adresse: "9 rue des écoles", archive_le: "2026-12-01" },
  ];
  assert.deepEqual(R.filtrerBiens(biens).map((b) => b.id), ["b", "a"]);
  assert.deepEqual(R.filtrerBiens(biens, "ecoles").map((b) => b.id), ["a"]);
  assert.deepEqual(R.filtrerBiens(biens, "evry").map((b) => b.id), ["b"]);
  assert.deepEqual(R.filtrerBiens(biens, "ref-a fictive").map((b) => b.id), ["b"]);
  assert.deepEqual(R.filtrerBiens(null), []);
});
await test("nouvelle étude d'un bien : nom « Découpe — <référence> », adresse du bien", () => {
  assert.equal(R.nomEtudeBien(bienFictif()), "Découpe — REF-FICTIVE-7");
  assert.equal(R.adresseBien(bienFictif()), "3 rue Imaginaire, 75000 Ville-Test");
  assert.equal(R.nomEtudeBien({ adresse: "5 allée Test" }), "Découpe — 5 allée Test");
  assert.equal(R.libelleBien({}), "Bien sans référence");
});
await test("études d'un chantier + études d'avant l'achat de son bien : fusionnées sans doublon, plus récentes d'abord", () => {
  const f = R.fusionnerEtudes([{ id: "1", created_at: "2026-12-01" }], [{ id: "2", created_at: "2026-12-10" }, { id: "1", created_at: "2026-12-01" }]);
  assert.deepEqual(f.map((e) => e.id), ["2", "1"]);
});

// ── 2. Correspondance visite → étude ─────────────────────────────────────────
await test("visite absente (anciennes visites) : relevés vides, rien à reprendre", () => {
  const v = R.visiteDuBien({ id: BIEN_ID, visite_data: {} });
  assert.deepEqual(v.releveTechnique.batiment, {});
  assert.deepEqual(v.releveLaser.niveaux, []);
  const a = R.apercuReprise({ bien: { id: BIEN_ID } });
  assert.ok(a.vide);
});
await test("fiche : seuls les champs vides de l'étude sont repris ; une saisie de l'étude n'est jamais écrasée", () => {
  const etude = {
    heating: { value: "INDIVIDUEL_GAZ", status: "KNOWN" },         // saisi dans l'étude → conservé
    ownership: { value: null, status: "UNKNOWN" },                    // vide → repris
    levels_count: { value: null, status: "TO_CONFIRM" },              // « à confirmer » choisi dans l'étude → conservé
  };
  const c = R.completerFiche(etude, VISITE.releve_technique.batiment, "BUILDING");
  assert.deepEqual(Object.keys(c.data).sort(), ["building_type", "ownership"]);
  assert.deepEqual(c.data.ownership, { value: "MONOPROPRIETE", status: "TO_CONFIRM" }, "l'état « à confirmer » de la visite est gardé");
  assert.deepEqual(c.conserves.sort(), ["heating", "levels_count"]);
  assert.equal(etude.heating.value, "INDIVIDUEL_GAZ", "l'étude n'est pas modifiée");
});
await test("fiche : mauvaise portée, champ inconnu ou réponse vide de la visite ignorés", () => {
  const c = R.completerFiche({}, { floor_structure: { value: "BOIS", status: "KNOWN" }, champ_invente: { value: 1 },
    heating: { value: null, status: "UNKNOWN" } }, "BUILDING");
  assert.deepEqual(c.data, {});
  const l = R.completerFiche({}, VISITE.releve_technique.niveaux.tous, "LEVEL");
  assert.deepEqual(Object.keys(l.data).sort(), ["floor_structure", "target_units"]);
  for (const k of Object.keys(l.data)) assert.equal(FIELDS[k].scope, "LEVEL");
});
await test("niveaux : libellé, ordre, hauteur seulement si MESURÉE (sinon vide = inconnue), DXF proposé", () => {
  const r = R.rapprocherNiveaux(VISITE.releve_laser, [], {}, BIEN_ID);
  assert.deepEqual(r.map((x) => [x.libelle, x.action, x.hspM, x.formulaire.hsp, x.importPropose]), [
    ["RDC", "creer", 2.55, "2,55", true],
    ["R+1", "creer", null, "", true],
    ["Combles", "creer", null, "", false], // 2,50 non mesurée : jamais reprise
  ]);
  const v = R.valeursNiveau(r[1].formulaire);
  assert.ok(v.ok && v.valeurs.hspM === null && v.valeurs.altitudeM === null && v.valeurs.epaisseurPlancherM === null);
  assert.equal(R.valeursNiveau(r[0].formulaire).valeurs.hspM, 2.55);
});
await test("niveaux : un niveau déjà présent (même libellé) n'est pas recréé ; hauteur complétée seulement si vide ; pas de DXF si plan déjà là", () => {
  const existants = [
    { id: "N-rdc", batiment_id: "B", libelle: " rdc ", hsp_m: 2.7 },
    { id: "N-r1", batiment_id: "B", libelle: "R + 1", hsp_m: null },
  ];
  const r = R.rapprocherNiveaux(VISITE.releve_laser, existants, { "N-rdc": { version: 3 } }, BIEN_ID);
  assert.deepEqual(r.map((x) => [x.libelle, x.action, x.niveauId, x.completerHsp, x.importPropose]), [
    ["RDC", "existant", "N-rdc", false, false], // hauteur 2,70 de l'étude gardée ; plan déjà importé
    ["R+1", "existant", "N-r1", false, true],   // hauteur vide mais visite non mesurée : rien
    ["Combles", "creer", null, false, false],
  ]);
  const autre = R.rapprocherNiveaux({ niveaux: [{ ...VISITE.releve_laser.niveaux[0], fichiers: { dxf: { chemin: "biens/99999999-2222-4333-8444-555555555555/releve/n1797416571000_1797416571000.dxf", nom: "x.dxf" } } }] }, [], {}, BIEN_ID);
  assert.equal(autre[0].dxf, null, "fichier d'un autre bien refusé");
});
await test("aperçu : bâtiment créé seulement si l'étude n'en a aucun", () => {
  const a = R.apercuReprise({ bien: bienFictif(VISITE) });
  assert.equal(a.batiment.creer, R.LIBELLE_BATIMENT_REPRISE);
  assert.equal(a.ficheBatiment.repris.length, 4);
  const b = R.apercuReprise({ bien: bienFictif(VISITE), batiments: [{ id: "B" }], niveaux: [{ id: "N", batiment_id: "B", libelle: "RDC", hsp_m: null }] });
  assert.equal(b.batiment.creer, null);
  assert.equal(b.niveaux[0].completerHsp, true);
});
await test("résumé lisible de la reprise", () => {
  const l = R.resumeReprise({ batimentCree: "Bâtiment principal", ficheBatiment: { repris: ["heating"], conserves: ["ownership"] },
    niveauxCrees: ["RDC"], niveauxExistants: ["R+1"], hspCompletees: ["RDC"], niveauxSansHsp: ["R+1"], fichesNiveaux: { repris: 2, conserves: 1 }, dxfProposes: 1, erreurs: [] });
  const t = l.join("\n");
  for (const m of ["Bâtiment principal", FIELDS.heating.label, "conservé tel quel", "Niveaux créés : RDC", "non recréés : R+1",
    "laissée inconnue", "Importer le plan de la visite"]) assert.ok(t.includes(m), m);
});

// ── 3. Reprise de bout en bout sur un client factice ─────────────────────────
function clientFactice(tables) {
  let seq = 0;
  const from = (table) => {
    const etat = { op: "select", filtres: [], ligne: null, maj: null, ordre: [], limite: null };
    const lignes = () => (tables[table] ||= []);
    const filtrer = () => lignes().filter((l) => etat.filtres.every(([k, v, mode]) => (mode === "is" ? (l[k] ?? null) === v : l[k] === v)));
    const executer = () => {
      if (etat.op === "insert") {
        const l = { id: `${table}-${++seq}`, created_at: `2026-12-16T00:00:${String(seq).padStart(2, "0")}`, ...etat.ligne };
        if (table === "division_fiches_releve" && lignes().some((x) => x.portee === l.portee && x.version === l.version
          && (x.batiment_id ?? null) === (l.batiment_id ?? null) && (x.niveau_id ?? null) === (l.niveau_id ?? null))) {
          return { data: null, error: { code: "23505", message: "duplicate key" } };
        }
        lignes().push(l);
        return { data: [l], error: null };
      }
      if (etat.op === "update") {
        const touchees = filtrer();
        for (const l of touchees) Object.assign(l, etat.maj);
        return { data: touchees, error: null };
      }
      let r = filtrer().slice();
      for (const [k, asc] of etat.ordre.slice().reverse()) r.sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (asc ? 1 : -1));
      if (etat.limite !== null) r = r.slice(0, etat.limite);
      return { data: r, error: null };
    };
    const q = {
      select: () => q, eq: (k, v) => { etat.filtres.push([k, v]); return q; }, is: (k, v) => { etat.filtres.push([k, v, "is"]); return q; },
      order: (k, o = {}) => { etat.ordre.push([k, o.ascending !== false]); return q; }, limit: (n) => { etat.limite = n; return q; },
      insert: (l) => { etat.op = "insert"; etat.ligne = JSON.parse(JSON.stringify(l)); return q; },
      update: (m) => { etat.op = "update"; etat.maj = m; return q; },
      single: () => Promise.resolve((({ data, error }) => ({ data: data ? data[0] || null : null, error }))(executer())),
      maybeSingle: () => Promise.resolve((({ data, error }) => ({ data: data ? data[0] || null : null, error }))(executer())),
      then: (ok, ko) => Promise.resolve(executer()).then(ok, ko),
    };
    return q;
  };
  return { from };
}
const { reprendreVisite, lireApercuReprise } = await import("../src/Division/donnees/repriseDonnees.js");

await test("reprise sur une étude vide : bâtiment, fiche du bâtiment, 3 niveaux (HSP mesurée seulement), fiches des niveaux", async () => {
  const tables = {};
  const client = clientFactice(tables);
  const etude = { id: "E1", chantier_id: null, invest_bien_id: BIEN_ID };
  const r = await reprendreVisite(client, { etude, bien: bienFictif(VISITE) });
  assert.equal(r.erreur, null);
  assert.deepEqual(r.bilan.erreurs, []);
  assert.equal(tables.division_batiments.length, 1);
  assert.equal(r.bilan.batimentCree, R.LIBELLE_BATIMENT_REPRISE);
  assert.deepEqual(tables.division_niveaux.map((x) => [x.libelle, x.hsp_m, x.ordre, x.altitude_m]), [["RDC", 2.55, 0, null], ["R+1", null, 1, null], ["Combles", null, 2, null]]);
  const fb = tables.division_fiches_releve.filter((f) => f.portee === "BUILDING");
  assert.equal(fb.length, 1);
  assert.equal(fb[0].version, 1);
  assert.equal(fb[0].origine, "SAVE");
  assert.deepEqual(fb[0].donnees.heating, { value: "COLLECTIF", status: "KNOWN" });
  const fl = tables.division_fiches_releve.filter((f) => f.portee === "LEVEL");
  assert.equal(fl.length, 3);
  assert.ok(fl.every((f) => f.donnees.floor_structure?.value === "BOIS" && f.donnees.target_units?.status === "TO_CONFIRM"));
  assert.equal(r.bilan.dxfProposes, 2);
  assert.deepEqual(r.bilan.niveauxSansHsp, ["R+1", "Combles"]);
});
await test("reprise sur une étude déjà saisie : rien n'est écrasé, nouvelle version de fiche (ajout seul), deuxième reprise sans effet", async () => {
  const tables = {
    division_batiments: [{ id: "B", etude_id: "E2", libelle: "Bâtiment A", created_at: "2026-12-01" }],
    division_niveaux: [{ id: "N-rdc", etude_id: "E2", batiment_id: "B", libelle: "RDC", hsp_m: 2.7, ordre: 0, altitude_m: 0, created_at: "2026-12-01" }],
    division_fiches_releve: [{ id: "F1", etude_id: "E2", portee: "BUILDING", batiment_id: "B", niveau_id: null, version: 1, version_parent: 0,
      pile_retablir: [], origine: "SAVE", donnees: { heating: { value: "INDIVIDUEL_GAZ", status: "KNOWN" } }, rattachement: null, created_at: "2026-12-01" }],
    division_versions_plan: [{ niveau_id: "N-rdc", etude_id: "E2", version: 1 }],
  };
  const avant = JSON.stringify({ b: tables.division_batiments, n: tables.division_niveaux[0], f: tables.division_fiches_releve[0] });
  const client = clientFactice(tables);
  const etude = { id: "E2", chantier_id: "CH-1", invest_bien_id: BIEN_ID };
  const ap = await lireApercuReprise(client, { etude, bien: bienFictif(VISITE) });
  assert.equal(ap.erreur, null);
  assert.deepEqual(ap.apercu.ficheBatiment.conserves, ["heating"]);
  const r = await reprendreVisite(client, { etude, bien: bienFictif(VISITE) });
  assert.deepEqual(r.bilan.erreurs, []);
  assert.equal(JSON.stringify({ b: tables.division_batiments, n: tables.division_niveaux[0], f: tables.division_fiches_releve[0] }), avant,
    "bâtiment, niveau RDC (hauteur 2,70) et première version de fiche inchangés");
  const fb = tables.division_fiches_releve.filter((f) => f.portee === "BUILDING").sort((a, b) => a.version - b.version);
  assert.equal(fb.length, 2);
  assert.equal(fb[1].version, 2);
  assert.deepEqual(fb[1].donnees.heating, { value: "INDIVIDUEL_GAZ", status: "KNOWN" }, "chauffage de l'étude conservé dans la nouvelle version");
  assert.deepEqual(fb[1].donnees.building_type, { value: "IMMEUBLE_COLLECTIF", status: "KNOWN" });
  assert.deepEqual(r.bilan.niveauxExistants, ["RDC"]);
  assert.deepEqual(r.bilan.niveauxCrees, ["R+1", "Combles"]);
  assert.equal(r.bilan.dxfProposes, 1, "RDC a déjà un plan : seul R+1 se voit proposer le DXF");
  const nbFiches = tables.division_fiches_releve.length, nbNiveaux = tables.division_niveaux.length;
  const r2 = await reprendreVisite(client, { etude, bien: bienFictif(VISITE) });
  assert.deepEqual(r2.bilan.ficheBatiment.repris, []);
  assert.deepEqual(r2.bilan.niveauxCrees, []);
  assert.equal(tables.division_fiches_releve.length, nbFiches, "deuxième reprise : aucune nouvelle version");
  assert.equal(tables.division_niveaux.length, nbNiveaux, "deuxième reprise : aucun niveau créé");
});

// ── 4. Branchements ──────────────────────────────────────────────────────────
await test("ouverture de Profero Plan sur un bien : demande rangée puis lue une fois, identifiant contrôlé", () => {
  const m = new Map();
  const st = { setItem: (k, v) => m.set(k, v), getItem: (k) => m.get(k) ?? null, removeItem: (k) => m.delete(k) };
  assert.ok(!EP.demanderPlanPourBien(st, "pas-un-uuid"));
  assert.ok(EP.demanderPlanPourBien(st, BIEN_ID));
  assert.equal(EP.lireDemandePlanBien(st), BIEN_ID);
  EP.effacerDemandePlanBien(st);
  assert.equal(EP.lireDemandePlanBien(st), null);
  assert.ok(!EP.demanderPlanPourBien(null, BIEN_ID));
});
await test("fiche du bien : bouton « Étudier la découpe dans Profero Plan » réservé aux rôles de Profero Plan, visite enregistrée avant", () => {
  const B = lire("src/Invest/Biens.jsx");
  const i = B.indexOf("Étudier la découpe dans Profero Plan");
  assert.ok(i > 0);
  const bloc = B.slice(B.lastIndexOf("aAccesProferoPlan(profil) &&", i), i);
  assert.ok(bloc.length > 0 && bloc.length < 1200, "bouton sous aAccesProferoPlan(profil)");
  assert.ok(/save\(\{ silent:true \}\)/.test(bloc) && /demanderPlanPourBien\(stockage, bien\.id\)/.test(bloc) && /EVT_OUVRIR_PLAN_BIEN/.test(bloc));
  assert.ok(B.indexOf("<PretPlanDecoupeCard") < i, "à côté de la carte « Prêt pour Plan et Découpe »");
  assert.ok(/from\("division_etudes"\)\.select\("id"\)\.eq\("invest_bien_id", id\)/.test(B), "suppression d'un bien : étude de découpe vérifiée avant");
  for (const r of ["admin", "conducteur", "commercial", "comptable", "charge_affaires"]) assert.ok(EP.aAccesProferoPlan({ role: r }));
  assert.ok(!EP.aAccesProferoPlan({ role: "ouvrier" }) && !EP.aAccesProferoPlan({ role: "super_admin" }));
});
await test("App.jsx : l'événement ouvre Profero Plan seulement si le rôle y donne droit", () => {
  const A = lire("src/App.jsx");
  assert.ok(/import \{ EVT_OUVRIR_PLAN_BIEN \} from "\.\/espacesPortail\.mjs";/.test(A));
  assert.ok(/const ouvrir = \(\) => \{ if \(aAccesProferoPlan\(profil\)\) setAuthState\(BRANCHE_PLAN\); \};/.test(A));
  assert.ok(/window\.addEventListener\(EVT_OUVRIR_PLAN_BIEN, ouvrir\)/.test(A) && /window\.removeEventListener\(EVT_OUVRIR_PLAN_BIEN, ouvrir\)/.test(A));
});
await test("Profero Plan : une seule liste « Bien ou opération » (tâche 5a), étude d'un bien proposée avec son nom et son adresse", () => {
  const P = lire("src/Division/ecrans/PagePlanV2.jsx");
  // Liste déroulante remplacée le 17/12/2026 par l'écran de recherche (premiers retours, tâche 3 ; verif-plan-recherche).
  assert.ok(/>Bien ou opération</.test(P) && /<EcranRecherche /.test(P) && /onChoisir=\{choisir\}/.test(P));
  assert.ok(!/Un chantier|Choisir un chantier|creerEtude\(|listerEtudesChantier/.test(P), "plus aucun choix ni création d'étude sur un chantier");
  assert.ok(/creerEtudeBien\(supabase, \{ bienId: cible\.id/.test(P) && /creerEtudeOperation\(supabase, \{ operationId: cible\?\.id/.test(P));
  assert.ok(/nomEtudeBien\(bien\)/.test(P) && /adresseBien\(bien\)/.test(P));
  const E = lire("src/Division/donnees/etudesDonnees.js");
  assert.ok(/const COLS_ETUDE = "id, invest_bien_id, operation_id, chantier_id, nom,/.test(E), "les études sont lues avec leur bien et leur opération");
  assert.ok(!/export async function creerEtude\(/.test(E) && !/chantier_id: String/.test(E), "aucune création d'étude sur un chantier");
});
await test("import du DXF de la visite : chemin existant, fichier présélectionné, aucun lancement automatique", () => {
  const BI = lire("src/Division/ecrans/plan/BlocImport.jsx");
  const effet = BI.slice(BI.indexOf("useEffect(() => { if (fichierPropose)"), BI.indexOf("const choisirFichier"));
  assert.ok(/choisirFichier\(fichierPropose\)/.test(effet) && !/lancer\(/.test(effet));
  assert.ok(/enregistrerFichierSource\(supabase, \{ etudeId: etude\.id, niveauId: niveau\.id, fichier \}\)/.test(BI));
  const PD = lire("src/Division/donnees/planDonnees.js");
  assert.ok(/export const dossierEtude = \(etudeId\) => `division\/etudes\/\$\{etudeId\}`;/.test(PD), "dépôt dans un dossier par étude (division/etudes/<étude>/), sans chantier ni bien");
  const L = lire("src/Division/visite/lectureVisiteBien.js");
  assert.ok(/cheminReleveDuBien\(bienId, chemin\)/.test(L) && /\.download\(chemin\)/.test(L));
  assert.ok(!/\.(insert|update|upsert|delete|remove|upload|rpc)\(/.test(L), "lecture seule côté Invest");
});
await test("module pur : ni base, ni horloge, ni effet de bord ; façade .js", () => {
  const S = lire("src/Division/visite/repriseVisite.mjs");
  assert.ok(!/supabase|fetch\(|Date\.now|new Date|Math\.random|window\.|localStorage|sessionStorage/.test(S));
  assert.ok(/export \* from "\.\/repriseVisite\.mjs";/.test(lire("src/Division/visite/repriseVisite.js")));
});
await test("journal des MAJ : entrée du 16/12/2026 (Stock de biens + Profero Plan)", async () => {
  const { JOURNAL_MAJ } = await import("../src/Renovation/journalMaj.js");
  const e = JOURNAL_MAJ.find((x) => /découpe avant l'achat/i.test(x.titre));
  assert.ok(e && e.date === "2026-12-16" && e.type === "nouveaute" && e.quoi && e.comment);
  assert.ok(e.pages.some((p) => p.id === "plan_v2" && p.label === "Profero Plan"));
});

console.log(`\n${n} vérifications OK`);
