#!/usr/bin/env node
// Vérifie l'aperçu « Voir comme le client » (tâche 3 du projet portail-client-invest) :
//   - la fonction de base portail_apercu_client (migration 20261209160000, redéfinie à l'identique avec la
//     carte du conseiller par 20261209210000, puis avec l'indication « vous devez agir » des étapes par
//     20261209220000, tâche 5b, puis avec les critères de recherche par 20261210090000, tâche 7, puis avec les biens
//     montrés par 20261210120000, tâche 8, puis avec les propositions d'investissement envoyées par 20261210150000,
//     tâche 9, puis avec les mémorandums par 20261210170000, tâche 9b, puis avec l'état de la réponse du client aux
//     propositions par 20261210190000, tâche 10, puis avec le fil de messages par 20261210220000, tâche 12) :
//     administrateurs seulement, lecture seule, et lecture des MÊMES vues /
//     colonnes / fonctions que l'écran du client ;
//   - tâche 5b : la vue portail_etapes ne laisse sortir qu'un booléen client_doit_agir, jamais la valeur
//     interne « qui agit » ni le collaborateur désigné ; retour arrière propre ;
//   - sur un VRAI PostgreSQL (PGlite) : l'aperçu d'un admin = ce que le client lit lui-même, pour deux
//     clients fictifs ; refus pour tout autre rôle et pour anon ; identité de l'admin rétablie ;
//   - le bureau : mêmes composants que le client, lectureSeule, aucun bouton d'écriture, bouton
//     réservé aux administrateurs.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-apercu.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import { propsApercu, bandeauApercu, peutVoirCommeClient } from "../src/Portail/apercuVue.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const APERCU = "supabase/migrations/20261209160000_portail_client_invest_apercu.sql";
const SQL = lire(APERCU);
const CODE_SQL_ORIGINE = SQL.replace(/--.*$/gm, "");
const CONSEILLER = "supabase/migrations/20261209210000_portail_client_invest_conseiller.sql";
const SQL_CONSEILLER = lire(CONSEILLER);
const AGIR = "supabase/migrations/20261209220000_portail_client_invest_client_doit_agir.sql";
const SQL_AGIR = lire(AGIR);
const CODE_AGIR = SQL_AGIR.replace(/--.*$/gm, "");
const ROLLBACK_AGIR = lire("sql/202612_portail_client_invest_client_doit_agir_rollback.sql");
const CORPS_AGIR = (CODE_AGIR.slice(CODE_AGIR.indexOf("create or replace function public.portail_apercu_client")).match(/as \$\$([\s\S]*?)\$\$;/) || [])[1] || "";
// Tâche 7 : critères de recherche, après l'indication « vous devez agir » de la tâche 5b et la carte du conseiller de la tâche 6.
const RECHERCHE = "supabase/migrations/20261210090000_portail_client_invest_recherche.sql";
const SQL_RECHERCHE = lire(RECHERCHE);
const CODE_RECHERCHE = SQL_RECHERCHE.replace(/--.*$/gm, "");
const ROLLBACK_RECHERCHE = lire("sql/202612_portail_client_invest_recherche_rollback.sql");
const CORPS_RECHERCHE = (CODE_RECHERCHE.slice(CODE_RECHERCHE.indexOf("create or replace function public.portail_apercu_client")).match(/as \$\$([\s\S]*?)\$\$;/) || [])[1] || "";
// Tâche 8 : biens montrés au client.
const BIENS = "supabase/migrations/20261210120000_portail_client_invest_biens.sql";
const SQL_BIENS = lire(BIENS);
const CODE_BIENS = SQL_BIENS.replace(/--.*$/gm, "");
const ROLLBACK_BIENS = lire("sql/202612_portail_client_invest_biens_rollback.sql");
const CORPS_BIENS = (CODE_BIENS.slice(CODE_BIENS.indexOf("create or replace function public.portail_apercu_client")).match(/as \$\$([\s\S]*?)\$\$;/) || [])[1] || "";
// Définition EN VIGUEUR de la fonction : la dernière migration qui la (re)crée (tâche 9 : propositions envoyées au client).
const PROPOSITIONS = "supabase/migrations/20261210150000_portail_client_invest_propositions.sql";
const SQL_PROPOSITIONS = lire(PROPOSITIONS);
const CODE_PROPOSITIONS = SQL_PROPOSITIONS.replace(/--.*$/gm, "");
const ROLLBACK_PROPOSITIONS = lire("sql/202612_portail_client_invest_propositions_rollback.sql");
const OPPORTUNITES = "supabase/migrations/20261130150000_invest_opportunites.sql";
const CORPS_PROPOSITIONS = (CODE_PROPOSITIONS.slice(CODE_PROPOSITIONS.indexOf("create or replace function public.portail_apercu_client")).match(/as \$\$([\s\S]*?)\$\$;/) || [])[1] || "";
// Définition EN VIGUEUR depuis la tâche 9b : mémorandums des propositions (corps repris de la base, sans commentaires).
const MEMOS = "supabase/migrations/20261210170000_portail_client_invest_photos_memorandum.sql";
const SQL_MEMOS = lire(MEMOS);
const CODE_MEMOS = SQL_MEMOS.replace(/--.*$/gm, "");
const ROLLBACK_MEMOS = lire("sql/202612_portail_client_invest_photos_memorandum_rollback.sql");
const CORPS_MEMOS = (CODE_MEMOS.slice(CODE_MEMOS.indexOf("create or replace function public.portail_apercu_client")).match(/as \$\$([\s\S]*?)\$\$;/) || [])[1] || "";
// Définition EN VIGUEUR depuis la tâche 10 : état de la réponse du client aux propositions (corps 9b de la base, plus
// six colonnes dans la seule lecture des propositions).
const REPONSE = "supabase/migrations/20261210190000_portail_client_invest_reponse_proposition.sql";
const SQL_REPONSE = lire(REPONSE);
const CODE_REPONSE = SQL_REPONSE.replace(/--.*$/gm, "");
const ROLLBACK_REPONSE = lire("sql/202612_portail_client_invest_reponse_proposition_rollback.sql");
const CODE_SQL_REPONSE = CODE_REPONSE.slice(CODE_REPONSE.indexOf("create or replace function public.portail_apercu_client"));
const CORPS_REPONSE = (CODE_SQL_REPONSE.match(/as \$\$([\s\S]*?)\$\$;/) || [])[1] || "";
// Définition EN VIGUEUR depuis la tâche 12 : fil de messages (corps de la tâche 10, plus la seule clé « messages »).
const MESSAGES = "supabase/migrations/20261210220000_portail_client_invest_messages.sql";
const SQL_MESSAGES = lire(MESSAGES);
const CODE_MESSAGES = SQL_MESSAGES.replace(/--.*$/gm, "");
const ROLLBACK_MESSAGES = lire("sql/202612_portail_client_invest_messages_rollback.sql");
// Lancement 4l : date de mise à jour des étapes (une colonne ajoutée à la fin de portail_etapes ; aperçu inchangé).
const DATE_MAJ = "supabase/migrations/20261218120000_portail_etapes_date_mise_a_jour.sql";
const SQL_DATE_MAJ = lire(DATE_MAJ);
const CODE_DATE_MAJ = SQL_DATE_MAJ.replace(/--.*$/gm, "");
const ROLLBACK_DATE_MAJ = lire("sql/202612_portail_etapes_date_mise_a_jour_rollback.sql");
const CODE_SQL = CODE_MESSAGES.slice(CODE_MESSAGES.indexOf("create or replace function public.portail_apercu_client"));
const CORPS = (CODE_SQL.match(/as \$\$([\s\S]*?)\$\$;/) || [])[1] || "";
const BLOC_MESSAGES = `
    'messages', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le, x.id), '[]'::jsonb) from (
      select v.id, v.envoye_le, v.auteur, v.auteur_nom, v.texte, v.lu_client_le
      from public.portail_messages v order by v.envoye_le desc, v.id desc limit 200) x),`;
const COLS_PROPOSITIONS_T9 = "v.id, v.envoye_le, v.titre, v.accroche, v.description, v.strategie, v.ville, v.secteur, v.adresse, v.points_forts, v.indicateurs, v.financement, v.logements, v.risques, v.mentions, v.valide_jusquau";
const COLS_PROPOSITIONS_T10 = `${COLS_PROPOSITIONS_T9}, v.repondre_avant, v.etat_reponse, v.reponse, v.reponse_motif, v.reponse_texte, v.repondu_le`;
const BLOC_MEMOS = `
    'memorandums', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoi_id), '[]'::jsonb) from (
      select v.envoi_id, v.version_numero, v.date_version, v.contenu
      from public.portail_memorandums v) x),`;
const blancs = (t) => String(t || "").replace(/--.*$/gm, "").replace(/\s+/g, " ").trim();
const BLOC_PROPOSITIONS = `
    'propositions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le desc, x.id), '[]'::jsonb) from (
      select v.id, v.envoye_le, v.titre, v.accroche, v.description, v.strategie, v.ville, v.secteur, v.adresse, v.points_forts, v.indicateurs, v.financement, v.logements, v.risques, v.mentions, v.valide_jusquau
      from public.portail_propositions v) x),`;
const BLOC_BIENS = `
    'biens', (select coalesce(jsonb_agg(to_jsonb(x) order by x.propose_le desc nulls last, x.id), '[]'::jsonb) from (
      select v.id, v.type_bien, v.ville, v.surface, v.prix, v.statut, v.motif_ecart, v.motif_precision, v.propose_le
      from public.portail_biens v) x),`;
const BLOC_RECHERCHE = `
    'recherche', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.budget, v.apport, v.rendement_vise, v.zones, v.strategie, v.travaux_acceptes
      from public.portail_recherche v) x),`;
const ROLLBACK = lire("sql/202612_portail_client_invest_apercu_rollback.sql");
const PORTAIL = lire("src/Portail/PortailClient.jsx");
const MON = lire("src/Portail/MonDossier.jsx");
const PIE = lire("src/Portail/MesPieces.jsx");
const APERCU_JSX = lire("src/Invest/crm/ApercuClient.jsx");
const FICHE = lire("src/Invest/crm/FicheClientV2.jsx");
const sansCommentaires = (s) => s.replace(/\/\/.*$/gm, "");

// ── 1. La migration ne crée qu'une fonction, sûre ─────────────────────────────────────────────
test("1. migration purement additive : une seule fonction créée, rien d'autre (ni table, ni vue, ni policy, ni donnée)", () => {
  const creations = [...CODE_SQL_ORIGINE.matchAll(/\bcreate\s+(or\s+replace\s+)?(\w+)\s+([\w.]+)/gi)].map((m) => `${m[2].toLowerCase()} ${m[3]}`);
  assert.deepEqual(creations, ["function public.portail_apercu_client"]);
  assert.ok(!/\b(alter|drop|truncate|policy)\b/i.test(CODE_SQL_ORIGINE), "aucune modification d'objet existant");
  assert.ok(!/\b(insert\s+into|update\s+public|delete\s+from)\b/i.test(CODE_SQL_ORIGINE), "aucune écriture de données");
  assert.ok(CORPS.length > 1000, "définition en vigueur trouvée (migration de la tâche 9)");
  assert.match(ROLLBACK, /drop function if exists public\.portail_apercu_client\(uuid\);/);
});
test("2. fonction STABLE, SECURITY DEFINER, search_path vide ; droits : ni public ni anon, exécution par authenticated seulement", () => {
  assert.match(CODE_SQL, /language plpgsql\s+stable\s+security definer\s+set search_path = ''/);
  assert.match(CODE_SQL, /revoke all on function public\.portail_apercu_client\(uuid\) from public, anon, authenticated;/);
  const grants = [...CODE_SQL.matchAll(/grant\s+(\w+)\s+on\s+function\s+public\.portail_apercu_client\(uuid\)\s+to\s+([\w, ]+);/gi)].map((m) => `${m[1]} ${m[2]}`);
  assert.deepEqual(grants, ["execute authenticated"]);
});
test("2b. tâche 5b : la migration ne fait que redéfinir la vue portail_etapes (une colonne booléenne ajoutée à la fin) et l'aperçu", () => {
  const creations = [...CODE_AGIR.matchAll(/\bcreate\s+(or\s+replace\s+)?(\w+)\s+([\w.]+)/gi)].map((m) => `${m[2].toLowerCase()} ${m[3]}`);
  assert.deepEqual(creations, ["view public.portail_etapes", "function public.portail_apercu_client"]);
  assert.ok(!/\b(alter|drop|truncate|policy)\b/i.test(CODE_AGIR), "aucune modification d'autre objet");
  assert.ok(!/\b(insert\s+into|update\s+public|delete\s+from)\b/i.test(CODE_AGIR), "aucune écriture de données");
  const vue = CODE_AGIR.match(/create or replace view public\.portail_etapes with \(security_barrier = true\) as([\s\S]*?);/);
  assert.ok(vue, "vue security_barrier");
  const colonnes = vue[1].match(/select([\s\S]*?)\bfrom\b/)[1].split(/,(?![^()]*\))/).map((c) => c.trim());
  assert.deepEqual(colonnes, ["e.id", "e.dossier_id", "e.etape", "e.statut", "e.date_debut", "e.date_fin", "coalesce(e.balle = 'client', false) as client_doit_agir"],
    "colonnes d'avant, dans le même ordre, plus le seul booléen à la fin");
  assert.match(vue[1], /where e\.operation_id is null\s+and d\.portail_visible is true\s+and d\.client_id = \(select public\.portail_client_id\(\)\)$/, "même filtre (client de la connexion)");
  assert.equal((vue[1].match(/balle/g) || []).length, 1, "la valeur interne n'est lue qu'une fois, pour le booléen");
  assert.ok(!/balle_utilisateur_id|balle_tiers_libelle|commentaire|blocage_motif|prochaine_action/.test(vue[1]), "aucune autre colonne interne");
  assert.match(CODE_AGIR, /revoke all on public\.portail_etapes from public, anon, authenticated;\s+grant select on public\.portail_etapes to authenticated;/);
  // Seule différence avec la définition précédente de l'aperçu : la colonne ajoutée aux étapes (et son commentaire).
  const corpsPrec = (SQL_CONSEILLER.replace(/--.*$/gm, "").match(/create or replace function public\.portail_apercu_client[\s\S]*?as \$\$([\s\S]*?)\$\$;/) || [])[1];
  assert.equal(CORPS_AGIR.replace("v.date_fin, v.client_doit_agir", "v.date_fin"), corpsPrec, "aperçu : même corps, plus la colonne");
  assert.match(ROLLBACK_AGIR, /drop view public\.portail_etapes;\s+create view public\.portail_etapes with \(security_barrier = true\) as/);
});
test("2c. tâche 7 : la migration crée la seule vue portail_recherche et redéfinit l'aperçu à l'identique, plus la clé « recherche »", () => {
  const creations = [...CODE_RECHERCHE.matchAll(/\bcreate\s+(or\s+replace\s+)?(\w+)\s+([\w.]+)/gi)].map((m) => `${m[2].toLowerCase()} ${m[3]}`);
  assert.deepEqual(creations, ["view public.portail_recherche", "function public.portail_apercu_client"]);
  assert.ok(!/\b(alter|drop|truncate|policy)\b/i.test(CODE_RECHERCHE), "aucune modification d'autre objet");
  assert.ok(!/\b(insert\s+into|update\s+public|delete\s+from)\b/i.test(CODE_RECHERCHE), "aucune écriture de données");
  assert.equal(CORPS_RECHERCHE.replace(BLOC_RECHERCHE, ""), CORPS_AGIR, "aperçu : corps de la tâche 5b, plus la seule clé « recherche »");
  assert.match(ROLLBACK_RECHERCHE, /drop view public\.portail_recherche;\s*$/);
  assert.equal((ROLLBACK_RECHERCHE.replace(/--.*$/gm, "").match(/as \$\$([\s\S]*?)\$\$;/) || [])[1], CORPS_AGIR, "retour arrière : aperçu de la tâche 5b à l'identique");
});
test("2d. tâche 8 : la migration crée la seule vue portail_biens et redéfinit l'aperçu à l'identique, plus la clé « biens »", () => {
  const creations = [...CODE_BIENS.matchAll(/\bcreate\s+(or\s+replace\s+)?(view|function|table|policy|trigger|index)\s+([\w.]+)/gi)].map((m) => `${m[2].toLowerCase()} ${m[3]}`);
  assert.deepEqual(creations, ["view public.portail_biens", "function public.portail_apercu_client"]);
  assert.ok(!/\b(drop|truncate|policy)\b/i.test(CODE_BIENS), "aucune suppression, aucune policy");
  assert.ok(!/\b(insert\s+into|update\s+public|delete\s+from)\b/i.test(CODE_BIENS), "aucune écriture de données");
  assert.equal(CORPS_BIENS.replace(BLOC_BIENS, ""), CORPS_RECHERCHE, "aperçu : corps de la tâche 7, plus la seule clé « biens »");
  assert.match(ROLLBACK_BIENS, /drop view public\.portail_biens;/);
  assert.equal((ROLLBACK_BIENS.replace(/--.*$/gm, "").match(/as \$\$([\s\S]*?)\$\$;/) || [])[1], CORPS_RECHERCHE, "retour arrière : aperçu de la tâche 7 à l'identique");
});
test("2e. tâche 9 : aperçu redéfini à l'identique, plus la seule clé « propositions » ; retour arrière = aperçu de la tâche 8", () => {
  assert.ok(CORPS_PROPOSITIONS.includes(BLOC_PROPOSITIONS), "clé « propositions » lue dans la vue portail_propositions");
  assert.equal(CORPS_PROPOSITIONS.replace(BLOC_PROPOSITIONS, ""), CORPS_BIENS, "aperçu : corps de la tâche 8, plus la seule clé « propositions »");
  assert.match(ROLLBACK_PROPOSITIONS, /drop view public\.portail_propositions;/);
  assert.equal((ROLLBACK_PROPOSITIONS.replace(/--.*$/gm, "").match(/as \$\$([\s\S]*?)\$\$;/) || [])[1], CORPS_BIENS, "retour arrière : aperçu de la tâche 8 à l'identique");
});
test("2f. tâche 9b : aperçu redéfini à l'identique (corps de la base), plus la seule clé « memorandums » ; retour arrière = aperçu de la tâche 9", () => {
  assert.ok(CORPS_MEMOS.includes(BLOC_MEMOS), "clé « memorandums » lue dans la vue portail_memorandums");
  assert.equal(blancs(CORPS_MEMOS.replace(BLOC_MEMOS, "")), blancs(CORPS_PROPOSITIONS), "aperçu : corps de la tâche 9, plus la seule clé « memorandums »");
  assert.match(ROLLBACK_MEMOS, /drop view if exists public\.portail_memorandums;/);
  assert.equal(blancs((ROLLBACK_MEMOS.replace(/--.*$/gm, "").match(/as \$\$([\s\S]*?)\$\$;/) || [])[1]), blancs(CORPS_PROPOSITIONS), "retour arrière : aperçu de la tâche 9 à l'identique");
});
test("2g. tâche 10 : aperçu redéfini à l'identique (corps 9b de la base), seule la lecture des propositions reçoit l'état de la réponse ; retour arrière = aperçu de la tâche 9b", () => {
  assert.ok(CORPS_REPONSE.includes(COLS_PROPOSITIONS_T10), "propositions lues avec l'état de la réponse");
  assert.equal(blancs(CORPS_REPONSE.replace(COLS_PROPOSITIONS_T10, COLS_PROPOSITIONS_T9)), blancs(CORPS_MEMOS), "aperçu : corps de la tâche 9b, plus les seules colonnes de la réponse");
  assert.equal(blancs((ROLLBACK_REPONSE.replace(/--.*$/gm, "").match(/create or replace function public\.portail_apercu_client[\s\S]*?as \$\$([\s\S]*?)\$\$;/) || [])[1]), blancs(CORPS_MEMOS), "retour arrière : aperçu de la tâche 9b à l'identique");
});
test("2h. tâche 12 : aperçu redéfini à l'identique (corps de la tâche 10), plus la seule clé « messages » ; retour arrière = aperçu de la tâche 10", () => {
  assert.ok(CORPS.includes(BLOC_MESSAGES), "clé « messages » lue dans la vue portail_messages");
  assert.equal(blancs(CORPS.replace(BLOC_MESSAGES, "")), blancs(CORPS_REPONSE), "aperçu : corps de la tâche 10, plus la seule clé « messages »");
  assert.equal(blancs((ROLLBACK_MESSAGES.replace(/--.*$/gm, "").match(/create or replace function public\.portail_apercu_client[\s\S]*?as \$\$([\s\S]*?)\$\$;/) || [])[1]), blancs(CORPS_REPONSE), "retour arrière : aperçu de la tâche 10 à l'identique");
  assert.match(ROLLBACK_MESSAGES, /drop view if exists public\.portail_messages;/);
});
test("3. contrôle administrateur AVANT toute lecture et avant tout changement d'identité ; refus 42501", () => {
  const controle = CORPS.indexOf("public.is_admin()");
  assert.ok(controle > 0, "is_admin() appelé");
  assert.match(CORPS, /if not \(coalesce\(public\.is_admin\(\), false\) and coalesce\(public\.est_collaborateur_actif\(\), false\)\) then\s+raise exception 'Accès refusé' using errcode = '42501';/);
  for (const apres of ["set_config", "invest_portail_comptes", "portail_dossier", "portail_donnees_dossier"]) assert.ok(CORPS.indexOf(apres) > controle, `${apres} après le contrôle`);
});
test("4. lecture seule : aucune écriture, jamais invest_dossier_etapes en direct, aucune fonction d'écriture du portail", () => {
  assert.ok(!/\b(insert|update|delete|merge|truncate|copy)\b/i.test(CORPS), "aucune instruction d'écriture");
  assert.ok(!/invest_dossier_etapes/.test(CORPS), "les étapes ne sont lues que par la vue portail_etapes");
  assert.ok(!/portail_enregistrer_reponse|portail_maj_telephone|execute\s/i.test(CORPS), "ni fonction d'écriture, ni SQL dynamique");
  const tables = [...CORPS.matchAll(/\bfrom\s+public\.(\w+)/g)].map((m) => m[1]).filter((t) => !t.startsWith("portail_"));
  assert.deepEqual([...new Set(tables)], ["invest_portail_comptes"], "seule table lue : le compte portail du client (comme portail_client_id())");
  // identité rétablie : les trois réglages lus avant sont réécrits après la lecture
  for (const g of ["request.jwt.claims", "request.jwt.claim", "request.jwt.claim.sub"])
    assert.ok(new RegExp(`set_config\\('${g.replace(/\./g, "\\.")}', coalesce\\(v_\\w+, ''\\), true\\)`).test(CORPS), `réglage ${g} rétabli`);
});

// ── 2. Mêmes vues, mêmes colonnes, même ordre que l'écran du client ─────────────────────────────
const normalise = (cols) => cols.split(",").map((c) => c.trim().replace(/^v\./, "")).join(",");
const lecturesFront = () => {
  const m = new Map();
  for (const [, v, cols] of PORTAIL.matchAll(/lire\("(portail_\w+)", "([^"]+)"\)/g)) m.set(v, cols);
  for (const src of [MON, PIE]) for (const [, v, cols] of src.matchAll(/\.from\("(portail_\w+)"\)\.select\("([^"]+)"\)/g)) m.set(v, cols);
  return m;
};
// Définition EN VIGUEUR depuis la tâche 3c du projet crm-frise-4-phases (migration 20261218083236) : corps de la
// tâche 12, plus la seule date de reprise prévue dans la section « dossiers » (comme l'écran du client).
const CODE_DATE_REPRISE = lire("supabase/migrations/20261218083236_portail_dossier_date_reprise.sql").replace(/--.*$/gm, "");
const CORPS_EN_VIGUEUR = (CODE_DATE_REPRISE.slice(CODE_DATE_REPRISE.indexOf("create or replace function public.portail_apercu_client")).match(/as \$\$([\s\S]*?)\$\$;/) || [])[1] || "";
const LIGNE_DOSSIERS = "select v.id, v.reference, v.libelle, v.statut, v.date_ouverture, v.lettre_mission_statut, v.lettre_mission_signee_le";
test("4c. tâche 3c (crm-frise-4-phases) : aperçu en vigueur = corps de la tâche 12 plus la seule date de reprise des dossiers", () => {
  assert.equal(CORPS_EN_VIGUEUR, CORPS.replace(LIGNE_DOSSIERS, `${LIGNE_DOSSIERS}, v.date_reprise_prevue`));
  assert.notEqual(CORPS_EN_VIGUEUR, CORPS);
});
const lecturesSql = () => {
  const m = new Map();
  for (const [, cols, v] of CORPS_EN_VIGUEUR.matchAll(/select\s+((?:v\.\w+,?\s*)+)\s+from public\.(portail_\w+) v/g)) m.set(v, normalise(cols));
  return m;
};
test("5. l'aperçu lit exactement les vues de l'écran du client, avec les mêmes colonnes", () => {
  const front = lecturesFront(), sql = lecturesSql();
  assert.deepEqual([...sql.keys()].sort(), [...front.keys()].sort(), "mêmes vues");
  assert.equal(front.size, 14);
  assert.equal(front.get("portail_messages"), "id,envoye_le,auteur,auteur_nom,texte,lu_client_le", "messages : jamais l'identifiant ni l'e-mail du collaborateur");
  assert.equal(front.get("portail_memorandums"), "envoi_id,version_numero,date_version,contenu", "mémorandums : lignes figées seulement");
  assert.equal(front.get("portail_propositions"), "id,envoye_le,titre,accroche,description,strategie,ville,secteur,adresse,points_forts,indicateurs,financement,logements,risques,mentions,valide_jusquau,repondre_avant,etat_reponse,reponse,reponse_motif,reponse_texte,repondu_le",
    "propositions : champs présentables seulement, plus l'état de SA réponse (jamais la tâche du conseiller)");
  assert.equal(front.get("portail_biens"), "id,type_bien,ville,surface,prix,statut,motif_ecart,motif_precision,propose_le", "biens montrés : champs présentables seulement");
  assert.equal(front.get("portail_recherche"), "budget,apport,rendement_vise,zones,strategie,travaux_acceptes", "critères de recherche : champs présentables seulement");
  assert.equal(front.get("portail_conseiller"), "nom_complet,photo,telephone,whatsapp,lien_rdv", "carte du conseiller : champs publics seulement");
  for (const [v, cols] of front) assert.equal(sql.get(v), cols, `colonnes de ${v}`);
});
test("6. mêmes fonctions de lecture que le client (sans aucune fonction d'écriture) et même ordre d'affichage", () => {
  const rpcClient = [...(MON + PIE).matchAll(/\.rpc\("(portail_\w+)"/g)].map((m) => m[1]).filter((f) => !/enregistrer|maj_/.test(f)).sort();
  const rpcSql = [...CORPS.matchAll(/public\.(portail_\w+)\(\)/g)].map((m) => m[1]).filter((f) => f !== "portail_client_id").sort();
  assert.deepEqual(rpcSql, rpcClient);
  assert.match(PORTAIL, /lire\("portail_documents", "[^"]+"\)\.order\("partage_le", \{ ascending: false \}\)/);
  assert.match(CORPS, /jsonb_agg\(to_jsonb\(x\) order by x\.partage_le desc\)/);
  assert.match(PORTAIL, /lire\("portail_evenements", "[^"]+"\)\.order\("survenu_le", \{ ascending: false \}\)\.limit\(10\)/);
  assert.match(CORPS, /from public\.portail_evenements v order by v\.survenu_le desc limit 10/);
  assert.match(PIE, /\.order\("depose_le", \{ ascending: false \}\)/);
  assert.match(PORTAIL, /lire\("portail_propositions", "[^"]+"\)\.order\("envoye_le", \{ ascending: false \}\)/);
  assert.match(CORPS, /jsonb_agg\(to_jsonb\(x\) order by x\.envoye_le desc, x\.id\)/);
  assert.match(CORPS, /jsonb_agg\(to_jsonb\(x\) order by x\.depose_le desc\)/);
  assert.match(PORTAIL, /lire\("portail_messages", "[^"]+"\)\.order\("envoye_le", \{ ascending: false \}\)\.order\("id", \{ ascending: false \}\)\.limit\(200\)/);
  assert.match(CORPS, /from public\.portail_messages v order by v\.envoye_le desc, v\.id desc limit 200\) x\)/);
  assert.ok(!/portail_marquer_messages_lus|portail_envoyer_message/.test(CORPS), "l'aperçu ne marque rien comme lu et n'envoie rien");
});

// ── 3. Banc réel (PGlite) : aperçu admin = écran du client, refus pour les autres ───────────────
const M = {
  liaison: "supabase/migrations/20261001190000_portail_client_invest_liaison.sql",
  lecture: "supabase/migrations/20261001200000_portail_client_invest_lecture.sql",
  documents: "supabase/migrations/20261001210000_portail_client_invest_documents.sql",
  ecran: "supabase/migrations/20261001220000_portail_client_invest_ecran.sql",
  reponses: "supabase/migrations/20261002180000_portail_client_invest_reponses.sql",
  depots: "supabase/migrations/20261002200000_portail_client_invest_depots.sql",
};
const CB = "11111111-1111-1111-1111-1111111111b9", UB = "00000000-0000-0000-0000-0000000000b9", CSANS = "11111111-1111-1111-1111-1111111111c9";
const JB = jeton(UB, "b@exemple.fr", "client_invest");
const CONS_A = "00000000-0000-0000-0000-0000000000d1", CONS_B = "00000000-0000-0000-0000-0000000000d2";
const DA = "22222222-2222-2222-2222-2222222222f1", DA_CACHE = "22222222-2222-2222-2222-2222222222f2", DB = "22222222-2222-2222-2222-2222222222f3";
const BIEN_P = "33333333-3333-3333-3333-3333333333e1", OPP_P = "44444444-4444-4444-4444-4444444444e1", VER_P = "55555555-5555-5555-5555-5555555555e1";
// Contenu figé d'une version validée (exemple issu des tests, données fictives), avec des valeurs internes pièges.
const PUBLIQUES = { titre: "Immeuble fictif", accroche: "Accroche fictive", description: "Description fictive", strategie: "Locatif", ville: "Villetest", secteur: "Centre",
  reference_bien: "PFI-APERCU", points_forts: ["Point fort fictif"], risques: ["Risque fictif"], mentions: ["Mention fictive"], alertes: [],
  indicateurs: [{ cle: "rendement", libelle: "Rendement brut", texte: "6,0 %", nature: "estime" }],
  financement: [{ libelle: "Coût total", texte: "200 000 €", nature: "estime" }, { libelle: "dont honoraires Profero Invest", texte: "9 999 €", nature: "calcule" }],
  logements: [{ libelle: "Lot 1", type: "T2", loyer: "600 €", nature: "estime" }], coordonnees: { nom: "SUPPORT-INTERNE" }, photos: [{ chemin: "opportunites/x/photo.jpg" }] };
const ETUDE = { collecte: { profil: { situation_familiale: "Marié(e)", revenus_nets_mois: "4800" }, documents: [
  { id: "rib", label: "RIB", statut: "Demandé" }, { id: "pi", label: "Pièce d'identité", statut: "Reçu" }] }, analyse: { diagnostic: "CONFIDENTIEL" } };

async function base() {
  const db = await nouvelleBase([M.liaison]);
  await db.exec(`
    alter table public.invest_clients add column if not exists telephone text;
    alter table public.invest_dossiers add column if not exists libelle text, add column if not exists date_ouverture date,
      add column if not exists lettre_mission_statut text, add column if not exists lettre_mission_signee_le date,
      add column if not exists portail_visible boolean not null default false,
      add column if not exists conseiller_id uuid references public.utilisateurs(id), add column if not exists created_at timestamptz default now();
    create table public.invest_dossier_etapes (id uuid primary key default gen_random_uuid(), dossier_id uuid, operation_id uuid, etape text, statut text, date_debut date, date_fin date, commentaire text,
      balle text, balle_utilisateur_id uuid, balle_tiers_libelle text, updated_at timestamptz not null default now());
    create table public.invest_dossier_evenements (id uuid primary key default gen_random_uuid(), dossier_id uuid, client_id uuid, type text, resume text, survenu_le timestamptz default now(), visible_client boolean not null default false);
    create table public.invest_mission_actions (id uuid primary key default gen_random_uuid(), client_id uuid, dossier_id uuid, step_label text, action_title text, status text, due_date date, completed_at timestamptz, commentaire text,
      linked_entity_id text, source_module text);
    create table public.invest_structuration_patrimoniale (id uuid primary key default gen_random_uuid(), client_id uuid, donnees jsonb, created_at timestamptz default now());
    do $$ declare t text; begin
      foreach t in array array['invest_dossiers','invest_dossier_etapes','invest_dossier_evenements','invest_mission_actions'] loop
        execute format('alter table public.%I enable row level security', t);
        execute format('grant all on public.%I to authenticated, service_role', t);
        execute format('create policy ouvert on public.%I for all to authenticated using (true) with check (true)', t);
        execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
      end loop; end $$;
    insert into auth.users (id, email) values ('${UB}','b@exemple.fr');
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B'), ('${CSANS}','Sans','Compte');
    update public.invest_clients set telephone = '06 00 00 00 01' where id = '${ID.cA}';
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}');`);
  for (const k of ["lecture", "documents", "ecran", "reponses", "depots"]) await db.exec(lire(M[k]));
  await db.exec(SQL);
  await db.exec(SQL_CONSEILLER);
  await db.exec(SQL_AGIR);
  await db.exec(SQL_RECHERCHE);
  await db.exec(SQL_BIENS);
  await db.exec(lire(OPPORTUNITES));
  await db.exec(SQL_PROPOSITIONS);
  await db.exec(SQL_MEMOS);
  await db.exec(SQL_REPONSE);
  await db.exec(SQL_MESSAGES);
  await db.exec(SQL_DATE_MAJ);
  // Jeu fictif : pour chaque client, des éléments montrés ET des éléments cachés (qui ne doivent jamais apparaître).
  await db.exec(`
    insert into public.utilisateurs (id, email, nom, role, actif) values ('${CONS_A}','cons.a@test.fr','Camille Conseil','commercial',true), ('${CONS_B}','cons.b@test.fr','Bruno Conseil','commercial',true);
    insert into public.invest_conseiller_cartes (utilisateur_id, telephone_pro, whatsapp, lien_rdv) values ('${CONS_A}','01 00 00 00 01','33100000001','https://calendar.app.google/exempleA');
    insert into public.invest_dossiers (id, client_id, reference, libelle, statut, portail_visible, conseiller_id) values
      ('${DA}','${ID.cA}','INV-A','Dossier fictif A','actif',true,'${CONS_A}'), ('${DA_CACHE}','${ID.cA}','INV-A-CACHE','Caché','clos',false,'${CONS_B}'),
      ('${DB}','${CB}','INV-B','Dossier fictif B','actif',true,'${CONS_B}');
    insert into public.invest_dossier_etapes (dossier_id, etape, statut, balle, balle_utilisateur_id, balle_tiers_libelle) values
      ('${DA}','recherche','en_cours','client',null,null), ('${DA}','financement','en_attente','banque',null,'Banque fictive'), ('${DA}','analyse','terminee',null,null,null),
      ('${DA_CACHE}','signature','terminee',null,null,null), ('${DB}','collecte','en_cours','profero','${CONS_B}',null);
    insert into public.invest_mission_actions (client_id, dossier_id, action_title, status, visible_client) values
      ('${ID.cA}','${DA}','Tâche montrée A','a_faire',true), ('${ID.cA}','${DA}','Tâche interne A','a_faire',false), ('${CB}','${DB}','Tâche montrée B','a_faire',true);
    insert into public.invest_dossier_evenements (dossier_id, client_id, resume, visible_client, survenu_le)
      select '${DA}','${ID.cA}','Nouvelle A ' || g, g % 2 = 0, now() - (g || ' days')::interval from generate_series(1, 30) g;
    insert into public.invest_documents_partages (client_id, dossier_id, chemin, libelle, statut) values
      ('${ID.cA}','${DA}','clients/${ID.cA}/a.pdf','Document A','partage'), ('${ID.cA}',null,'clients/${ID.cA}/r.pdf','Retiré A','retire'),
      ('${CB}','${DB}','clients/${CB}/b.pdf','Document B','partage');
    insert into public.invest_structuration_patrimoniale (client_id, donnees) values ('${ID.cA}', '${JSON.stringify(ETUDE).replace(/'/g, "''")}'::jsonb);`);
  // Tâche 9 : une opportunité validée (exemple issu des tests, données fictives), envoyée aux deux clients par la
  // fonction d'envoi ; le client B a une mission signée (adresse exacte), pas le client A (ville seulement).
  await db.exec(`
    update public.invest_dossiers set lettre_mission_statut = 'signee' where id = '${DB}';
    insert into public.invest_biens (id, adresse, ville, code_postal) values ('${BIEN_P}', '9 rue Fictive', 'Villetest', '99000');
    insert into public.invest_opportunites (id, bien_id, strategie, statut) values ('${OPP_P}', '${BIEN_P}', 'locatif', 'en_commercialisation');
    insert into public.invest_opportunite_versions (id, opportunite_id, numero, donnees, donnees_publiques, validee_le, valide_jusquau)
      values ('${VER_P}', '${OPP_P}', 1, '{"resultat":{"prix":"PRIX-INTERNE"}}', '${JSON.stringify(PUBLIQUES).replace(/'/g, "''")}'::jsonb, now(), current_date + 30);
    update public.invest_opportunites set version_courante_id = '${VER_P}' where id = '${OPP_P}';`);
  for (const c of [ID.cA, CB]) {
    const e = await sous(db, "authenticated", J.admin, `select public.invest_envoyer_opportunite($1, $2) as id`, [VER_P, c]);
    assert.equal(e.erreur, null, e.erreur?.message);
  }
  // Tâche 12 : un message fictif de chaque client et une réponse fictive du bureau au client A, par les fonctions de la base.
  for (const [jt, texte] of [[J.client, "Question fictive A"], [JB, "Question fictive B"]]) {
    const m = await sous(db, "authenticated", jt, `select public.portail_envoyer_message($1)`, [texte]);
    assert.equal(m.erreur, null, m.erreur?.message);
  }
  const rep = await sous(db, "authenticated", J.admin, `select public.invest_envoyer_message_client($1, 'Réponse fictive du bureau')`, [ID.cA]);
  assert.equal(rep.erreur, null, rep.erreur?.message);
  // Saisie et dépôt fictifs du client A, par ses propres fonctions.
  const r = await sous(db, "authenticated", J.client, `select public.portail_enregistrer_reponse('foyer', '{"profession":"Ingénieur"}'::jsonb, false)`);
  assert.equal(r.erreur, null, r.erreur?.message);
  await db.query(`insert into public.invest_portail_depots (client_id, libelle, nom_fichier, chemin, statut, taille, piece_cle)
    values ($1, 'RIB', 'rib.pdf', $2, 'a_verifier', 1000, 'rib')`, [ID.cA, `clients/${ID.cA}/depots-client/x-rib.pdf`]);
  return db;
}
// Ce que lit le CLIENT lui-même : les vues et fonctions, sous son propre jeton, comme l'écran /espace-client.
const VU_PAR_LE_CLIENT = `select jsonb_build_object('compte_portail', true,
  'client', (select to_jsonb(x) from (select prenom, nom, telephone from public.portail_client limit 1) x),
  'dossiers', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select id, reference, libelle, statut, date_ouverture, lettre_mission_statut, lettre_mission_signee_le from public.portail_dossier) x),
  'etapes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select id, dossier_id, etape, statut, date_debut, date_fin, client_doit_agir from public.portail_etapes) x),
  'taches', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select id, dossier_id, step_label, action_title, status, due_date, completed_at from public.portail_taches) x),
  'documents', (select coalesce(jsonb_agg(to_jsonb(x) order by x.partage_le desc), '[]') from (select id, dossier_id, libelle, partage_le from public.portail_documents) x),
  'evenements', (select coalesce(jsonb_agg(to_jsonb(x) order by x.survenu_le desc), '[]') from (select id, dossier_id, type, resume, survenu_le from public.portail_evenements order by survenu_le desc limit 10) x),
  'conseiller', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select nom_complet, photo, telephone, whatsapp, lien_rdv from public.portail_conseiller) x),
  'recherche', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select budget, apport, rendement_vise, zones, strategie, travaux_acceptes from public.portail_recherche) x),
  'biens', (select coalesce(jsonb_agg(to_jsonb(x) order by x.propose_le desc nulls last, x.id), '[]') from (select id, type_bien, ville, surface, prix, statut, motif_ecart, motif_precision, propose_le from public.portail_biens) x),
  'propositions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le desc, x.id), '[]') from (select id, envoye_le, titre, accroche, description, strategie, ville, secteur, adresse, points_forts, indicateurs, financement, logements, risques, mentions, valide_jusquau, repondre_avant, etat_reponse, reponse, reponse_motif, reponse_texte, repondu_le from public.portail_propositions) x),
  'memorandums', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoi_id), '[]') from (select envoi_id, version_numero, date_version, contenu from public.portail_memorandums) x),
  'messages', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le, x.id), '[]') from (select id, envoye_le, auteur, auteur_nom, texte, lu_client_le from public.portail_messages order by envoye_le desc, id desc limit 200) x),
  'reponses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select section, statut, donnees, soumis_le, traite_le, note_traitement, modifie_le from public.portail_reponses) x),
  'donnees_dossier', public.portail_donnees_dossier(),
  'pieces_demandees', public.portail_pieces_demandees(),
  'depots', (select coalesce(jsonb_agg(to_jsonb(x) order by x.depose_le desc), '[]') from (select id, piece_cle, libelle, nom_fichier, taille, statut, depose_le, motif from public.portail_depots) x)) as v`;
const apercu = (db, jt, client) => sous(db, "authenticated", jt, `select public.portail_apercu_client($1) as v`, [client]);

let db;
test("7. banc : l'aperçu d'un admin est IDENTIQUE à ce que lit chacun des deux clients fictifs", async () => {
  db = await base();
  for (const [client, jt, attendu] of [[ID.cA, J.client, { dossiers: 1, etapes: 3, taches: 1, documents: 1, evenements: 10, reponses: 1, pieces: 1, depots: 1 }],
    [CB, JB, { dossiers: 1, etapes: 1, taches: 1, documents: 1, evenements: 0, reponses: 0, pieces: 0, depots: 0 }]]) {
    const vu = await sous(db, "authenticated", jt, VU_PAR_LE_CLIENT);
    assert.equal(vu.erreur, null, vu.erreur?.message);
    const ap = await apercu(db, J.admin, client);
    assert.equal(ap.erreur, null, ap.erreur?.message);
    assert.deepEqual(ap.rows[0].v, vu.rows[0].v, `client ${client} : aperçu ≠ écran du client`);
    const v = ap.rows[0].v;
    assert.equal(v.conseiller.length, 1, "un conseiller et un seul");
    assert.equal(v.conseiller[0].nom_complet, client === ID.cA ? "Camille Conseil" : "Bruno Conseil", "le conseiller de CE client");
    const compte = { dossiers: v.dossiers.length, etapes: v.etapes.length, taches: v.taches.length, documents: v.documents.length, evenements: v.evenements.length,
      reponses: v.reponses.length, pieces: v.pieces_demandees.length, depots: v.depots.length };
    assert.deepEqual(compte, attendu, "comptages attendus du jeu fictif");
    assert.equal(v.propositions.length, 1, "la proposition envoyée à CE client");
    assert.equal(v.propositions[0].adresse, client === CB ? "9 rue Fictive, 99000 Villetest" : null, "adresse exacte seulement sous mission signée");
  }
});
test("8. banc : rien de caché ne fuit dans l'aperçu (dossier non montré, tâche interne, document retiré, analyse interne, autre client)", async () => {
  const texte = JSON.stringify((await apercu(db, J.admin, ID.cA)).rows[0].v);
  for (const interdit of ["INV-A-CACHE", "Tâche interne A", "Retiré A", "CONFIDENTIEL", "Nouvelle A 1\"", "Dossier fictif B", "Tâche montrée B", "Bruno Conseil", "cons.a@test.fr", "commercial"]) assert.ok(!texte.includes(interdit), `fuite : ${interdit}`);
  assert.ok(texte.includes("Alice") && texte.includes("Dossier fictif A"), "contenu du client A présent");
  for (const interdit of ["PFI-APERCU", "honoraires", "9 999", "SUPPORT-INTERNE", "photo.jpg", "PRIX-INTERNE", "9 rue Fictive", OPP_P, VER_P, BIEN_P]) assert.ok(!texte.includes(interdit), `fuite (proposition) : ${interdit}`);
  assert.ok(texte.includes("Immeuble fictif") && texte.includes("6,0 %"), "proposition du client A présente, chiffres figés");
});
test("9. banc : refus côté base pour commercial, ouvrier, client du portail, jeton falsifié, compte sans rôle et anon", async () => {
  for (const [nom, role, jt] of [["commercial", "authenticated", J.commercial], ["ouvrier", "authenticated", J.ouvrier], ["client du portail", "authenticated", J.client],
    ["commercial étiqueté client", "authenticated", J.commercialFalsifie], ["admin étiqueté client", "authenticated", { ...J.admin, profero_population: "client_invest" }],
    ["compte sans rôle", "authenticated", J.libre], ["anon", "anon", { role: "anon" }]]) {
    const r = await sous(db, role, jt, `select public.portail_apercu_client($1) as v`, [CB]);
    assert.ok(r.erreur, `${nom} : aucun refus`);
    assert.equal(r.erreur.code, "42501", `${nom} : ${r.erreur.message}`);
  }
});
test("10. banc : identité de l'admin rétablie après l'aperçu ; client sans compte portail = « pas d'accès », jamais un écran vide", async () => {
  const r = await sous(db, "authenticated", J.admin, `select public.portail_apercu_client($1) as v, auth.uid() as uid, auth.email() as email, public.portail_client_id() as cid, public.is_admin() as admin`, [ID.cA]);
  assert.equal(r.erreur, null, r.erreur?.message);
  assert.deepEqual([r.rows[0].uid, r.rows[0].email, r.rows[0].cid, r.rows[0].admin], [ID.admin, "admin@test.fr", null, true]);
  const s = await apercu(db, J.admin, CSANS);
  assert.deepEqual(s.rows[0].v, { compte_portail: false });
  assert.equal(propsApercu({ data: s.rows[0].v, error: null }).etat, "sans_compte");
});
test("10b. banc tâche 5b : client_doit_agir vrai exactement quand l'étape attend le client ; aucune autre valeur interne ne sort", async () => {
  const lu = async (jt) => (await sous(db, "authenticated", jt, `select etape, client_doit_agir from public.portail_etapes order by etape`)).rows;
  assert.deepEqual(await lu(J.client), [{ etape: "analyse", client_doit_agir: false }, { etape: "financement", client_doit_agir: false }, { etape: "recherche", client_doit_agir: true }]);
  assert.deepEqual(await lu(JB), [{ etape: "collecte", client_doit_agir: false }], "étape détenue par Profero : faux");
  for (const [jt, client] of [[J.client, ID.cA], [JB, CB]]) {
    const texte = JSON.stringify((await sous(db, "authenticated", jt, `select * from public.portail_etapes`)).rows) + JSON.stringify((await apercu(db, J.admin, client)).rows[0].v.etapes);
    for (const interdit of ["balle", "profero", "banque", "Banque fictive", CONS_B]) assert.ok(!texte.includes(interdit), `fuite : ${interdit}`);
  }
  const cols = (await db.query(`select attname from pg_attribute where attrelid = 'public.portail_etapes'::regclass and attnum > 0 and not attisdropped order by attnum`)).rows.map((r) => r.attname);
  assert.deepEqual(cols, ["id", "dossier_id", "etape", "statut", "date_debut", "date_fin", "client_doit_agir", "updated_at"], "lancement 4l : updated_at ajoutée à la fin");
  const anon = await sous(db, "anon", { role: "anon" }, `select count(*)::int as n from public.portail_etapes`);
  assert.ok(anon.erreur, "anon : lecture refusée");
  const com = await sous(db, "authenticated", J.commercial, `select count(*)::int as n from public.portail_etapes`);
  assert.equal(com.rows[0]?.n ?? 0, 0, "compte sans accès portail : rien");
});
test("10b2. lancement 4l : la migration ne fait que redéfinir portail_etapes, UNE colonne (updated_at) ajoutée à la fin, tout le reste identique", () => {
  const creations = [...CODE_DATE_MAJ.matchAll(/\bcreate\s+(or\s+replace\s+)?(\w+)\s+([\w.]+)/gi)].map((m) => `${m[2].toLowerCase()} ${m[3]}`);
  assert.deepEqual(creations, ["view public.portail_etapes"], "une seule vue redéfinie, aucune fonction ni table");
  assert.ok(!/\b(alter|drop|truncate|policy|function|security\s+definer)\b/i.test(CODE_DATE_MAJ), "ni modification d'autre objet, ni policy, ni fonction");
  assert.ok(!/\b(insert\s+into|update\s+public|delete\s+from)\b/i.test(CODE_DATE_MAJ), "aucune écriture de données");
  const vue = (code) => (code.match(/create or replace view public\.portail_etapes with \(security_barrier = true\) as([\s\S]*?);/) || [])[1];
  const avant = vue(CODE_AGIR), apres = vue(CODE_DATE_MAJ);
  assert.ok(avant && apres, "définitions lues");
  const norm = (t) => t.replace(/\s+/g, " ").trim();
  assert.equal(norm(apres), norm(avant.replace("coalesce(e.balle = 'client', false) as client_doit_agir", "coalesce(e.balle = 'client', false) as client_doit_agir, e.updated_at")),
    "même définition que la tâche 5b (filtres, jointure, appartenance du client), plus e.updated_at à la fin");
  const comm = (code) => (code.match(/comment on view public\.portail_etapes is\s+'([^']*)'/) || [])[1];
  assert.equal(comm(CODE_DATE_MAJ), comm(CODE_AGIR), "même commentaire");
  assert.match(CODE_DATE_MAJ, /revoke all on public\.portail_etapes from public, anon, authenticated;\s+grant select on public\.portail_etapes to authenticated;/, "mêmes droits");
  assert.match(ROLLBACK_DATE_MAJ, /drop view public\.portail_etapes;\s+create view public\.portail_etapes with \(security_barrier = true\) as/);
  assert.equal(norm(vue(ROLLBACK_DATE_MAJ.replace("create view public.portail_etapes", "create or replace view public.portail_etapes"))), norm(avant), "retour arrière : vue de la tâche 5b");
  // L'aperçu « Voir comme le client » n'est PAS touché (fonction SECURITY DEFINER) : il ne lit pas la date, qui n'y
  // est donc pas affichée ; l'écran du client la lit, avec repli sur les colonnes de la tâche 5b.
  assert.ok(!/updated_at/.test(CORPS), "aperçu inchangé : pas de date");
  assert.match(PORTAIL, /lire\("portail_etapes", "id,dossier_id,etape,statut,date_debut,date_fin,client_doit_agir,updated_at"\)/, "le client lit la date");
});
test("10b3. banc lancement 4l, deux clients : chacun ne lit que les étapes (et leurs dates) de SON dossier montré ; dossier non montré, autre client, bureau et anon : rien", async () => {
  const toutes = (await db.query(`select id::text as id, dossier_id::text as dossier_id from public.invest_dossier_etapes`)).rows;
  const de = (d) => toutes.filter((e) => e.dossier_id === d).map((e) => e.id).sort();
  for (const [jt, dossier, autres] of [[J.client, DA, [DB, DA_CACHE]], [JB, DB, [DA, DA_CACHE]]]) {
    const r = await sous(db, "authenticated", jt, `select id::text as id, dossier_id::text as dossier_id, updated_at from public.portail_etapes`);
    assert.equal(r.erreur, null, r.erreur?.message);
    assert.deepEqual(r.rows.map((x) => x.id).sort(), de(dossier), "exactement les étapes de son dossier montré");
    assert.ok(r.rows.every((x) => x.dossier_id === dossier && x.updated_at !== null), "date de mise à jour présente, jamais celle d'un autre dossier");
    for (const d of autres) assert.ok(!r.rows.some((x) => de(d).includes(x.id)), `aucune étape (ni date) du dossier ${d}`);
    const max = await sous(db, "authenticated", jt, `select max(updated_at) as m from public.portail_etapes where dossier_id <> $1`, [dossier]);
    assert.equal(max.rows[0].m, null, "aucune date venue d'un autre dossier");
  }
  assert.deepEqual(de(DA_CACHE).length, 1, "le dossier non montré a bien une étape dans la base");
  const com = await sous(db, "authenticated", J.commercial, `select count(*)::int as n, max(updated_at) as m from public.portail_etapes`);
  assert.deepEqual([com.rows[0]?.n ?? 0, com.rows[0]?.m ?? null], [0, null], "compte du bureau sans accès portail : rien");
  assert.ok((await sous(db, "anon", { role: "anon" }, `select updated_at from public.portail_etapes`)).erreur, "anon : lecture refusée");
  const opts = (await db.query(`select reloptions from pg_class where oid = 'public.portail_etapes'::regclass`)).rows[0].reloptions;
  assert.deepEqual(opts, ["security_barrier=true"], "security_barrier conservé");
  // Retour arrière puis ré-application : sept colonnes, puis huit ; mêmes droits.
  await db.exec(ROLLBACK_DATE_MAJ);
  const cols = async () => (await db.query(`select attname from pg_attribute where attrelid = 'public.portail_etapes'::regclass and attnum > 0 and not attisdropped order by attnum`)).rows.map((x) => x.attname);
  assert.deepEqual(await cols(), ["id", "dossier_id", "etape", "statut", "date_debut", "date_fin", "client_doit_agir"]);
  await db.exec(SQL_DATE_MAJ);
  assert.equal((await cols()).at(-1), "updated_at");
  assert.ok((await sous(db, "anon", { role: "anon" }, `select 1 from public.portail_etapes`)).erreur, "droits identiques après ré-application");
});
const SANS_MESSAGES = VU_PAR_LE_CLIENT.replace(/\n  'messages', [^\n]*\n/, "\n");
test("10a12. retour arrière tâche 12 : messages sauvegardés, vue et fonctions retirées, aperçu de la tâche 10, égal à l'écran du client", async () => {
  assert.notEqual(SANS_MESSAGES, VU_PAR_LE_CLIENT);
  for (const [client, jt, n] of [[ID.cA, J.client, 2], [CB, JB, 1]]) {
    const ap = (await apercu(db, J.admin, client)).rows[0].v;
    assert.equal(ap.messages.length, n, "fil du client dans l'aperçu");
    assert.equal(propsApercu({ data: ap, error: null }).espace.messages.etat, "ok");
  }
  await db.exec(ROLLBACK_MESSAGES);
  assert.equal((await db.query(`select count(*)::int as n from public.invest_portail_messages_sauvegarde_20261210`)).rows[0].n, 3, "messages sauvegardés");
  assert.equal((await db.query(`select to_regclass('public.portail_messages') as v`)).rows[0].v, null);
  assert.equal((await db.query(`select to_regclass('public.invest_portail_messages') as v`)).rows[0].v, null);
  for (const [client, jt] of [[ID.cA, J.client], [CB, JB]]) {
    const vu = await sous(db, "authenticated", jt, SANS_MESSAGES);
    assert.equal(vu.erreur, null, vu.erreur?.message);
    const ap = (await apercu(db, J.admin, client)).rows[0].v;
    assert.deepEqual(ap, vu.rows[0].v, "aperçu = écran du client après retour arrière");
    assert.equal(propsApercu({ data: ap, error: null }).espace.messages.etat, "indisponible", "messages absents = « bientôt disponible », jamais « aucun message »");
  }
});
const SANS_REPONSE = SANS_MESSAGES.replace(", valide_jusquau, repondre_avant, etat_reponse, reponse, reponse_motif, reponse_texte, repondu_le from public.portail_propositions", ", valide_jusquau from public.portail_propositions");
test("10a10. retour arrière tâche 10 : réponses sauvegardées, colonnes et fonction retirées, vue des propositions de la tâche 9, aperçu de la tâche 9b, égal à l'écran du client", async () => {
  assert.notEqual(SANS_REPONSE, VU_PAR_LE_CLIENT);
  await db.exec(ROLLBACK_REPONSE);
  assert.notEqual((await db.query(`select to_regclass('public.invest_opportunite_envois_reponses_sauvegarde_20261210') as v`)).rows[0].v, null, "sauvegarde créée");
  assert.equal((await db.query(`select to_regclass('public.invest_opportunite_envois_suivi') as v`)).rows[0].v, null);
  assert.equal((await db.query(`select count(*)::int as n from pg_proc where proname = 'portail_repondre_proposition'`)).rows[0].n, 0);
  for (const [client, jt] of [[ID.cA, J.client], [CB, JB]]) {
    const vu = await sous(db, "authenticated", jt, SANS_REPONSE);
    assert.equal(vu.erreur, null, vu.erreur?.message);
    const ap = (await apercu(db, J.admin, client)).rows[0].v;
    assert.deepEqual(ap, vu.rows[0].v, "aperçu = écran du client après retour arrière");
    assert.ok(ap.propositions.length === 1 && !("etat_reponse" in ap.propositions[0]), "propositions sans état de réponse = « pas encore disponible » à l'écran");
  }
});
const SANS_MEMOS = SANS_REPONSE.replace(/\n  'memorandums', [^\n]*\n/, "\n");
const SANS_PROPOSITIONS = SANS_MEMOS.replace(/\n  'propositions', [^\n]*\n/, "\n");
test("10a9. retour arrière tâche 9b : vue des mémorandums et fonctions retirées, mémorandums sauvegardés, aperçu de la tâche 9, égal à l'écran du client", async () => {
  assert.notEqual(SANS_MEMOS, VU_PAR_LE_CLIENT);
  await db.exec(ROLLBACK_MEMOS);
  assert.equal((await db.query(`select to_regclass('public.portail_memorandums') as v`)).rows[0].v, null);
  assert.equal((await db.query(`select to_regclass('public.invest_opportunite_memorandums') as v`)).rows[0].v, null);
  assert.notEqual((await db.query(`select to_regclass('public.invest_opportunite_memorandums_sauvegarde_20261210') as v`)).rows[0].v, null, "sauvegarde créée");
  for (const [client, jt] of [[ID.cA, J.client], [CB, JB]]) {
    const vu = await sous(db, "authenticated", jt, SANS_MEMOS);
    assert.equal(vu.erreur, null, vu.erreur?.message);
    const ap = (await apercu(db, J.admin, client)).rows[0].v;
    assert.deepEqual(ap, vu.rows[0].v, "aperçu = écran du client après retour arrière");
    assert.equal(propsApercu({ data: ap, error: null }).espace.memorandums, null, "mémorandums absents = « non disponible »");
  }
});
const SANS_BIENS = SANS_PROPOSITIONS.replace(/\n  'biens', [^\n]*\n/, "\n");
test("10b0. retour arrière tâche 9 : vue des propositions et fonctions retirées, envois sauvegardés, aperçu de la tâche 8, égal à l'écran du client", async () => {
  assert.notEqual(SANS_PROPOSITIONS, VU_PAR_LE_CLIENT);
  await db.exec(ROLLBACK_PROPOSITIONS);
  assert.equal((await db.query(`select to_regclass('public.portail_propositions') as v`)).rows[0].v, null);
  assert.equal((await db.query(`select to_regclass('public.invest_opportunite_envois') as v`)).rows[0].v, null);
  assert.equal((await db.query(`select count(*)::int as n from public.invest_opportunite_envois_sauvegarde_20261210`)).rows[0].n, 2, "envois sauvegardés avant suppression");
  assert.equal((await db.query(`select count(*)::int as n from pg_proc where proname in ('invest_envoyer_opportunite', 'invest_retirer_envoi_opportunite')`)).rows[0].n, 0);
  for (const [client, jt] of [[ID.cA, J.client], [CB, JB]]) {
    const vu = await sous(db, "authenticated", jt, SANS_PROPOSITIONS);
    assert.equal(vu.erreur, null, vu.erreur?.message);
    const ap = (await apercu(db, J.admin, client)).rows[0].v;
    assert.deepEqual(ap, vu.rows[0].v, "aperçu = écran du client après retour arrière");
    assert.equal(propsApercu({ data: ap, error: null }).espace.propositions.etat, "erreur", "propositions absentes = erreur affichée, jamais « aucune proposition »");
  }
});
const SANS_RECHERCHE = SANS_BIENS.replace(/\n  'recherche', [^\n]*\n/, "\n");
test("10b1. retour arrière tâche 8 : vue des biens retirée, aperçu de la tâche 7, toujours égal à l'écran du client", async () => {
  assert.notEqual(SANS_BIENS, VU_PAR_LE_CLIENT);
  await db.exec(ROLLBACK_BIENS);
  assert.equal((await db.query(`select to_regclass('public.portail_biens') as v`)).rows[0].v, null);
  for (const [client, jt] of [[ID.cA, J.client], [CB, JB]]) {
    const vu = await sous(db, "authenticated", jt, SANS_BIENS);
    assert.equal(vu.erreur, null, vu.erreur?.message);
    const ap = (await apercu(db, J.admin, client)).rows[0].v;
    assert.deepEqual(ap, vu.rows[0].v, "aperçu = écran du client après retour arrière");
    assert.equal(propsApercu({ data: ap, error: null }).espace.biens.etat, "erreur", "biens absents = erreur affichée, jamais « aucun bien »");
  }
});
test("10b2. retour arrière tâche 7 : vue des critères retirée, aperçu de la tâche 5b, toujours égal à l'écran du client", async () => {
  assert.notEqual(SANS_RECHERCHE, VU_PAR_LE_CLIENT);
  await db.exec(ROLLBACK_RECHERCHE);
  assert.equal((await db.query(`select to_regclass('public.portail_recherche') as v`)).rows[0].v, null);
  for (const [client, jt] of [[ID.cA, J.client], [CB, JB]]) {
    const vu = await sous(db, "authenticated", jt, SANS_RECHERCHE);
    assert.equal(vu.erreur, null, vu.erreur?.message);
    const ap = (await apercu(db, J.admin, client)).rows[0].v;
    assert.deepEqual(ap, vu.rows[0].v, "aperçu = écran du client après retour arrière");
    assert.equal(propsApercu({ data: ap, error: null }).espace.recherche.etat, "erreur", "critères absents = erreur affichée, jamais « aucun critère »");
  }
});
test("10c. retour arrière tâche 5b : vue des étapes d'avant (six colonnes), aperçu de la tâche 6, toujours égal à l'écran du client", async () => {
  await db.exec(ROLLBACK_AGIR);
  const cols = (await db.query(`select attname from pg_attribute where attrelid = 'public.portail_etapes'::regclass and attnum > 0 and not attisdropped order by attnum`)).rows.map((r) => r.attname);
  assert.deepEqual(cols, ["id", "dossier_id", "etape", "statut", "date_debut", "date_fin"]);
  const ancien = SANS_RECHERCHE.replace(", client_doit_agir from public.portail_etapes", " from public.portail_etapes");
  for (const [client, jt] of [[ID.cA, J.client], [CB, JB]]) {
    const vu = await sous(db, "authenticated", jt, ancien);
    assert.equal(vu.erreur, null, vu.erreur?.message);
    assert.deepEqual((await apercu(db, J.admin, client)).rows[0].v, vu.rows[0].v, "aperçu = écran du client après retour arrière");
  }
  assert.equal((await sous(db, "anon", { role: "anon" }, `select 1 from public.portail_etapes`)).erreur?.code, "42501", "droits rétablis : anon refusé");
});
test("11. banc : aucune écriture possible dans une fonction STABLE (mécanisme qui protège l'aperçu) ; retour arrière propre", async () => {
  await assert.rejects(db.exec(`create function public.essai() returns void language plpgsql stable as $$ begin update public.invest_dossier_etapes set statut = statut; end $$; select public.essai();`),
    /not allowed in a non-volatile function/);
  await db.exec(ROLLBACK);
  const r = await db.query(`select count(*)::int as n from pg_proc where proname = 'portail_apercu_client'`);
  assert.equal(r.rows[0].n, 0);
  const vu = await sous(db, "authenticated", J.client, `select count(*)::int as n from public.portail_dossier`);
  assert.equal(vu.rows[0].n, 1, "l'écran du client est intact après le retour arrière");
});

// ── 4. Bureau : mêmes composants, lecture seule, bouton réservé aux admins ──────────────────────
test("12. l'aperçu du bureau utilise le composant du client (EspaceClientEcran) avec lectureSeule, sans aucune action", () => {
  const code = sansCommentaires(APERCU_JSX);
  assert.match(code, /import \{ EspaceClientEcran, CSS_ESPACE \} from "\.\.\/\.\.\/Portail\/PortailEcran";/);
  assert.match(code, /<EspaceClientEcran [^>]*lectureSeule=\{true\} actions=\{\{\}\} \/>/);
  assert.equal((code.match(/<EspaceClientEcran\b/g) || []).length, 1);
  assert.deepEqual([...code.matchAll(/\.rpc\("(\w+)"/g)].map((m) => m[1]), ["portail_apercu_client"], "une seule lecture, par la fonction réservée aux admins");
  assert.ok(!/\.(from|insert|update|upsert|delete|invoke)\(|storage|functions\./.test(code), "aucune autre lecture ni écriture");
  // Le portail lui-même ne dépend toujours pas du bureau.
  assert.ok(!/from "\.\.\/Invest|from "\.\.\/Renovation/.test(lire("src/Portail/apercuVue.mjs")));
});
test("13. bouton « Voir comme le client » : administrateurs seulement (fiche client), aperçu jamais rendu sans ce droit", () => {
  for (const [role, attendu] of [["admin", true], ["commercial", false], ["direction", false], ["super_admin", false], ["comptable", false], ["ouvrier", false], [undefined, false]])
    assert.equal(peutVoirCommeClient(role ? { role } : null), attendu, `rôle ${role}`);
  const code = sansCommentaires(FICHE);
  assert.match(code, /const admin = peutVoirCommeClient\(profil\);/);
  assert.match(code, /admin && \{ cle: "apercu", libelle: "Voir comme le client", onClick: \(\) => setApercu\(true\) \}/);
  assert.match(code, /\{apercu && admin && <ApercuClient T=\{T\} client=\{client\} onFermer=\{\(\) => setApercu\(false\)\} \/>\}/);
  assert.equal((code.match(/Voir comme le client/g) || []).length, 1);
});
test("14. réponse de la base → écran : erreur jamais présentée comme vide ; refus reconnu ; sections du client reconstituées", () => {
  assert.deepEqual(propsApercu({ data: null, error: { code: "42501", message: "Accès refusé" } }), { etat: "erreur", refuse: true, message: "Accès refusé" });
  assert.equal(propsApercu({ data: null, error: { message: "réseau" } }).refuse, false);
  assert.equal(propsApercu(undefined).etat, "erreur");
  const p = propsApercu({ data: { compte_portail: true, client: { prenom: "Alice" }, dossiers: [], etapes: null, taches: [], documents: [], evenements: [], reponses: null,
    donnees_dossier: {}, pieces_demandees: [], depots: [] }, error: null });
  assert.equal(p.espace.dossiers.etat, "vide");
  assert.equal(p.espace.etapes.etat, "erreur", "section illisible = erreur, jamais vide");
  assert.equal(p.infos.etat, "erreur");
  assert.equal(p.pieces.etat, "pret");
  assert.equal(bandeauApercu({ prenom: "Alice", nom: "Exemple" }), "Aperçu — vous voyez l'écran de Alice tel qu'il le voit ; lecture seule");
  assert.equal(bandeauApercu(null), "Aperçu — vous voyez l'écran de ce client tel qu'il le voit ; lecture seule");
});

// Rendu réel de l'aperçu (react-dom/server) : ApercuClient.jsx construit avec esbuild, supabase remplacé
// par un module qui échoue à tout appel (l'affichage ne doit en faire aucun).
test("15. rendu de l'aperçu (données fictives) : bandeau, contenu du client, AUCUN bouton d'écriture ni champ actif", async () => {
  const require = createRequire(import.meta.url);
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-portail-apercu");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "apercu.mjs");
  await esbuild.build({
    entryPoints: [join(racine, "src/Invest/crm/ApercuClient.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"],
    plugins: [{ name: "bouchons", setup(b) {
      b.onResolve({ filter: /\/supabase$/ }, () => ({ path: "supabase", namespace: "bouchon" }));
      b.onResolve({ filter: /^\.\/ui$/ }, () => ({ path: "ui", namespace: "bouchon" }));
      b.onLoad({ filter: /.*/, namespace: "bouchon" }, (a) => ({ loader: "jsx", resolveDir: racine, contents: a.path === "supabase"
        ? `export const supabase = new Proxy({}, { get() { throw new Error("appel à la base pendant l'affichage"); } });`
        : `import React from "react"; export const ROUGE = "#dc2626"; export const Discret = ({ children, style }) => <div style={style}>{children}</div>;` }));
    } }],
  });
  const Mod = await import(`file://${sortie.replace(/\\/g, "/")}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  // Exemple issu des tests, données fictives.
  const vue = propsApercu({ error: null, data: { compte_portail: true, client: { prenom: "Alice", nom: "Exemple", telephone: "06 00 00 00 00" },
    dossiers: [{ id: "d1", reference: "INV-TEST", libelle: "Dossier fictif", statut: "actif", date_ouverture: "2026-09-01", lettre_mission_statut: "signee", lettre_mission_signee_le: "2026-09-02" }],
    etapes: [{ id: 1, dossier_id: "d1", etape: "recherche", statut: "en_cours" }], taches: [{ id: "t1", action_title: "Tâche fictive", status: "a_faire", due_date: "2026-12-01" }],
    documents: [{ id: "doc1", libelle: "Document fictif", partage_le: "2026-09-10" }], evenements: [{ id: "e1", resume: "Nouvelle fictive", survenu_le: "2026-09-15" }],
    reponses: [{ section: "foyer", statut: "brouillon", donnees: { enfants_liste: [{}] } }], donnees_dossier: {},
    pieces_demandees: [{ id: "p1", label: "Pièce fictive" }], depots: [{ id: "x1", piece_cle: "p1", nom_fichier: "fictif.pdf", statut: "a_verifier", depose_le: "2026-09-20", taille: 2048 }] } });
  const h = renderToStaticMarkup(React.createElement(Mod.ApercuClientEcran, { T: {}, client: { prenom: "Alice" }, vue, aujourdhui: "2026-10-01", onFermer: () => {} }))
    .replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  assert.ok(h.includes("Aperçu — vous voyez l'écran de Alice tel qu'il le voit ; lecture seule"));
  for (const t of ["Bonjour Alice", "Dossier fictif", "Recherche de biens", "Tâche fictive", "Document fictif", "Nouvelle fictive", "Pièce fictive", "fictif.pdf"]) assert.ok(h.includes(t), `contenu du client attendu : ${t}`);
  for (const t of ["Se déconnecter", "Enregistrer le brouillon", "Envoyer à mon conseiller", ">Enregistrer<", "Déposer", "Choisir le fichier", "Retirer", "Ajouter un enfant", "Télécharger", 'type="file"', "Un autre document"])
    assert.ok(!h.includes(t), `action d'écriture rendue dans l'aperçu : ${t}`);
  const boutons = (h.match(/<button[^>]*>[^<]*/g) || []).filter((b) => !/role="tab"/.test(b));
  // Lancement 4f : bouton d'aperçu de l'accueil de la première connexion (lecture seule, fermé par défaut).
  assert.deepEqual(boutons.map((b) => b.replace(/<button[^>]*>/, "")), ["Voir l'accueil de la première connexion", "Fermer l'aperçu"], "seuls boutons hors onglets : voir l'accueil, fermer l'aperçu");
  assert.ok(!/role="dialog"/.test(h), "l'accueil ne s'ouvre jamais tout seul dans l'aperçu");
  const champs = h.match(/<(input|select|textarea)\b[^>]*>/g) || [];
  assert.ok(champs.length > 0 && champs.every((c) => /\sdisabled=""/.test(c)), "tout champ est désactivé");
  assert.ok(!/<form\b/.test(h));
  assert.ok(!/html,body/.test(h), "aucun style global injecté dans le bureau");
  for (const etat of [{ etat: "chargement" }, { etat: "sans_compte" }, { etat: "erreur", refuse: true, message: "x" }]) {
    const x = renderToStaticMarkup(React.createElement(Mod.ApercuClientEcran, { T: {}, client: { prenom: "Alice" }, vue: etat, aujourdhui: "2026-10-01", onFermer: () => {} }));
    assert.ok(!x.includes("Bonjour"), `${etat.etat} : pas d'écran client vide affiché`);
  }
});

await lancer();
