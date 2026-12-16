#!/usr/bin/env node
// Vérifie l'assistant IA de la page « Plan v2 » (projet division de bâtiments,
// tâche 17). Aucun appel réseau, aucune base : les réponses du modèle sont
// SIMULÉES (exemple issu des tests, données fictives) et la base est un client
// fictif en mémoire.
//
// Contrôles :
//   1. réponses de référence du vrai Profero Plan (tests/division/assistant/) :
//      réduction de l'historique, contrôle du budget avant appel, limites par
//      étude, propositions de réglages des règles et de génération (aperçu,
//      contenu, base), arguments acceptés / refusés ;
//   2. protocole avec /api/ai : forme des réponses du modèle, entrée, messages
//      alternés, résultats tronqués, compteur du jour ;
//   3. outils sur le relevé iMapper RÉEL du dépôt (plan G2, A-AREA = pièce) :
//      contraintes, proposition « nature d'un mur » contrôlée à blanc, refus
//      (géométrie, mur inconnu, verrou), rien n'est écrit ;
//   4. de bout en bout (client fictif + modèle simulé) : outils lus, action en
//      attente, plan inchangé avant confirmation, confirmation → nouvelle
//      version par executerActionPlan, double décision refusée, action périmée,
//      refus, réglages des règles, recherche de découpes, erreurs d'outils
//      renvoyées au modèle, panne du modèle (rien de conservé, appel
//      journalisé), plafond atteint (aucun appel émis), journal des appels ;
//   5. tâche serveur : enregistrée dans le registre de /api/ai, mêmes valeurs
//      que le protocole, rôles admin + conducteur, jetons ajoutés à la réponse
//      de /api/ai sans autre changement, aucune clé ;
//   6. écrans : aucun accès direct à la base, aucune écriture hors des
//      fonctions existantes, fichiers courts, entrée du journal des MAJ.
//
//   node scripts/verif-division-assistant.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
// Les appels simulés sont datés du jour réel : la consommation « du jour » (plafonds) se lit sur la date courante.
const JOUR_FIXTURE = new Date().toISOString().slice(0, 10);

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; console.log("ok -", msg); };
const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const P = await charger("src/Division/assistant/protocole.mjs");
const O = await charger("src/Division/assistant/outils.mjs");
const A = await charger("src/Division/assistant/affichage.mjs");
const REF = JSON.parse(lire("tests/division/assistant/references-assistant.json"));

// ── 1. Réponses de référence de Profero Plan ─────────────────────────────────
for (const c of REF.reduction) {
  const avant = JSON.stringify(c.transcription);
  ok(egal(P.reduireHistorique(c.transcription, c.tours_complets, c.max_car), c.attendu) && JSON.stringify(c.transcription) === avant,
    `réduction de l'historique « ${c.nom} » identique à Profero Plan (${c.attendu.length} messages), transcription intacte`);
}
const versEtude = (m) => m && m.replace("ce projet", "cette étude").replace("(projet)", "(étude)");
let nbPre = 0;
for (const c of REF.precontrole) {
  const r = P.precontrole({ appels: c.jour.calls, jetons: c.jour.tokens, cout: c.jour.cost },
    { appelsParJour: c.limites.daily_calls, jetonsParJour: c.limites.daily_tokens, coutParJour: c.limites.daily_cost }, c.reserve_jetons, c.reserve_cout);
  assert.equal(r, versEtude(c.attendu), JSON.stringify(c));
  nbPre++;
}
ok(nbPre === 10, `contrôle du budget avant appel : ${nbPre}/10 décisions et messages identiques (« projet » → « étude »)`);
for (const c of REF.limites) {
  const l = c.ligne && { appels_par_jour: c.ligne.daily_calls, jetons_par_jour: c.ligne.daily_tokens, cout_par_jour: c.ligne.daily_cost };
  const r = P.limitesEffectives(l, { appelsParJour: 300, jetonsParJour: 600000, coutParJour: null });
  assert.ok(egal([r.appelsParJour, r.jetonsParJour, r.coutParJour, r.propresEtude],
    [c.attendu.daily_calls, c.attendu.daily_tokens, c.attendu.daily_cost, c.attendu.project_specific]), JSON.stringify(c));
}
ok(REF.limites.length === 4, "limites par étude (valeur propre sinon défaut) : 4/4 identiques");
ok(P.LIMITES_DEFAUT.appelsParJour === REF.limites_defaut.daily_calls_per_project && P.LIMITES_DEFAUT.jetonsParJour === REF.limites_defaut.daily_tokens_per_project
  && P.REGLAGES.maxToursOutils === REF.limites_defaut.max_tool_rounds && P.REGLAGES.maxCaracteresQuestion === REF.limites_defaut.max_message_chars
  && P.REGLAGES.maxQuestionsConversation === REF.limites_defaut.max_turns_per_conversation && P.REGLAGES.toursComplets === REF.limites_defaut.history_full_turns
  && P.REGLAGES.maxCaracteresHistorique === REF.limites_defaut.history_max_chars && P.REGLAGES.maxCaracteresResultat === REF.limites_defaut.max_tool_result_chars,
  "plafonds par défaut repris de Profero Plan : 300 appels et 600 000 jetons par jour, 6 tours d'outils, 2 000 caractères, 60 questions, historique 3 tours / 60 000 car.");
ok(REF.limites_defaut.daily_cost_per_project === null && P.LIMITES_DEFAUT.coutParJour === 2 && P.COUT_MAX_APPEL_EUR === 0.25,
  "plafond de coût : aucun par défaut dans Profero Plan → 2,00 € par étude et par jour ici (réserve 0,25 € par appel)");

const enAction = (f) => { try { const a = f(); return { preview: a.apercu, payload: a.contenu, base: a.base, kind: a.type }; } catch (e) { return { erreur: e.message }; } };
let nbRegles = 0;
for (const c of REF.regles) {
  const args = { settings: c.settings, reset: c.reset, rationale: "motif" };
  const v = P.validerArguments("propose_rule_settings", args);
  const r = v.ok ? enAction(() => O.proposerReglesPro({ args, ligne: c.courant === null ? null : { version: c.version, reglages: c.courant } })) : { refus_arguments: true };
  if (r.base) delete r.base.ruleset_version;
  const att = JSON.parse(JSON.stringify(c.attendu));
  if (att.preview) att.preview.effect = att.preview.effect.replace("du projet", "de l'étude");
  assert.ok(egal(JSON.parse(JSON.stringify(r)), att), `${JSON.stringify(r)}\n≠ ${JSON.stringify(att)}`);
  nbRegles++;
}
ok(nbRegles === REF.regles.length, `propositions de réglages des règles : ${nbRegles}/${REF.regles.length} identiques (changements avant / après, contenu, version de base, refus)`);
const niveauxTest = [{ id: "n1", libelle: "R+1" }];
let nbGen = 0;
for (const c of REF.generation) {
  const v = P.validerArguments("propose_generation", c.arguments);
  const vid = c.arguments.variant_id || c.ui.variant_id;
  const variante = vid ? { id: vid, label: "Variante A", version: 3 } : null; // _variant simulé côté Python (mêmes valeurs)
  const r = !v.ok ? { refus_arguments: true } : enAction(() => O.proposerGeneration({ args: c.arguments, niveaux: niveauxTest, ui: c.ui, variante }));
  const att = c.attendu.erreur === "Niveau introuvable" ? { erreur: "Niveau introuvable dans cette étude." } : c.attendu; // message de la base simulée
  assert.ok(egal(r, att), `${JSON.stringify(r)}\n≠ ${JSON.stringify(att)}`);
  nbGen++;
}
ok(nbGen === REF.generation.length, `propositions de génération (regroupement A, redécoupage B, affectations d'usages) : ${nbGen}/${REF.generation.length} identiques (paramètres exacts, refus)`);
ok(REF.texte_usage.every((c) => O.texteUsage(c.x) === c.attendu), `usage d'un espace en clair : ${REF.texte_usage.length}/${REF.texte_usage.length} identiques (« ${REF.texte_usage[2].attendu} »)`);
let nbCmp = 0;
for (const c of REF.comparaison) {
  const items = c.ids.map((id) => {
    const f = c.fixtures[id];
    return { variante: { id, label: f.label, rank: f.rank }, resume: f.s,
      evaluation: { results: f.r.map(([rule_id, status, score]) => ({ rule_id, status, score })), summary: { architecture: f.arch } } };
  });
  const r = O.vueComparaison(items);
  assert.ok(egal(r, c.attendu), `${JSON.stringify(r)}\n≠ ${JSON.stringify(c.attendu)}`);
  nbCmp++;
}
ok(nbCmp === REF.comparaison.length, `comparaison de variantes : ${nbCmp}/${REF.comparaison.length} identiques (écarts de notes ≥ 5, statuts, usages, libellés identiques)`);
const ecartsArgs = REF.arguments.filter((a) => P.validerArguments(a.outil, a.arguments).ok !== a.accepte);
ok(ecartsArgs.length === 1 && ecartsArgs[0].arguments.settings["PRO-001"].params.min_shared_m === "1",
  `arguments acceptés / refusés : ${REF.arguments.length - 1}/${REF.arguments.length} identiques ; seul écart connu, plus strict : un nombre écrit en texte (« 1 ») est refusé`);
ok(Object.entries(REF.outils_origine).filter(([n]) => P.OUTILS_PAR_NOM[n]).every(([n, g]) => (g === "READ" ? "LECTURE" : "PROPOSITION") === P.OUTILS_PAR_NOM[n].genre)
  && Object.keys(REF.outils_origine).every((n) => P.OUTILS_PAR_NOM[n]) && P.OUTILS_PAR_NOM.propose_plan_operations,
  `outils : ${P.OUTILS.length} exposés, tous ceux de l'original (${Object.keys(REF.outils_origine).length}) avec le même genre ; ajout : propose_plan_operations`);
const regles = REF.systeme.texte.split(/\n(?=\d\. )/).slice(1).map((r) => r.replace(/\s+/g, " ").slice(0, 60)
  .replace("Le projet est fixé par l'application : tu ne peux ni ch", "L'étude est fixée par l'application : tu ne peux ni ch"));
const sys = P.SYSTEME.replace(/\s+/g, " ");
ok(regles.length === 7 && regles.every((r) => sys.includes(r)),
  `instruction système : les 7 règles impératives de Profero Plan reprises (« projet » → « étude ») ; version ${P.VERSION_SYSTEME}, dérivée de ${REF.systeme.version}`);

// ── 2. Protocole ─────────────────────────────────────────────────────────────
ok(P.validerSortie({ texte: "", appels: [{ outil: "get_rules", arguments: {} }] }) === true && P.validerSortie({ texte: "Réponse", appels: [] }) === true,
  "sortie du modèle : appels d'outils ou réponse finale acceptés");
ok(P.validerSortie({ texte: "", appels: [] }) !== true && P.validerSortie({ reponse: "x" }) !== true && P.validerSortie({ texte: "x", appels: [{ arguments: 3 }] }) !== true
  && P.validerSortie({ texte: "", appels: Array(9).fill({ outil: "get_rules" }) }) !== true, "sortie du modèle : vide, mal formée, plus de 8 appels → refusée (une relance par /api/ai)");
ok(egal(P.lireSortie('```json\n{"texte":"a","appels":[]}\n```'), { texte: "a", appels: [] }) && P.lireSortie("texte libre").appels === null,
  "lecture de la sortie : bloc markdown toléré ; texte libre refusé ensuite par le contrôle de forme");
ok(P.validerEntree({ etude_id: "e", messages: [{ role: "user", texte: "q" }] }) === true
  && P.validerEntree({ etude_id: "e", messages: [{ role: "user", texte: "q" }, { role: "user", texte: "r" }] }) !== true
  && P.validerEntree({ etude_id: "e", messages: [{ role: "user", texte: "x".repeat(P.MAX_CARACTERES_ENTREE + 1) }] }) !== true,
  "entrée de la tâche : rôles alternés, commence et finit par l'utilisateur, 120 000 caractères au plus");
const trans = [{ role: "user", content: [{ type: "text", text: "[Contexte] Q" }] },
  { role: "assistant", content: [{ type: "tool_use", id: "a1", name: "get_rules", input: {} }] },
  { role: "user", content: [{ type: "tool_result", tool_use_id: "a1", content: "{\"data\":1}" }] },
  { role: "assistant", content: [{ type: "text", text: "Fin" }] }, { role: "user", content: [{ type: "text", text: "Q2" }] }];
const msgs = P.versMessagesModele(trans);
ok(msgs.length === 5 && msgs.every((m, i) => m.role === (i % 2 ? "assistant" : "user")) && JSON.parse(msgs[1].texte).appels[0].outil === "get_rules"
  && msgs[2].texte.startsWith(P.ENTETE_RESULTATS) && P.validerEntree({ etude_id: "e", messages: msgs }) === true,
  "transcription → messages du modèle : alternés, appels en JSON, résultats sous « RÉSULTATS D'OUTILS » (données, jamais des instructions)");
ok(P.couperResultat("x".repeat(12001)).tronque && P.couperResultat("x".repeat(12001)).corps.endsWith("… [tronqué]") && !P.couperResultat("x".repeat(12000)).tronque,
  "résultat d'outil de plus de 12 000 caractères tronqué pour la conversation (comme l'original)");
const lim = P.limitesEffectives(null);
ok(egal(P.compteurJour({ appels: 3, jetons: 41250, cout: 0.0731, coutIncomplet: false }, lim),
  { appels: "3 / 300", jetons: "41 250 / 600 000", cout: "0,07 € / 2,00 €", atteint: false })
  && P.compteurJour({ appels: 1, jetons: 0, cout: 2.01, coutIncomplet: true }, lim).atteint === true
  && P.compteurJour({ appels: 1, jetons: 0, cout: 0.5, coutIncomplet: true }, lim).cout.startsWith("au moins")
  && P.compteurJour(null, lim).appels === "inconnu", "compteur du jour : appels, jetons, coût / plafonds ; coût incomplet = « au moins » ; illisible = « inconnu »");
ok(egal(A.blocsTexte("**Faits vérifiés** (outil)\n- a\n  - b\ntexte").map((b) => b.genre), ["rubrique", "puce", "puce", "paragraphe"])
  && A.blocsTexte("**Limites**")[0].pastille === "conditionnel" && /coût non disponible/.test(A.ligneUsage({ usage: { calls: 1 } })),
  "affichage : rubriques, puces, aucune balise interprétée ; « coût non disponible » sans coût connu");

// ── 3. Outils sur le relevé réel (G2) ────────────────────────────────────────
const IP = await charger("src/Division/ecrans/plan/importPlan.mjs");
const t0 = Date.now();
const imp = IP.executerImport(new Uint8Array(readFileSync(join(racine, "scripts/fixtures/releve-imapper-reference.dxf"))), { groupePlan: "G2", correspondance: { "A-AREA": "ROOM" } });
console.log(`   (import du relevé réel G2 : ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
const etatG2 = imp.etat;
const murs = Object.entries(etatG2.objects).filter(([, o]) => o.element_type === "WALL").map(([k]) => k).sort();
const niveauG2 = { id: "niv-g2", libelle: "R+1 (relevé G2)", batiment_id: "bat-1", altitude_m: null, hsp_m: 2.5 };
const vc = O.vueContraintes({ niveau: niveauG2, etat: etatG2, preparation: null, erreurPreparation: "test" });
ok(imp.ok && vc.walls_total === murs.length && murs.length > 0 && vc.walls_structure_unknown === murs.length && vc.constraints.length === 0 && vc.preparation.inconnu,
  `relevé réel G2 : ${vc.walls_total} murs, tous de nature inconnue, aucune contrainte ; préparation non établie affichée « inconnue »`);
const copieG2 = JSON.stringify(etatG2);
const versionG2 = { version: 1, etat: etatG2 };
const propMur = O.proposerOperationsPlan({ args: { operations: [{ op: "set_wall_structure", wall_stable_id: murs[0], status: "BEARING", comment: "Constat sur place" }],
  rationale: "Constat de l'utilisateur" }, niveaux: [niveauG2], ui: { level_id: niveauG2.id }, version: versionG2 });
ok(propMur.type === "plan_operations" && propMur.base.plan_version === 1 && propMur.apercu.changes.length === 1
  && propMur.apercu.changes[0].after_text === "nature du mur : porteur" && propMur.apercu.changes[0].before_text === "absente"
  && JSON.stringify(etatG2) === copieG2, `proposition « mur ${murs[0]} porteur » : aperçu ${JSON.stringify(propMur.apercu.changes[0])}, plan inchangé`);
const refusOp = (ops, attendu, msg) => {
  const r = enAction(() => O.proposerOperationsPlan({ args: { operations: ops }, niveaux: [niveauG2], ui: { level_id: niveauG2.id }, version: versionG2 }));
  ok(r.erreur && attendu.test(r.erreur) && JSON.stringify(etatG2) === copieG2, `${msg} : « ${r.erreur} »`);
};
refusOp([{ op: "set_wall_structure", wall_stable_id: "mur-inconnu", status: "BEARING" }], /refusée par le moteur.*NOT_FOUND/, "mur inexistant refusé par le moteur");
refusOp([{ op: "add_constraint", type: "WINDOW", geometry: { type: "Point", coordinates: [0, 0] } }], /géométrie/, "géométrie proposée par l'IA refusée");
refusOp([{ op: "add_constraint", type: "SOIL_STACK" }], /rattachée à un élément existant/, "contrainte sans élément de rattachement refusée");
refusOp([{ op: "set_locked", stable_id: murs[1], locked: true }, { op: "set_wall_structure", wall_stable_id: murs[1], status: "NON_BEARING" }], /LOCKED/,
  "mur verrouillé dans la même proposition : refus du moteur (opérations atomiques)");
ok(!P.validerArguments("propose_plan_operations", { operations: [{ op: "move_vertex" }] }).ok && !P.validerArguments("propose_plan_operations", { operations: [] }).ok,
  "opération non proposable (ex. déplacer un sommet) ou liste vide : arguments refusés");

// ── 4. De bout en bout (client fictif, modèle simulé) ────────────────────────
const copieJ = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
function clientFictif() {
  const tables = {};
  let n = 0;
  const uniques = { division_versions_plan: ["niveau_id", "version"], division_reglages_regles_pro: ["etude_id", "version"] };
  return {
    tables,
    from(table) {
      const e = { filtres: [], gte: [], op: null, ligne: null, unique: null, tri: null, limite: null };
      const q = {
        select() { return q; }, eq(c, v) { e.filtres.push([c, v]); return q; }, gte(c, v) { e.gte.push([c, v]); return q; },
        order(c, o) { e.tri = e.tri || [c, o?.ascending !== false]; return q; }, limit(k) { e.limite = k; return q; },
        maybeSingle() { e.unique = "peut"; return q; }, single() { e.unique = "doit"; return q; },
        insert(l) { e.op = "insert"; e.ligne = l; return q; }, update(l) { e.op = "update"; e.ligne = l; return q; },
        upsert(l) { e.op = "upsert"; e.ligne = l; return q; },
        then(res, rej) {
          try {
            const t = (tables[table] = tables[table] || []);
            const filtrer = () => t.filter((l) => e.filtres.every(([c, v]) => l[c] === v) && e.gte.every(([c, v]) => l[c] >= v));
            if (e.op === "insert" || e.op === "upsert") {
              const l = { id: `${table.replace("division_", "")}-${++n}`, created_at: `${JOUR_FIXTURE}T10:${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}Z`,
                statut: table === "division_assistant_actions" ? "PENDING" : undefined, messages: [], transcription: [], ...e.ligne };
              const u = uniques[table];
              if (u && t.some((x) => u.every((c) => x[c] === l[c]))) return res({ data: null, error: { code: "23505", message: "duplicate key" } });
              t.push(l);
              return res({ data: copieJ(l), error: null });
            }
            if (e.op === "update") {
              const ls = filtrer();
              for (const l of ls) Object.assign(l, e.ligne);
              return res({ data: copieJ(e.unique ? ls[0] ?? null : ls), error: null });
            }
            let ls = filtrer();
            if (e.tri) ls = ls.slice().sort((a, b) => (a[e.tri[0]] > b[e.tri[0]] ? 1 : a[e.tri[0]] < b[e.tri[0]] ? -1 : 0) * (e.tri[1] ? 1 : -1));
            if (e.limite) ls = ls.slice(0, e.limite);
            return res({ data: copieJ(e.unique ? ls[0] ?? null : ls), error: null });
          } catch (x) { return rej(x); }
        },
      };
      return q;
    },
    rpc(nom, args) {
      const V = (tables.division_variantes = tables.division_variantes || []), R = (tables.division_revisions = tables.division_revisions || []);
      const champsR = (rv) => ({ operation: copieJ(rv.operation ?? null), etat: copieJ(rv.etat ?? null), evaluation: copieJ(rv.evaluation ?? null),
        problemes: copieJ(rv.problemes ?? []), base: copieJ(rv.base ?? null) });
      if (nom === "division_creer_variante") { // même contrat que la fonction SQL (variante + révision 1, tout ou rien)
        const l = { ...copieJ(args.p_variante), id: `variante-${++n}`, version: 1, revision_courante: 1, pile_retablir: [], revision_enregistree: null, created_at: "2026-12-09T11:00:00Z" };
        V.push(l);
        R.push({ id: `revision-${++n}`, etude_id: l.etude_id, variante_id: l.id, revision: 1, revision_parent: null, ...champsR(args.p_revision) });
        return Promise.resolve({ data: l.id, error: null });
      }
      if (nom === "division_ajouter_revision") { // verrou optimiste sur la version de la variante
        const v = V.find((x) => x.id === args.p_variante_id);
        if (!v) return Promise.resolve({ data: null, error: { message: "Variante introuvable.", code: "P0002" } });
        if (v.version !== args.p_version_attendue) return Promise.resolve({ data: null, error: { message: "VERSION_CONFLICT: la variante a changé", code: "40001" } });
        const k = Math.max(0, ...R.filter((r) => r.variante_id === v.id).map((r) => r.revision)) + 1;
        R.push({ id: `revision-${++n}`, etude_id: v.etude_id, variante_id: v.id, revision: k, revision_parent: v.revision_courante, ...champsR(args.p_revision) });
        Object.assign(v, { revision_courante: k, pile_retablir: [], version: v.version + 1 });
        return Promise.resolve({ data: k, error: null });
      }
      const t = (tables.division_generations = tables.division_generations || []);
      if (nom !== "division_enregistrer_generation") return Promise.resolve({ data: null, error: { message: `rpc ${nom}` } });
      const id = `generation-${++n}`;
      t.push({ id, ...args.p_generation, scenarios: args.p_scenarios });
      return Promise.resolve({ data: id, error: null });
    },
  };
}

const C = await charger("src/Division/assistant/conversation.js");
const { traiterMessage } = await charger("src/Division/generateur/travailleur.mjs");
const cli = clientFictif();
const etude = { id: "etude-1", nom: "Étude test (données fictives)", chantier_id: 42 };
cli.tables.division_batiments = [{ id: "bat-1", etude_id: etude.id, libelle: "Bâtiment A", created_at: "1" }];
cli.tables.division_niveaux = [{ ...niveauG2, etude_id: etude.id, ordre: 0, created_at: "1" }];
cli.tables.division_versions_plan = [{ id: "v1", etude_id: etude.id, niveau_id: niveauG2.id, version: 1, version_etat: 1, origine: "IMPORT", etat: JSON.parse(copieG2),
  pile_retablir: [], created_at: "2026-12-09T09:00:00Z" }];

// Modèle SIMULÉ (exemple issu des tests, données fictives) : choisit ses outils selon la question et ne cite que leurs résultats.
const appelsModele = [];
function modeleSimule({ panne = null } = {}) {
  return async (entree, contexte) => {
    appelsModele.push({ entree, contexte });
    if (panne) return { ok: false, code: panne, message: "Modèle indisponible (simulé)." };
    assert.equal(P.validerEntree(entree), true);
    const dernier = entree.messages[entree.messages.length - 1].texte;
    const question = [...entree.messages].reverse().find((m) => m.role === "user" && !m.texte.startsWith(P.ENTETE_RESULTATS))?.texte || "";
    const meta = { modele: P.MODELE, duree_ms: 900, cout_eur: 0.0123, jetons_entree: 3000, jetons_sortie: 400 };
    const repondre = (texte, appels = []) => ({ ok: true, resultat: { texte, appels }, meta, simule: true });
    const resultats = dernier.startsWith(P.ENTETE_RESULTATS) ? JSON.parse(dernier.slice(P.ENTETE_RESULTATS.length + 1)) : null;
    if (/porteur/.test(question)) {
      if (!resultats) return repondre("", [{ outil: "get_constraints", arguments: {} }]);
      const d = JSON.parse(resultats[0].contenu).data;
      if (d?.walls_total) return repondre("", [{ outil: "propose_plan_operations", arguments: { operations: [{ op: "set_wall_structure", wall_stable_id: /mur (\S+) /.exec(question)[1], status: "BEARING", comment: "Constat sur place" }], rationale: "Constat sur place signalé par l'utilisateur." } }]);
      const prop = JSON.parse(resultats[0].contenu);
      if (!prop.data) throw new Error(`proposition refusée : ${JSON.stringify(prop)}`);
      return repondre(`**Faits vérifiés** (get_constraints)\n- Action proposée, à confirmer : ${prop.data.preview.summary}.`);
    }
    if (/priorit/.test(question)) {
      if (!resultats) return repondre("", [{ outil: "propose_rule_settings", arguments: { settings: { "PRO-001": { priority: 1 } }, rationale: "Mutualiser les pièces humides." } }]);
      return repondre("**Recommandations**\n- Réglage proposé, à confirmer.");
    }
    if (/découpes/.test(question)) {
      if (!resultats) return repondre("", [{ outil: "propose_generation", arguments: { kind: "grouping", typologies: ["T2"] } }]);
      return repondre("**Recommandations**\n- Recherche proposée, à confirmer.");
    }
    if (/erreurs/.test(question)) {
      if (!resultats) return repondre("", [{ outil: "outil_invente", arguments: {} }, { outil: "get_constraints", arguments: { niveau: "x" } }, { outil: "get_variant", arguments: {} }]);
      return repondre("**Limites**\n- Outils refusés.");
    }
    return repondre("**Faits vérifiés**\n- Réponse simple.");
  };
}
const TB = await charger("src/Division/ecrans/modeB/travailleurModeB.mjs");
const TU = await charger("src/Division/usages/travailleur.mjs");
const deps = (o = {}) => ({ client: cli, appelerModele: modeleSimule(o), lancerGenerateur: async (type, args) => ({ ...traiterMessage({ id: 1, type, args }), dureeMs: 5 }),
  lancerModeB: async (type, args) => ({ ...TB.traiterMessage({ id: 1, type, args: copieJ(args) }), dureeMs: 5 }),
  lancerUsages: async (args) => ({ ...TU.traiterMessage({ id: 1, args: copieJ(args) }), dureeMs: 5 }) });
const limites = P.limitesEffectives(null);
const ui = { level_id: niveauG2.id, space: "plan" };

const q1 = await C.poserQuestion(deps(), { etude, conversation: null, question: `Le mur ${murs[0]} est porteur : je l'ai constaté sur place. Enregistre-le.`, ui, limites });
const act1 = q1.actions[0];
ok(!q1.erreur && appelsModele.length === 3 && q1.reponse.computed.map((c) => c.tool).join(",") === "get_constraints,propose_plan_operations"
  && q1.reponse.computed[0].result.walls_total === murs.length && q1.reponse.computed[0].result.preparation.launch?.can_launch === false,
  `question 1 : 3 appels au modèle, outils get_constraints (${murs.length} murs, préparation « Bloqué » du générateur) puis propose_plan_operations`);
ok(q1.actions.length === 1 && act1.statut === "PENDING" && act1.type === "plan_operations" && q1.reponse.proposals[0] === act1.id
  && cli.tables.division_versions_plan.length === 1, "action enregistrée « en attente » ; AUCUNE nouvelle version du plan avant confirmation");
const journal1 = cli.tables.division_assistant_appels;
ok(journal1.length === 3 && journal1.every((j) => j.statut === "ok" && j.jetons_entree === 3000 && j.cout_estime === 0.0123 && j.devise === "EUR" && j.version_systeme === P.VERSION_SYSTEME)
  && journal1.map((j) => j.nb_outils).join(",") === "1,1,0", "journal des appels : 3 lignes (jetons, coût, version système, nombre d'outils)");
const conv1 = cli.tables.division_assistant_conversations[0];
ok(conv1.messages.length === 2 && conv1.transcription.length === 6 && conv1.modele === P.MODELE && q1.reponse.usage.calls === 3
  && q1.reponse.usage.input_tokens === 9000 && Math.abs(q1.reponse.usage.cost_estimate - 0.0369) < 1e-9 && q1.reponse.simulated === true,
  "conversation enregistrée : question + réponse affichées, transcription complète (6 messages : question, 2 tours d'outils, réponse), consommation cumulée de la question");
ok(appelsModele[0].contexte.entite_type === "division_etude" && appelsModele[0].contexte.entite_id === etude.id && appelsModele[0].entree.messages[0].texte.includes(`niveau : ${niveauG2.id}`),
  "contexte transmis à /api/ai : étude et niveau affiché");

const d1 = await C.deciderActionAssistant(deps(), { etude, action: act1, confirmer: true });
const v2 = cli.tables.division_versions_plan.find((v) => v.version === 2);
const ct = v2 && Object.values(v2.etat.constraints).find((c) => c.type === "WALL_STRUCTURE");
ok(!d1.erreur && d1.action.statut === "CONFIRMED" && d1.action.resultat.plan_version === 2 && v2.origine === "USER_EDIT" && ct?.target_stable_id === murs[0]
  && ct.values.status === "BEARING" && ct.confirmation === "CONFIRMED", `confirmation : version 2 du plan enregistrée par executerActionPlan (mur ${murs[0]} porteur, confirmé)`);
ok(O.texteResultat(d1.action.type, d1.action.resultat) === "Version 2 du plan enregistrée.", "résultat affiché : « Version 2 du plan enregistrée. »");
const d1bis = await C.deciderActionAssistant(deps(), { etude, action: { ...act1 }, confirmer: true });
ok(/déjà traitée \(CONFIRMED\)/.test(d1bis.erreur) && cli.tables.division_versions_plan.length === 2, `double confirmation (copie périmée de l'écran) refusée avant toute exécution (« ${d1bis.erreur} »), rien de réécrit`);

// Action périmée : proposée sur la version 2, le plan passe en version 3 avant la confirmation.
const q2 = await C.poserQuestion(deps(), { etude, conversation: q1.conversation, question: `Le mur ${murs[2]} est porteur, constaté sur place.`, ui, limites });
const ED = await charger("src/Division/donnees/editionPlanDonnees.js");
await ED.executerActionPlan(cli, { etudeId: etude.id, niveauId: niveauG2.id, versionBase: 2, action: "jalon", libelle: "Jalon" });
const d2 = await C.deciderActionAssistant(deps(), { etude, action: q2.actions[0], confirmer: true });
ok(q2.actions[0].base.plan_version === 2 && d2.action.statut === "STALE" && /Rien n'a été modifié/.test(d2.erreur) && cli.tables.division_versions_plan.length === 3,
  `plan modifié entre-temps : action « périmée », rien n'est écrit (« ${d2.erreur} »)`);
const q3 = await C.poserQuestion(deps(), { etude, conversation: q2.conversation, question: `Le mur ${murs[3]} est porteur, constaté sur place.`, ui, limites });
const d3 = await C.deciderActionAssistant(deps(), { etude, action: q3.actions[0], confirmer: false });
ok(d3.action.statut === "REJECTED" && cli.tables.division_versions_plan.length === 3, "refus : action « refusée », plan inchangé");

const q4 = await C.poserQuestion(deps(), { etude, conversation: q3.conversation, question: "Donne la priorité 1 à la mutualisation des pièces humides.", ui, limites });
const d4 = await C.deciderActionAssistant(deps(), { etude, action: q4.actions[0], confirmer: true });
const reg = cli.tables.division_reglages_regles_pro?.[0];
ok(q4.actions[0].apercu.changes[0].after === 1 && d4.action.statut === "CONFIRMED" && reg.version === 1 && reg.reglages["PRO-001"].priority === 1
  && reg.version_regles === "pro-2026.11-2", "réglages des règles : proposition confirmée → version 1 des réglages de l'étude");
const q5 = await C.poserQuestion(deps(), { etude, conversation: q4.conversation, question: "Lance une recherche de découpes en T2.", ui, limites });
const d5 = await C.deciderActionAssistant(deps(), { etude, action: q5.actions[0], confirmer: true });
const gen = cli.tables.division_generations?.[0];
ok(q5.actions[0].contenu.params.typologies.join() === "T2" && d5.action.statut === "CONFIRMED" && gen && gen.statut === d5.action.resultat.status
  && gen.statut === "REFUSED" && /GENERATION_REFUSED/.test(d5.action.resultat.message),
  `recherche de découpes confirmée : générateur lancé et recherche enregistrée (relevé G2 non validé → « ${gen?.statut} », comme l'original)`);

const q6 = await C.poserQuestion(deps(), { etude, conversation: q5.conversation, question: "Montre-moi des erreurs d'outils.", ui, limites });
const err6 = q6.reponse.computed;
ok(err6.length === 3 && err6.every((c) => !c.ok) && /Outil inconnu/.test(err6[0].error.error) && err6[1].error.details[0].field === "niveau"
  && /Aucune variante/.test(err6[2].error.error), "outil inventé, argument inconnu, variante absente : erreurs renvoyées au modèle, la conversation continue");

const avantPanne = { appels: cli.tables.division_assistant_appels.length, messages: cli.tables.division_assistant_conversations[0].messages.length, actions: cli.tables.division_assistant_actions.length };
const q7 = await C.poserQuestion(deps({ panne: "modele_indisponible" }), { etude, conversation: q6.conversation, question: "Le mur x est porteur.", ui, limites });
const derniere = cli.tables.division_assistant_appels.at(-1);
ok(q7.erreur && !q7.plafond && cli.tables.division_assistant_appels.length === avantPanne.appels + 1 && derniere.statut === "modele_indisponible" && derniere.cout_estime === null
  && cli.tables.division_assistant_conversations[0].messages.length === avantPanne.messages && cli.tables.division_assistant_actions.length === avantPanne.actions,
  "panne du modèle : message d'erreur, appel journalisé (coût inconnu, jamais 0), rien de la question conservé");

const nAppels = appelsModele.length;
const q8 = await C.poserQuestion(deps(), { etude, conversation: q6.conversation, question: "Réponse simple ?", ui, limites: { ...limites, coutParJour: 0.3 } });
ok(q8.plafond && /Budget quotidien de coût insuffisant/.test(q8.erreur) && appelsModele.length === nAppels,
  `plafond de coût atteint : refus clair (« ${q8.erreur} »), AUCUN appel au modèle`);
const q9 = await C.poserQuestion(deps(), { etude, conversation: q6.conversation, question: "Réponse simple ?", ui, limites: { ...limites, appelsParJour: cli.tables.division_assistant_appels.length } });
ok(q9.plafond && /Limite quotidienne d'appels/.test(q9.erreur) && appelsModele.length === nAppels, "plafond d'appels atteint : refus clair, aucun appel au modèle");
const q10 = await C.poserQuestion(deps(), { etude, conversation: q6.conversation, question: "x".repeat(2001), ui, limites });
ok(/Question trop longue/.test(q10.erreur) && appelsModele.length === nAppels, "question de plus de 2 000 caractères refusée sans appel");
const ch = await C.chargerAssistant(cli, etude.id);
ok(ch.conso.appels === cli.tables.division_assistant_appels.length && ch.conso.coutIncomplet === true && ch.actions.length === cli.tables.division_assistant_actions.length
  && ch.limites.coutParJour === 2, `rechargement : consommation du jour relue dans le journal (${ch.conso.appels} appels, coût « au moins », un appel au coût inconnu)`);

// ── 4 bis. Variantes (mode B) et usages : services des écrans des tâches 15 et 16 ─────────────────────────
{
  const RC = await charger("src/Division/redecoupage/contexte.mjs");
  const RE = await charger("src/Division/redecoupage/evaluation.mjs");
  const EB = await charger("src/Division/redecoupage/etatBase.mjs");
  const BM = await charger("src/Division/redecoupage/bilanModeB.mjs");
  const G = await charger("src/Division/regles/gammes.mjs");
  const D = await charger("src/Division/ecrans/decoupes/decoupes.mjs");
  const NV = await charger("src/Division/niveaux/validationNiveau.mjs");
  const RT = await charger("src/Division/releve/rattachement.mjs");
  const v1 = cli.tables.division_versions_plan.find((v) => v.version === 1);
  const vc = cli.tables.division_versions_plan.reduce((a, b) => (b.version > a.version ? b : a));
  const survey = RT.contexteNiveau({ levelId: niveauG2.id, niveaux: [{ id: niveauG2.id, elevation_m: niveauG2.altitude_m, alignment: null }] });
  const env = RC.construireEnvironnement(v1.etat, D.niveauGenerateur(niveauG2, v1), NV.statutNiveau(vc, cli.tables.division_validations_niveau || []), {},
    G.gammeDe(G.defaultConfig(), "EQUILIBREE"), survey);
  const st = RC.etatInitial(env);
  const evv = RE.evaluer(st, env, {});
  const espaces = Object.keys(st.spaces).sort();
  // variante 2 : deux lots (pièces partagées en deux groupes, données fictives) pour que le générateur d'affectations ait des lots
  const lotsFictifs = [espaces.slice(0, Math.ceil(espaces.length / 2)), espaces.slice(Math.ceil(espaces.length / 2))]
    .map((ids, i) => ({ label: `Lot ${"AB"[i]}`, rooms: ids.map((x) => ({ existing_room_stable_id: x })) }));
  const st2 = RC.etatInitial(env, lotsFictifs);
  st2.uses[espaces[0]] = "BEDROOM"; st2.use_status = { ...(st2.use_status || {}), [espaces[0]]: "PROPOSED" };
  const ligneVar = (id, libelle) => ({ id, etude_id: etude.id, niveau_id: niveauG2.id, scenario_source_id: null, version_plan: 1, version_etat: 1, libelle,
    origine: "MANUAL", lot_generation_id: null, rang: 1, parametres: {}, gabarit: null, version: 1, revision_courante: 1, pile_retablir: [],
    revision_enregistree: 1, created_at: "2026-12-09T09:30:00Z" });
  // états enregistrés comme l'écran les enregistre (ordre des clés sous _ordre_cles), relus par etatDepuisBase
  cli.tables.division_variantes = [ligneVar("var-1", "Variante test 1 (données fictives)"), ligneVar("var-2", "Variante test 2 (données fictives)")];
  cli.tables.division_revisions = [
    { id: "rev-1", etude_id: etude.id, variante_id: "var-1", revision: 1, revision_parent: null, operation: null, etat: EB.etatPourBase(st), evaluation: copieJ(evv), problemes: [], base: null },
    { id: "rev-2", etude_id: etude.id, variante_id: "var-2", revision: 1, revision_parent: null, operation: null, etat: EB.etatPourBase(st2), evaluation: copieJ(RE.evaluer(st2, env, {})), problemes: [], base: null }];
  const reglagesEnBase = (cli.tables.division_reglages_regles_pro || []).reduce((a, b) => (!a || b.version > a.version ? b : a), null)?.reglages || {};
  const q = { etude, ui: { level_id: niveauG2.id, variant_id: "var-1" } };
  const nRev = () => cli.tables.division_revisions.length, nVar = () => cli.tables.division_variantes.length;

  const r = await C.executerOutil(deps(), "evaluate_rules", {}, q);
  const attendu = BM.reglesNonEvaluables({ variante: null, env, poids: {}, reglagesPro: reglagesEnBase }).map((x) => x.rule_id).join(",");
  const ne = r.ok ? r.contenu.data.results.filter((x) => x.status === "NOT_EVALUABLE").map((x) => x.rule_id).join(",") : null;
  ok(r.ok && r.contenu.data.variant_id === "var-1" && r.contenu.data.results.length === 10 && ne === attendu && r.contenu.data.summary.architecture.provisional === true
    && "pro_status" in r.contenu.data.summary && r.contenu.data.results.every((x) => x.explanations.length <= 3),
    `evaluate_rules : service reglesPro de l'écran mode B, 10 règles PRO, mêmes règles non évaluables (même ordre, réglages de l'étude) que le bilan du relevé (${attendu || "aucune"})`);
  const m = await C.executerOutil(deps(), "get_missing_data", { variant_id: "var-1" }, { etude, ui: { level_id: niveauG2.id } });
  ok(m.ok && Array.isArray(m.contenu.data.rules) && m.contenu.data.rules.every((x) => x.missing_data.length) && m.contenu.data.level.label === niveauG2.libelle,
    `get_missing_data avec variante : règles qui manquent de données (${m.contenu?.data?.rules?.length}) + préparation du niveau, comme l'original`);
  const m0 = await C.executerOutil(deps(), "get_missing_data", {}, { etude, ui: { level_id: niveauG2.id } });
  ok(m0.ok && !("rules" in m0.contenu.data), "get_missing_data sans variante : partie « niveau » seule (comme l'original)");
  const inconnue = await C.executerOutil(deps(), "evaluate_rules", { variant_id: "nulle-part" }, q);
  ok(!inconnue.ok && /introuvable/.test(inconnue.contenu.error), "evaluate_rules : variante d'une autre étude ou inconnue refusée");
  const gv = await C.executerOutil(deps(), "get_variant", { variant_id: "var-2" }, q);
  ok(gv.ok && gv.contenu.data.uses[espaces[0]]?.use === "Chambre" && !JSON.stringify(gv.contenu.data).includes(EB.CLE_ORDRE),
    "get_variant : état relu par etatDepuisBase (ordre des clés rétabli, aucune clé technique exposée)");
  const cmp = await C.executerOutil(deps(), "compare_variants", { variant_ids: ["var-1", "var-2"] }, q);
  ok(cmp.ok && cmp.contenu.data.variants.length === 2 && cmp.contenu.data.variants[1].uses.length === 1 && Array.isArray(cmp.contenu.data.rule_differences),
    `compare_variants : 2 variantes (usages, règles, ${cmp.contenu?.data?.rule_differences?.length} écart(s) de règles)`);

  // Proposition de changements d'usage : essai à blanc par le moteur, rien n'est écrit avant « Confirmer »
  const opsU = [{ op: "set_use", space_id: espaces[1], use: "LIVING", status: "EXISTING_CONFIRMED" }, { op: "lock_use", space_id: espaces[1], locked: true }];
  const pu = await C.executerOutil(deps(), "propose_usage_changes", { operations: opsU, rationale: "Constat sur place (données fictives)" }, q);
  const chU = pu.action?.apercu.changes || [];
  ok(pu.ok && pu.action.type === "usage_changes" && egal(pu.action.base, { variant_version: 1 }) && chU.length === 2 && chU[0].before_text === "inconnu"
    && chU[0].after_text === "Séjour — existant confirmé" && chU[1].after_text === "Séjour — existant confirmé · verrouillé" && nRev() === 2,
    `propose_usage_changes : 2 changements (« ${chU[0]?.before_text} » → « ${chU[1]?.after_text} »), AUCUNE révision écrite avant confirmation`);
  const pr = await C.executerOutil(deps(), "propose_usage_changes", { operations: [{ op: "set_use", space_id: "nulle-part", use: "WC" }] }, q);
  ok(!pr.ok && pr.contenu.error === "Opération refusée par le moteur : Espace introuvable. [NOT_FOUND]", `opération refusée par le moteur : « ${pr.contenu.error} »`);
  const prv = await C.executerOutil(deps(), "propose_usage_changes", { operations: [{ op: "lock_use", space_id: espaces[2] }] }, q);
  ok(!prv.ok && /Aucun usage à verrouiller/.test(prv.contenu.error), "verrou sans usage refusé par le moteur");

  // Confirmation : par les fonctions des écrans (appliquerRevision + ajouterRevision), une révision par opération
  const ins = (a) => cli.from("division_assistant_actions").insert({ conversation_id: conv1.id, etude_id: etude.id, type: a.type, contenu: a.contenu,
    apercu: a.apercu, base: a.base }).select().single();
  const conv1 = cli.tables.division_assistant_conversations[0];
  const aU = (await ins(pu.action)).data;
  const dU = await C.deciderActionAssistant(deps(), { etude, action: aU, confirmer: true });
  const var1 = cli.tables.division_variantes.find((v) => v.id === "var-1");
  const derniere = EB.etatDepuisBase(cli.tables.division_revisions.filter((x) => x.variante_id === "var-1").at(-1).etat);
  ok(!dU.erreur && dU.action.statut === "CONFIRMED" && dU.action.resultat.revision === 3 && var1.version === 3 && nRev() === 4
    && derniere.uses[espaces[1]] === "LIVING" && derniere.use_status[espaces[1]] === "EXISTING_CONFIRMED" && derniere.use_locked.includes(espaces[1]),
    "confirmation des usages : 2 révisions ajoutées (verrou optimiste), séjour existant confirmé et verrouillé, annulable");
  const aU2 = (await ins(pu.action)).data;
  const dU2 = await C.deciderActionAssistant(deps(), { etude, action: aU2, confirmer: true });
  ok(dU2.action.statut === "STALE" && /La variante a changé/.test(dU2.erreur) && nRev() === 4, "proposition périmée (variante modifiée depuis) : rien n'est écrit");

  // Affectations d'usages (générateur des usages) et redécoupage (service mode B), proposés puis confirmés
  const pg = await C.executerOutil(deps(), "propose_generation", { kind: "usages", variant_id: "var-2", typologies: ["T2", "T3"] }, q);
  ok(pg.ok && pg.action.type === "generate_usages" && egal(pg.action.base, { variant_version: 1 }) && nVar() === 2,
    `propose_generation (usages) : « ${pg.action?.apercu.summary} », rien de créé avant confirmation`);
  const dG = await C.deciderActionAssistant(deps(), { etude, action: (await ins(pg.action)).data, confirmer: true });
  const nouvelles = cli.tables.division_variantes.filter((v) => v.origine === "USAGES");
  ok(!dG.erreur && dG.action.statut === "CONFIRMED" && dG.action.resultat.variant_ids.length === nouvelles.length && nouvelles.every((v) => v.lot_generation_id === dG.action.resultat.batch_id)
    && cli.tables.division_revisions.find((x) => x.variante_id === "var-2" && x.revision === 2) === undefined,
    `confirmation : générateur d'affectations (${dG.action.resultat.status}, ${nouvelles.length} variante(s) USAGES enregistrées par division_creer_variante) ; variante de départ intacte`);
  const pb = await C.executerOutil(deps(), "propose_generation", { kind: "redistribution" }, q);
  const dB = await C.deciderActionAssistant(deps(), { etude, action: (await ins(pb.action)).data, confirmer: true });
  ok(pb.ok && pb.action.type === "generate_redistribution" && dB.action.statut === "FAILED" && /géométrie du niveau doit être validée/.test(dB.erreur)
    && !cli.tables.division_variantes.some((v) => v.origine === "GENERATED"),
    `redécoupage confirmé sur un niveau dont la géométrie n'est pas validée : refus du service mode B (« ${dB.erreur} »), rien de créé`);
  delete cli.tables.division_variantes; delete cli.tables.division_revisions;
}

// ── 5. Tâche serveur et route /api/ai ────────────────────────────────────────
const require = createRequire(import.meta.url);
const REG = require(join(racine, "api/_ia/registre.js"));
const T = REG.division_assistant;
ok(T && T.modele === P.MODELE && T.max_tokens === P.MAX_JETONS_SORTIE && T.cout_max_eur === P.COUT_MAX_APPEL_EUR && egal(T.roles, ["admin", "conducteur"])
  && !T.construire_outils && T.sensible === false, `tâche « division_assistant » enregistrée : ${T.modele}, 16 000 jetons, 0,25 € par appel, rôles admin + conducteur, aucun outil côté serveur`);
const pr = await T.construire_prompt({ etude_id: "e", messages: msgs });
ok(pr.system === P.instructionSysteme() && pr.messages.length === 5 && pr.messages[1].role === "assistant" && typeof pr.messages[0].content === "string"
  && T.schema_sortie(T.parser_sortie('{"texte":"ok","appels":[]}')) === true && T.schema_sortie(T.parser_sortie("bla")) !== true,
  "tâche serveur : instruction système et contrôle de forme pris dans le module partagé (une seule source)");
await assert.rejects(() => T.construire_prompt({ etude_id: "e", messages: [{ role: "assistant", texte: "x" }] }));
ok(true, "tâche serveur : entrée mal formée refusée avant tout appel au modèle");
const ai = lire("api/ai.js");
ok(/corps\.meta\.jetons_entree = job\.tokens_entree;\n\s*corps\.meta\.jetons_sortie = job\.tokens_sortie;/.test(ai)
  && !/division/i.test(ai.replace(/assistant de la page Plan v2/, "")), "api/ai.js : seul ajout, les jetons consommés dans meta (rétrocompatible)");
const tache = lire("api/_ia/taches/division_assistant.js");
ok(!/process\.env|sk-ant|ANTHROPIC_API_KEY|SERVICE_ROLE/.test(tache + lire("src/Division/assistant/appelModele.js")), "aucune clé ni secret dans la tâche ni dans l'écran");

// ── 6. Écrans et fichiers ────────────────────────────────────────────────────
const fichiers = [...readdirSync(join(racine, "src/Division/assistant")).map((f) => `src/Division/assistant/${f}`),
  ...readdirSync(join(racine, "src/Division/ecrans/assistant")).map((f) => `src/Division/ecrans/assistant/${f}`)];
for (const f of fichiers) {
  const src = lire(f);
  ok(src.split("\n").length < 600 && !/(?<!Array)\.from\(|\.rpc\(|\.insert\(|\.update\(|\.upsert\(|\.delete\(\)|dangerouslySetInnerHTML/.test(src),
    `${f} : ${src.split("\n").length} lignes, aucun accès direct à la base, aucun HTML interprété`);
}
for (const f of ["protocole.mjs", "outils.mjs", "affichage.mjs"]) {
  const src = lire(`src/Division/assistant/${f}`);
  ok(!/supabase|fetch\(|Date\.now|new Date|Math\.random/.test(src), `${f} : module pur (ni base, ni réseau, ni horloge, ni hasard)`);
}
const conv = lire("src/Division/assistant/conversation.js");
ok(/executerActionPlan/.test(conv) && /enregistrerReglagesReglesPro/.test(conv) && /enregistrerGeneration/.test(conv) && /proposerAction/.test(conv) && /deciderAction/.test(conv)
  && /journaliserAppel/.test(conv), "écritures uniquement par les fonctions existantes (executerActionPlan, réglages, recherche) et le journal division_assistant_*");
ok(/<AssistantLateral /.test(lire("src/Division/ecrans/EcranEtude.jsx")) && /<PanneauAssistant /.test(lire("src/Division/ecrans/etude/AssistantLateral.jsx")),
  "EcranEtude.jsx : assistant IA de l'étude (panneau latéral repliable, etude/AssistantLateral.jsx)");
// Espace Profero Plan ouvert à tout le bureau (10/12/2026), assistant toujours réservé.
ok(egal([...P.ROLES_ASSISTANT], T.roles) && P.peutUtiliserAssistant("admin") && P.peutUtiliserAssistant("conducteur")
  && ["commercial", "comptable", "charge_affaires", "ouvrier", "super_admin", "", null].every((r) => !P.peutUtiliserAssistant(r)),
  "ROLES_ASSISTANT de l'écran = rôles de la tâche serveur (admin + conducteur) ; les autres rôles ne l'ont pas");
{
  const E = lire("src/Division/ecrans/etude/AssistantLateral.jsx");
  ok(/peutUtiliserAssistant\(role\)\s*\?\s*<PanneauAssistant/.test(E) && /réservé aux administrateurs et conducteurs/.test(E),
    "AssistantLateral.jsx : pour un autre rôle, la carte « Assistant IA » affiche « réservé aux administrateurs et conducteurs » au lieu d'appeler le serveur");
}
const S = await charger("src/Division/ecrans/saisieNiveau.mjs");
ok(!S.ETAPES_A_VENIR.some((e) => /assistant/i.test(`${e.cle} ${e.titre} ${e.detail}`)), "l'assistant n'est plus affiché « à venir » (exports livrés à la tâche 18 : plus aucune étape à venir)");
const J = (await charger("src/Renovation/journalMaj.js")).JOURNAL_MAJ;
{ // parmi les entrées du jour en tête du journal (d'autres tâches livrées le même jour peuvent la précéder)
  const e = J.find((x) => /assistant/i.test(x.titre) && x.pages?.some((p) => p.id === "plan_v2"));
  const rang = J.indexOf(e);
  // Les entrées qui la précèdent ne sont jamais plus anciennes (Profero Plan devenu un espace le 10/12/2026 la précède).
  ok(e && e.date === "2026-12-09" && J.slice(0, rang).every((x) => x.date >= e.date), "journal des MAJ : entrée « assistant » (Profero Plan, ex-Plan v2) en tête du journal, après les entrées plus récentes");
}

console.log(`\n${nb} contrôles réussis.`);
