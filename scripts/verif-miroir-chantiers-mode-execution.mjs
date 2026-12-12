// ─────────────────────────────────────────────────────────────────────────────
// verif-miroir-chantiers-mode-execution — chantiers sous-traités, tâche 6b
// (docs/projets/chantiers-sous-traites.md).
//
// La copie des chantiers tenue par la base (planning_config « chantiers »,
// déclencheur refonte_miroir_chantiers) porte désormais mode_execution, pour
// que « J'ai fait autre chose » et « Heures indirectes » écartent un chantier
// sous-traité. Contrôle statique du SQL (aucune connexion à la base) :
//
//   1. La migration ne fait QUE : une sauvegarde datée (RLS + policy
//      profero_collaborateurs_seulement), deux create or replace function
//      (refonte_appliquer_chantiers, refonte_miroir_chantiers), un
//      rafraîchissement de la copie. Ni SECURITY DEFINER, ni GRANT, ni
//      policy métier, ni suppression.
//   2. Les deux fonctions sont celles de production (rollback = définition
//      relevée en base le 12/12/2026) à un seul ajout près chacune.
//   3. Ordre : sauvegarde AVANT toute réécriture ; rafraîchissement APRÈS les
//      deux fonctions, avec exactement le même calcul que le déclencheur.
//   4. Règle de la copie rejouée en JS : un chantier interne garde un objet
//      identique (aucune clé ajoutée), un chantier sous-traité sort des listes
//      par la règle chantierNosEquipes ; sens inverse : mode_execution n'entre
//      jamais dans donnees.
//   5. Les deux écrans lisent bien la copie à travers la règle.
//
// Toutes les données ci-dessous sont fictives (exemples issus des tests).
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { filtrerChantiersNosEquipes, estChantierNosEquipes } from "../src/Renovation/chantierNosEquipes.mjs";
import { estChantierActif } from "../src/Renovation/chantierActif.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesSql = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");
const norm = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

const fichiers = readdirSync(join(racine, "supabase/migrations")).filter((f) => /_miroir_chantiers_mode_execution\.sql$/.test(f));
const MIG = sansCommentairesSql(lire(`supabase/migrations/${fichiers[0] || "absent"}`));
const ROLL = sansCommentairesSql(lire("sql/202612_miroir_chantiers_mode_execution_rollback.sql"));
const SAUV = "public.sauvegarde_20261212_miroir_chantiers";

function fonction(sql, nom) {
  const i = sql.indexOf(`create or replace function public.${nom}`);
  assert.ok(i >= 0, `fonction ${nom} présente`);
  const j = sql.indexOf("$function$;", i);
  assert.ok(j > i, `fin de ${nom}`);
  return sql.slice(i, j + "$function$;".length);
}

// ─── 1. Uniquement ce qui est attendu ───────────────────────────────────────
test("1. une seule migration ; uniquement sauvegarde + deux fonctions + rafraîchissement", () => {
  assert.equal(fichiers.length, 1, "un seul fichier *_miroir_chantiers_mode_execution.sql");
  const bas = MIG.toLowerCase();
  for (const interdit of [/security\s+definer/, /\bgrant\b/, /\bdrop\b/, /\bdelete\b/, /\btruncate\b/, /alter\s+function/, /owner\s+to/, /alter\s+policy/, /create\s+trigger/, /alter\s+table\s+public\.(?!sauvegarde_20261212_miroir_chantiers\b)/]) {
    assert.ok(!interdit.test(bas), `interdit : ${interdit}`);
  }
  const fonctions = [...bas.matchAll(/create\s+(?:or\s+replace\s+)?function\s+([a-z0-9_.]+)/g)].map((m) => m[1]);
  assert.deepEqual(fonctions, ["public.refonte_appliquer_chantiers", "public.refonte_miroir_chantiers"]);
  const tables = [...bas.matchAll(/create\s+table\s+([a-z0-9_.]+)/g)].map((m) => m[1]);
  assert.deepEqual(tables, [SAUV], "seule table créée : la sauvegarde");
  const policies = [...bas.matchAll(/create\s+policy\s+(\S+)\s+on\s+(\S+)/g)].map((m) => `${m[1]} ${m[2]}`);
  assert.deepEqual(policies, [`profero_collaborateurs_seulement ${SAUV}`], "seule policy : réservé aux collaborateurs, sur la sauvegarde");
  assert.match(bas, new RegExp(`alter table ${SAUV.replace(".", "\\.")} enable row level security`));
  assert.match(norm(bas), /as restrictive for all to authenticated using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\)/);
  assert.match(bas, new RegExp(`revoke all on table ${SAUV.replace(".", "\\.")} from anon, authenticated`));
  const revokes = [...bas.matchAll(/\brevoke\b/g)].length;
  assert.equal(revokes, 1, "un seul revoke : celui de la sauvegarde");
  const ecritures = [...bas.matchAll(/\b(insert\s+into|update)\s+(public\.[a-z0-9_]+)/g)].map((m) => m[2]);
  assert.deepEqual([...new Set(ecritures)].sort(), ["public.chantiers", "public.planning_config", SAUV].sort(),
    "écritures : sauvegarde, copie planning_config, et chantiers (corps inchangé de refonte_appliquer_chantiers)");
  for (const nom of ["refonte_appliquer_chantiers", "refonte_miroir_chantiers"]) {
    const f = norm(fonction(MIG, nom));
    assert.match(f, /language plpgsql set search_path to 'public' as \$function\$/, `${nom} : search_path public, invoker`);
  }
});

// ─── 2. Fonctions = production + un seul ajout ──────────────────────────────
test("2. refonte_appliquer_chantiers = production, plus 'mode_execution' retiré de donnees", () => {
  const prod = fonction(ROLL, "refonte_appliquer_chantiers");
  const nouv = fonction(MIG, "refonte_appliquer_chantiers");
  assert.ok(!/mode_execution/.test(prod), "la production ne connaît pas mode_execution");
  assert.equal(nouv, prod.replace("'operation_id']", "'operation_id', 'mode_execution']"), "seul changement : la liste des clés retirées");
  assert.ok(!/mode_execution\s*=/.test(nouv), "la copie n'écrit jamais la colonne mode_execution");
});

const AJOUT_MIROIR = ",\n             'mode_execution', case when c.mode_execution <> 'interne' then c.mode_execution end))";
test("3. refonte_miroir_chantiers = production, plus mode_execution s'il n'est pas 'interne'", () => {
  const prod = fonction(ROLL, "refonte_miroir_chantiers");
  const nouv = fonction(MIG, "refonte_miroir_chantiers");
  assert.ok(!/mode_execution/.test(prod));
  assert.ok(prod.includes("'operation_id', c.operation_id))"));
  assert.equal(nouv, prod.replace("'operation_id', c.operation_id))", "'operation_id', c.operation_id" + AJOUT_MIROIR), "seul changement : la clé mode_execution");
  assert.match(nouv, /jsonb_strip_nulls/, "interne → null → clé absente (copie identique)");
});

// ─── 3. Ordre et rafraîchissement ───────────────────────────────────────────
test("4. sauvegarde (1 ligne exigée) avant toute réécriture ; rafraîchissement après les deux fonctions, même calcul", () => {
  const iSauv = MIG.indexOf(`insert into ${SAUV}`);
  const iF1 = MIG.indexOf("create or replace function public.refonte_appliquer_chantiers");
  const iF2 = MIG.indexOf("create or replace function public.refonte_miroir_chantiers");
  const iRafr = MIG.lastIndexOf("insert into public.planning_config");
  assert.ok(iSauv > 0 && iSauv < iF1 && iF1 < iF2 && iF2 < iRafr, "ordre sauvegarde → fonctions → rafraîchissement");
  assert.match(MIG.slice(iSauv, iF1), /where pc\.key = 'chantiers'/);
  assert.match(MIG.slice(iSauv, iF1), /if n <> 1 then raise exception/);
  const calcul = (s) => norm(s.slice(s.indexOf("select coalesce(jsonb_agg("), s.indexOf("where pc.value is distinct from excluded.value;")));
  const rafraichissement = MIG.slice(MIG.indexOf("$function$;", iF2) + "$function$;".length);
  assert.equal(calcul(rafraichissement), calcul(fonction(MIG, "refonte_miroir_chantiers")),
    "le rafraîchissement calcule exactement comme le déclencheur");
  assert.match(MIG.slice(iRafr), /where pc\.value is distinct from excluded\.value/, "réécrit seulement si la valeur change");
});

test("5. retour arrière : les deux fonctions sans mode_execution et la copie recalculée", () => {
  const code = ROLL;
  assert.ok(!/mode_execution/.test(code), "aucune trace de mode_execution dans le code du retour arrière");
  assert.ok(!/security\s+definer|\bgrant\b|\bdrop\b/i.test(code));
  assert.match(code, /insert into public\.planning_config as pc/);
});

// ─── 4. Règle de la copie rejouée en JS ─────────────────────────────────────
// Rejoue c.donnees || jsonb_strip_nulls(jsonb_build_object(...)) de la migration.
function objetCopie(c, { avecMode }) {
  const o = { ...(c.donnees || {}) };
  const cols = { id: c.id, nom: c.nom, couleur: c.couleur, statut: c.statut, operation_id: c.operation_id };
  if (avecMode) cols.mode_execution = c.mode_execution !== "interne" ? c.mode_execution : null;
  for (const [k, v] of Object.entries(cols)) if (v != null) o[k] = v;
  return o;
}
// Rejoue r.e - array[...] de refonte_appliquer_chantiers (sens inverse).
const donneesDepuisCopie = (e, cles) => Object.fromEntries(Object.entries(e).filter(([k]) => !cles.includes(k)));

test("6. copie : interne identique à avant, sous-traité écarté par la règle ; sens inverse sans mode_execution", () => {
  // exemple issu des tests, données fictives
  const chantiers = [
    { id: "ch-a", nom: "Chantier fictif A", couleur: "#111111", statut: "En cours", operation_id: "op-1", mode_execution: "interne", donnees: { client: "x" } },
    { id: "ch-b", nom: "Chantier fictif B", couleur: "#222222", statut: "En cours", operation_id: "op-2", mode_execution: "sous_traite", donnees: {} },
    { id: "ch-c", nom: "Chantier fictif C", couleur: "#333333", statut: null, operation_id: "op-3", mode_execution: "interne", donnees: {} },
  ];
  const avant = chantiers.map((c) => objetCopie(c, { avecMode: false }));
  const apres = chantiers.map((c) => objetCopie(c, { avecMode: true }));
  assert.deepEqual(apres[0], avant[0], "interne : objet identique");
  assert.deepEqual(apres[2], avant[2], "interne sans statut : objet identique");
  assert.equal(apres[1].mode_execution, "sous_traite");
  assert.deepEqual(filtrerChantiersNosEquipes(avant).map((c) => c.id), avant.filter((c) => estChantierActif(c)).map((c) => c.id),
    "copie d'avant : la règle se comportait comme estChantierActif (le défaut corrigé)");
  assert.ok(!filtrerChantiersNosEquipes(apres).some((c) => c.id === "ch-b"), "copie d'après : le sous-traité sort");
  assert.ok(!filtrerChantiersNosEquipes(apres, { inclureTermines: true }).some((c) => c.id === "ch-b"), "Heures indirectes (inclureTermines)");
  for (const c of [apres[0], apres[2]]) assert.equal(estChantierNosEquipes(c), estChantierActif(c), "interne inchangé");
  const CLES_PROD = ["id", "nom", "couleur", "statut", "operation_id"];
  const CLES_NOUV = [...CLES_PROD, "mode_execution"];
  assert.ok("mode_execution" in donneesDepuisCopie(apres[1], CLES_PROD), "sans le correctif, la copie relue glisserait mode_execution dans donnees");
  assert.ok(!("mode_execution" in donneesDepuisCopie(apres[1], CLES_NOUV)), "avec le correctif : jamais");
  assert.deepEqual(donneesDepuisCopie(apres[0], CLES_NOUV), chantiers[0].donnees, "donnees d'un interne inchangées");
});

// ─── 5. Les deux écrans passent par la règle sur la copie ───────────────────
test("7. « J'ai fait autre chose » et « Heures indirectes » filtrent la copie par estChantierNosEquipes", () => {
  const panneau = lire("src/Renovation/PanneauAutreChose.jsx");
  assert.match(panneau, /tousChantiers\.filter\(c => !chantiersDuJour\.some\(d => d\.id === c\.id\) && estChantierNosEquipes\(c\)\)/);
  const rapport = lire("src/Renovation/RapportMobile.jsx");
  assert.match(rapport, /\(planData\?\.chantiersData \|\| \[\]\)\.filter\(c => estChantierNosEquipes\(c, \{ inclureTermines: true \}\)\)/);
  assert.match(rapport, /if \(r\.key === "chantiers"\) setChantiers\(r\.value\)/, "liste du panneau = copie planning_config");
  assert.match(rapport, /tousChantiers=\{chantiers\}/);
});

console.log(`\n${n} contrôles verts — copie des chantiers avec le mode d'exécution (tâche 6b).`);
