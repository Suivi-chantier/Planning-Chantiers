// ─────────────────────────────────────────────────────────────────────────────
// verif-avenants — avenants rattachés à leur chantier initial, tâches 1 à 5
// (docs/projets/avenants-en-branche.md).
//
// Tâches 4 et 5 (tests « T4-… », « T5-… ») : fiche chantier — lien avenant ↔
// chantier initial, chiffres « avenants compris » (somme des chiffres de
// chaque fiche, « incomplet » nommé, hors total visible).
//
// Tâche 3 (tests « T3-… ») : page Opération et liste des opérations —
// avenants en branche sous leur chantier initial (orphelins visibles, jamais
// perdus), compteurs de logements hors avenants, totaux financiers inchangés.
//
// Tâche 2 (tests « T2-… ») : choix du chantier initial à la création,
// héritage (lien, client, chargé d'affaires, adresse), nom proposé, contrôle
// et réglage « Avenant de » de la fiche, écrans branchés sur le module.
//
//   1. Module pur avenants.mjs (ni Supabase, ni horloge) et sa façade .js.
//   2. Règles : devis classique par défaut, avenants d'un chantier dans l'ordre
//      de création, numéro, nom automatique, logements hors avenants, état de
//      rattachement explicite (introuvable / archivé jamais lus « devis
//      classique »).
//   3. chantiersTables.mjs lit et écrit chantier_parent_id comme les autres
//      colonnes facultatives (écrite seulement si présente, "" → null).
//   4. La migration ne fait que créer (colonne, contrainte, index, fonction
//      SECURITY INVOKER et son déclencheur) ; aucune policy, aucun droit.
//   5. Migration jouée dans PostgreSQL embarqué (PGlite) : chantiers existants
//      inchangés, pas soi-même, pas d'avenant d'avenant, même opération,
//      suppression du chantier initial bloquée.
//
// Toutes les données ci-dessous sont fictives (exemple issu des tests,
// données fictives).
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  CHAMP_PARENT, ETATS_RATTACHEMENT as E, parentIdDe, estAvenant, avenantsDe, numeroAvenant,
  prochainNumeroAvenant, nomAvenant, logementsDe, etatRattachement,
  chantiersInitiauxPossibles, choixAvenantCreation, heritageAvenant, nomAvenantPropose,
  adresseChiffrageDe, copieAdresseCarte, controlerRattachement, reglageRattachement,
  ROLES_BRANCHE, ordonnerEnBranches, ordonnerSelonBranches, brancheDe, mentionAvenantOrphelin,
  nomAvecMentionAvenant, compterLogementsEtAvenants, texteAvenantsEnPlus, texteNombreLogements,
  texteLogementsChiffres, texteSansPhasage,
} from "../src/Renovation/avenants.mjs";
import { agregerOperation } from "../src/Renovation/operationExportModele.mjs";
import { tuilesTotauxOnglet, apercuLogements } from "../src/Renovation/listeOperations.mjs";
import { tuilesBandeauOperation, sousLogementsChiffres } from "../src/Renovation/bandeauOperation.mjs";
import {
  calculerEcritures, depuisLigneChantier, versChampsChantier,
  COLONNES_LECTURE_CHANTIERS, COLONNES_CHANTIER, COLONNES_CHANTIER_AVENANT,
} from "../src/Renovation/chantiersTables.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
const sansCommentairesSql = (s) => s.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

let n = 0;
async function test(nom, fn) { await fn(); n++; console.log("ok -", nom); }

// ─── 1. Module pur ──────────────────────────────────────────────────────────
await test("1. module pur (ni Supabase, ni horloge, ni accès base) et façade .js", () => {
  const s = sansCommentaires(lire("src/Renovation/avenants.mjs"));
  assert.ok(!/supabase/i.test(s), "aucun accès Supabase");
  assert.ok(!/Date\.now\s*\(|new Date\s*\(/.test(s), "aucune horloge");
  assert.ok(!/\.from\s*\(\s*["']|\.rpc\s*\(|fetch\s*\(|import\s/.test(s), "aucun accès base ni réseau, aucune dépendance");
  assert.match(lire("src/Renovation/avenants.js"), /export \* from "\.\/avenants\.mjs"/);
  assert.equal(CHAMP_PARENT, "chantier_parent_id");
});

// ─── 2. Règles ──────────────────────────────────────────────────────────────
// Opération fictive : un logement, ses deux avenants, un autre logement.
const T2 = { id: "t2", nom: "LOGEMENT A", operation_id: "op1", created_at: "2026-10-01T08:00:00Z" };
const T3 = { id: "t3", nom: "LOGEMENT B", operation_id: "op1", created_at: "2026-10-02T08:00:00Z" };
const AV2 = { id: "a-zz", nom: "LOGEMENT A — Avenant 2 — Peinture", operation_id: "op1", chantier_parent_id: "t2", created_at: "2026-11-20T08:00:00Z" };
const AV1 = { id: "a-zz-premier", nom: "LOGEMENT A — Avenant 1 — Faux plafond", operation_id: "op1", chantier_parent_id: "t2", created_at: "2026-11-05T08:00:00Z" };
const OPE = [AV2, T2, T3, AV1];

await test("2. chantier sans lien, lien vide ou sur lui-même : pas un avenant", () => {
  assert.equal(estAvenant(T2), false);
  assert.equal(estAvenant({ id: "x", chantier_parent_id: null }), false);
  assert.equal(estAvenant({ id: "x", chantier_parent_id: "  " }), false);
  assert.equal(estAvenant({ id: "x", chantier_parent_id: "x" }), false, "lui-même");
  assert.equal(estAvenant(null), false);
  assert.equal(estAvenant("t2"), false);
  assert.equal(estAvenant(AV1), true);
  assert.equal(estAvenant({ id: "x", chantier_parent_id: " t2 " }), true, "espaces ignorés");
  assert.equal(parentIdDe({ chantier_parent_id: " t2 " }), "t2");
  assert.equal(parentIdDe({}), null);
});

await test("3. avenants d'un chantier : ordre de création, puis id ; sans date en dernier", () => {
  assert.deepEqual(avenantsDe(OPE, "t2").map((c) => c.id), ["a-zz-premier", "a-zz"], "date d'abord, pas l'ordre alphabétique des id");
  assert.deepEqual(avenantsDe(OPE, "t3"), []);
  assert.deepEqual(avenantsDe(OPE, ""), []);
  assert.deepEqual(avenantsDe(null, "t2"), []);
  const memeDate = [{ id: "b", chantier_parent_id: "p", created_at: "2026-01-01" }, { id: "a", chantier_parent_id: "p", created_at: "2026-01-01" }];
  assert.deepEqual(avenantsDe(memeDate, "p").map((c) => c.id), ["a", "b"], "même date : id");
  const sansDate = [{ id: "a", chantier_parent_id: "p" }, { id: "z", chantier_parent_id: "p", created_at: "2026-01-01" }];
  assert.deepEqual(avenantsDe(sansDate, "p").map((c) => c.id), ["z", "a"], "créé à l'instant (pas encore relu) : en dernier");
  const avecArchive = [...OPE, { id: "a3", chantier_parent_id: "t2", created_at: "2026-11-10T00:00:00Z", archive_le: "2026-12-01T00:00:00Z" }];
  assert.deepEqual(avenantsDe(avecArchive, "t2").map((c) => c.id), ["a-zz-premier", "a3", "a-zz"], "archivés compris (numéros stables)");
});

await test("4. numéro d'avenant et prochain numéro", () => {
  assert.equal(numeroAvenant(OPE, "a-zz-premier"), 1);
  assert.equal(numeroAvenant(OPE, "a-zz"), 2);
  assert.equal(numeroAvenant(OPE, "t2"), null, "chantier initial");
  assert.equal(numeroAvenant(OPE, "inconnu"), null);
  assert.equal(prochainNumeroAvenant(OPE, "t2"), 3);
  assert.equal(prochainNumeroAvenant(OPE, "t3"), 1);
});

await test("5. nom automatique « NOM INITIAL — Avenant n — libellé »", () => {
  assert.equal(nomAvenant("LOGEMENT A", 1, "Faux plafond entrée"), "LOGEMENT A — Avenant 1 — Faux plafond entrée");
  assert.equal(nomAvenant("  LOGEMENT A ", "2", "  Peinture  "), "LOGEMENT A — Avenant 2 — Peinture");
  assert.equal(nomAvenant("LOGEMENT A", 3, ""), "LOGEMENT A — Avenant 3", "sans libellé");
  assert.equal(nomAvenant("LOGEMENT A", 0, "x"), null);
  assert.equal(nomAvenant("LOGEMENT A", 1.5, "x"), null);
  assert.equal(nomAvenant("LOGEMENT A", null, "x"), null);
  assert.equal(nomAvenant("", 1, "x"), null);
});

await test("6. logements : hors avenants (même rattachés à un chantier introuvable)", () => {
  assert.deepEqual(logementsDe(OPE).map((c) => c.id), ["t2", "t3"]);
  assert.deepEqual(logementsDe([T2, { id: "orph", chantier_parent_id: "disparu" }]).map((c) => c.id), ["t2"]);
  assert.deepEqual(logementsDe(null), []);
  assert.deepEqual(logementsDe([T2, T3]).map((c) => c.id), ["t2", "t3"], "sans avenant : inchangé");
});

await test("7. état de rattachement explicite (jamais confondu avec devis classique)", () => {
  assert.equal(etatRattachement(T2, OPE).etat, E.DEVIS_CLASSIQUE);
  assert.equal(etatRattachement(T2, OPE).libelle, "Devis classique");
  const av = etatRattachement(AV1, OPE);
  assert.equal(av.etat, E.AVENANT);
  assert.equal(av.parent, T2);
  assert.equal(av.libelle, "Avenant de LOGEMENT A");
  const orph = etatRattachement({ id: "o", chantier_parent_id: "disparu" }, OPE);
  assert.equal(orph.etat, E.INITIAL_INTROUVABLE);
  assert.equal(orph.parentId, "disparu");
  assert.match(orph.libelle, /introuvable/);
  const arch = etatRattachement(AV1, [{ ...T2, archive_le: "2026-12-01T00:00:00Z" }, AV1]);
  assert.equal(arch.etat, E.INITIAL_ARCHIVE);
  assert.match(arch.libelle, /archivé/);
  assert.equal(etatRattachement({ id: "s", chantier_parent_id: "s" }, OPE).etat, E.RATTACHEMENT_INVALIDE, "lui-même");
  assert.equal(etatRattachement({ id: "b", chantier_parent_id: "a-zz" }, OPE).etat, E.RATTACHEMENT_INVALIDE, "avenant d'avenant");
  assert.equal(etatRattachement({ id: "o", chantier_parent_id: "t2" }, null).etat, E.INITIAL_INTROUVABLE, "liste absente : introuvable, pas devis classique");
  for (const etat of Object.values(E).filter((x) => x !== E.DEVIS_CLASSIQUE)) assert.notEqual(etat, E.DEVIS_CLASSIQUE);
});

// ─── 3. Lecture / écriture de la colonne ────────────────────────────────────
const ligne = (id, extra = {}) => ({ id, operation_id: "op1", nom: id.toUpperCase(), couleur: "#111111", statut: null, ordre: 0, donnees: {}, created_at: "2026-12-12T00:00:00Z", mode_execution: "interne", ...extra });

await test("8. colonne lue, rangée hors de donnees ; date de création exposée en lecture seule", () => {
  assert.deepEqual([...COLONNES_CHANTIER_AVENANT], ["chantier_parent_id"]);
  assert.ok(COLONNES_LECTURE_CHANTIERS.split(",").map((s) => s.trim()).includes("chantier_parent_id"), "lue");
  assert.ok(COLONNES_CHANTIER.includes("chantier_parent_id"), "hors de donnees");
  const o = depuisLigneChantier(ligne("av", { chantier_parent_id: "t2" }));
  assert.equal(o.chantier_parent_id, "t2");
  assert.equal(o.created_at, "2026-12-12T00:00:00Z");
  assert.deepEqual(versChampsChantier(o).donnees, {}, "ni le lien ni la date dans donnees");
  assert.equal("created_at" in versChampsChantier(o), false, "date jamais écrite");
  const classique = depuisLigneChantier(ligne("c", { chantier_parent_id: null }));
  assert.equal("chantier_parent_id" in classique, false, "devis classique : clé absente");
  assert.equal(etatRattachement(classique, [classique]).etat, E.DEVIS_CLASSIQUE, "chantiers existants : devis classique");
});

await test("9. chantiers existants : aucune écriture ; objet ancien sans la clé : lien jamais effacé", () => {
  const connues = new Map([["t2", ligne("t2")], ["av", ligne("av", { chantier_parent_id: "t2", ordre: 1 })]]);
  const liste = [...connues.values()].map(depuisLigneChantier);
  assert.deepEqual(calculerEcritures(connues, liste), { inserts: [], updates: [] });
  const ancien = liste.map(({ chantier_parent_id, created_at, ...reste }) => reste);
  assert.deepEqual(calculerEcritures(connues, ancien), { inserts: [], updates: [] }, "copie planning_config : rien d'effacé");
});

await test("10. rattacher / détacher : seul le lien part ; nouvel avenant inséré avec son lien", () => {
  const connues = new Map([["t2", ligne("t2")], ["x", ligne("x", { ordre: 1 })]]);
  const [t2, x] = [...connues.values()].map(depuisLigneChantier);
  assert.deepEqual(calculerEcritures(connues, [t2, { ...x, chantier_parent_id: "t2" }]).updates,
    [{ id: "x", patch: { chantier_parent_id: "t2" } }]);
  const c2 = new Map([["x", ligne("x", { chantier_parent_id: "t2" })]]);
  const [xa] = [...c2.values()].map(depuisLigneChantier);
  assert.deepEqual(calculerEcritures(c2, [{ ...xa, chantier_parent_id: "" }]).updates,
    [{ id: "x", patch: { chantier_parent_id: null } }], "détacher : null");
  const { inserts } = calculerEcritures(connues, [t2, x, { id: "nv", nom: "LOGEMENT A — Avenant 1 — X", operation_id: "op1", chantier_parent_id: "t2" }]);
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].chantier_parent_id, "t2");
  const { inserts: i2 } = calculerEcritures(new Map(), [{ id: "n", nom: "N" }]);
  assert.equal("chantier_parent_id" in i2[0], false, "devis classique : rien envoyé");
});

// ─── 4. Migration : uniquement des créations ────────────────────────────────
const fichiers = readdirSync(join(racine, "supabase/migrations")).filter((f) => /^\d{14}_chantiers_avenant_parent\.sql$/.test(f));
const BRUT = lire(`supabase/migrations/${fichiers[0] || "absent"}`);

await test("11. migration purement additive, fonction SECURITY INVOKER, aucune policy ni droit", () => {
  assert.equal(fichiers.length, 1, "une seule migration chantiers_avenant_parent");
  assert.ok(fichiers[0] > "20261212092942_", "horodatée après les migrations existantes");
  const sql = sansCommentairesSql(BRUT).toLowerCase();
  const sansFk = sql.replace(/on\s+update\s+cascade\s+on\s+delete\s+restrict/g, "")
    .replace(/after\s+insert\s+or\s+update\s+of/g, "");
  const interdits = [
    [/\bdrop\b/, "drop"], [/\bdelete\b/, "delete"], [/\bupdate\b/, "update"], [/\btruncate\b/, "truncate"],
    [/\binsert\b/, "insert"], [/\brename\b/, "rename"], [/\balter\s+column\b/, "alter column"],
    [/\bpolicy\b/, "policy"], [/\bgrant\b/, "grant"], [/\brevoke\b/, "revoke"],
    [/security\s+definer/, "security definer"], [/\bcreate\s+table\b/, "nouvelle table"],
    [/\bor\s+replace\b/, "remplacement d'un objet existant"], [/\brow\s+level\s+security\b/, "RLS"],
    [/invest_dossier_etapes/, "dossier Invest"], [/\bset\s+not\s+null\b|\bnot\s+null\s+default\b/, "colonne obligatoire"],
  ];
  for (const [re, nom] of interdits) assert.ok(!re.test(sansFk), `migration : « ${nom} » interdit`);
  assert.match(sql, /add column if not exists chantier_parent_id text null\s+references public\.chantiers\(id\) on update cascade on delete restrict/);
  assert.match(sql, /add constraint chantiers_parent_pas_soi_meme\s+check \(chantier_parent_id is null or chantier_parent_id <> id\)/);
  assert.match(sql, /create index if not exists chantiers_chantier_parent_id_idx on public\.chantiers \(chantier_parent_id\)/);
  assert.match(sql, /create function public\.chantiers_avenant_garde_fous\(\)[\s\S]*?security invoker[\s\S]*?set search_path = ''/);
  assert.equal((sql.match(/create function/g) || []).length, 1, "une seule fonction");
  assert.match(sql, /create constraint trigger chantiers_avenant_garde_fous\s+after insert or update of chantier_parent_id, operation_id on public\.chantiers\s+deferrable initially deferred/);
  assert.ok(!/\b(insert|update|delete)\s+(into|public\.|from)/.test(sql), "la fonction n'écrit rien");
});

// ─── Tâche 2 : création d'un avenant, rattachement depuis la fiche ───────────
// (exemple issu des tests, données fictives)
const T4_ARCH = { id: "t4", nom: "LOGEMENT C", operation_id: "op1", archive_le: "2026-11-01T00:00:00Z" };
const AUTRE_OP = { id: "x1", nom: "AUTRE", operation_id: "op2" };
const OPE2 = [...OPE, T4_ARCH, AUTRE_OP];

await test("T2-1. chantiers initiaux possibles : même opération, non archivés, pas avenants, triés par nom", () => {
  assert.deepEqual(chantiersInitiauxPossibles(OPE2, "op1").map((c) => c.id), ["t2", "t3"]);
  assert.deepEqual(chantiersInitiauxPossibles(OPE2, "op1", { exclureId: "t3" }).map((c) => c.id), ["t2"]);
  assert.deepEqual(chantiersInitiauxPossibles(OPE2, ""), []);
  assert.deepEqual(chantiersInitiauxPossibles(OPE2, "op-vide"), []);
});

await test("T2-2. choix « Avenant » à la création : possible, ou impossible avec la raison", () => {
  const ok = choixAvenantCreation(OPE2, "op1");
  assert.equal(ok.possible, true); assert.equal(ok.raison, null); assert.equal(ok.candidats.length, 2);
  const vide = choixAvenantCreation(OPE2, "op-vide");
  assert.equal(vide.possible, false); assert.match(vide.raison, /aucun chantier/);
  const nouvelle = choixAvenantCreation(OPE2, "op1", { nouvelleOperation: true });
  assert.equal(nouvelle.possible, false); assert.match(nouvelle.raison, /nouvelle opération/i);
  assert.match(choixAvenantCreation(OPE2, "").raison, /opération/);
  // Opération dont le seul chantier est archivé : impossible aussi.
  assert.equal(choixAvenantCreation([T4_ARCH], "op1").possible, false);
});

await test("T2-3. héritage : lien posé ; client / chargé propres recopiés, sinon hérités de l'opération", () => {
  const op = { id: "op1", client_id: "cli-op", charge_affaires_id: "ca-op", charge_affaires_nom: "Chargé opération" };
  const h = heritageAvenant(T2, op);
  assert.deepEqual(h.champs, { operation_id: "op1", chantier_parent_id: "t2" }, "rien de propre : l'avenant hérite de l'opération comme son initial");
  assert.equal(h.client_id, "cli-op"); assert.equal(h.charge_affaires_id, "ca-op"); assert.equal(h.charge_affaires_nom, "Chargé opération");
  const propre = { ...T2, client_id: "cli-t2", charge_affaires_id: "ca-t2", charge_affaires_nom: "Chargé T2" };
  const h2 = heritageAvenant(propre, op);
  assert.deepEqual(h2.champs, { operation_id: "op1", chantier_parent_id: "t2", client_id: "cli-t2", charge_affaires_id: "ca-t2", charge_affaires_nom: "Chargé T2" });
  assert.equal(h2.client_id, "cli-t2"); assert.equal(h2.charge_affaires_nom, "Chargé T2");
  assert.equal(heritageAvenant(null, op), null);
  // Le nouvel avenant passe par chantiersTables avec son lien.
  const ecr = calculerEcritures(new Map(), [{ id: "nouv", nom: "N", statut: "a_l_etude", ...h2.champs }]);
  assert.equal(ecr.inserts[0].chantier_parent_id, "t2");
  assert.equal(ecr.inserts[0].client_id, "cli-t2");
});

await test("T2-4. nom proposé : numéro suivant (avenants archivés compris) et libellé saisi", () => {
  assert.equal(nomAvenantPropose(OPE2, T2, "Faux plafond entrée"), "LOGEMENT A — Avenant 3 — Faux plafond entrée");
  assert.equal(nomAvenantPropose(OPE2, T3, ""), "LOGEMENT B — Avenant 1");
  const avArchive = { id: "a3", nom: "LOGEMENT B — Avenant 1", operation_id: "op1", chantier_parent_id: "t3", archive_le: "2026-11-30T00:00:00Z", created_at: "2026-11-01T00:00:00Z" };
  assert.equal(nomAvenantPropose([...OPE2, avArchive], T3, "Cuisine"), "LOGEMENT B — Avenant 2 — Cuisine");
  assert.equal(nomAvenantPropose(OPE2, null, "x"), null);
});

await test("T2-5. adresse du chantier initial lue sur son chiffrage (le plus récent) ; aucun : null", () => {
  const projets = [
    { id: "p-ancien", created_at: "2026-01-01", chantier_adresse: "1 rue Ancienne", chantier_code_postal: "49000", chantier_ville: "Angers" },
    { id: "p-recent", created_at: "2026-06-01", chantier_adresse: "2 rue Neuve", chantier_adresse_complement: "Bât A", chantier_code_postal: "49100", chantier_ville: "Angers", logement_reference: "T2 - R+1", type_logement: "T2" },
    { id: "p-autre", created_at: "2026-07-01", chantier_adresse: "3 rue Autre" },
  ];
  const liens = new Map([["p-ancien", "t2"], ["p-recent", "t2"], ["p-autre", "t3"]]);
  assert.deepEqual(adresseChiffrageDe("t2", projets, liens), {
    adresse: "2 rue Neuve", adresse_complement: "Bât A", code_postal: "49100", ville: "Angers", reference_logement: "T2 - R+1", type_logement: "T2",
  });
  assert.equal(adresseChiffrageDe("t2", projets, { "p-autre": "t3" }), null, "objet simple accepté");
  assert.equal(adresseChiffrageDe("t9", projets, liens), null);
  assert.equal(adresseChiffrageDe("t2", projets, null), null);
});

await test("T2-6. adresse localisée (carte) copiée vers l'avenant, jamais écrasée ni inventée", () => {
  const adr = { t2: { adresse: "2 rue Neuve, Angers", lat: 47.4, lon: -0.5 } };
  assert.deepEqual(copieAdresseCarte(adr, "t2", "av"), { ...adr, av: { adresse: "2 rue Neuve, Angers", lat: 47.4, lon: -0.5 } });
  assert.equal(copieAdresseCarte(adr, "t3", "av"), null, "initial sans adresse");
  assert.equal(copieAdresseCarte({ ...adr, av: { adresse: "déjà" } }, "t2", "av"), null, "avenant qui a déjà une adresse");
  assert.equal(copieAdresseCarte(null, "t2", "av"), null);
});

await test("T2-7. contrôle d'un rattachement : mêmes règles que la base, raison en français", () => {
  assert.equal(controlerRattachement(T3, "t2", OPE2), null);
  assert.equal(controlerRattachement(AV1, "", OPE2), null, "détacher : toujours possible");
  assert.match(controlerRattachement(T3, "t3", OPE2), /lui-même/);
  assert.match(controlerRattachement(T2, "t3", OPE2), /déjà 2 avenants/);
  assert.match(controlerRattachement(T3, "a-zz", OPE2), /lui-même un avenant/);
  assert.match(controlerRattachement(T3, "x1", OPE2), /même opération/);
  assert.match(controlerRattachement(T3, "t4", OPE2), /archivé/);
  assert.match(controlerRattachement(T3, "inconnu", OPE2), /introuvable/);
});

await test("T2-8. réglage « Avenant de » de la fiche : impossible = affiché avec sa raison", () => {
  const r3 = reglageRattachement(T3, OPE2);
  assert.equal(r3.modifiable, true); assert.equal(r3.valeur, ""); assert.deepEqual(r3.candidats.map((c) => c.id), ["t2"]);
  const r2 = reglageRattachement(T2, OPE2);
  assert.equal(r2.modifiable, false); assert.match(r2.raison, /déjà 2 avenants/);
  const rav = reglageRattachement(AV1, OPE2);
  assert.equal(rav.valeur, "t2"); assert.equal(rav.etat.etat, E.AVENANT);
  const seul = reglageRattachement(AUTRE_OP, OPE2);
  assert.equal(seul.modifiable, false); assert.match(seul.raison, /Aucun autre chantier/);
  const orphelin = { id: "o", nom: "O", operation_id: "op1", chantier_parent_id: "t4" };
  const ro = reglageRattachement(orphelin, [...OPE2, orphelin]);
  assert.equal(ro.etat.etat, E.INITIAL_ARCHIVE, "initial archivé : visible, pas « devis classique »");
  assert.equal(ro.valeur, "t4");
});

await test("T2-9. écrans branchés sur le module (aucune règle recopiée dans le JSX), aucune page ni droit", () => {
  const modale = sansCommentaires(lire("src/Renovation/CreationDepuisOperations.jsx"));
  assert.match(modale, /choixAvenantCreation\(/); assert.match(modale, /heritageAvenant\(/); assert.match(modale, /nomAvenantPropose\(/);
  assert.match(modale, /copierAdresseCarteAvenant\(/);
  const parcours = sansCommentaires(lire("src/Renovation/ParcoursChiffrage.jsx"));
  assert.match(parcours, /choixAvenantCreation\(/); assert.match(parcours, /heritageAvenant\(/); assert.match(parcours, /adresseChiffrageDe\(/);
  assert.match(parcours, /ChoixTypeChantier/); assert.match(parcours, /heritage\.champs/);
  const bloc = sansCommentaires(lire("src/Renovation/BlocAvenantChantier.jsx"));
  assert.match(bloc, /reglageRattachement\(/); assert.match(bloc, /controlerRattachement\(/);
  assert.match(bloc, /chantier_parent_id: valeur \|\| ""/, "détacher = \"\" (→ null)");
  assert.match(sansCommentaires(lire("src/Renovation/PageChantiers.jsx")), /<BlocAvenantChantier /);
  assert.match(sansCommentaires(lire("src/Renovation/PageOperations.jsx")), /<ModaleNouveauChantier [^>]*chantiers=\{chantiers\}/);
  assert.match(sansCommentaires(lire("src/Renovation/PageInfoClient.jsx")), /liensParProjet=\{liens\.parProjet\}/);
  assert.ok(!/avenant/i.test(lire("src/access.js")), "aucune page ni droit ajouté");
  assert.match(lire("src/Renovation/journalMaj.js"), /Avenant à un chantier existant/);
});

// ─── Tâche 3 : page Opération et liste des opérations ───────────────────────
// exemple issu des tests, données fictives : un logement A avec deux avenants,
// un logement B, un avenant dont le chantier initial (archivé) n'est pas
// chargé, et un avenant rattaché à un autre avenant (interdit par la base).
const OA = { id: "a", nom: "LOGEMENT A", operation_id: "op", created_at: "2026-10-01T08:00:00Z" };
const OB = { id: "b", nom: "LOGEMENT B", operation_id: "op", created_at: "2026-10-02T08:00:00Z" };
const OA2 = { id: "a2", nom: "LOGEMENT A — Avenant 2 — Peinture", operation_id: "op", chantier_parent_id: "a", created_at: "2026-11-05T08:00:00Z" };
const OA1 = { id: "a1", nom: "Faux plafond entrée", operation_id: "op", chantier_parent_id: "a", created_at: "2026-11-01T08:00:00Z" };
const OX = { id: "x", nom: "Reprise placard", operation_id: "op", chantier_parent_id: "archive", created_at: "2026-11-03T08:00:00Z" };
const OAA = { id: "aa", nom: "Avenant d'avenant", operation_id: "op", chantier_parent_id: "a1", created_at: "2026-11-04T08:00:00Z" };
// Ordre d'origine volontairement mélangé (avenants avant leur chantier initial).
const OP = [OA2, OB, OX, OA, OA1, OAA];

await test("T3-1. branches : chantier initial puis ses avenants (ordre de création), orphelins à leur place, rien perdu", () => {
  const br = ordonnerEnBranches(OP);
  assert.deepEqual(br.map((b) => b.id), ["b", "x", "a", "a1", "a2", "aa"]);
  assert.deepEqual(br.map((b) => b.niveau), [0, 0, 0, 1, 1, 0]);
  assert.deepEqual(br.map((b) => b.role), [ROLES_BRANCHE.LOGEMENT, ROLES_BRANCHE.AVENANT_ORPHELIN, ROLES_BRANCHE.LOGEMENT,
    ROLES_BRANCHE.AVENANT, ROLES_BRANCHE.AVENANT, ROLES_BRANCHE.AVENANT_ORPHELIN]);
  assert.deepEqual(br.filter((b) => b.role === ROLES_BRANCHE.AVENANT).map((b) => b.mention), ["Avenant 1", "Avenant 2"]);
  assert.equal(br.find((b) => b.id === "a").nbAvenants, 2);
  assert.deepEqual(br.filter((b) => b.dernier).map((b) => b.id), ["a2"], "dernier de la branche (trait)");
  assert.equal(br.length, OP.length, "chaque chantier exactement une fois");
  assert.equal(new Set(br.map((b) => b.id)).size, OP.length);
  assert.equal(br.find((b) => b.id === "x").mention, "Avenant — chantier initial archivé ou introuvable");
  assert.match(br.find((b) => b.id === "aa").mention, /Rattachement invalide/, "avenant d'avenant : signalé, jamais devis classique");
  assert.ok(br.filter((b) => estAvenant(b.chantier)).every((b) => b.role !== ROLES_BRANCHE.LOGEMENT), "un avenant n'est jamais lu logement");
  assert.deepEqual(ordonnerEnBranches(null), []);
  assert.deepEqual(ordonnerEnBranches([OA, OB]).map((b) => b.role), ["logement", "logement"], "sans avenant : ordre et aspect inchangés");
  assert.deepEqual(ordonnerEnBranches([OA, OB]).map((b) => b.id), ["a", "b"]);
});

await test("T3-2. orphelins : archivé connu, autre opération, introuvable — mention explicite", () => {
  const archive = { id: "archive", nom: "LOGEMENT C", operation_id: "op", archive_le: "2026-11-30" };
  assert.equal(mentionAvenantOrphelin(OX, [...OP, archive]), "Avenant — chantier initial archivé (LOGEMENT C)");
  assert.equal(mentionAvenantOrphelin(OX, OP), "Avenant — chantier initial archivé ou introuvable");
  const ailleurs = { id: "archive", nom: "AUTRE OP", operation_id: "op2" };
  assert.match(mentionAvenantOrphelin(OX, [...OP, ailleurs]), /^Avenant de AUTRE OP — chantier initial hors de cette opération$/);
  const br = ordonnerEnBranches(OP, { tous: [...OP, archive] });
  assert.equal(br.find((b) => b.id === "x").mention, "Avenant — chantier initial archivé (LOGEMENT C)");
});

await test("T3-3. ordonnerSelonBranches / brancheDe : autres listes (facturation, photos) rangées pareil, inconnus gardés à la fin", () => {
  const br = ordonnerEnBranches(OP);
  const lignes = [{ id: "a1", v: 1 }, { id: "zz", v: 2 }, { id: "b", v: 3 }, { id: "a", v: 4 }];
  assert.deepEqual(ordonnerSelonBranches(lignes, br).map((l) => l.id), ["b", "a", "a1", "zz"]);
  assert.equal(ordonnerSelonBranches(lignes, br).length, 4, "rien ne disparaît");
  assert.equal(brancheDe(br, "a2").mention, "Avenant 2");
  assert.equal(brancheDe(br, "inconnu"), null);
});

await test("T3-4. noms (QCD, listes) : un avenant est dit avenant", () => {
  assert.equal(nomAvecMentionAvenant(OB, OP), "LOGEMENT B");
  assert.equal(nomAvecMentionAvenant(OA1, OP), "Faux plafond entrée (avenant 1 de LOGEMENT A)");
  assert.equal(nomAvecMentionAvenant(OA2, OP), "LOGEMENT A — Avenant 2 — Peinture", "nom qui le dit déjà : tel quel");
  assert.equal(nomAvecMentionAvenant(OX, OP), "Reprise placard (avenant — chantier initial archivé ou introuvable)");
});

await test("T3-5. compteurs : avenants hors logements, signalés à part ; textes", () => {
  const chiffres = new Set(["a", "b", "a1"]);
  const c = compterLogementsEtAvenants(OP, (ch) => chiffres.has(ch.id));
  assert.deepEqual(c, { nbLogements: 2, nbLogementsChiffres: 2, nbAvenants: 4, nbAvenantsChiffres: 1 });
  assert.equal(texteAvenantsEnPlus(0), "");
  assert.equal(texteAvenantsEnPlus(1), "+ 1 avenant");
  assert.equal(texteNombreLogements(2, 0), "2 logements");
  assert.equal(texteNombreLogements(1, 1), "1 logement + 1 avenant");
  assert.equal(texteNombreLogements(2, 3), "2 logements + 3 avenants");
  assert.equal(texteLogementsChiffres(c), "2/2 logements chiffrés + 1/4 avenants chiffrés");
  assert.equal(texteLogementsChiffres({ nbLogements: 3, nbLogementsChiffres: 1 }), "1/3 logements chiffrés");
  assert.equal(texteSansPhasage(c), "3 avenants sans phasage — hors chiffres.");
  assert.equal(texteSansPhasage({ nbLogements: 2, nbLogementsChiffres: 1, nbAvenants: 1, nbAvenantsChiffres: 0 }), "1 logement et 1 avenant sans phasage — hors chiffres.");
  assert.equal(texteSansPhasage({ nbLogements: 2, nbLogementsChiffres: 2 }), "");
});

// Finance fictive (forme de computeChantierFinance.brut) pour vérifier que
// les totaux d'opération ne bougent pas.
const brutF = (vendu, av, marge) => ({ finance: { brut: {
  prixHTChantier: vendu, avancementChantier: av, margeChantier: marge, margeAvancement: marge / 2, productionCumulee: vendu * av / 100,
  margePrevChantier: marge, margeATerminaison: marge, margeProbable: marge, coutMOTotalChantier: 100, coutMatChantier: 50, fgChantier: 10,
  heuresVenduesChantier: 10, heuresReellesTotalChantier: 5, heuresComparablesChantier: 5,
} } });
const FIN = { a: brutF(50000, 60, 8000), b: brutF(30000, 20, 4000), a1: brutF(3000, 100, 900) };

await test("T3-6. agregerOperation : totaux identiques avenants compris (ordre indifférent), compteurs posés à côté", () => {
  const agg = agregerOperation(OP, FIN, []);
  const melange = agregerOperation([...OP].reverse(), FIN, []);
  const branches = agregerOperation(ordonnerEnBranches(OP).map((b) => b.chantier), FIN, []);
  // Totaux de référence : somme sur TOUS les chantiers, avenants compris.
  assert.equal(agg.vendu, 83000);
  assert.equal(agg.avancement, Math.round((60 * 50000 + 20 * 30000 + 100 * 3000) / 83000), "avancement pondéré par le vendu, avenants compris");
  for (const k of ["vendu", "production", "marge", "margeAvancement", "margePrev", "margeATerminaison", "margeProbable", "avancement", "moReel", "mat", "fg"]) {
    assert.equal(melange[k], agg[k], `${k} indépendant de l'ordre`);
    assert.equal(branches[k], agg[k], `${k} identique dans l'ordre des branches`);
  }
  assert.equal(agg.nbChantiers, 6, "nbChantiers inchangé (tous les chantiers)");
  assert.equal(agg.nbAvecPhasage, 3, "nbAvecPhasage inchangé (règle « calculable »)");
  assert.deepEqual([agg.nbLogements, agg.nbLogementsChiffres, agg.nbAvenants, agg.nbAvenantsChiffres], [2, 2, 4, 1]);
  // Retirer les compteurs ne change aucun total : ils ne sont lus par aucune somme.
  const src = sansCommentaires(lire("src/Renovation/operationExportModele.mjs"));
  const corps = src.slice(src.indexOf("export function agregerOperation"), src.indexOf("export function assemblerModele"));
  assert.ok(!/nbLogements[^\n]*[*/]|[*/][^\n]*nbLogements|nbAvenants[^\n]*[*/]|[*/][^\n]*nbAvenants/.test(corps), "aucune division / multiplication par un compteur de logements");
});

await test("T3-7. bandeau (case Vendu HT) et liste des opérations : logements hors avenants, avenants signalés", () => {
  const agg = agregerOperation(OP, FIN, []);
  const eur = (v) => `${Math.round(v)} €`;
  const vendu = tuilesBandeauOperation({ charge: true, agg, eur }).find((t) => t.cle === "vendu");
  assert.equal(vendu.valeur, "83000 €", "vendu avenants compris");
  assert.equal(vendu.sous, "2/2 logements chiffrés + 1/4 avenants chiffrés");
  assert.equal(sousLogementsChiffres({ nbAvecPhasage: 3, nbChantiers: 4 }), "3/4 logements chiffrés", "ancien agrégat : ancien texte");
  const tuiles = tuilesTotauxOnglet({ charge: true, entrees: [{ op: { id: "op" }, chantiersOp: OP, agg }], eur });
  const log = tuiles.find((t) => t.cle === "logements");
  assert.equal(log.valeur, "2", "2 logements, pas 6");
  assert.equal(log.sous, "tous avec phasage · + 4 avenants (non comptés comme logement, dont 3 sans phasage)");
  assert.equal(tuiles.find((t) => t.cle === "vendu").valeur, "83000 €", "total de l'onglet avenants compris");
  const seulAvenant = tuilesTotauxOnglet({ charge: true, entrees: [{ op: { id: "o" }, chantiersOp: [OX], agg: agregerOperation([OX], {}, []) }], eur });
  assert.notEqual(seulAvenant.find((t) => t.cle === "vendu").valeur, "aucun logement", "un avenant seul n'est pas « aucun logement rattaché »");
});

await test("T3-8. aperçu d'une carte : avenants sous leur logement, places comptées en logements", () => {
  const ap = apercuLogements(OP, 2);
  assert.deepEqual(ap.visibles.map((v) => [v.id, v.niveau]), [["b", 0], ["x", 0]]);
  assert.equal(ap.visibles[1].mention, "Avenant — chantier initial archivé ou introuvable");
  assert.equal(ap.reste, 2, "logement A et l'avenant invalide restent");
  assert.equal(ap.resteAvenants, 2, "les 2 avenants de A, non affichés, sont comptés");
  const tout = apercuLogements(OP, 4);
  assert.deepEqual(tout.visibles.map((v) => v.id), ["b", "x", "a", "a1", "a2", "aa"]);
  assert.deepEqual(tout.visibles.filter((v) => v.niveau === 1).map((v) => v.mention), ["Avenant 1", "Avenant 2"]);
  assert.equal(tout.reste + tout.resteAvenants, 0);
});

await test("T3-9. écrans branchés : ordre d'affichage seulement, calculs sur la liste d'origine", () => {
  const page = sansCommentaires(lire("src/Renovation/PageOperations.jsx"));
  assert.match(page, /branches: ordonnerEnBranches\(chantiersOp\), agg: agregerOperation\(chantiersOp, finParChantier, STATUTS_IDS\)/, "agrégat sur la liste d'origine");
  assert.match(page, /chantiersOp: selection \? selection\.chantiersOp : AUCUN_CHANTIER/, "facturation calculée sur la liste d'origine");
  assert.match(page, /agregerQCDOperation\(logements\)/);
  assert.match(page, /nom: nomAvecMentionAvenant\(c, chantiers\), qcd/, "QCD : avenant compté, nom dit avenant");
  assert.match(page, /texteNombreLogements\(agg\.nbLogements, agg\.nbAvenants\)/);
  assert.match(page, /sub=\{texteLogementsChiffres\(agg\)\}/);
  assert.match(page, /<FacturationOperation [^>]*branches=\{branches\}/);
  assert.match(page, /<PhotosOperation [^>]*branches=\{branches\}/);
  assert.ok((page.match(/branches\.map\(\(br\) =>/g) || []).length >= 3, "Par logement, cartes et tableau du Financier en branches");
  assert.ok(!/chantiersOp\.length\} logement/.test(page), "plus aucun « N logements » qui compterait les avenants");
  const syn = sansCommentaires(lire("src/Renovation/SyntheseCycleVieOperation.jsx"));
  assert.match(syn, /syntheseCycleVieOperation\(parChantier\.filter\(\(c\) => !c\.avenant\)\)/, "étapes : logements seulement");
  assert.match(syn, /syntheseAvenants: avenants\.length \? syntheseCycleVieOperation\(avenants\) : null/, "avenants : comptés à part");
  assert.match(syn, /ordonnerEnBranches\(chantiersOp\)/);
  const fact = sansCommentaires(lire("src/Renovation/FacturationOperation.jsx"));
  assert.match(fact, /return agregerFacturationOperation\(logements\);/, "total de facturation inchangé");
  assert.match(fact, /enBranches\(resultat\.pris\)\.map/);
  const ui = sansCommentaires(lire("src/Renovation/BrancheAvenant.jsx"));
  assert.match(ui, /data-trait-branche/); assert.match(ui, /data-mention-avenant/);
  assert.ok(!/supabase/i.test(ui), "affichage seulement");
  assert.ok(!/avenant/i.test(lire("src/access.js")), "aucune page ni droit ajouté");
  assert.match(lire("src/Renovation/journalMaj.js"), /ne compte plus comme un logement/);
});

// ─── 4 bis. Tâches 4 et 5 : fiche chantier ──────────────────────────────────
// Tâche 4 (« T4-… ») : « Avenant n de <initial> » cliquable sur la fiche d'un
// avenant, liste « Avenants » sur celle du chantier initial, états explicites.
// Tâche 5 (« T5-… ») : chiffres « avenants compris » = SOMME des valeurs que la
// fiche de chaque chantier affiche ; « incomplet » nommé ; hors total visible.
// Exemple issu des tests, données fictives.
{
  const I = { id: "i1", nom: "LOGEMENT A", operation_id: "op1", statut: "en_cours", created_at: "2026-10-01T08:00:00Z" };
  const A1 = { id: "x1", nom: "LOGEMENT A — Avenant 1 — Faux plafond", operation_id: "op1", chantier_parent_id: "i1", statut: "en_cours", created_at: "2026-11-01T08:00:00Z" };
  const A2 = { id: "x2", nom: "LOGEMENT A — Avenant 2 — Peinture", operation_id: "op1", chantier_parent_id: "i1", statut: "a_l_etude", created_at: "2026-11-02T08:00:00Z" };
  const A3 = { id: "x3", nom: "LOGEMENT A — Avenant 3 — Sol", operation_id: "op1", chantier_parent_id: "i1", statut: "en_cours", archive_le: "2026-12-01", created_at: "2026-11-03T08:00:00Z" };
  const TOUS = [I, A1, A2, A3];
  const OUVRABLES = [I, A1, A2]; // la page ne charge pas les archivés

  await test("T4-1. avenant : « Avenant n de <initial> », lien vers la fiche du chantier initial", async () => {
    const { lienAvenantVersInitial } = await import("../src/Renovation/avenants.mjs");
    assert.equal(lienAvenantVersInitial(I, TOUS, OUVRABLES), null, "devis classique : aucune mention");
    const m = lienAvenantVersInitial(A2, TOUS, OUVRABLES);
    assert.equal(m.texte, "Avenant 2 de LOGEMENT A");
    assert.equal(m.lien, true); assert.equal(m.parentId, "i1"); assert.equal(m.raison, null);
    const pasOuvrable = lienAvenantVersInitial(A1, TOUS, [A1]);
    assert.equal(pasOuvrable.lien, false); assert.ok(pasOuvrable.raison);
  });

  await test("T4-2. chantier initial archivé ou introuvable : dit, sans lien, jamais « devis classique »", async () => {
    const { lienAvenantVersInitial } = await import("../src/Renovation/avenants.mjs");
    const IA = { ...I, archive_le: "2026-12-01" };
    const arch = lienAvenantVersInitial(A1, [IA, A1], [A1]);
    assert.equal(arch.texte, "Avenant 1 de LOGEMENT A — chantier initial archivé");
    assert.equal(arch.lien, false); assert.match(arch.raison, /archivé/);
    const intr = lienAvenantVersInitial(A1, [A1], [A1]);
    assert.match(intr.texte, /chantier initial introuvable/); assert.equal(intr.lien, false); assert.ok(intr.raison);
  });

  await test("T4-3. chantier initial : liste « Avenants » numérotée, archivé signalé et sans lien", async () => {
    const { listeAvenantsFiche } = await import("../src/Renovation/avenants.mjs");
    const l = listeAvenantsFiche(I, TOUS, OUVRABLES);
    assert.deepEqual(l.map((a) => [a.id, a.numero, a.archive, a.lien]), [["x1", 1, false, true], ["x2", 2, false, true], ["x3", 3, true, false]]);
    assert.deepEqual(listeAvenantsFiche(A1, TOUS, OUVRABLES), [], "un avenant n'a pas d'avenant");
  });

  const C = await import("../src/Renovation/avenantsChiffres.mjs");
  // Valeurs « affichées par la fiche » de chaque chantier (fictives).
  const fiche = (prixVendu, margePrev, margeProbable, avancement, emis, reste) => C.valeursMembreFiche({
    charge: true, aPhasage: true, finances: { prixVendu, margeProbable, fin: {} }, avancement,
    margePrevue: { renseigne: true, valeur: margePrev },
    facturation: { pret: true, bandeau: { emis, resteAFacturer: reste } },
  });

  await test("T5-1. module pur, façade, avenants à l'étude / archivés hors total et nommés", () => {
    const s = sansCommentaires(lire("src/Renovation/avenantsChiffres.mjs"));
    assert.ok(!/supabase/i.test(s) && !/Date\.now\s*\(|new Date\s*\(/.test(s) && !/\.from\s*\(\s*["']|\.rpc\s*\(|fetch\s*\(/.test(s));
    assert.match(lire("src/Renovation/avenantsChiffres.js"), /export \* from "\.\/avenantsChiffres\.mjs"/);
    assert.equal(C.membresAvenantsCompris({ ...I, id: "seul" }, TOUS), null, "sans avenant : pas de bloc");
    assert.equal(C.membresAvenantsCompris(A1, TOUS), null, "avenant : pas de bloc");
    const m = C.membresAvenantsCompris(I, TOUS);
    assert.deepEqual(m.map((x) => [x.id, x.numero, x.horsTotal]), [["i1", null, null], ["x1", 1, null], ["x2", 2, "à l'étude, pas encore vendu"], ["x3", 3, "archivé"]]);
  });

  await test("T5-2. somme exacte des valeurs de chaque fiche, explication « somme de X et de ses N avenants »", () => {
    const m = C.membresAvenantsCompris(I, TOUS);
    const v = { i1: fiche(40000, 8000, 7000, 50, 20000, 20000), x1: fiche(2000, 500, 400, 100, 2000, 0), x2: fiche(999999, 1, 1, 0, 0, 0), x3: fiche(888888, 1, 1, 0, 0, 0) };
    const r = C.agregerAvenantsCompris(m.map((x) => ({ ...x, valeurs: v[x.id] })));
    assert.equal(r.vendu.etat, "complet"); assert.equal(r.vendu.total, 42000, "hors total non additionnés");
    assert.equal(r.facture.total, 22000); assert.equal(r.resteAFacturer.total, 20000);
    assert.equal(r.margePrevue.total, 8500); assert.equal(r.margeProbable.total, 7400);
    assert.equal(r.avancement.total, Math.round((50 * 40000 + 100 * 2000) / 42000), "pondéré par le vendu");
    assert.match(r.explication, /^Somme de LOGEMENT A et de son avenant — hors total : .*Peinture \(à l'étude, pas encore vendu\), .*Sol \(archivé\)$/);
    assert.equal(C.texteAvenantsCompris(r.vendu, (x) => `${x} €`).valeur, "42000 €");
  });

  await test("T5-3. une valeur manquante : total « incomplet » qui nomme le chantier, jamais une somme partielle", () => {
    const m = C.membresAvenantsCompris(I, [I, A1]);
    const sansPrix = C.valeursMembreFiche({ charge: true, aPhasage: true, finances: { prixVendu: 0 }, avancement: 0, margePrevue: { renseigne: false, valeur: null }, facturation: { pret: true, erreur: "lecture refusée" } });
    const r = C.agregerAvenantsCompris(m.map((x) => ({ ...x, valeurs: x.id === "i1" ? fiche(40000, 8000, 7000, 50, 20000, 20000) : sansPrix })));
    for (const cle of ["vendu", "facture", "resteAFacturer", "margePrevue", "margeProbable", "avancement"]) {
      assert.equal(r[cle].etat, "incomplet", cle); assert.equal(r[cle].total, null, cle);
      assert.equal(r[cle].manquants[0].nom, A1.nom, cle);
    }
    const t = C.texteAvenantsCompris(r.vendu, String);
    assert.equal(t.valeur, "incomplet"); assert.match(t.detail, /Faux plafond \(prix de vente non renseigné/);
    assert.match(C.texteAvenantsCompris(r.facture, String).detail, /lecture refusée/);
    const sansPhasage = C.valeursMembreFiche({ charge: true, aPhasage: false });
    assert.equal(sansPhasage.vendu.raison, "aucun phasage lié");
  });

  await test("T5-4. pendant la lecture : « … », jamais 0", () => {
    const m = C.membresAvenantsCompris(I, [I, A1]);
    const r = C.agregerAvenantsCompris(m.map((x) => ({ ...x, valeurs: x.id === "i1" ? fiche(1, 1, 1, 1, 1, 1) : C.valeursMembreFiche({ charge: true, aPhasage: true, finances: { prixVendu: 10, fin: {}, margeProbable: 1 }, avancement: 1, margePrevue: { renseigne: true, valeur: 1 }, facturation: { pret: false } }) })));
    assert.equal(r.facture.etat, "attente"); assert.equal(r.facture.total, null);
    assert.equal(C.texteAvenantsCompris(r.facture, String).valeur, "…");
    assert.equal(r.vendu.etat, "complet", "le vendu, lui, est déjà lu");
    const tout = C.agregerAvenantsCompris(m.map((x) => ({ ...x, valeurs: C.valeursMembreFiche({ charge: false }) })));
    assert.equal(tout.vendu.etat, "attente");
  });

  await test("T5-5. marge prévue du bandeau : même choix pour la fiche et pour les avenants", async () => {
    const { margePrevueBandeauFiche } = await import("../src/Renovation/bandeauFicheChantier.mjs");
    assert.deepEqual(margePrevueBandeauFiche({}, { prixVendu: 100, margePrev: 30 }), { renseigne: true, valeur: 30 });
    assert.deepEqual(margePrevueBandeauFiche({}, { prixVendu: 0, margePrev: -5 }), { renseigne: false, valeur: null });
    assert.deepEqual(margePrevueBandeauFiche(null, null), { renseigne: false, valeur: null });
    const st = { fin: { sousTraitance: { raison: "montant sous-traité non renseigné" }, margePrev: { renseigne: false }, brut: { margePrevChantier: null } } };
    assert.deepEqual(margePrevueBandeauFiche(st, { prixVendu: 100, margePrev: 30 }), { renseigne: false, valeur: null, raison: "montant sous-traité non renseigné" });
  });

  await test("T4/T5. fiche branchée : mêmes fonctions que la fiche de chaque chantier, aucun recalcul", () => {
    const p = sansCommentaires(lire("src/Renovation/PageChantiers.jsx"));
    // Le bandeau garde sa règle écrite en clair (contrôlée par verif-bandeau-fiche-chantier) ;
    // margePrevueBandeauFiche reprend la même règle (tests unitaires ci-dessus) pour chaque membre.
    assert.match(p, /margePrevue: margePrevueBandeauFiche\(fin, budget\)/, "membres : choix partagé avec le bandeau");
    assert.match(p, /const margePrevRensBandeau = !!budgetChantier && budgetChantier\.prixVendu > 0;/, "bandeau : règle inchangée");
    assert.match(p, /const budgetChantier = selectedPhasage \? budgetPrevisionnelChantier\(selectedPhasage,/, "budget de la fiche : fonction partagée");
    assert.match(p, /if \(estInitial\) \{ fin = finances; budget = budgetChantier; av = avancement; \}/, "initial : les valeurs du bandeau elles-mêmes");
    assert.match(p, /fin = calcFinances\(ph, tauxHoraires, indexPointagesParTache\(ptsCh\), sumLibreEtIndirect\(ptsCh\), ptsCh, cmdCh, tauxMOPrev, tauxFG, achatsParCh\[ph\.chantier_id\] \|\| \[\], contexteMarges, m\.chantier\);/, "avenant : calcFinances, comme sa fiche");
    assert.match(p, /budget = budgetPrevisionnelChantier\(ph, \{ finances: fin, commandeLignes: cmdCh, tauxMOPrev \}\);/);
    assert.match(p, /av = calcAvancement\(ph\);/);
    assert.match(p, /useFacturationOperation\(\{/, "facturation des avenants : circuit de la page Opération");
    assert.match(p, /<MentionAvenantFiche mention=\{mentionAvenantFiche\} onOuvrir=\{ouvrirFicheChantier\}\/>/);
    assert.match(p, /<BlocAvenantsFiche avenants=\{avenantsFiche\} chiffres=\{chiffresAvenantsCompris\}/);
    const ui = sansCommentaires(lire("src/Renovation/AvenantsChantierFiche.jsx"));
    assert.ok(!/supabase/i.test(ui), "affichage seulement");
    assert.ok(!/reduce\s*\(/.test(ui), "aucune addition dans l'écran");
    assert.ok(!/avenant/i.test(lire("src/access.js")), "aucune page ni droit ajouté");
    assert.match(lire("src/Renovation/journalMaj.js"), /avenants compris/);
  });
}

// ─── 5. Migration jouée dans PostgreSQL embarqué ────────────────────────────
const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);
const db = new PGlite();
// Table chantiers réduite aux colonnes utiles (données fictives).
await db.exec(`
  create table public.operations (id text primary key);
  create table public.chantiers (
    id text primary key, nom text not null default '',
    operation_id text not null references public.operations(id) on update cascade on delete restrict
  );
  insert into public.operations values ('op1'), ('op2');
  insert into public.chantiers (id, nom, operation_id) values
    ('t2', 'LOGEMENT A', 'op1'), ('t3', 'LOGEMENT B', 'op1'), ('autre', 'AUTRE', 'op2');
`);
await db.exec(BRUT);

async function refuse(sql, motif, nom) {
  let erreur = null;
  try { await db.exec(sql); } catch (e) { erreur = e; }
  assert.ok(erreur, `${nom} : refusé`);
  assert.match(String(erreur.message), motif, `${nom} : message`);
}

await test("12. PGlite : chantiers existants restent des devis classiques", async () => {
  const r = await db.query("select count(*)::int n from public.chantiers where chantier_parent_id is not null");
  assert.equal(r.rows[0].n, 0);
  const f = await db.query("select prosecdef from pg_proc where proname = 'chantiers_avenant_garde_fous'");
  assert.equal(f.rows[0].prosecdef, false, "SECURITY INVOKER");
});

await test("13. PGlite : avenant accepté ; pas soi-même ; chantier initial inexistant refusé", async () => {
  await db.exec("insert into public.chantiers (id, nom, operation_id, chantier_parent_id) values ('av1', 'LOGEMENT A — Avenant 1 — X', 'op1', 't2')");
  await refuse("update public.chantiers set chantier_parent_id = 't3' where id = 't3'", /chantiers_parent_pas_soi_meme/, "lui-même");
  await refuse("insert into public.chantiers (id, operation_id, chantier_parent_id) values ('z', 'op1', 'inexistant')", /foreign key|clé étrangère|violates/i, "inexistant");
});

await test("14. PGlite : pas d'avenant d'avenant (dans les deux sens)", async () => {
  await refuse("insert into public.chantiers (id, operation_id, chantier_parent_id) values ('av-av', 'op1', 'av1')", /Avenant d'avenant interdit/, "avenant d'un avenant");
  await refuse("update public.chantiers set chantier_parent_id = 't3' where id = 't2'", /Avenant d'avenant interdit/, "chantier initial devenu avenant");
});

await test("15. PGlite : même opération que le chantier initial", async () => {
  await refuse("insert into public.chantiers (id, operation_id, chantier_parent_id) values ('av-op2', 'op2', 't2')", /opération de son chantier initial/, "autre opération");
  await refuse("update public.chantiers set operation_id = 'op2' where id = 'av1'", /opération de son chantier initial/, "avenant déplacé seul");
  await refuse("update public.chantiers set operation_id = 'op2' where id = 't2'", /changer d'opération sans ses avenants/, "chantier initial déplacé seul");
  await db.exec("begin; update public.chantiers set operation_id = 'op2' where id in ('t2', 'av1'); commit;");
  await db.exec("update public.operations set id = 'op2-renomme' where id = 'op2'");
  const r = await db.query("select id, operation_id from public.chantiers where id in ('t2', 'av1') order by id");
  assert.deepEqual(r.rows, [{ id: "av1", operation_id: "op2-renomme" }, { id: "t2", operation_id: "op2-renomme" }], "déplacés ensemble, renommage en cascade accepté");
});

await test("16. PGlite : chantier initial non supprimable tant qu'il a des avenants ; détacher puis supprimer", async () => {
  await refuse("delete from public.chantiers where id = 't2'", /foreign key|violates/i, "suppression bloquée");
  await db.exec("update public.chantiers set chantier_parent_id = null where id = 'av1'");
  await db.exec("delete from public.chantiers where id = 't2'");
  const r = await db.query("select count(*)::int n from public.chantiers where id = 'av1' and chantier_parent_id is null");
  assert.equal(r.rows[0].n, 1);
});

await db.close();
console.log(`\n${n} vérifications OK (avenants, tâches 1 à 5 — exemple issu des tests, données fictives)`);
