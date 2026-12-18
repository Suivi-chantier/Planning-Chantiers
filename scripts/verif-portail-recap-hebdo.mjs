#!/usr/bin/env node
// Vérifie la tâche 14 du projet portail-client-invest : récapitulatif hebdomadaire par e-mail.
//   - migration 20261211100000 : 1 table (journal) avec profero_collaborateurs_seulement, lecture collaborateurs
//     Invest CRM / Structuration, aucune écriture pour authenticated ni anon, unicité (client, semaine) ;
//     1 fonction de lecture SANS SECURITY DEFINER, search_path vide, réservée au service_role, colonnes réduites ;
//     interrupteur planning_config COUPÉ ; créneau pg_cron vendredi 16 h 05 Paris ; jamais invest_dossier_etapes ;
//     retour arrière avec sauvegarde ;
//   - module pur : contenu (semaine chargée, légère, sans nouveauté = aucun e-mail, donnée illisible = erreur et
//     jamais « rien de nouveau »), e-mail au modèle unique sans donnée interne, interrupteur, aperçu jamais au
//     client, bloc de la fiche client aux états distincts ; noms d'étapes = portailVue ; règle des pièces = ouEnEst ;
//   - fonction Edge : porte serveur avant tout, aucun envoi interrupteur coupé, réservation avant l'envoi,
//     semaine déjà envoyée jamais retraitée ; dispatcher ; fiche client ; workflow ; journal des mises à jour ;
//   - banc sur un VRAI PostgreSQL (PGlite) : droits, étanchéité entre clients, colonnes, contraintes ;
//   - lancement, tâche 4m (règle de Matthieu du 18/12/2026) : semaine sans nouveauté → l'actualité de la semaine
//     (3 articles validés au plus, mention obligatoire, ligne du dossier omise si l'étape manque) ; ni nouveauté ni
//     article → aucun e-mail ; actualités illisibles → erreur ; lecture en SELECT par la fonction Edge (aucun droit
//     touché) ; règles recopiées = actualitesVue ; modèle d'e-mail actuel (téléphone mis en forme) ; aperçus.
// Données : exemple issu des tests, données fictives (aucune donnée réelle). Aucun e-mail envoyé.
//   npm ci && npm install --no-save @electric-sql/pglite@0.5.8
//   node scripts/verif-portail-recap-hebdo.mjs
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ID, J, jeton, lire, nouvelleBase, sous, lanceur } from "./lib/banc-invest.mjs";
import * as R from "../supabase/functions/_partage/portailRecapHebdo.mjs";
import { PIED_EMAIL } from "../supabase/functions/_partage/emailClientModele.mjs";
import { libelleEtape } from "../src/Portail/portailVue.mjs";
import { ouEnEstLeProjet } from "../src/Portail/ouEnEst.mjs";
import { EXEMPLES_RECAP, MAINTENANT, LIGNES_JOURNAL, ARTICLES_EXEMPLE, EXEMPLE_ACTUALITES } from "./lib/portailRecapExemples.mjs";
import * as AV from "../src/Portail/actualitesVue.mjs";

const { test, lancer } = lanceur();
const racine = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const MIGRATION = "supabase/migrations/20261211100000_portail_client_invest_recap_hebdo.sql";
const ROLLBACK_F = "sql/202612_portail_client_invest_recap_hebdo_rollback.sql";
const SQL = lire(MIGRATION);
const CODE = SQL.replace(/--.*$/gm, "");
const INSTRUCTIONS = CODE.replace(/comment on [\s\S]*?';\n/g, "");
const CODE_RB = lire(ROLLBACK_F).replace(/--.*$/gm, "");
const blancs = (t) => String(t || "").replace(/\s+/g, " ").trim();
const FONCTION = (CODE.match(/create function public\.portail_recap_donnees\([\s\S]*?\n\$\$;/) || [])[0] || "";
const EDGE = lire("supabase/functions/portail-recap-hebdo/index.ts");
const EDGE_CODE = EDGE.replace(/^\s*\/\/.*$/gm, "");
const MODULE = lire("supabase/functions/_partage/portailRecapHebdo.mjs");
/** Actualités lues, rubrique ouverte, aucun article : la semaine sans nouveauté reste sans e-mail. */
const SANS_ARTICLE = R.actualitesRecap({ reglage: { visible_clients: true }, lignes: [] });
const INTERDITS = ["honoraire", "note interne", "notes internes", "vendeur", "agence", "annonce", "négoci", "prix", "bloquée", "balle", "non concerné", "€"];

// ── 1. Migration (lecture du SQL) ───────────────────────────────────────────────────────────────
test("1. migration : objets attendus, aucune suppression, aucune fonction SECURITY DEFINER, jamais invest_dossier_etapes", () => {
  const creations = [...INSTRUCTIONS.matchAll(/\bcreate\s+(or\s+replace\s+)?(unique\s+)?(table|view|function|policy|trigger|index)\s+([\w.]+)/gi)].map((m) => `${m[3].toLowerCase()} ${m[4]}`);
  assert.deepEqual(creations, ["table public.invest_portail_recaps", "index invest_portail_recaps_client_idx",
    "policy profero_collaborateurs_seulement", "policy invest_portail_recaps_lecture", "function public.portail_recap_donnees"]);
  assert.ok(!/\b(drop|truncate|delete\s+from|rename)\b/i.test(INSTRUCTIONS.replace(/\$cmd\$[\s\S]*?\$cmd\$/g, "")), "aucune suppression ni renommage");
  assert.ok(!/security\s+definer/i.test(INSTRUCTIONS), "aucune fonction SECURITY DEFINER");
  assert.ok(!/invest_dossier_etapes/.test(INSTRUCTIONS), "jamais invest_dossier_etapes");
  assert.ok(!/\b(insert into|update)\s+public\.(?!invest_portail_recaps\b|planning_config\b)/i.test(INSTRUCTIONS), "n'écrit que le journal et le réglage");
  assert.ok(!/alter table public\.(?!invest_portail_recaps\b)/i.test(INSTRUCTIONS), "aucune autre table modifiée");
});
test("2. journal : RESTRICTIVE profero_collaborateurs_seulement, lecture CRM / Structuration, aucune écriture pour authenticated, unicité (client, semaine)", () => {
  const b = blancs(CODE);
  assert.match(b, /create policy profero_collaborateurs_seulement on public\.invest_portail_recaps as restrictive for all to authenticated using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.match(b, /create policy invest_portail_recaps_lecture on public\.invest_portail_recaps for select to authenticated using \(\(select public\.invest_peut_voir\('crm'\)\) or \(select public\.invest_peut_voir\('structuration'\)\)\);/);
  assert.match(b, /revoke all on public\.invest_portail_recaps from public, anon, authenticated;/);
  const grants = [...b.matchAll(/grant ([\w, ]+) on (?:function )?public\.(\w+)(?:\(uuid\))? to (\w+);/g)].map((m) => `${m[1]} ${m[2]} ${m[3]}`);
  assert.deepEqual(grants, ["select invest_portail_recaps authenticated", "select, insert, update invest_portail_recaps service_role", "execute portail_recap_donnees service_role"]);
  assert.match(b, /constraint invest_portail_recaps_une_par_semaine unique \(client_id, semaine\)/);
  assert.match(b, /check \(statut in \('envoye', 'rien_a_dire', 'erreur', 'bloque', 'en_cours'\)\)/);
  assert.deepEqual(R.STATUTS_RECAP, ["envoye", "rien_a_dire", "erreur", "bloque", "en_cours"]);
  assert.match(b, /check \(statut not in \('erreur', 'bloque'\) or length\(btrim\(coalesce\(motif, ''\)\)\) > 0\)/, "une erreur ou un blocage a toujours un motif");
  assert.ok(!/\bhtml\b|\bcorps\b|\btexte\b/i.test(CODE.slice(CODE.indexOf("create table public.invest_portail_recaps"), CODE.indexOf("create index"))), "le corps de l'e-mail n'est pas gardé");
});
test("3. fonction de lecture : SECURITY INVOKER, search_path vide, service_role seulement, par les vues du portail, colonnes réduites", () => {
  assert.ok(FONCTION, "fonction trouvée");
  assert.match(FONCTION, /language plpgsql\s+volatile\s+set search_path = ''\s+as \$\$/);
  assert.match(blancs(CODE), /revoke all on function public\.portail_recap_donnees\(uuid\) from public, anon, authenticated;/);
  assert.ok(!/\bexecute\s/i.test(FONCTION.replace(/grant execute/g, "")), "aucun SQL dynamique");
  assert.match(FONCTION, /if public\.portail_client_id\(\) is distinct from p_client_id then/, "vérifie qu'on lit bien comme CE client");
  // Lit seulement les vues portail_* (et la table de liaison pour trouver le compte).
  const sources = [...new Set([...FONCTION.matchAll(/from public\.(\w+)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(sources, ["invest_portail_comptes", "portail_client", "portail_conseiller", "portail_depots", "portail_documents", "portail_dossier", "portail_etapes", "portail_evenements", "portail_messages", "portail_propositions", "portail_taches"].sort());
  const vue = { client: "portail_client", dossiers: "portail_dossier", etapes: "portail_etapes", taches: "portail_taches", documents: "portail_documents", evenements: "portail_evenements",
    conseiller: "portail_conseiller", propositions: "portail_propositions", messages: "portail_messages", depots: "portail_depots" };
  for (const [section, nom] of Object.entries(vue)) {
    const m = FONCTION.match(new RegExp(`select ([\\w., ]+?)\\s+from public\\.${nom} v`));
    assert.ok(m, `${section} : sélection trouvée`);
    assert.deepEqual(m[1].split(",").map((x) => x.trim().replace(/^v\./, "")), R.COLONNES_RECAP[section], `${section} : colonnes réduites`);
  }
  assert.match(FONCTION, /'pieces_demandees', \(select coalesce\(jsonb_agg\(jsonb_build_object\('id', p\.x ->> 'id'\)\)/, "pièces : identifiant seulement");
  for (const c of ["texte", "auteur_nom", "libelle", "resume", "description", "adresse", "financement", "photo", "email", "honoraire"]) assert.ok(!new RegExp(`v\\.${c}\\b`).test(FONCTION), `jamais ${c}`);
});
test("4. interrupteur COUPÉ, créneau vendredi 16 h 05 Paris vers le dispatcher, retour arrière avec sauvegarde d'abord", () => {
  assert.match(blancs(CODE), /insert into public\.planning_config \(key, value, updated_at\) values \('portail_recap_hebdo', '\{"envoi_reel": false\}'::jsonb, now\(\)\) on conflict \(key\) do nothing;/);
  assert.equal(R.CLE_INTERRUPTEUR, "portail_recap_hebdo");
  const m = SQL.match(/select cron\.schedule\(\s*'portail_recap_hebdo',\s*'([^']+)',\s*\$cmd\$([\s\S]*?)\$cmd\$\s*\);/);
  assert.ok(m, "créneau trouvé");
  assert.equal(m[1], "5 14,15 * * 5");
  assert.match(m[2], /extract\(hour from \(now\(\) at time zone 'Europe\/Paris'\)\) <> 16 then\s+return;/);
  assert.match(m[2], /url := 'https:\/\/planning-chantiers\.vercel\.app\/api\/cron-dispatcher\?job=portail_recap_hebdo'/);
  assert.match(m[2], /where name = 'cron_secret'/);
  // Les deux heures UTC planifiées donnent 16 h 05 à Paris, l'une en hiver, l'autre en été.
  const heureParis = (iso) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).find((p) => p.type === "hour").value;
  assert.deepEqual([heureParis("2026-12-18T14:05:00Z"), heureParis("2026-12-18T15:05:00Z")], ["15", "16"], "hiver : 15 h 05 UTC");
  assert.deepEqual([heureParis("2027-06-18T14:05:00Z"), heureParis("2027-06-18T15:05:00Z")], ["16", "17"], "été : 14 h 05 UTC");
  const ordre = ["select cron.unschedule(jobname) from cron.job where jobname = 'portail_recap_hebdo'", "create table if not exists public.invest_portail_recaps_sauvegarde_20261211",
    "drop function if exists public.portail_recap_donnees(uuid)", "delete from public.planning_config where key = 'portail_recap_hebdo'", "drop table if exists public.invest_portail_recaps"].map((x) => CODE_RB.indexOf(x));
  assert.ok(ordre.every((i) => i >= 0), `instructions : ${ordre}`);
  assert.deepEqual([...ordre].sort((a, b) => a - b), ordre, "sauvegarde avant toute suppression");
  assert.match(CODE_RB, /create policy profero_collaborateurs_seulement on public\.%I as restrictive/);
  assert.match(CODE_RB, /^begin;[\s\S]*commit;\s*$/m);
});

// ── 2. Module pur ───────────────────────────────────────────────────────────────────────────────
test("5. module pur : seul import le modèle unique, aucune horloge, aucun réseau ; façade front", () => {
  const code = MODULE.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  const imports = [...code.matchAll(/^\s*import .* from "([^"]+)";/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ["./emailClientModele.mjs"]);
  assert.ok(!/\brequire\(|\bimport\(/.test(code));
  for (const [motif, libelle] of [[/supabase-js|createClient/i, "Supabase"], [/\bnew Date\b|Date\.now|performance\.now/, "horloge"], [/\bfetch\(|XMLHttpRequest|WebSocket/, "réseau"], [/\bDeno\.|\bprocess\.|\bwindow\.|\bdocument\.|localStorage|console\./, "environnement"], [/Math\.random/, "hasard"]]) {
    assert.ok(!motif.test(code), `aucun accès ${libelle}`);
  }
  assert.match(lire("src/Portail/portailRecapHebdo.js"), /export \* from "\.\.\/\.\.\/supabase\/functions\/_partage\/portailRecapHebdo\.mjs";/);
});
test("6. noms d'étapes = libelleEtape (portailVue) ; pièces restantes = règle de « Où en est votre projet ? »", () => {
  for (const [cle, titre] of R.ETAPES_RECAP) assert.equal(titre, libelleEtape(cle), cle);
  assert.equal(R.libelleEtapeRecap("etape_inconnue"), libelleEtape("etape_inconnue"));
  const demandees = [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }, { id: "d", label: "D" }];
  const depots = [{ piece_cle: "a", statut: "a_verifier" }, { piece_cle: "b", statut: "accepte" }, { piece_cle: "c", statut: "refuse" }];
  const reste = R.piecesRestantes(demandees, depots).map((p) => p.id);
  assert.deepEqual(reste, ["c", "d"]);
  const bloc = ouEnEstLeProjet({ dossiers: { etat: "ok", lignes: [{ id: "d1", statut: "actif" }] }, etapes: { etat: "ok", lignes: [{ id: 1, dossier_id: "d1", etape: "documents", statut: "en_cours" }] },
    taches: { etat: "vide", lignes: [] }, pieces: { etat: "pret", demandees, depots }, infos: { etat: "pret", reponses: { identite: { statut: "valide" }, foyer: { statut: "valide" }, revenus: { statut: "valide" }, patrimoine: { statut: "valide" }, projet: { statut: "valide" } } }, aujourdhui: "2026-12-18" })[0];
  const besoin = bloc.qui.besoins.find((x) => x.cle === "pieces");
  assert.ok(besoin && besoin.texte.startsWith(`${reste.length} documents`), `même compte que l'écran client (${besoin?.texte})`);
});
test("7. semaine ISO (heure de Paris), période de 7 jours, dates lisibles", () => {
  assert.equal(R.semaineIsoParis("2026-12-18T15:05:00Z"), "2026-W51");
  assert.equal(R.semaineIsoParis("2027-01-01T10:00:00Z"), "2026-W53");
  assert.equal(R.semaineIsoParis("2024-12-30T10:00:00Z"), "2025-W01");
  assert.equal(R.semaineIsoParis("2026-12-27T23:30:00Z"), "2026-W53", "lundi 00 h 30 à Paris");
  assert.equal(R.semaineIsoParis("pas une date"), null);
  const f = R.fenetreRecap(MAINTENANT);
  assert.deepEqual([f.debut, f.fin, f.semaine, f.jourDebut, f.jourFin], ["2026-12-11T15:05:00.000Z", "2026-12-18T15:05:00.000Z", "2026-W51", "2026-12-11", "2026-12-18"]);
  for (const iso of ["1970-01-01T00:00:00.000Z", "2000-02-29T23:59:59.999Z", "2026-03-29T01:30:00.000Z"]) assert.equal(R.fenetreRecap(iso).fin, new Date(iso).toISOString());
  assert.equal(R.dateHeureParis("2026-12-20T14:00:00Z"), "20/12/2026 à 15 h 00");
});
test("8. trois semaines types : chargée et légère → un e-mail ; sans nouveauté → AUCUN e-mail", () => {
  assert.deepEqual(EXEMPLES_RECAP.map((e) => e.id), ["1-semaine-chargee", "2-semaine-legere", "3-sans-nouveaute"]);
  for (const ex of EXEMPLES_RECAP) {
    const c = R.contenuRecap({ donnees: ex.donnees, maintenant: MAINTENANT, precedent: ex.precedent, actualites: SANS_ARTICLE });
    assert.equal(c.decision, ex.attendu, ex.id);
    assert.equal(c.semaine, "2026-W51");
  }
  const [charge, leger, rien] = EXEMPLES_RECAP.map((ex) => R.contenuRecap({ donnees: ex.donnees, maintenant: MAINTENANT, precedent: ex.precedent, actualites: SANS_ARTICLE }));
  assert.equal(rien.motif, "ni nouveauté sur le dossier ni actualité validée publiée cette semaine : aucun e-mail");
  assert.deepEqual(charge.nouveautes, ["Étape terminée : « Stratégie d'investissement »", "Nouvelle étape en cours : « Recherche de biens »",
    "Nouvelle proposition d'investissement : « Immeuble de rapport fictif » (Villefictive)", "2 nouveaux messages de votre conseiller",
    "2 nouveaux documents partagés avec vous", "1 nouvelle information sur votre dossier", "2 nouveaux documents demandés par votre conseiller", "1 nouvelle action vous attend"]);
  assert.deepEqual(charge.attentes, ["Votre réponse à la proposition « Immeuble de rapport fictif » (Villefictive), avant le 20/12/2026 à 15 h 00",
    "1 action à faire (la première avant le 23/12/2026)", "2 documents à nous transmettre", "2 messages de votre conseiller à lire"]);
  assert.match(charge.prochaine, /^Votre prochaine action : répondre à la proposition « Immeuble de rapport fictif » \(Villefictive\) avant le 20\/12\/2026 à 15 h 00\.$/);
  assert.deepEqual(leger.nouveautes, ["1 nouveau document partagé avec vous"], "un document de la semaine précédente n'est pas compté");
  assert.deepEqual(leger.attentes, []);
  assert.match(leger.prochaine, /^Vous n'avez rien à faire pour le moment/);
  assert.deepEqual(rien.nouveautes, []);
  assert.ok(rien.attentes.length > 0, "des rappels seuls ne déclenchent pas d'e-mail");
  assert.deepEqual(charge.elements.pieces.sort(), ["avis_imposition", "bulletins_salaire"]);
  assert.deepEqual(charge.elements.taches, ["t1"]);
  assert.throws(() => R.construireEmailRecap({ contenu: rien }), R.ErreurModeleEmail, "jamais d'e-mail vide");
});
test("9. une impossibilité n'est jamais « rien de nouveau » : donnée absente ou illisible → erreur, aucun e-mail", () => {
  const d = EXEMPLES_RECAP[0].donnees;
  const cas = [
    [null, /aucune donnée reçue/], [{ ...d, compte_portail: false }, /aucun accès actif/], [{ ...d, compte_portail: undefined }, /non confirmé/],
    ...R.SECTIONS_RECAP.map((s) => [{ ...d, [s]: null }, new RegExp(`lecture impossible : ${s}$`)]),
    [{ ...EXEMPLES_RECAP[2].donnees, propositions: "erreur" }, /lecture impossible : propositions/],
  ];
  for (const [donnees, motif] of cas) {
    const c = R.contenuRecap({ donnees, maintenant: MAINTENANT });
    assert.equal(c.decision, "erreur", String(motif));
    assert.match(c.motif, motif);
    assert.throws(() => R.construireEmailRecap({ contenu: c }));
  }
  assert.equal(R.contenuRecap({ donnees: d, maintenant: "n'importe quoi" }).decision, "erreur");
});
test("10. règles fines : bornes de la semaine, message lu, message du client, dossier clos, pièces et actions déjà signalées", () => {
  const vide = { ...EXEMPLES_RECAP[2].donnees, taches: [], pieces_demandees: [], messages: [] };
  const c = (x, precedent = null) => R.contenuRecap({ donnees: { ...vide, ...x }, maintenant: MAINTENANT, precedent, actualites: SANS_ARTICLE });
  assert.equal(c({ documents: [{ id: "x", partage_le: "2026-12-11T15:05:00Z" }] }).decision, "rien_a_dire", "début exclu (déjà dans la semaine précédente)");
  assert.equal(c({ documents: [{ id: "x", partage_le: "2026-12-11T15:05:01Z" }] }).decision, "envoyer");
  assert.equal(c({ documents: [{ id: "x", partage_le: "2026-12-18T15:05:01Z" }] }).decision, "rien_a_dire", "après le calcul : semaine suivante");
  assert.equal(c({ messages: [{ id: "m", auteur: "profero", envoye_le: "2026-12-17T08:00:00Z", lu_client_le: "2026-12-17T09:00:00Z" }] }).decision, "rien_a_dire", "message déjà lu");
  assert.equal(c({ messages: [{ id: "m", auteur: "client", envoye_le: "2026-12-17T08:00:00Z", lu_client_le: null }] }).decision, "rien_a_dire", "message écrit par le client");
  assert.equal(c({ dossiers: [{ id: "d1", statut: "clos" }], etapes: [{ id: "e", dossier_id: "d1", etape: "suivi", statut: "terminee", date_fin: "2026-12-16" }] }).decision, "rien_a_dire", "dossier clos");
  assert.equal(c({ etapes: [{ id: "e", dossier_id: "d1", etape: "suivi", statut: "terminee", date_fin: "2026-12-11" }] }).decision, "rien_a_dire", "terminée le jour du précédent calcul");
  assert.equal(c({ etapes: [{ id: "e", dossier_id: "d1", etape: "suivi", statut: "terminee", date_fin: "2026-12-12" }] }).decision, "envoyer");
  assert.equal(c({ pieces_demandees: [{ id: "p" }] }, { pieces: ["p"] }).decision, "rien_a_dire", "pièce déjà signalée");
  assert.equal(c({ pieces_demandees: [{ id: "p" }] }, null).decision, "envoyer", "pièce jamais signalée");
  assert.equal(c({ pieces_demandees: [{ id: "p" }], depots: [{ piece_cle: "p", statut: "a_verifier" }] }).decision, "rien_a_dire", "pièce déposée");
  assert.equal(c({ taches: [{ id: "t", status: "a_faire" }] }, { taches: ["t"] }).decision, "rien_a_dire", "action déjà signalée");
  assert.equal(c({ taches: [{ id: "t", status: "fait" }] }).decision, "rien_a_dire", "action faite");
  assert.equal(c({ taches: [{ id: "t", status: "non_concerne" }] }).decision, "rien_a_dire", "action sans objet");
  const etape = c({ etapes: [{ id: "e", dossier_id: "d1", etape: "documents", statut: "en_attente", date_debut: "2026-12-14", client_doit_agir: true }] });
  assert.equal(etape.decision, "envoyer");
  assert.deepEqual(etape.attentes, ["Votre conseiller attend un retour de votre part pour l'étape « Vos documents »"]);
  const sansTitre = c({ propositions: [{ id: "p", envoye_le: "2026-12-17T08:00:00Z", titre: null, ville: null, repondre_avant: null, etat_reponse: "en_attente" }] });
  assert.deepEqual(sansTitre.nouveautes, ["Nouvelle proposition d'investissement : un projet d'investissement"]);
});
test("11. e-mail : modèle unique, bouton vers l'espace client, vouvoiement, AUCUNE donnée interne ni nom d'un autre collaborateur", () => {
  for (const ex of EXEMPLES_RECAP.slice(0, 2)) {
    const c = R.contenuRecap({ donnees: { ...ex.donnees, messages: [...ex.donnees.messages, { id: "z", auteur: "profero", envoye_le: "2026-12-17T10:00:00Z", lu_client_le: null, auteur_nom: "Dominique Autrecollegue", texte: "honoraires internes, vendeur, agence" }] }, maintenant: MAINTENANT, precedent: ex.precedent });
    const e = R.construireEmailRecap({ contenu: c });
    const tout = `${e.sujet}\n${e.html}\n${e.texte}`;
    assert.equal(e.sujet, "Votre semaine avec Profero Invest");
    assert.ok(e.html.includes("Profero <span") && e.html.includes(PIED_EMAIL) && e.texte.startsWith("PROFERO INVEST"), `${ex.id} : modèle unique`);
    assert.ok(e.html.includes('href="https://app.groupe-profero.com/espace-client"') && e.texte.includes("Ouvrir mon espace client : https://app.groupe-profero.com/espace-client"));
    assert.ok(/vous/i.test(e.texte) && !/\btu\b|\bton\b|(?<![\p{L}])tes\b/iu.test(e.texte), `${ex.id} : vouvoiement`);
    for (const mot of INTERDITS) assert.ok(!tout.toLowerCase().includes(mot), `${ex.id} : aucun « ${mot} »`);
    assert.ok(!tout.includes("Dominique") && !tout.includes("Autrecollegue"), "aucun nom de collaborateur autre que le conseiller");
    assert.ok(tout.includes("Camille Exemple"), "le conseiller de la carte");
    assert.ok(!/drive\.google|page=crm|\/o\//.test(tout), "aucun lien interne");
    assert.match(e.texte, /Réponse sous 24 h ouvrées|réponse sous 24 h ouvrées/);
  }
  const c = R.contenuRecap({ donnees: EXEMPLES_RECAP[1].donnees, maintenant: MAINTENANT });
  assert.throws(() => R.construireEmailRecap({ contenu: c, lienEspace: "https://autre-domaine.example/espace-client" }), (e) => e instanceof R.ErreurModeleEmail && e.code === "lien_refuse");
  assert.equal(R.lienEspaceClient("https://planning-chantiers.vercel.app/"), "https://planning-chantiers.vercel.app/espace-client");
  const ap = R.construireEmailRecap({ contenu: c, apercu: true });
  assert.ok(ap.sujet.startsWith("[Aperçu] ") && ap.texte.includes("n'a pas été envoyé au client"));
  const sansPrenom = R.construireEmailRecap({ contenu: { ...c, client: { prenom: "", nom: "" } } });
  assert.match(sansPrenom.texte, /\nBonjour,\n/);
});
test("12. interrupteur : envoi réel SEULEMENT si envoi_reel vaut true ; aperçu jamais au client", () => {
  assert.deepEqual(R.lireInterrupteur({ envoi_reel: true }), { envoiReel: true, motif: "" });
  for (const v of [{ envoi_reel: false }, { envoi_reel: "true" }, { envoi_reel: 1 }, {}, null, "oui", [true]]) {
    const r = R.lireInterrupteur(v);
    assert.equal(r.envoiReel, false, JSON.stringify(v));
    assert.match(r.motif, /envoi réel pas encore autorisé/);
  }
  assert.deepEqual(R.lireInterrupteur({ envoi_reel: true }, { erreurLecture: true }).envoiReel, false);
  const collab = ["matthieu.exemple@groupe-profero.com", "Camille.Exemple@groupe-profero.com"];
  assert.deepEqual(R.destinataireApercu(" Matthieu.Exemple@groupe-profero.com ", { collaborateursActifs: collab, adresseClient: "alice@exemple-fictif.fr" }), { ok: true, email: "matthieu.exemple@groupe-profero.com" });
  assert.equal(R.destinataireApercu("alice@exemple-fictif.fr", { collaborateursActifs: collab }).ok, false, "hors domaine Profero");
  assert.equal(R.destinataireApercu("inconnu@groupe-profero.com", { collaborateursActifs: collab }).ok, false, "pas un collaborateur actif");
  assert.equal(R.destinataireApercu("camille.exemple@groupe-profero.com", { collaborateursActifs: collab, adresseClient: "camille.exemple@groupe-profero.com" }).ok, false, "adresse du client");
});
test("13. fiche client : états distincts (chargement, erreur, base pas à jour, sans accès, jamais, envoyé, rien à dire, bloqué, erreur, interrompu, inconnu)", () => {
  const e = (lecture, acces = "actif") => R.etatRecapBureau(lecture, acces);
  const etats = [
    e(undefined), e({ data: null, error: { message: "réseau" } }), e({ data: null, error: { code: "42P01", message: "relation \"public.invest_portail_recaps\" does not exist" } }),
    e({ data: [], error: null }, "non_active"), e({ data: [], error: null }),
    ...["envoye", "rien_a_dire", "bloque", "erreur", "en_cours"].map((s) => e({ data: [LIGNES_JOURNAL[s]], error: null })),
    e({ data: [{ ...LIGNES_JOURNAL.envoye, statut: "bizarre" }], error: null }),
  ];
  assert.deepEqual(etats.map((x) => x.etat), ["chargement", "erreur", "base_pas_a_jour", "sans_acces", "jamais", "envoye", "rien_a_dire", "bloque", "erreur_envoi", "interrompu", "inconnu"]);
  assert.ok(etats.every((x) => x.lignes.length > 0 && x.lignes.every((l) => typeof l === "string" && l.length > 0)), "jamais un bloc vide");
  assert.ok(!/aucun/i.test(etats[1].lignes.join(" ")), "erreur de lecture ≠ « aucun récapitulatif »");
  assert.match(etats[6].lignes[0], /^Semaine 51 de 2026 : rien de nouveau pour ce client, aucun e-mail envoyé \(calculé le 18\/12\/2026 à 16 h 05\)\.$/);
  assert.match(etats[7].lignes[0], /NON envoyé — envoi réel pas encore autorisé/);
  assert.match(etats[8].lignes[0], /NON envoyé — lecture impossible : propositions/);
  assert.match(etats[9].lignes[0], /il ne sera pas renvoyé automatiquement/);
  assert.deepEqual(etats.map((x) => x.ton), ["neutre", "erreur", "attention", "neutre", "neutre", "info", "neutre", "attention", "erreur", "attention", "attention"]);
});

// ── 3. Fonction Edge, dispatcher, écrans, branchements ─────────────────────────────────────────
test("14. fonction Edge : porte serveur d'abord, lecture par la fonction de la base, rien n'est envoyé interrupteur coupé, réservation avant l'envoi", () => {
  const iPorte = EDGE_CODE.indexOf("if (!(await estAppelServeur(req)))");
  const iService = EDGE_CODE.indexOf("const admin = createClient(url, cleService");
  assert.ok(iPorte > 0 && iPorte < iService, "porte serveur avant la clé service");
  assert.match(EDGE_CODE, /import \{ estAppelServeur \} from "\.\.\/_partage\/pushServeur\.ts";/);
  assert.match(lire("supabase/config.toml"), /\[functions\.portail-recap-hebdo\]\s*\nverify_jwt = true/);
  const tables = [...new Set([...EDGE_CODE.matchAll(/\.from\("(\w+)"\)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(tables, ["invest_portail_comptes", "invest_portail_recaps", "invest_quotidien_articles", "planning_config", "utilisateurs"], "les données du client passent par portail_recap_donnees ; les actualités sont lues en SELECT");
  assert.match(EDGE_CODE, /admin\.rpc\("portail_recap_donnees", \{ p_client_id: clientId \}\)/);
  const hebdo = EDGE_CODE.slice(EDGE_CODE.indexOf("async function modeHebdo"), EDGE_CODE.indexOf("async function modeApercu"));
  const iBloque = hebdo.indexOf("if (!inter.envoiReel) {");
  const iReserve = hebdo.indexOf('statut: "en_cours"');
  const iEnvoi = hebdo.indexOf("await envoyerMessagerie(");
  assert.ok(iBloque > 0 && iBloque < iReserve && iReserve < iEnvoi, "interrupteur, puis réservation, puis envoi");
  assert.match(hebdo.slice(iBloque, iReserve), /statut: "bloque"[\s\S]*continue;/, "interrupteur coupé : « bloque » puis client suivant");
  assert.match(hebdo, /if \(!reserve\) \{ bilan\.deja_traite\+\+; continue; \}/);
  assert.match(hebdo, /deja\.statut === "envoye" \|\| deja\.statut === "en_cours"/, "semaine déjà envoyée ou en cours : jamais retraitée");
  assert.match(EDGE_CODE, /\.in\("statut", \["erreur", "rien_a_dire", "bloque"\]\)/, "jamais d'écrasement d'un « envoye » ou « en_cours »");
  assert.match(EDGE_CODE, /\.eq\("statut", "en_cours"\)/, "confirmation seulement depuis la réservation");
  assert.match(hebdo, /contenu\.decision === "rien_a_dire"\) \{ await ecrire\(admin, \{ \.\.\.base, statut: "rien_a_dire"/);
  assert.equal((hebdo.match(/envoyerMessagerie\(/g) || []).length, 1, "un seul envoi dans le mode hebdomadaire");
  assert.match(hebdo, /to: lu\.email/, "au client : son adresse de connexion à l'espace client");
  const apercu = EDGE_CODE.slice(EDGE_CODE.indexOf("async function modeApercu"), EDGE_CODE.indexOf("Deno.serve"));
  assert.match(apercu, /destinataireApercu\(corps\.destinataire, \{ collaborateursActifs: [\s\S]+?, adresseClient: lu\.email \}\)/);
  assert.match(apercu, /envoyerMessagerie\(\{ to: dest\.email,/, "aperçu : jamais à l'adresse du client");
  assert.ok(!/invest_portail_recaps/.test(apercu) && !/ecrire\(/.test(apercu), "aperçu : rien au journal");
  assert.ok(!/console\.(log|info)\(/.test(EDGE_CODE), "aucune donnée du client au journal de la fonction");
  assert.ok(!/invest_dossier_etapes/.test(EDGE_CODE));
});
test("15. dispatcher : tâches portail_recap_hebdo et portail_recap_apercu, par ?job= seulement, sans relais du jeton reçu", () => {
  const disp = lire("api/cron-dispatcher.js");
  assert.match(disp, /const \{ runPortailRecapHebdo, runPortailRecapApercu \} = require\("\.\/_cron\/cron-portail-recap\.js"\);/);
  assert.match(disp, /portail_recap_hebdo: \{\s+fenetre: null,\s+run: \(\) => runPortailRecapHebdo\(\),/);
  assert.match(disp, /portail_recap_apercu: \{\s+fenetre: null,\s+run: \(req\) => runPortailRecapApercu\(req\),/);
  const job = lire("api/_cron/cron-portail-recap.js");
  assert.match(job, /\/functions\/v1\/portail-recap-hebdo/);
  assert.match(job, /process\.env\.SUPABASE_SERVICE_ROLE_KEY/);
  assert.ok(!/headers\s*(\.\s*authorization|\[\s*["']authorization["']\s*\])/i.test(job), "le jeton reçu n'est pas relayé");
});
test("16. fiche client : bloc branché, lecture seule du journal, affichage sans accès à la base ; captures et LISEZMOI", () => {
  const fiche = lire("src/Invest/crm/FicheClientV2.jsx");
  // Projet fiche-client-salesforce, tâche 7 : bloc de l'ancien onglet Suivi, désormais dans la relation client de l'onglet Dossier.
  assert.match(fiche, /onglet === "dossier" && \(\s*<div id="fiche-relation"[\s\S]*?<RecapHebdoClient T=\{T\} clientId=\{clientId\} accesPortail=\{portail\} rev=\{rev\} \/>/);
  const client = lire("src/Invest/crm/RecapHebdoClient.jsx");
  assert.match(client, /supabase\.from\("invest_portail_recaps"\)\.select\(COLONNES\)\.eq\("client_id", clientId\)/);
  assert.ok(!/\.(insert|update|upsert|delete|rpc)\(/.test(client), "aucune écriture");
  const ecran = lire("src/Invest/crm/RecapHebdoEcran.jsx");
  assert.deepEqual([...ecran.matchAll(/^import .* from "([^"]+)";/gm)].map((m) => m[1]), ["react"], "l'affichage n'importe que React");
  const ui = lire("src/Invest/crm/ui.jsx");
  for (const c of ["ROUGE", "ORANGE", "BLEU"]) assert.equal((ecran.match(new RegExp(`${c} = "(#[0-9a-f]{6})"`)) || [])[1], (ui.match(new RegExp(`${c} = "(#[0-9a-f]{6})"`)) || [])[1], `couleur ${c} = ui.jsx`);
  const dossier = "docs/projets/captures/portail-t14";
  assert.ok(lire(`${dossier}/LISEZMOI.md`).includes("exemple issu des tests, données fictives"));
  for (const f of ["1-semaine-chargee", "2-semaine-legere"]) for (const s of [".html", ".txt", "-telephone.png", "-ordinateur.png"]) assert.ok(existsSync(join(racine, dossier, `${f}${s}`)), `${f}${s}`);
  for (const s of [".html", "-telephone.png", "-ordinateur.png"]) assert.ok(existsSync(join(racine, dossier, `3-sans-nouveaute-bureau${s}`)));
  assert.ok(!existsSync(join(racine, dossier, "3-sans-nouveaute.html")), "semaine sans nouveauté : aucun e-mail");
});
test("17. rendu réel du bloc de la fiche client (react-dom/server)", async () => {
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-portail-recap");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "recap-ecran.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Invest/crm/RecapHebdoEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"], jsx: "transform" });
  const M = await import(`${pathToFileURL(sortie).href}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const T = { text: "#111", textMuted: "#666" };
  const html = (etat) => renderToStaticMarkup(React.createElement(M.default, { T, etat })).replace(/&#x27;/g, "'");
  const rien = html(R.etatRecapBureau({ data: [LIGNES_JOURNAL.rien_a_dire], error: null }, "actif"));
  assert.match(rien, /data-recap-hebdo="rien_a_dire"/);
  assert.match(rien, /rien de nouveau pour ce client, aucun e-mail envoyé/);
  const err = html(R.etatRecapBureau({ data: null, error: { message: "x" } }, "actif"));
  assert.match(err, /role="alert"/);
  assert.match(html(undefined), /data-recap-hebdo="chargement"/);
});
test("18. branchements : workflow, contrôle des e-mails clients, journal des mises à jour", () => {
  const wf = lire(".github/workflows/verifications.yml");
  assert.ok(!/^\s*paths(-ignore)?:/m.test(wf), "série lancée sans filtre de chemins (tous les fichiers surveillés)");
  assert.match(wf, /run: node scripts\/verif-portail-recap-hebdo\.mjs/);
  assert.match(lire("scripts/verif-email-client-modele.mjs"), /contenu: "supabase\/functions\/_partage\/portailRecapHebdo\.mjs", repere: "construireEmailRecap"/);
  const j = lire("src/Renovation/journalMaj.js");
  const i14 = j.indexOf("récapitulatif hebdomadaire"), i14b = j.indexOf("les e-mails envoyés aux clients ont tous la même présentation bleu nuit et or");
  assert.ok(i14 > 0 && i14 < i14b, "entrée de la tâche 14 au-dessus de celle de 14b");
});

// ── 3b. Lancement, tâche 4m : semaine sans nouveauté → l'actualité de la semaine (règle du 18/12/2026) ──────
// Exemple issu des tests, données fictives (ARTICLES_EXEMPLE : articles inventés).
const ACTU = R.actualitesRecap({ reglage: EXEMPLE_ACTUALITES.reglage, lignes: EXEMPLE_ACTUALITES.articles });
const recapActu = (x = {}) => R.contenuRecap({ donnees: EXEMPLE_ACTUALITES.donnees, maintenant: MAINTENANT, precedent: EXEMPLE_ACTUALITES.precedent, actualites: ACTU, ...x });
test("24. trois cas : nouveauté → e-mail inchangé ; sans nouveauté avec articles → l'actualité de la semaine ; ni l'un ni l'autre → AUCUN e-mail", () => {
  // 1. Nouveauté : les actualités n'y changent rien (même e-mail, aucun article).
  const ex = EXEMPLES_RECAP[1];
  const avec = R.contenuRecap({ donnees: ex.donnees, maintenant: MAINTENANT, precedent: ex.precedent, actualites: ACTU });
  const sans = R.contenuRecap({ donnees: ex.donnees, maintenant: MAINTENANT, precedent: ex.precedent, actualites: SANS_ARTICLE });
  assert.deepEqual([avec.decision, avec.type, avec.actualites], ["envoyer", "nouveautes", []]);
  const eAvec = R.construireEmailRecap({ contenu: avec });
  assert.equal(eAvec.html, R.construireEmailRecap({ contenu: sans }).html, "semaine avec nouveauté : e-mail identique, qu'il y ait des articles ou non");
  assert.equal(eAvec.sujet, "Votre semaine avec Profero Invest");
  for (const a of ARTICLES_EXEMPLE) assert.ok(!eAvec.texte.includes(a.titre), "aucun article dans l'e-mail d'une semaine avec nouveauté");
  // Nouveauté + actualités illisibles : l'e-mail du dossier part quand même (les actualités n'y servent pas).
  assert.equal(R.contenuRecap({ donnees: ex.donnees, maintenant: MAINTENANT, precedent: ex.precedent, actualites: { etat: "erreur", motif: "lecture impossible : actualités" } }).decision, "envoyer");
  // 2. Sans nouveauté, articles validés pendant la semaine.
  const c = recapActu();
  assert.deepEqual([c.decision, c.type, c.nouveautes], ["envoyer", "actualites", []]);
  assert.deepEqual(c.actualites.map((a) => a.id), ["art-1", "art-2", "art-3"], "3 au plus, les plus récents d'abord ; l'article de la semaine précédente n'est jamais repris");
  assert.deepEqual(c.actualites[1], { id: "art-2", rubrique: "Fiscalité", date: "17/12/2026", titre: "Fiscalité fictive : un barème actualisé pour 2027", resume: "L'administration fictive publie un barème actualisé." });
  assert.deepEqual(c.elements.actualites, ["art-1", "art-2", "art-3"]);
  assert.equal(c.elements.type, "actualites");
  const e = R.construireEmailRecap({ contenu: c });
  assert.equal(e.sujet, "L'actualité immobilière de la semaine avec Profero Invest");
  // 3. Ni nouveauté ni article : rubrique ouverte sans article de la semaine, ou rubrique fermée aux clients.
  const ancien = R.actualitesRecap({ reglage: { visible_clients: true }, lignes: [ARTICLES_EXEMPLE[4]] });
  const r1 = recapActu({ actualites: ancien });
  assert.deepEqual([r1.decision, r1.motif], ["rien_a_dire", "ni nouveauté sur le dossier ni actualité validée publiée cette semaine : aucun e-mail"]);
  for (const reglage of [null, { visible_clients: false }, { visible_clients: "true" }, "oui"]) {
    const r2 = recapActu({ actualites: R.actualitesRecap({ reglage, lignes: ARTICLES_EXEMPLE }) });
    assert.equal(r2.decision, "rien_a_dire", `rubrique fermée (${JSON.stringify(reglage)}) : ce que l'espace client n'affiche pas n'est pas envoyé`);
    assert.match(r2.motif, /rubrique Actualités n'est pas ouverte aux clients/);
  }
  for (const r of [r1]) assert.throws(() => R.construireEmailRecap({ contenu: r }), R.ErreurModeleEmail, "jamais d'e-mail vide");
});
test("25. une impossibilité n'est jamais « rien de nouveau » : actualités absentes ou illisibles une semaine sans nouveauté → erreur, aucun e-mail", () => {
  const cas = [
    [undefined, /actualités non reçues/], [null, /actualités non reçues/], [{ etat: "bizarre" }, /actualités non reçues/],
    [R.actualitesRecap({ erreurReglage: "réseau" }), /réglage des actualités/],
    [R.actualitesRecap({ reglage: { visible_clients: true }, erreurLignes: "réseau" }), /lecture impossible : actualités$/],
    [R.actualitesRecap({ reglage: { visible_clients: true }, lignes: null }), /lecture impossible : actualités$/],
  ];
  for (const [actualites, motif] of cas) {
    const c = recapActu({ actualites });
    assert.equal(c.decision, "erreur", String(motif));
    assert.match(c.motif, motif);
    assert.throws(() => R.construireEmailRecap({ contenu: c }));
  }
  // Donnée du dossier illisible : erreur, même avec des articles.
  assert.equal(R.contenuRecap({ donnees: { ...EXEMPLE_ACTUALITES.donnees, etapes: null }, maintenant: MAINTENANT, actualites: ACTU }).decision, "erreur");
  // Rubrique fermée : la liste des articles n'est pas nécessaire, son absence n'est pas une erreur.
  assert.deepEqual(R.actualitesRecap({ reglage: null, erreurLignes: "x" }), { etat: "ok", ouvert: false, articles: [] });
});
test("26. 3 articles au plus ; seulement des articles VALIDÉS, avec un titre, validés pendant la période ; mêmes 20 que l'espace client", () => {
  const f = R.fenetreRecap(MAINTENANT);
  const dix = Array.from({ length: 10 }, (_, i) => ({ id: `n${i}`, edition: "2026-12-16", sujet: "marche", titre: `Titre fictif ${i}`, chapo: "Chapô fictif.", statut: "valide", decide_le: `2026-12-16T0${i}:00:00Z` }));
  assert.equal(R.articlesDeLaSemaine(dix, f).length, 3);
  assert.deepEqual(R.articlesDeLaSemaine(dix, f).map((a) => a.id), ["n9", "n8", "n7"], "même ordre que l'espace client : édition, puis validation la plus récente");
  const pieges = [
    { id: "b", edition: "2026-12-17", sujet: "lois", titre: "Brouillon fictif", chapo: "x", statut: "brouillon", decide_le: "2026-12-17T08:00:00Z" },
    { id: "r", edition: "2026-12-17", sujet: "lois", titre: "Refusé fictif", chapo: "x", statut: "refuse", decide_le: "2026-12-17T08:00:00Z" },
    { id: "t", edition: "2026-12-17", sujet: "lois", titre: "  ", chapo: "x", statut: "valide", decide_le: "2026-12-17T08:00:00Z" },
    { id: "d", edition: "2026-12-17", sujet: "lois", titre: "Sans date de validation", chapo: "x", statut: "valide", decide_le: null },
    { id: "f", edition: "2026-12-18", sujet: "lois", titre: "Validé après le calcul", chapo: "x", statut: "valide", decide_le: "2026-12-18T15:05:01Z" },
    { id: "l", edition: "2026-12-11", sujet: "lois", titre: "Validé au début exclu", chapo: "x", statut: "valide", decide_le: "2026-12-11T15:05:00Z" },
  ];
  assert.deepEqual(R.articlesDeLaSemaine(pieges, f), [], "aucun article non validé, sans titre, sans date, hors période");
  const c = recapActu({ actualites: R.actualitesRecap({ reglage: { visible_clients: true }, lignes: pieges }) });
  assert.equal(c.decision, "rien_a_dire", "un brouillon ne déclenche jamais d'e-mail");
  // Au-delà des 20 que l'espace client affiche : jamais repris.
  const vingtEtUn = [...Array.from({ length: 20 }, (_, i) => ({ ...dix[0], id: `v${i}`, decide_le: "2026-12-01T08:00:00Z" })), { ...dix[0], id: "21e" }];
  assert.deepEqual(R.articlesDeLaSemaine(vingtEtUn, f), []);
  assert.equal(R.actualitesRecap({ reglage: { visible_clients: true }, lignes: vingtEtUn }).articles.length, 20);
  // E-mail : 1 à 3 articles, sinon refusé.
  const base = recapActu();
  assert.throws(() => R.construireEmailRecap({ contenu: { ...base, actualites: [...base.actualites, base.actualites[0]] } }), R.ErreurModeleEmail);
  assert.throws(() => R.construireEmailRecap({ contenu: { ...base, actualites: [] } }), R.ErreurModeleEmail);
  assert.throws(() => R.construireEmailRecap({ contenu: { ...base, actualites: [{ ...base.actualites[0], titre: " " }] } }), R.ErreurModeleEmail);
});
test("27. e-mail « L'actualité de la semaine » : rubrique, date, titre, résumé ; mention obligatoire ; bouton vers l'espace client, AUCUN lien externe ; vouvoiement", () => {
  const c = recapActu();
  const e = R.construireEmailRecap({ contenu: c });
  const tout = `${e.sujet}\n${e.html}\n${e.texte}`;
  assert.ok(e.html.includes("Profero <span") && e.html.includes(PIED_EMAIL) && e.texte.startsWith("PROFERO INVEST"), "modèle unique");
  assert.ok(e.texte.includes("Récapitulatif de la semaine — L'actualité de la semaine"));
  assert.ok(e.texte.includes(R.TEXTES_RECAP_ACTUALITES.intro));
  for (const a of c.actualites) {
    assert.ok(e.texte.includes(`${a.rubrique} · ${a.date}\n\n${a.titre}\n${a.resume}`), `article ${a.id} : rubrique, date, titre, résumé`);
    assert.ok(e.html.includes(a.titre.replace(/'/g, "&#39;")), `article ${a.id} dans le HTML`);
  }
  assert.equal(c.actualites[0].resume, AV.resumeCourt(ARTICLES_EXEMPLE[0].chapo), "résumé court de l'espace client");
  assert.ok(c.actualites[0].resume.length < ARTICLES_EXEMPLE[0].chapo.length, "résumé raccourci");
  assert.equal((e.texte.match(/Information générale, ne constitue pas un conseil personnalisé\./g) || []).length, 1, "mention obligatoire (texte)");
  assert.ok(e.html.includes("Information générale, ne constitue pas un conseil personnalisé."), "mention obligatoire (HTML)");
  assert.ok(e.texte.includes(R.TEXTES_RECAP_ACTUALITES.lire));
  const liens = [...e.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(liens.includes("https://app.groupe-profero.com/espace-client"), "bouton vers l'espace client");
  for (const l of liens) assert.match(l, /^(https:\/\/app\.groupe-profero\.com\/espace-client|tel:\+33|https:\/\/wa\.me\/|https:\/\/calendar\.app\.google\/)/, `aucun lien externe (${l})`);
  assert.ok(!/legifrance|insee|bofip|service-public|judilibre/i.test(tout), "aucune source ni lien externe");
  for (const champ of ["decide_par_email", "motif_refus", "valideur", "corps", "alertes"]) assert.ok(!tout.includes(champ), `aucun champ interne « ${champ} »`);
  assert.ok(/vous/i.test(e.texte) && !/\btu\b|\bton\b|(?<![\p{L}])tes\b/iu.test(e.texte), "vouvoiement");
  assert.match(e.texte, /réponse sous 24 h ouvrées/);
  assert.match(e.html, /Cette semaine : Loyers fictifs/, "texte d'aperçu : le premier titre");
  const ap = R.construireEmailRecap({ contenu: c, apercu: true });
  assert.ok(ap.sujet.startsWith("[Aperçu] L'actualité") && ap.texte.includes("n'a pas été envoyé au client"));
  assert.throws(() => R.construireEmailRecap({ contenu: c, lienEspace: "https://autre-domaine.example/espace-client" }), (x) => x instanceof R.ErreurModeleEmail && x.code === "lien_refuse");
  assert.match(e.texte, /Il vous est envoyé les semaines où votre dossier a évolué ou, à défaut, quand une actualité immobilière a été publiée\./, "la raison d'envoi dit vrai");
});
test("28. ligne du dossier : étape réellement en cours + prochaine action (textes du récapitulatif) ; omise si l'étape manque", () => {
  const c = recapActu();
  assert.equal(c.ligneDossier, `Votre projet en est à l'étape « Recherche de biens ». ${c.prochaine}`);
  assert.equal(c.prochaine, "Votre prochaine action : faire les actions qui vous attendent dans votre espace client.");
  assert.ok(R.construireEmailRecap({ contenu: c }).texte.includes(c.ligneDossier));
  const d = EXEMPLE_ACTUALITES.donnees;
  for (const etapes of [[], [{ id: "e", dossier_id: "d1", etape: "recherche", statut: "terminee" }], [{ id: "e", dossier_id: "d1", etape: "recherche", statut: "a_venir" }],
    [{ id: "e", dossier_id: "d1", etape: null, statut: "en_cours" }], [{ id: "e", dossier_id: "d1", etape: "recherche", statut: "en_cours" }].map((x) => ({ ...x, dossier_id: "clos" }))]) {
    const x = R.contenuRecap({ donnees: { ...d, etapes, dossiers: [...d.dossiers, { id: "clos", statut: "clos" }] }, maintenant: MAINTENANT, precedent: EXEMPLE_ACTUALITES.precedent, actualites: ACTU });
    assert.equal(x.decision, "envoyer");
    assert.equal(x.ligneDossier, "", `ligne omise : ${JSON.stringify(etapes)}`);
    const e = R.construireEmailRecap({ contenu: x });
    assert.ok(!/Votre projet en est/.test(e.texte) && !e.texte.includes(x.prochaine), "aucune étape inventée, ligne entière retirée");
  }
  assert.equal(R.ligneDossier([{ etape: "documents", statut: "en_attente" }], "Votre prochaine action : lire."), "Votre projet en est à l'étape « Vos documents ». Votre prochaine action : lire.");
  assert.equal(R.ligneDossier([{ etape: "recherche", statut: "en_cours" }, { etape: "documents", statut: "en_attente" }], ""), "Votre projet en est à l'étape « Recherche de biens ».", "l'étape « en cours » d'abord");
  assert.equal(R.ligneDossier([{ etape: "recherche", statut: "en_cours" }, { etape: "financement", statut: "en_cours" }], ""), "Votre projet en est aux étapes « Recherche de biens » et « Financement ».");
});
test("29. règles des actualités recopiées = espace client (actualitesVue) ; colonnes lues ⊂ colonnes publiables de portail_actualites", () => {
  assert.equal(R.MENTION_ACTUALITES_RECAP, AV.MENTION_ACTUALITES);
  assert.equal(R.CLE_INTERRUPTEUR_ACTUALITES, AV.CLE_INTERRUPTEUR_ACTUALITES);
  assert.equal(R.ARTICLES_SERVIS_MAX, AV.ARTICLES_MAX);
  assert.equal(R.ARTICLES_RECAP_MAX, AV.ARTICLES_APERCU, "3, comme l'aperçu de la rubrique dans l'espace client");
  for (const k of ["taux", "conditions_bancaires", "lois", "fiscalite", "jurisprudence", "marche", "recap_week_end", "inconnue", undefined, null]) assert.equal(R.libelleRubriqueRecap(k), AV.libelleRubrique(k), String(k));
  for (const v of [{ visible_clients: true }, { visible_clients: false }, { visible_clients: "true" }, null, [], "oui", {}]) assert.equal(R.interrupteurActualitesOuvert(v), AV.interrupteurOuvert(v), JSON.stringify(v));
  const textes = ["", "Court.", ...ARTICLES_EXEMPLE.map((a) => a.chapo), "Une phrase extrêmement longue ".repeat(12), "A. B. C. ".repeat(40), "«Guillemets» puis 12 chiffres. " .repeat(9), "motsansespace".repeat(20)];
  for (const t of textes) assert.equal(R.resumeCourtRecap(t), AV.resumeCourt(t), t.slice(0, 40));
  for (const a of ARTICLES_EXEMPLE) assert.equal(!!AV.articleClient(a), R.articlesDeLaSemaine([a], { debutMs: 0, finMs: Infinity }).length === 1, `article ${a.id} : même filet que l'espace client`);
  for (const a of [{ statut: "brouillon", titre: "x", decide_le: "2026-12-17T00:00:00Z" }, { statut: "valide", titre: "", decide_le: "2026-12-17T00:00:00Z" }]) {
    assert.equal(AV.articleClient(a), null);
    assert.equal(R.articlesDeLaSemaine([a], { debutMs: 0, finMs: Infinity }).length, 0);
  }
  const fn = lire("supabase/migrations/20261214200000_portail_client_invest_actualites.sql");
  const publiables = [...fn.matchAll(/'(\w+)', x\.\w+/g)].map((m) => m[1]);
  for (const col of R.COLONNES_ACTUALITES) assert.ok(publiables.includes(col), `${col} : colonne publiable de portail_actualites`);
  assert.match(fn, /where a\.statut = 'valide'\s+order by a\.edition desc, a\.decide_le desc\s+limit 20/, "mêmes filtres que la fonction de l'espace client");
});
test("30. fonction Edge : actualités lues en SELECT (clé de service), mêmes filtres, une fois par passage ; aucun droit touché", () => {
  const lecture = EDGE_CODE.slice(EDGE_CODE.indexOf("async function lireActualites"), EDGE_CODE.indexOf("async function ecrire"));
  assert.match(lecture, /admin\.from\("planning_config"\)\.select\("value"\)\.eq\("key", CLE_INTERRUPTEUR_ACTUALITES\)\.maybeSingle\(\)/);
  assert.match(lecture, /admin\.from\("invest_quotidien_articles"\)\.select\(COLONNES_ACTUALITES\.join\(", "\)\)\s+\.eq\("statut", "valide"\)\.order\("edition", \{ ascending: false \}\)\.order\("decide_le", \{ ascending: false \}\)\.limit\(ARTICLES_SERVIS_MAX\)/);
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(lecture), "lecture seule");
  assert.ok(!/select\(\s*["']\*/.test(EDGE_CODE), "jamais select *");
  assert.ok(!/portail_actualites"/.test(EDGE_CODE), "la fonction SECURITY DEFINER de l'espace client n'est pas appelée");
  const hebdo = EDGE_CODE.slice(EDGE_CODE.indexOf("async function modeHebdo"), EDGE_CODE.indexOf("async function modeApercu"));
  assert.ok(hebdo.indexOf("const actualites = await lireActualites(admin);") < hebdo.indexOf("for (const clientId of clients)"), "une lecture par passage, avant la boucle");
  assert.match(hebdo, /contenuRecap\(\{ donnees: lu\.donnees, maintenant, precedent: lu\.precedent, actualites \}\)/);
  const apercu = EDGE_CODE.slice(EDGE_CODE.indexOf("async function modeApercu"), EDGE_CODE.indexOf("Deno.serve"));
  assert.match(apercu, /const actualites = await lireActualites\(admin\);\s+const contenu = contenuRecap\(\{ donnees: lu\.donnees, maintenant: new Date\(\)\.toISOString\(\), precedent: lu\.precedent, actualites \}\)/);
  // Aucune migration, aucune policy, aucune vue ajoutée par la tâche : seuls des SELECT côté serveur.
  assert.ok(!/create (policy|view)|security definer|grant /i.test(EDGE_CODE), "aucun droit dans la fonction Edge");
});
test("31. modèle d'e-mail actuel : téléphone du conseiller mis en forme comme dans l'invitation, dans les DEUX versions", () => {
  const modele = lire("supabase/functions/_partage/emailClientModele.mjs");
  assert.match(modele, /const telephone = telHref \? telephoneLisibleEmail\(c\.telephone\)\.slice\(0, 30\) : "";/, "le bloc conseiller du modèle met le numéro en forme");
  assert.match(MODULE, /conseiller: contenu\.conseiller \|\| undefined,[\s\S]*conseiller: contenu\.conseiller \|\| undefined,/, "les deux e-mails passent le conseiller au modèle");
  const brut = (x) => ({ ...x, conseiller: [{ nom_complet: "Camille Exemple", telephone: "0600000000", whatsapp: "33600000000", lien_rdv: "https://calendar.app.google/exemple-fictif" }] });
  const ex = EXEMPLES_RECAP[1];
  for (const c of [R.contenuRecap({ donnees: brut(ex.donnees), maintenant: MAINTENANT, precedent: ex.precedent, actualites: ACTU }), recapActu({ donnees: brut(EXEMPLE_ACTUALITES.donnees) })]) {
    const e = R.construireEmailRecap({ contenu: c });
    assert.ok(e.texte.includes("Téléphone : 06 00 00 00 00") && e.html.includes('href="tel:+33600000000"') && e.html.includes(">06 00 00 00 00<"), `${c.type} : numéro écrit en toutes lettres, lien tel: international`);
  }
});
test("32. aperçus de la tâche 4m, fiche client (motif « rien à dire »), skill et journal des mises à jour", () => {
  const dossier = "docs/projets/captures/lancement-t4m";
  const lisez = lire(`${dossier}/LISEZMOI.md`);
  assert.ok(/[Ee]xemple issu des tests, données fictives/.test(lisez));
  for (const f of ["1-semaine-avec-nouveaute", "2-semaine-sans-nouveaute-actualites"]) for (const x of [".html", ".txt", "-telephone.png", "-ordinateur.png"]) assert.ok(existsSync(join(racine, dossier, `${f}${x}`)), `${f}${x}`);
  for (const f of ["1-semaine-avec-nouveaute", "2-semaine-sans-nouveaute-actualites"]) assert.ok(/Exemple issu des tests, données fictives/.test(lire(`${dossier}/${f}.html`)), `${f} : mention en haut de l'aperçu`);
  const rien = R.etatRecapBureau({ data: [{ ...LIGNES_JOURNAL.rien_a_dire, motif: "ni nouveauté sur le dossier ni actualité validée publiée cette semaine : aucun e-mail" }], error: null }, "actif");
  assert.deepEqual(rien.lignes.slice(1), ["Motif : ni nouveauté sur le dossier ni actualité validée publiée cette semaine : aucun e-mail."], "la fiche client dit pourquoi aucun e-mail n'est parti");
  const skill = lire(".claude/skills/portail-client/SKILL.md");
  assert.ok(skill.includes("18/12/2026 — règle de Matthieu") && skill.includes("une semaine sans nouveauté\n  n'envoie pas d'e-mail vide »"), "skill : règle remplacée, datée");
  assert.match(MODULE, /RÈGLE DE MATTHIEU DU 18\/12\/2026/);
  const j = lire("src/Renovation/journalMaj.js");
  assert.ok(j.includes("une semaine sans nouvelle du dossier, l'e-mail présente l'actualité immobilière"), "journal des mises à jour");
});

// ── 4. Banc réel (PGlite) ───────────────────────────────────────────────────────────────────────
// Exemple issu des tests, données fictives.
const M = ["supabase/migrations/20261001200000_portail_client_invest_lecture.sql", "supabase/migrations/20261001210000_portail_client_invest_documents.sql",
  "supabase/migrations/20261001220000_portail_client_invest_ecran.sql", "supabase/migrations/20261002180000_portail_client_invest_reponses.sql",
  "supabase/migrations/20261002200000_portail_client_invest_depots.sql", "supabase/migrations/20261209160000_portail_client_invest_apercu.sql",
  "supabase/migrations/20261209210000_portail_client_invest_conseiller.sql", "supabase/migrations/20261209220000_portail_client_invest_client_doit_agir.sql",
  "supabase/migrations/20261210090000_portail_client_invest_recherche.sql", "supabase/migrations/20261210120000_portail_client_invest_biens.sql",
  "supabase/migrations/20261130150000_invest_opportunites.sql", "supabase/migrations/20261210150000_portail_client_invest_propositions.sql",
  "supabase/migrations/20261210170000_portail_client_invest_photos_memorandum.sql", "supabase/migrations/20261210190000_portail_client_invest_reponse_proposition.sql"];
const RESPONSABLE = "supabase/migrations/20261210200000_invest_responsable_equipe.sql";
const MESSAGES = "supabase/migrations/20261210220000_portail_client_invest_messages.sql";
const CB = "11111111-1111-1111-1111-1111111111b9", UB = "00000000-0000-0000-0000-0000000000b9";
const CZ = "11111111-1111-1111-1111-1111111111c9";
const UCONS = "00000000-0000-0000-0000-0000000000d1";
const DA = "22222222-2222-2222-2222-2222222222f1", DB = "22222222-2222-2222-2222-2222222222f3";
const DEPENDANCES = `
create or replace function public.invest_role_courant() returns text language sql stable security definer set search_path to 'public' as $$
  select u.role from public.utilisateurs u where lower(u.email) = lower(auth.email()) and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%' limit 1; $$;
create or replace function public.invest_est_membre() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.utilisateurs u where lower(u.email) = lower(auth.email()) and coalesce(u.actif, false) = true and u.branches::text ilike '%invest%'); $$;
grant execute on function public.invest_role_courant() to authenticated; grant execute on function public.invest_est_membre() to authenticated;
create table public.invest_action_notifications (id uuid primary key default gen_random_uuid(), action_id text, recipient text, title text, message text,
  linked_entity_type text, linked_entity_id text, source_module text default 'dashboard_v7', priority text default 'normal', status text default 'unread',
  created_by text, created_at timestamptz not null default now(), read_at timestamptz, resolved_at timestamptz, destinataire_id text, categorie text, cle_etat text);
alter table public.invest_action_notifications enable row level security;
grant all on public.invest_action_notifications to authenticated, service_role;
-- Planificateur et réglages (description réduite de la production).
create schema cron;
create table cron.job (jobid serial primary key, jobname text unique, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid::bigint $$;
create function cron.unschedule(n text) returns boolean language sql as $$ delete from cron.job where jobname = n returning true $$;
create table public.planning_config (key text primary key, value jsonb, updated_at timestamptz default now());
`;
let db;
async function base() {
  const d = await nouvelleBase(["supabase/migrations/20261001190000_portail_client_invest_liaison.sql"]);
  await d.exec(`
    alter table public.invest_clients add column if not exists telephone text;
    alter table public.invest_dossiers add column if not exists libelle text, add column if not exists date_ouverture date,
      add column if not exists lettre_mission_statut text, add column if not exists lettre_mission_signee_le date,
      add column if not exists portail_visible boolean not null default false,
      add column if not exists conseiller_id uuid references public.utilisateurs(id), add column if not exists created_at timestamptz default now();
    create table public.invest_dossier_etapes (id uuid primary key default gen_random_uuid(), dossier_id uuid, operation_id uuid, etape text, statut text, date_debut date, date_fin date, commentaire text,
      balle text, balle_utilisateur_id uuid, balle_tiers_libelle text);
    create table public.invest_dossier_evenements (id uuid primary key default gen_random_uuid(), dossier_id uuid, client_id uuid, type text, resume text, survenu_le timestamptz default now(), visible_client boolean not null default false);
    create table public.invest_mission_actions (id uuid primary key default gen_random_uuid(), client_id uuid not null, dossier_id uuid, step_key text not null, step_label text not null,
      step_index int not null default 0, sort_order int not null default 0, action_title text not null, responsable text, status text not null default 'a_faire', due_date date,
      completed_at timestamptz, commentaire text, created_by text, responsable_email text, responsable_id uuid, etape text,
      due_reminder_enabled boolean not null default true, linked_entity_type text, linked_entity_id text, source_module text, source_context jsonb default '{}'::jsonb,
      constraint invest_mission_actions_unique unique (client_id, step_key, action_title));
    create table public.invest_structuration_patrimoniale (id uuid primary key default gen_random_uuid(), client_id uuid, donnees jsonb, created_at timestamptz default now());
    do $$ declare t text; begin
      foreach t in array array['invest_dossiers','invest_dossier_etapes','invest_dossier_evenements','invest_mission_actions'] loop
        execute format('alter table public.%I enable row level security', t);
        execute format('grant all on public.%I to authenticated, service_role', t);
        execute format('create policy ouvert on public.%I for all to authenticated using (true) with check (true)', t);
        execute format('create policy profero_collaborateurs_seulement on public.%I as restrictive for all to authenticated using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()))', t);
      end loop; end $$;
    insert into auth.users (id, email) values ('${UB}','b@exemple.fr'), ('${UCONS}','cons.a@test.fr');
    insert into public.invest_clients (id, prenom, nom) values ('${CB}','Bob','Client B'), ('${CZ}','Zoé','Client Z');
    insert into public.invest_portail_comptes (client_id, auth_user_id) values ('${ID.cA}','${ID.client}'), ('${CB}','${UB}');`);
  for (const f of M) await d.exec(lire(f));
  await d.exec(DEPENDANCES);
  await d.exec(lire(RESPONSABLE));
  await d.exec(lire(MESSAGES));
  await d.exec(`
    update public.utilisateurs set branches = '["renovation","invest"]'::jsonb where email in ('admin@test.fr','commercial@test.fr');
    insert into public.utilisateurs (id, email, nom, role, actif, branches) values ('${UCONS}','cons.a@test.fr','Camille Conseil','commercial',true,'["invest"]');
    insert into public.invest_dossiers (id, client_id, reference, libelle, statut, portail_visible, conseiller_id, date_ouverture) values
      ('${DA}','${ID.cA}','INV-A','Dossier fictif A','actif',true,'${UCONS}','2026-10-01'),
      ('${DB}','${CB}','INV-B','Dossier fictif B','actif',true,'${UCONS}','2026-10-01');
    update public.invest_dossiers set statut = 'clos', date_ouverture = '2026-01-01' where id = '${ID.d2}';
    insert into public.invest_dossier_etapes (dossier_id, etape, statut, date_debut, date_fin, balle) values
      ('${DA}','strategie','terminee','2026-11-20','2026-12-15',null), ('${DA}','recherche','en_cours','2026-12-15',null,'client'), ('${DB}','collecte','terminee','2026-10-01','2026-10-20',null);
    insert into public.invest_dossier_evenements (dossier_id, client_id, type, resume, survenu_le, visible_client) values
      ('${DA}','${ID.cA}','note','Information fictive visible','2026-12-16T10:00:00Z',true), ('${DA}','${ID.cA}','note','Note interne fictive','2026-12-16T11:00:00Z',false);
    insert into public.invest_mission_actions (client_id, dossier_id, step_key, step_label, action_title, status, due_date, visible_client) values
      ('${ID.cA}','${DA}','recherche','Recherche','Action fictive visible','a_faire','2026-12-23',true), ('${ID.cA}','${DA}','recherche','Recherche','Action fictive interne','a_faire','2026-12-23',false);`);
  return d;
}
const refuse = (r, code) => { assert.ok(r.erreur, "accepté au lieu d'être refusé"); assert.equal(r.erreur.code, code, r.erreur.message); };
const ok = (r) => { assert.equal(r.erreur, null, r.erreur?.message); return r.rows; };
const SR = { role: "service_role" };
const lireClient = async (id) => ok(await sous(db, "service_role", SR, `select public.portail_recap_donnees($1) as d`, [id]))[0].d;

test("19. banc : migration appliquée par-dessus le portail et le fil de messages ; fonction INVOKER à search_path vide ; réglage coupé ; créneau", async () => {
  db = await base();
  const etapes = async () => (await db.query(`select md5(coalesce(string_agg(to_jsonb(e)::text, '|' order by id), '')) as e from public.invest_dossier_etapes e`)).rows[0].e;
  const avant = await etapes();
  await db.exec(SQL);
  assert.equal(await etapes(), avant, "invest_dossier_etapes intacte");
  const p = (await db.query(`select prosecdef, proconfig from pg_proc where proname = 'portail_recap_donnees'`)).rows;
  assert.deepEqual(p.map((x) => [x.prosecdef, x.proconfig]), [[false, ["search_path=\"\""]]]);
  assert.deepEqual((await db.query(`select value from public.planning_config where key = 'portail_recap_hebdo'`)).rows[0].value, { envoi_reel: false });
  assert.deepEqual((await db.query(`select jobname, schedule from cron.job`)).rows, [{ jobname: "portail_recap_hebdo", schedule: "5 14,15 * * 5" }]);
  await db.exec(SQL.slice(SQL.indexOf("-- 3. Interrupteur")));
  assert.equal((await db.query(`select count(*)::int as n from cron.job`)).rows[0].n, 1, "créneau rejouable sans doublon");
});
test("20. banc : lecture réservée au service_role (authenticated, client, anon refusés)", async () => {
  for (const [role, jt] of [["authenticated", J.admin], ["authenticated", J.client], ["anon", null]]) {
    refuse(await sous(db, role, jt, `select public.portail_recap_donnees($1)`, [ID.cA]), "42501");
  }
});
test("21. banc : ce que voit le client, et lui seul ; colonnes réduites ; client sans accès", async () => {
  const a = await lireClient(ID.cA);
  assert.equal(a.compte_portail, true);
  assert.equal(a.auth_user_id, ID.client);
  assert.deepEqual(Object.keys(a).sort(), ["auth_user_id", "compte_portail", "client", ...R.SECTIONS_RECAP].sort());
  assert.deepEqual(a.client, { prenom: "Alice", nom: "Client A" });
  assert.deepEqual(a.etapes.map((e) => e.etape).sort(), ["recherche", "strategie"], "étapes du dossier A seulement");
  assert.equal(a.etapes.find((e) => e.etape === "recherche").client_doit_agir, true);
  assert.equal(a.evenements.length, 1, "seulement l'événement visible du client");
  assert.equal(a.taches.length, 1, "seulement l'action visible du client");
  for (const [s, cols] of Object.entries(R.COLONNES_RECAP)) {
    const l = s === "client" ? [a.client] : a[s];
    for (const x of l) assert.deepEqual(Object.keys(x).sort(), [...cols].sort(), `${s} : colonnes`);
  }
  assert.ok(!JSON.stringify(a).includes("interne"), "rien d'interne");
  assert.deepEqual(a.conseiller.map((c) => c.nom_complet), ["Camille Conseil"]);
  const b = await lireClient(CB);
  assert.deepEqual(b.etapes.map((e) => e.etape), ["collecte"]);
  assert.equal(b.evenements.length + b.taches.length, 0, "étanchéité : rien du client A");
  assert.deepEqual(await lireClient(CZ), { compte_portail: false });
  refuse(await sous(db, "service_role", SR, `select public.portail_recap_donnees(null)`), "22023");
  const c = R.contenuRecap({ donnees: a, maintenant: MAINTENANT });
  assert.equal(c.decision, "envoyer", "les données réelles du banc passent dans le module");
  assert.ok(c.nouveautes.includes("Étape terminée : « Stratégie d'investissement »"));
  // La fonction ne laisse pas l'identité du client derrière elle.
  const apres = ok(await sous(db, "service_role", SR, `select public.portail_recap_donnees($1) is not null as lu, coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'sub' as sub`, [ID.cA]))[0];
  assert.equal(apres.sub, null);
});
test("22. banc : journal — lecture collaborateurs Invest, aucune écriture pour authenticated, unicité par semaine, statuts et motifs contrôlés", async () => {
  const ligne = (s, extra = "") => `insert into public.invest_portail_recaps (client_id, semaine, statut, motif, periode_debut, periode_fin${extra ? ", envoye_le" : ""}) values ('${ID.cA}', '2026-W51', '${s}', 'motif fictif', '2026-12-11T15:05:00Z', '2026-12-18T15:05:00Z'${extra})`;
  ok(await sous(db, "service_role", SR, ligne("bloque")));
  refuse(await sous(db, "service_role", SR, ligne("envoye", ", now()")), "23505");
  refuse(await sous(db, "authenticated", J.admin, ligne("envoye", ", now()").replace("2026-W51", "2026-W52")), "42501");
  refuse(await sous(db, "authenticated", J.admin, `update public.invest_portail_recaps set statut = 'rien_a_dire'`), "42501");
  refuse(await sous(db, "authenticated", J.admin, `delete from public.invest_portail_recaps`), "42501");
  refuse(await sous(db, "service_role", SR, ligne("parti").replace("2026-W51", "2026-W53")), "23514");
  refuse(await sous(db, "service_role", SR, `insert into public.invest_portail_recaps (client_id, semaine, statut, periode_debut, periode_fin) values ('${ID.cA}', '2026-W40', 'erreur', '2026-01-01', '2026-01-08')`), "23514");
  refuse(await sous(db, "service_role", SR, `insert into public.invest_portail_recaps (client_id, semaine, statut, periode_debut, periode_fin) values ('${ID.cA}', '2026-W41', 'envoye', '2026-01-01', '2026-01-08')`), "23514");
  refuse(await sous(db, "service_role", SR, ligne("bloque").replace("2026-W51", "51")), "23514");
  assert.equal(ok(await sous(db, "authenticated", J.admin, `select statut from public.invest_portail_recaps`)).length, 1, "collaborateur Invest : lecture");
  assert.equal(ok(await sous(db, "authenticated", J.client, `select statut from public.invest_portail_recaps`)).length, 0, "client : rien");
  assert.equal(ok(await sous(db, "authenticated", J.ouvrier, `select statut from public.invest_portail_recaps`)).length, 0, "hors Invest : rien");
  refuse(await sous(db, "anon", null, `select statut from public.invest_portail_recaps`), "42501");
  const pol = (await db.query(`select policyname, permissive from pg_policies where tablename = 'invest_portail_recaps' order by policyname`)).rows;
  assert.deepEqual(pol.map((x) => [x.policyname, x.permissive]), [["invest_portail_recaps_lecture", "PERMISSIVE"], ["profero_collaborateurs_seulement", "RESTRICTIVE"]]);
});
test("23. banc : retour arrière — sauvegarde avec le journal, puis plus rien", async () => {
  await db.exec(lire(ROLLBACK_F));
  assert.equal((await db.query(`select count(*)::int as n from public.invest_portail_recaps_sauvegarde_20261211`)).rows[0].n, 1);
  assert.equal((await db.query(`select count(*)::int as n from pg_class where relname = 'invest_portail_recaps'`)).rows[0].n, 0);
  assert.equal((await db.query(`select count(*)::int as n from pg_proc where proname = 'portail_recap_donnees'`)).rows[0].n, 0);
  assert.equal((await db.query(`select count(*)::int as n from cron.job`)).rows[0].n, 0);
  assert.equal((await db.query(`select count(*)::int as n from public.planning_config where key = 'portail_recap_hebdo'`)).rows[0].n, 0);
});

await lancer();
