// ─────────────────────────────────────────────────────────────────────────────
// verif-reprise-prodhomme — chantiers sous-traités, tâche 9
// (docs/projets/chantiers-sous-traites.md, étape 6 : reprise de PROD'HOMME).
//
// Contrôle statique du SQL (aucune connexion à la base) :
//   1. Les comptes sont vérifiés AVANT toute écriture : le bloc de contrôles
//      (2 chantiers, 1 + 1 phasages, 9 ouvrages, 8 tâches sans nom à 100 %,
//      Peinture sans tâche, 3 ouvrages sans tâche au complémentaire, journal,
//      pointages, sauvegardes absentes) précède la première création, insertion
//      ou mise à jour ; chaque écriture est suivie d'un contrôle du nombre de
//      lignes qui annule tout en cas d'écart.
//   2. Chaque sauvegarde datée reçoit RLS + policy RESTRICTIVE
//      profero_collaborateurs_seulement + revoke anon / authenticated.
//   3. Rien d'autre n'est touché : seules écritures autorisées — les deux
//      sauvegardes, chantiers.mode_execution, phasages.ouvrages / updated_at,
//      avancement_journal.source → « reconstitution » (lignes de la reprise).
//      Ni suppression, ni GRANT, ni fonction, ni SECURITY DEFINER, ni policy
//      métier, ni sous-traitant ou montant écrit.
//   4. La tâche gérée écrite a EXACTEMENT la forme de
//      avancementSousTraite.nouvelleTacheSousTraitance (mêmes clés, mêmes
//      valeurs fixes, id « st_<ouvrage> »).
//   5. L'essai recopie la migration à l'identique, dans une transaction qui
//      se termine par raise exception 'RESULTAT %' (donc annulée).
//   6. Le retour arrière lit les deux sauvegardes, refuse si le phasage a
//      bougé depuis, et retire exactement les lignes de journal de la reprise.
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { nouvelleTacheSousTraitance, LIBELLE_TACHE_SOUS_TRAITANT, GEREE_PAR_SOUS_TRAITANCE } from "../src/Renovation/avancementSousTraite.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentairesSql = (s) => s.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");

let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }

const fichiers = readdirSync(join(racine, "supabase/migrations")).filter((f) => /_reprise_prodhomme_sous_traite\.sql$/.test(f));
const MIG_BRUT = lire(`supabase/migrations/${fichiers[0] || "absent"}`);
const MIG = sansCommentairesSql(MIG_BRUT).toLowerCase();
const ESSAI = lire("sql/202612_reprise_prodhomme_sous_traite_essai.sql");
const ROLL = sansCommentairesSql(lire("sql/202612_reprise_prodhomme_sous_traite_rollback.sql")).toLowerCase();
const SAUVS = ["sauvegarde_20261212_reprise_prodhomme_chantiers", "sauvegarde_20261212_reprise_prodhomme_phasages"];
const PRINCIPAL = "prodhomme-les-ponts-de-ce-1796977480088";
const COMPLEMENT = "prodhomme-les-ponts-de-ce-devis-complementaire-1796986560558";

test("0. une seule migration de reprise, en-tête en français (ce qu'elle fait, lignes visées, retour arrière)", () => {
  assert.equal(fichiers.length, 1, "un seul fichier *_reprise_prodhomme_sous_traite.sql");
  for (const m of ["CE QU'ELLE FAIT", "LIGNES VISÉES", "RETOUR ARRIÈRE", "arrêt obligatoire"]) assert.ok(MIG_BRUT.includes(m), `en-tête : ${m}`);
  assert.ok(MIG.includes(`'${PRINCIPAL}'`) && MIG.includes(`'${COMPLEMENT}'`), "les deux chantiers sont nommés");
});

test("1. comptes vérifiés avant toute écriture, contrôle après chaque écriture", () => {
  const premiereEcriture = Math.min(...[/create\s+table/, /\binsert\s+into/, /\bupdate\s+public\./].map((r) => { const m = r.exec(MIG); return m ? m.index : Infinity; }));
  const avant = MIG.slice(0, premiereEcriture);
  const attendus = [
    /if n <> 2 then raise exception/, // 2 chantiers internes
    /chantier_id = c_principal;\s*if n <> 1 then raise exception/, // 1 phasage principal
    /chantier_id = c_complement;\s*if n <> 1 then raise exception/, // 1 phasage complémentaire
    /jsonb_array_length\(v_ouvrages\) <> 9/, // 9 ouvrages
    /if n <> 8 then raise exception[^;]*tâche sans nom/, // 8 tâches sans nom à 100 %
    /= 3096/, // Peinture sans tâche
    /like 'st\\_%'/, // aucune tâche gérée déjà présente
    /avancement_journal j[\s\S]*= 100;\s*if n <> 8/, // journal des 8 tâches
    /from public\.pointages/, // aucun pointage
    /jsonb_array_length\(v_ouvrages\) <> 3/, // complémentaire : 3 ouvrages
    /tâche\(s\) dans le complémentaire au lieu de 0/,
    /to_regclass\('public\.sauvegarde_20261212_reprise_prodhomme_chantiers'\)/,
  ];
  attendus.forEach((r) => assert.ok(r.test(avant), `contrôle préalable absent ou après une écriture : ${r}`));
  // Après chaque écriture : get diagnostics + raise si le nombre diffère.
  const ecritures = [...MIG.matchAll(/\b(insert into public\.\w+|update public\.\w+[^;]*;)/g)].map((m) => m.index);
  assert.ok(ecritures.length >= 5, "insertions et mises à jour présentes");
  ecritures.forEach((i) => {
    const suite = MIG.slice(i, i + 900);
    assert.ok(/get diagnostics n = row_count;[\s\S]*?if n <> \d+ then raise exception/.test(suite), `écriture sans contrôle du nombre de lignes : ${MIG.slice(i, i + 80)}`);
  });
  // Contrôles finaux : 8 lignes de journal, avancement et production identiques.
  assert.ok(/journal : % lignes écrites au lieu de 8/.test(MIG), "8 lignes de journal exactement");
  assert.ok(/ouvrage\(s\) dont l''avancement change/.test(MIG), "avancement de chaque ouvrage comparé");
  assert.ok(/v_av_apres <> 10404/.test(MIG), "production 10 404 € vérifiée");
});

test("2. sauvegardes datées : RLS + policy restrictive + aucun droit anon / authenticated", () => {
  for (const t of SAUVS) {
    const q = `public.${t}`;
    assert.ok(MIG.includes(`create table ${q} (`), `création ${t}`);
    assert.ok(MIG.includes(`alter table ${q} enable row level security;`), `RLS ${t}`);
    const pol = new RegExp(`create policy profero_collaborateurs_seulement on ${q.replace(/\./g, "\\.")}\\s+as restrictive for all to authenticated\\s+using \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\) with check \\(\\(select public\\.est_collaborateur_actif\\(\\)\\)\\);`);
    assert.ok(pol.test(MIG), `policy profero_collaborateurs_seulement ${t}`);
    assert.ok(MIG.includes(`revoke all on table ${q} from anon, authenticated;`), `revoke ${t}`);
    assert.ok(MIG.indexOf(`insert into ${q}`) > MIG.indexOf(`revoke all on table ${q}`), `${t} protégée avant d'être remplie`);
  }
  assert.ok(MIG.indexOf("insert into public.sauvegarde_20261212_reprise_prodhomme_phasages") < MIG.indexOf("update public.chantiers"), "sauvegardes avant toute réécriture");
});

test("3. rien d'autre n'est touché", () => {
  for (const interdit of [/security\s+definer/, /\bgrant\b/, /\bdrop\b/, /\bdelete\b/, /\btruncate\b/, /create\s+(or\s+replace\s+)?function/, /create\s+trigger/, /alter\s+policy/, /owner\s+to/, /disable\s+trigger/, /session_replication_role/]) {
    assert.ok(!interdit.test(MIG), `interdit : ${interdit}`);
  }
  const cibles = [...MIG.matchAll(/\b(insert into|update|create table|alter table|create policy \w+ on|revoke all on table)\s+(public\.\w+)/g)].map((m) => m[2]);
  const permises = new Set(["public.chantiers", "public.phasages", "public.avancement_journal", ...SAUVS.map((t) => `public.${t}`)]);
  cibles.forEach((c) => assert.ok(permises.has(c), `écriture hors périmètre : ${c}`));
  // chantiers : uniquement mode_execution → 'sous_traite', sur les deux PROD'HOMME.
  const majChantiers = [...MIG.matchAll(/update public\.chantiers\s+set\s+([^;]*?)\s+where\s+([^;]*);/g)];
  assert.equal(majChantiers.length, 1);
  assert.equal(majChantiers[0][1].trim(), "mode_execution = 'sous_traite'");
  assert.ok(majChantiers[0][2].includes(PRINCIPAL) && majChantiers[0][2].includes(COMPLEMENT));
  assert.ok(!/sous_traitant_id\s*=|montant_sous_traite_ht\s*=/.test(MIG.replace(/where[^;]*;/g, ";")), "ni sous-traitant ni montant écrits");
  assert.ok(!/insert into public\.fournisseurs/.test(MIG), "aucune fiche fournisseur créée");
  // phasages : ouvrages + updated_at d'UNE ligne (le principal).
  const majPhasages = [...MIG.matchAll(/update public\.phasages set ([^;]*?) where ([^;]*);/g)];
  assert.equal(majPhasages.length, 1);
  assert.equal(majPhasages[0][1].trim(), "ouvrages = v_apres, updated_at = now()");
  assert.equal(majPhasages[0][2].trim(), "id = v_id");
  // journal : seule la source des lignes de la reprise passe en reconstitution.
  const majJournal = [...MIG.matchAll(/update public\.avancement_journal j set ([^;]*?)\s+where ([^;]*);/g)];
  assert.equal(majJournal.length, 1);
  assert.equal(majJournal[0][1].trim(), "source = 'reconstitution'");
  for (const f of ["j.chantier_id = c_principal", "j.created_at = now()", "j.auteur = c_auteur", "j.source = 'correction'"]) assert.ok(majJournal[0][2].includes(f), `filtre journal : ${f}`);
  // Contexte du journal posé puis effacé autour de l'écriture du phasage.
  const iSet = MIG.indexOf("set_config('profero.journal_avancement',\n    jsonb_build_object('source', 'correction'");
  const iUpd = MIG.indexOf("update public.phasages set");
  const iReset = MIG.indexOf("set_config('profero.journal_avancement', '', true)");
  assert.ok(iSet > 0 && iSet < iUpd && iUpd < iReset, "contexte du journal autour de l'écriture");
  assert.ok(MIG.includes("'dates', v_dates"), "dates de réalisation reprises des tâches remplacées");
});

test("4. tâche gérée : forme exacte de nouvelleTacheSousTraitance", () => {
  const ref = nouvelleTacheSousTraitance({ id: "abc" }, 100);
  const bloc = /jsonb_build_array\(jsonb_build_object\(([\s\S]*?)\)\)\)/.exec(MIG_BRUT);
  assert.ok(bloc, "construction de la tâche trouvée");
  const cles = [...bloc[1].matchAll(/^\s*'(\w+)',/gm)].map((m) => m[1]);
  assert.deepEqual([...cles].sort(), Object.keys(ref).sort(), "mêmes clés que le module");
  assert.equal(ref.id, "st_abc");
  assert.ok(bloc[1].includes("'id', 'st_' || (o->>'id')"), "id st_<ouvrage>");
  assert.ok(bloc[1].includes(`'nom', '${LIBELLE_TACHE_SOUS_TRAITANT}'`), "libellé");
  assert.ok(bloc[1].includes(`'geree_par', '${GEREE_PAR_SOUS_TRAITANCE}'`), "geree_par");
  assert.ok(bloc[1].includes("'ratio', null") && ref.ratio === null);
  assert.ok(bloc[1].includes("'ouvriers', '[]'::jsonb") && Array.isArray(ref.ouvriers) && ref.ouvriers.length === 0);
  assert.ok(bloc[1].includes("'heures_estimees', 0") && ref.heures_estimees === 0);
  assert.ok(bloc[1].includes("'heures_vendues', 0") && ref.heures_vendues === 0);
  assert.ok(bloc[1].includes("'heures_reelles', null") && ref.heures_reelles === null);
  assert.ok(bloc[1].includes("'avancement', round(public._avancement_valeur(o->'taches'->0))::int"), "même % que la tâche remplacée");
});

test("5. essai : migration recopiée à l'identique, transaction annulée", () => {
  const debut = ESSAI.indexOf("-- >>> MIGRATION (recopiée à l'identique)\n");
  const fin = ESSAI.indexOf("-- <<< FIN DE LA MIGRATION");
  assert.ok(debut > 0 && fin > debut, "repères >>> / <<<");
  const copie = ESSAI.slice(debut + "-- >>> MIGRATION (recopiée à l'identique)\n".length, fin);
  assert.equal(copie, MIG_BRUT, "copie identique de la migration");
  assert.ok(/^begin;$/m.test(ESSAI.slice(0, debut)), "begin; avant la migration");
  assert.ok(!/^\s*commit\s*;/im.test(ESSAI), "aucun commit");
  const apres = ESSAI.slice(fin).trim();
  assert.ok(/raise exception 'RESULTAT %', v::text;\s*end\s*\$do\$;$/.test(apres), "dernière instruction : raise exception 'RESULTAT %'");
  for (const k of ["lignes_touchees", "journal_lignes_creees", "sauvegardes", "production_au_12_12_avant_apres", "avancement_chantier_pct", "rien_d_autre"]) assert.ok(ESSAI.includes(`'${k}'`), `résultat : ${k}`);
});

test("6. retour arrière depuis les sauvegardes, refus si le phasage a bougé", () => {
  SAUVS.forEach((t) => assert.ok(ROLL.includes(`public.${t}`), `lit ${t}`));
  assert.ok(/v_rev is distinct from v_rev_sauvee \+ 1/.test(ROLL), "refus si le phasage a été modifié depuis");
  assert.ok(/created_at >= v_le and auteur is distinct from c_reprise/.test(ROLL), "refus si le journal a bougé depuis");
  assert.ok(/update public\.chantiers c set mode_execution = s\.mode_execution/.test(ROLL), "mode d'exécution remis");
  assert.ok(/update public\.phasages p set ouvrages = s\.ouvrages, updated_at = now\(\)/.test(ROLL), "ouvrages remis");
  assert.ok(/if n <> 16 then raise exception/.test(ROLL), "retire exactement 16 lignes de journal (8 reprise + 8 retour)");
  const auteurMig = /c_auteur\s+constant text := '([^;]*)';/.exec(MIG_BRUT)?.[1];
  const auteurRoll = /c_reprise\s+constant text := '([^;]*)';/.exec(lire("sql/202612_reprise_prodhomme_sous_traite_rollback.sql"))?.[1];
  assert.ok(auteurMig && auteurMig === auteurRoll, "même auteur de reprise dans la migration et le retour arrière");
  for (const interdit of [/\bdrop\b/, /\bgrant\b/, /security\s+definer/, /\btruncate\b/]) assert.ok(!interdit.test(ROLL), `interdit : ${interdit}`);
});

console.log(`\n${n} contrôles verts — reprise PROD'HOMME (statique, aucune connexion à la base).`);
