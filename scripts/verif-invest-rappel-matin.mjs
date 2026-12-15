#!/usr/bin/env node
// scripts/verif-invest-rappel-matin.mjs — Rappel du matin des commerciaux Invest
// (projet docs/projets/crm-rigueur-commerciaux.md, tâche 5).
//
// Contrôles :
//   - module pur _partage/investRappelMatin.mjs : jours ouvrés, destinataires
//     (commerciaux actifs seulement), comptes = « Ma journée » (journeeConseiller)
//     et retards = file « À mettre à jour » (fileMiseAJourCommercial), 0 et 0 =
//     aucun envoi, lecture impossible = aucun envoi (jamais « 0 retard »), textes ;
//   - un seul module de règles : _partage/prospectionSuivi.mjs, dont
//     src/Invest/prospectionSuivi.mjs n'est que la façade ;
//   - fonction Edge : porte serveur avant tout, essai (dry_run) sans envoi ni
//     écriture, erreur de lecture = 500 sans envoi, réservation au journal avant
//     l'envoi ;
//   - migration : purement additive, policy RESTRICTIVE, aucun droit nouveau,
//     créneau 7 h 30 Paris du lundi au vendredi (simulé jour par jour sur 3 ans) ;
//   - dispatcher, workflow, journal des mises à jour.
// Exemples issus des tests, données fictives ; aucune base, aucun réseau, aucun envoi.
//   node scripts/verif-invest-rappel-matin.mjs

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import * as R from "../supabase/functions/_partage/investRappelMatin.mjs";
import * as S from "../supabase/functions/_partage/prospectionSuivi.mjs";
import * as F from "../src/Invest/prospectionSuivi.mjs";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const sansCommentaires = (t) => t.replace(/^\s*\/\/.*$/gm, "");
const require = createRequire(import.meta.url);

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };

// Exemple issu des tests, données fictives.
const LUNDI = "2026-12-14";
const UTILISATEURS = [
  { id: "00000000-0000-4000-8000-000000000001", nom: "Tom Fourmond", email: "tom@exemple.invalid", role: "commercial", actif: true },
  { id: "00000000-0000-4000-8000-000000000002", nom: "Benjamin Suaudeau", email: "ben@exemple.invalid", role: "Commercial ", actif: true },
  { id: "00000000-0000-4000-8000-000000000003", nom: "Ancien Commercial", email: "x@exemple.invalid", role: "commercial", actif: false },
  { id: "00000000-0000-4000-8000-000000000004", nom: "Matthieu Fumoleau", email: "m@exemple.invalid", role: "admin", actif: true },
  { id: "00000000-0000-4000-8000-000000000005", nom: "Sans Statut", email: "s@exemple.invalid", role: "commercial", actif: "true" },
];
const P = (id, o) => ({ id, statut: "contact", prochaine_action: "Appeler", ...o });
const PROSPECTS = [
  P("p01", { responsable: "Tom Fourmond", date_prochaine_action: LUNDI }),                 // aujourd'hui
  P("p02", { responsable: "TOM FOURMOND", date_prochaine_action: "2026-12-20", date_rdv: LUNDI }), // RDV du jour
  P("p03", { responsable: "Tom", date_prochaine_action: "2026-12-10" }),                   // retard
  P("p04", { responsable: "tom fourmond", date_prochaine_action: null }),                  // sans suite = retard
  P("p05", { responsable: "Tom Fourmond", prochaine_action: "", date_prochaine_action: "2026-12-16" }), // sans action = retard
  P("p06", { responsable: "Tom Fourmond", date_prochaine_action: "2026-12-16" }),          // à venir : non compté
  P("p07", { responsable: "Tom Fourmond", statut: "perdu", date_prochaine_action: "2026-12-01" }), // terminé
  P("p08", { responsable: "Benjamin Suaudeau", date_prochaine_action: "2026-12-30" }),     // à venir
  P("p09", { responsable: "Matthieu Fumoleau", date_prochaine_action: "2026-12-01" }),     // autre conseiller
  P("p10", { responsable: null, date_prochaine_action: "2026-12-01" }),                    // sans responsable
];

// ── Module pur ─────────────────────────────────────────────────────────────────────────────────
ok("jours ouvrés : lundi à vendredi seulement ; date illisible = pas de rappel", () => {
  assert.equal(R.estJourOuvre("2026-12-14"), true);
  assert.equal(R.estJourOuvre("2026-12-18"), true);
  assert.equal(R.estJourOuvre("2026-12-19"), false);
  assert.equal(R.estJourOuvre("2026-12-20"), false);
  assert.equal(R.estJourOuvre("n'importe quoi"), false);
  assert.equal(R.estJourOuvre(undefined), false);
});

ok("destinataires : rôle « commercial » ET compte actif (true), jamais un autre rôle ni un inactif", () => {
  const d = R.commerciauxDestinataires(UTILISATEURS).map((u) => u.nom);
  assert.deepEqual(d, ["Benjamin Suaudeau", "Tom Fourmond"]);
  assert.equal(R.ROLE_RAPPEL, S.ROLE_MISE_A_JOUR);
});

ok("comptes = « Ma journée » : actions du jour = bloc Aujourd'hui (action ou RDV), retards = bloc En retard", () => {
  const c = R.comptesDuJour({ prospects: PROSPECTS, jour: LUNDI, nom: "Tom Fourmond", chargement: "ok" });
  assert.deepEqual(c, { ok: true, actions: 2, retards: 3 });
  const j = S.journeeConseiller({ prospects: PROSPECTS, jour: LUNDI, nom: "Tom Fourmond", chargement: "ok" });
  assert.equal(c.actions, j.blocs.find((b) => b.id === "aujourdhui").lignes.length);
  assert.equal(c.retards, j.blocs.find((b) => b.id === "retard").lignes.length);
  assert.equal(c.retards, S.fileMiseAJourCommercial(PROSPECTS, LUNDI, "Tom Fourmond").length, "même chiffre que l'écran « À mettre à jour »");
  assert.deepEqual(R.comptesDuJour({ prospects: PROSPECTS, jour: LUNDI, nom: "Benjamin Suaudeau", chargement: "ok" }), { ok: true, actions: 0, retards: 0 });
});

ok("impossibilité visible : liste illisible ou nom absent → jamais « 0 retard »", () => {
  const e = R.comptesDuJour({ prospects: [], jour: LUNDI, nom: "Tom Fourmond", chargement: "erreur" });
  assert.equal(e.ok, false); assert.equal(e.actions, undefined); assert.equal(e.retards, undefined);
  assert.equal(R.comptesDuJour({ prospects: PROSPECTS, jour: LUNDI, nom: "  ", chargement: "ok" }).ok, false);
  assert.equal(R.comptesDuJour({ prospects: PROSPECTS, jour: "illisible", nom: "Tom", chargement: "ok" }).ok, false);
  const plan = R.planRappel({ jour: LUNDI, utilisateurs: UTILISATEURS, prospects: [], chargement: "erreur" });
  assert.ok(plan.lignes.length === 2 && plan.lignes.every((l) => l.statut === "impossible" && l.message === null && l.retards === null));
});

ok("plan du jour : 0 action et 0 retard = aucun envoi ; déjà au journal = rien ; week-end = rien", () => {
  const plan = R.planRappel({ jour: LUNDI, utilisateurs: UTILISATEURS, prospects: PROSPECTS, chargement: "ok", lienSite: "https://exemple.invalid" });
  assert.equal(plan.jourOuvre, true);
  const parNom = Object.fromEntries(plan.lignes.map((l) => [l.nom, l]));
  assert.equal(parNom["Benjamin Suaudeau"].statut, "rien_a_signaler");
  assert.equal(parNom["Benjamin Suaudeau"].message, null);
  assert.equal(parNom["Tom Fourmond"].statut, "a_envoyer");
  assert.equal(parNom["Tom Fourmond"].email, "tom@exemple.invalid");
  const deja = R.planRappel({ jour: LUNDI, utilisateurs: UTILISATEURS, prospects: PROSPECTS, chargement: "ok", dejaTraites: [UTILISATEURS[0].id] });
  assert.equal(deja.lignes.find((l) => l.nom === "Tom Fourmond").statut, "deja_traite");
  assert.deepEqual(R.planRappel({ jour: "2026-12-19", utilisateurs: UTILISATEURS, prospects: PROSPECTS, chargement: "ok" }), { jourOuvre: false, lignes: [] });
});

ok("textes : français, courts, accords ; lien vers l'application (arrivée sur « Ma journée »)", () => {
  const m = R.messageRappel({ nom: "Tom Fourmond", actions: 5, retards: 12, lienSite: "https://exemple.invalid" });
  assert.equal(m.corps.split("\n")[0], "Bonjour Tom — aujourd'hui : 5 actions prévues, 12 prospects en retard. Ouvre Ma journée pour les traiter.");
  assert.match(m.corps, /Ma journée \(Prospection\) : https:\/\/exemple\.invalid/);
  assert.equal(m.texte, "Aujourd'hui : 5 actions prévues, 12 prospects en retard. Ouvre Ma journée pour les traiter.");
  assert.equal(m.titre, "Ma journée : 5 actions, 12 en retard");
  assert.equal(m.lien, "/");
  assert.ok(m.titre.length <= 120 && m.texte.length <= 200);
  const un = R.messageRappel({ nom: "BENJAMIN SUAUDEAU", actions: 1, retards: 0 });
  assert.match(un.corps, /^Bonjour Benjamin — aujourd'hui : 1 action prévue, aucun prospect en retard\./);
  assert.match(R.messageRappel({ nom: "", actions: 0, retards: 1 }).corps, /^Bonjour — aujourd'hui : aucune action prévue, 1 prospect en retard\./);
});

ok("statut final : envoyé si au moins un canal a abouti, sinon erreur avec motif", () => {
  assert.deepEqual(R.statutFinal({ push: "aucun_appareil", email: "envoye" }), { statut: "envoye", motif: null });
  assert.deepEqual(R.statutFinal({ push: "envoye", email: "echec" }), { statut: "envoye", motif: null });
  const e = R.statutFinal({ push: "aucun_appareil", email: "non_configure" });
  assert.equal(e.statut, "erreur"); assert.match(e.motif, /aucun_appareil/);
});

// ── Un seul module de règles ───────────────────────────────────────────────────────────────────
ok("même service : règles dans _partage/prospectionSuivi.mjs, src n'en est que la façade", () => {
  assert.equal(lire("src/Invest/prospectionSuivi.mjs").replace(/^\s*\/\/.*\n/gm, "").trim(),
    'export * from "../../supabase/functions/_partage/prospectionSuivi.mjs";');
  assert.equal(F.journeeConseiller, S.journeeConseiller);
  assert.equal(F.fileMiseAJourCommercial, S.fileMiseAJourCommercial);
  const mod = sansCommentaires(lire("supabase/functions/_partage/investRappelMatin.mjs"));
  assert.deepEqual([...mod.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]), ["./prospectionSuivi.mjs"]);
  for (const f of ["supabase/functions/_partage/investRappelMatin.mjs", "supabase/functions/_partage/prospectionSuivi.mjs"]) {
    const src = sansCommentaires(lire(f));
    assert.ok(!/supabase|new Date\(\)|Date\.now|Deno|fetch\(/.test(src), `${f} : module pur`);
  }
});

// ── Fonction Edge ──────────────────────────────────────────────────────────────────────────────
const EDGE = sansCommentaires(lire("supabase/functions/invest-rappel-matin/index.ts"));
ok("fonction Edge : imports partagés, porte serveur AVANT toute lecture, JWT exigé", () => {
  assert.match(EDGE, /from "\.\.\/_partage\/investRappelMatin\.mjs"/);
  assert.match(EDGE, /from "\.\.\/_partage\/pushServeur\.ts"/);
  assert.ok(!/src\//.test(EDGE), "rien de src/");
  const serve = EDGE.slice(EDGE.indexOf("Deno.serve("));
  assert.ok(serve.indexOf("estAppelServeur(req)") > 0 && serve.indexOf("estAppelServeur(req)") < serve.indexOf("createClient("));
  assert.match(lire("supabase/config.toml"), /\[functions\.invest-rappel-matin\]\nverify_jwt = true/);
});

ok("fonction Edge : lectures d'abord ; une erreur → 500, aucun envoi ; prospects non supprimés", () => {
  const passer = EDGE.slice(EDGE.indexOf("async function passer("), EDGE.indexOf("Deno.serve("));
  const iPlan = passer.indexOf("planRappel(");
  for (const l of ["lireUtilisateurs(admin)", "lireProspects(admin)", "lireJournal(admin, jour)"]) assert.ok(passer.indexOf(l) > 0 && passer.indexOf(l) < iPlan, l);
  assert.match(passer, /chargement: "ok"/);
  assert.match(EDGE, /if \(error\) throw new Error\(`lecture des prospects impossible/);
  assert.match(EDGE, /if \(error\) throw new Error\(`journal du rappel illisible/);
  assert.match(EDGE, /\.eq\("is_deleted", false\)/);
  assert.match(EDGE, /console\.error\("invest-rappel-matin : aucun envoi —", court\(e\)\)\s*return json\(\{ error: `Rappel non envoyé : \$\{court\(e\)\}` \}, 500\)/);
});

ok("fonction Edge : essai (dry_run) sans envoi ni écriture ; « date » seulement en essai", () => {
  const passer = EDGE.slice(EDGE.indexOf("async function passer("), EDGE.indexOf("Deno.serve("));
  const blocEssai = passer.slice(passer.indexOf("if (essai) {"), passer.indexOf("if (cles.ok) webpush.setVapidDetails"));
  assert.ok(blocEssai.length > 0 && /return \{ ok: true, jour, jour_ouvre: true, essai: true/.test(blocEssai));
  assert.ok(!/sendNotification|envoyerPush|envoyerEmail|jetonGmail|\.upsert\(|\.insert\(|\.update\(|\.delete\(/.test(blocEssai));
  assert.match(passer, /const dejaTraites = essai \? \[\] : await lireJournal/);
  assert.match(EDGE, /const essai = corps\?\.dry_run === true/);
  assert.match(EDGE, /if \(corps\?\.date !== undefined && !essai\) return json/);
  for (const m of EDGE.matchAll(/(?:lignes|resultat)\.push\(\{([\s\S]*?)\}\)/g)) assert.ok(!/(?<!!!)l\.email\b/.test(m[1]), "aucune adresse dans la réponse");
});

ok("fonction Edge : réservation au journal avant tout envoi (jamais deux rappels le même jour)", () => {
  const passer = EDGE.slice(EDGE.indexOf("if (cles.ok) webpush.setVapidDetails"));
  const iRes = passer.indexOf('from("invest_rappels_matin").upsert(');
  assert.ok(iRes > 0 && iRes < passer.indexOf("envoyerPush(") && iRes < passer.indexOf("envoyerEmail("));
  assert.match(passer, /onConflict: "utilisateur_id,jour", ignoreDuplicates: true/);
  assert.match(passer, /if \(!reserve\?\.length\) \{ resultat\.push\(\{ nom: l\.nom, statut: "deja_traite" \}\); continue \}/);
  assert.match(passer, /if \(eRes\) \{[^\n]*aucun envoi/);
  assert.match(passer, /if \(l\.statut !== "a_envoyer" \|\| !l\.message\)/);
  assert.ok(!/from\("notifications"\)/.test(EDGE), "pas d'écriture dans la boîte de réception Rénovation");
});

// ── Migration ──────────────────────────────────────────────────────────────────────────────────
const FICHIERS = readdirSync(path.join(racine, "supabase/migrations")).filter((f) => /_invest_rappel_matin\.sql$/.test(f));
const SQL = FICHIERS.length === 1 ? lire(`supabase/migrations/${FICHIERS[0]}`) : "";
const CODE = SQL.replace(/--.*$/gm, "");
const blancs = (t) => t.replace(/\s+/g, " ").trim();
ok("migration : un seul fichier, purement additive, aucune fonction SECURITY DEFINER, jamais invest_dossier_etapes", () => {
  assert.equal(FICHIERS.length, 1);
  const creations = [...CODE.matchAll(/\bcreate\s+(or\s+replace\s+)?(unique\s+)?(table|view|function|policy|trigger|index)\s+([\w.]+)/gi)].map((m) => `${m[3].toLowerCase()} ${m[4]}`);
  assert.deepEqual(creations, ["table public.invest_rappels_matin", "policy profero_collaborateurs_seulement"]);
  assert.ok(!/\b(drop|truncate|delete\s+from|rename)\b/i.test(CODE.replace(/\$cmd\$[\s\S]*?\$cmd\$/g, "")));
  assert.ok(!/security\s+definer/i.test(CODE));
  assert.ok(!/invest_dossier_etapes/.test(CODE));
  assert.ok(!/alter table public\.(?!invest_rappels_matin\b)/i.test(CODE));
  assert.ok(!/\b(insert into|update)\s+public\./i.test(CODE));
});

ok("migration : policy RESTRICTIVE profero_collaborateurs_seulement, aucun droit pour authenticated ni anon", () => {
  const b = blancs(CODE);
  assert.match(b, /alter table public\.invest_rappels_matin enable row level security;/);
  assert.match(b, /create policy profero_collaborateurs_seulement on public\.invest_rappels_matin as restrictive for all to authenticated using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.equal((b.match(/create policy/g) || []).length, 1, "aucune policy permissive");
  assert.match(b, /revoke all on public\.invest_rappels_matin from public, anon, authenticated;/);
  assert.ok(!/grant [^;]* to [^;]*\b(authenticated|anon)\b/i.test(b));
  assert.match(b, /constraint invest_rappels_matin_un_par_jour unique \(utilisateur_id, jour\)/);
});

ok("créneau pg_cron : 7 h 30 Paris, du lundi au vendredi, une seule fois par jour (simulé sur 2026-2028)", () => {
  const m = /select cron\.schedule\(\s*'invest_rappel_matin',\s*'([^']+)',\s*\$cmd\$([\s\S]*?)\$cmd\$\s*\);/.exec(SQL);
  assert.ok(m);
  assert.equal(m[1], "30 5,6 * * 1-5");
  const cmd = m[2];
  assert.match(cmd, /if extract\(hour from \(now\(\) at time zone 'Europe\/Paris'\)\) <> 7 then\s+return;/);
  assert.match(cmd, /vault\.decrypted_secrets where name = 'cron_secret'/);
  assert.match(cmd, /raise exception 'invest_rappel_matin : secret cron_secret absent du Vault, aucun appel envoyé'/);
  assert.match(cmd, /url := 'https:\/\/planning-chantiers\.vercel\.app\/api\/cron-dispatcher\?job=invest_rappel_matin'/);
  const paris = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2029, 0, 1); t += 86400000) {
    const jourUtc = new Date(t).getUTCDay();
    const appels = [];
    if (jourUtc >= 1 && jourUtc <= 5) {
      for (const h of [5, 6]) {
        const p = Object.fromEntries(paris.formatToParts(new Date(t + h * 3600000 + 30 * 60000)).map((x) => [x.type, x.value]));
        if (Number(p.hour) === 7) appels.push(`${p.weekday} ${p.hour}:${p.minute}`);
      }
    }
    if (jourUtc >= 1 && jourUtc <= 5) assert.equal(appels.length, 1, new Date(t).toISOString());
    else assert.equal(appels.length, 0);
    if (appels.length) assert.match(appels[0], /^(Mon|Tue|Wed|Thu|Fri) 07:30$/);
  }
});

// ── Dispatcher, workflow, journal ──────────────────────────────────────────────────────────────
ok("dispatcher : ?job=invest_rappel_matin (par job seulement) → fonction Edge, essai par &dry_run=1", () => {
  const d = lire("api/cron-dispatcher.js");
  assert.match(d, /invest_rappel_matin: \{\s*fenetre: null,\s*run: \(req\) => runInvestRappelMatin\(req\),/);
  const h = lire("api/_cron/cron-invest-rappel-matin.js");
  assert.match(h, /\/functions\/v1\/invest-rappel-matin/);
  assert.match(h, /const essai = q\.dry_run === "1" \|\| q\.dry_run === "true";/);
  assert.equal(typeof require("../api/_cron/cron-invest-rappel-matin.js").runInvestRappelMatin, "function");
});

ok("branché comme UNE étape de la série unique des vérifications", () => {
  const w = lire(".github/workflows/verifications.yml");
  assert.equal((w.match(/node scripts\/verif-invest-rappel-matin\.mjs/g) || []).length, 1);
});

ok("journal des mises à jour : entrée en tête, en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  const i = j.indexOf("Rappel du matin des commerciaux");
  assert.ok(i > 0 && i < j.indexOf("Prospection : « Ma journée » et saisie rapide d'un appel"));
  const e = j.slice(i, j.indexOf("\n  },", i));
  assert.ok(!/\.mjs|supabase|policy|pg_cron|dry_run|edge/i.test(e), "langage métier");
});

console.log(`\n${n} vérifications OK`);
