// ─────────────────────────────────────────────────────────────────────────────
// verif-avenants — avenants rattachés à leur chantier initial, tâches 1 et 2
// (docs/projets/avenants-en-branche.md).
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
} from "../src/Renovation/avenants.mjs";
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
console.log(`\n${n} vérifications OK (avenants, tâches 1 et 2 — exemple issu des tests, données fictives)`);
