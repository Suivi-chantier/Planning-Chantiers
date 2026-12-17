#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// verif-espace-sous-traitant — chantiers sous-traités, tâche 12
// (docs/projets/chantiers-sous-traites.md, « Accès sous-traitant », étape 9) :
// l'espace sous-traitant (/espace-sous-traitant).
//
//   A. Routage : un jeton « client_invest » auquel sous_traitant_moi() répond
//      va dans l'espace sous-traitant ; un client Invest (refus 42501) garde
//      /espace-client ; un collaborateur n'est jamais concerné ; une réponse
//      impossible n'ouvre JAMAIS un écran collaborateur. L'application du
//      bureau vérifie le compte avant toute lecture de la liste des
//      collaborateurs, aux trois entrées (session existante, connexion, mot
//      de passe créé).
//   B. Aucun chiffre Profero à l'écran : ce que l'espace affiche est construit
//      champ par champ (liste blanche) ; un prix ajouté par erreur dans une
//      réponse de la base n'apparaît pas. Rendu réel des écrans (esbuild +
//      react-dom/server).
//   C. L'espace n'appelle que les fonctions sous_traitant_* ; aucune table.
//   D. Saisie : chaque code de réponse de la base a un message clair ;
//      « à confirmer » quand l'avancement n'est pas connu ; ouvrages absents
//      ou à vérifier expliqués ; même arrondi que l'écran du conducteur.
//   E. Consignes : colonne additive, saisie dans le bloc « Exécution », et
//      migration de la fonction SECURITY DEFINER = version en base + le seul
//      champ « consignes ».
//
// Toutes les données ci-dessous sont fictives (exemples issus des tests).
//   npm ci && node scripts/verif-espace-sous-traitant.mjs   (esbuild, react, react-dom pour le rendu)
// ─────────────────────────────────────────────────────────────────────────────
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  routeDeLaPage, lectureSousTraitantMoi, destinationCompte, estCompteExterne, lireLienConnexion, emailDeConnexion,
  CHEMIN_ESPACE_SOUS_TRAITANT, CHEMIN_ESPACE_CLIENT, DESTINATION_INDETERMINEE,
  listeChantiers, ficheChantier, carteChantier, consignesChantier, messageOuvrages, ouvrageAffiche,
  periodeIntervention, montantContrat, quantiteOuvrage, libelleStatut, resultatSaisie, normaliserPourcentage,
  clesInterditesTrouvees,
} from "../src/SousTraitant/espaceSousTraitantVue.mjs";
import { normaliserPourcentageSaisi } from "../src/Renovation/avancementSousTraite.mjs";
import { populationDuJeton } from "../src/Portail/portailVue.mjs";
import {
  COLONNES_LECTURE_CHANTIERS, COLONNES_CHANTIER, depuisLigneChantier, calculerEcritures, versChampsChantier,
} from "../src/Renovation/chantiersTables.mjs";
import { brouillonConsignes, validerConsignes, CONSIGNES_LONGUEUR_MAX } from "../src/Renovation/reglageSousTraitance.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (r) => readFileSync(join(racine, r), "utf8");
const sansCommentaires = (code) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
let n = 0, total = 0;
const test = async (nom, fn) => { total++; try { await fn(); n++; console.log(`  ✔ ${nom}`); } catch (e) { console.log(`  ✘ ${nom}\n      ${e.message.split("\n")[0]}`); process.exitCode = 1; } };
const jwt = (charge) => `e30.${Buffer.from(JSON.stringify(charge)).toString("base64url")}.sig`;

const APP = lire("src/App.jsx");
const MAIN = lire("src/main.jsx");
const VITE = lire("vite.config.js");
const ESPACE = lire("src/SousTraitant/EspaceSousTraitant.jsx");
const ECRAN = lire("src/SousTraitant/EspaceSousTraitantEcran.jsx");
const ROUTAGE = lire("src/SousTraitant/routageSousTraitant.js");
const VUE = lire("src/SousTraitant/espaceSousTraitantVue.mjs");
const PORTAIL = lire("src/Portail/PortailClient.jsx");

// ─── A. Routage ─────────────────────────────────────────────────────────────
await test("1. module pur : ni Supabase, ni horloge, ni effet de bord ; façade .js", () => {
  const code = sansCommentaires(VUE);
  assert.ok(!/supabase|new Date|Date\.now|fetch\(|window\.|document\.|localStorage/.test(code));
  const imports = [...code.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(imports, ["../Portail/portailVue.mjs"], "seul import : population du jeton (module pur)");
  assert.match(lire("src/SousTraitant/espaceSousTraitantVue.js"), /export \* from "\.\/espaceSousTraitantVue\.mjs"/);
});

await test("2. adresses : /espace-sous-traitant charge l'espace à part, /espace-client le portail, le reste le bureau", () => {
  assert.equal(routeDeLaPage("/espace-sous-traitant"), "sous-traitant");
  assert.equal(routeDeLaPage("/espace-sous-traitant/"), "sous-traitant");
  assert.equal(routeDeLaPage("/espace-client"), "portail");
  assert.equal(routeDeLaPage("/o/abc"), "publique");
  for (const p of ["/", "/planning", "/espace-sous-traitants", "/x/espace-sous-traitant", ""]) assert.equal(routeDeLaPage(p), "bureau", p);
  // main.jsx applique la même règle et charge un fichier à part (aucun code du bureau).
  assert.match(MAIN, /const estEspaceSousTraitant = \/\^\\\/espace-sous-traitant\(\\\/\|\$\)\/\.test\(window\.location\.pathname\)/);
  assert.match(MAIN, /estEspaceSousTraitant \? import\('\.\/SousTraitant\/EspaceSousTraitant\.jsx'\)/);
  assert.match(MAIN, /if \(!estPortailClient && !estPagePublique && !estEspaceSousTraitant\) initPWA\(\)/, "service worker du bureau non enregistré");
  assert.match(VITE, /navigateFallbackDenylist: \[[^\]]*\/\^\\\/espace-sous-traitant\//, "le service worker du bureau n'intercepte pas l'espace");
});

await test("3. qui va où : sous-traitant → son espace, client Invest → /espace-client, collaborateur jamais concerné, doute → ni l'un ni l'autre", () => {
  const OUI = lectureSousTraitantMoi({ data: { nom: "Jean", entreprise: "Peinture Fictive" }, error: null });
  const NON = lectureSousTraitantMoi({ data: null, error: { code: "42501", message: "Accès refusé" } });
  const RESEAU = lectureSousTraitantMoi({ data: null, error: { code: "", message: "Failed to fetch" } });
  assert.deepEqual(OUI, { statut: "oui", moi: { nom: "Jean", entreprise: "Peinture Fictive" } });
  assert.deepEqual(NON, { statut: "non" });
  assert.deepEqual(RESEAU, { statut: "erreur" }, "une panne n'est jamais lue comme « client »");
  assert.deepEqual(lectureSousTraitantMoi(null), { statut: "erreur" });
  assert.deepEqual(lectureSousTraitantMoi({ data: null, error: null }), { statut: "erreur" });
  assert.equal(destinationCompte("client_invest", OUI), CHEMIN_ESPACE_SOUS_TRAITANT);
  assert.equal(destinationCompte("client_invest", NON), CHEMIN_ESPACE_CLIENT, "un client Invest garde /espace-client");
  assert.equal(destinationCompte("client_invest", RESEAU), DESTINATION_INDETERMINEE);
  for (const l of [OUI, NON, RESEAU]) {
    assert.equal(destinationCompte("collaborateur", l), null, "collaborateur : parcours inchangé");
    assert.equal(destinationCompte(null, l), null);
  }
  assert.equal(estCompteExterne("client_invest"), true);
  assert.equal(estCompteExterne("collaborateur"), false);
  assert.equal(estCompteExterne(populationDuJeton(jwt({ profero_population: "client_invest" }))), true);
  // routageSousTraitant.js : la question n'est posée que pour un jeton client_invest.
  const r = sansCommentaires(ROUTAGE);
  assert.match(r, /if \(!estCompteExterne\(population\)\) return null;[\s\S]*supabase\.rpc\("sous_traitant_moi"\)/);
});

await test("4. application du bureau : compte externe aiguillé AVANT toute lecture des collaborateurs (3 entrées), jamais d'écran collaborateur", () => {
  const code = sansCommentaires(APP);
  assert.match(code, /import \{ destinationExterne \} from "\.\/SousTraitant\/routageSousTraitant";/);
  // Toutes les lectures de la fiche collaborateur après connexion, dans l'ordre : connexion, session existante, mot de passe créé.
  const lectures = [...code.matchAll(/\.from\("utilisateurs"\)\.select\("\*"\)\.eq\("email"/g)].map((m) => m.index);
  assert.equal(lectures.length, 3, "trois lectures du profil collaborateur");
  for (const i of lectures) {
    const avant = code.slice(Math.max(0, i - 700), i);
    assert.match(avant, /(destinationExterne\(data\.session\)|allerVersEspaceExterne\(session\))/, `garde absente avant la lecture à ${i}`);
  }
  assert.match(code, /if \(externe === DESTINATION_INDETERMINEE\) \{[\s\S]{0,200}signOut\(\)/, "connexion : doute → déconnexion, jamais le bureau");
  assert.match(code, /if \(externe\) \{ window\.location\.replace\(externe\); return; \}/);
  assert.match(code, /if \(externe === DESTINATION_INDETERMINEE\) \{ setUser\(null\); setProfil\(null\); setAuthState\("externe-erreur"\); return true; \}/);
  const ecranErreur = code.slice(code.indexOf('if (authState === "externe-erreur")'), code.indexOf('if (authState === "creer-mdp")'));
  assert.ok(ecranErreur.length > 0 && !/MainApp|PagePortail|PageInvest|EspaceOuvrier|EspaceProferoPlan/.test(ecranErreur), "écran d'erreur sans aucun écran collaborateur");
});

await test("5. portail client : un sous-traitant est renvoyé vers son espace ; un client reste sur /espace-client", () => {
  const code = sansCommentaires(PORTAIL);
  assert.match(code, /if \(populationDuJeton\(session\.access_token\) === POPULATION_CLIENT\) \{\s*if \(await destinationExterne\(session\) === CHEMIN_ESPACE_SOUS_TRAITANT\) \{ window\.location\.replace\(CHEMIN_ESPACE_SOUS_TRAITANT\); return; \}\s*setPhase\("espace"\);/);
  assert.ok(!/\.rpc\(/.test(code), "le portail n'appelle toujours aucune fonction lui-même");
});

await test("6. espace sous-traitant : collaborateur refusé (renvoyé vers l'application), client → /espace-client, doute → erreur", () => {
  const code = sansCommentaires(ESPACE);
  assert.match(code, /if \(populationDuJeton\(session\.access_token\) !== POPULATION_CLIENT\) \{ setPhase\("refuse"\); return; \}/);
  assert.match(code, /if \(lecture\.statut === "non"\) \{ window\.location\.replace\(CHEMIN_ESPACE_CLIENT\); return; \}/);
  assert.match(code, /if \(lecture\.statut !== "oui"\) \{ setPhase\("erreur"\); return; \}/);
  assert.ok(!/signOut\(\)[\s\S]{0,40}refuse/.test(code), "un collaborateur connecté n'est pas déconnecté d'office");
  assert.deepEqual(lireLienConnexion("?token_hash=abc&type=magiclink"), { tokenHash: "abc", type: "magiclink", choisirMotDePasse: false });
  assert.deepEqual(lireLienConnexion("?token_hash=abc&type=invite"), { tokenHash: "abc", type: "invite", choisirMotDePasse: true });
  assert.equal(lireLienConnexion("?token_hash=abc&type=signup"), null);
  assert.equal(lireLienConnexion(""), null);
  // Identifiant sans e-mail : même conversion que la connexion du bureau (loginEmailFromIdentifiant, constants.js).
  const versEmail = (id) => `${id}@profero.local`;
  assert.equal(emailDeConnexion(" Jean.Dupont ", versEmail), "jean.dupont@profero.local");
  assert.equal(emailDeConnexion("A@B.fr", versEmail), "a@b.fr");
  assert.equal(emailDeConnexion("  ", versEmail), "");
  assert.match(code, /emailDeConnexion\(saisie, loginEmailFromIdentifiant\)/);
  assert.match(code, /import \{ loginEmailFromIdentifiant \} from "\.\.\/constants";/);
});

// ─── C. Ce que l'espace appelle ─────────────────────────────────────────────
await test("7. l'espace n'appelle que les fonctions sous_traitant_* : aucune table, aucun stockage, aucun module du bureau sauf la visionneuse de plan", () => {
  const code = sansCommentaires(ESPACE);
  const rpc = [...code.matchAll(/\.rpc\("([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(rpc)].sort(), ["sous_traitant_chantier", "sous_traitant_mes_chantiers", "sous_traitant_moi", "sous_traitant_plan", "sous_traitant_saisir_avancement"]);
  assert.ok(!/\.from\(|\.storage\b|functions\.invoke|service_role/i.test(code), "aucune table, aucun fichier");
  const imports = [...code.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]).filter((i) => i.startsWith("."));
  // Tâche 13 : les envois (EnvoisSousTraitant, envoisSousTraitantDonnees) sont contrôlés par
  // scripts/verif-envois-sous-traitant.mjs (fonctions de la base et fonction serveur seulement).
  // 17/12/2026 : + le cadre (héro Rénovation, logo du groupe), contrôlé par le contrôle 17.
  assert.deepEqual(imports.sort(), ["../Portail/portailVue.mjs", "../Renovation/PlanViewerOuvrier", "../constants", "../supabase", "./EspaceSousTraitantEcran", "./espaceSousTraitantVue.mjs",
    "./EnvoisSousTraitant", "./envoisSousTraitantDonnees", "./CadreSousTraitant",
    // 17/12/2026 (tâche 4 de espace-sous-traitant-suite) : le contrat, contrôlé par scripts/verif-contrat-sous-traitance.mjs.
    "./ContratSousTraitant", "./contratSousTraitantDonnees"].sort());
  assert.ok(!/from\s+"[^"]*(access|App|chantierFinance)|MainApp/.test(code));
  // La visionneuse garde la lecture de l'espace ouvrier par défaut ; l'espace lui passe la sienne.
  const viewer = lire("src/Renovation/PlanViewerOuvrier.jsx");
  assert.match(viewer, /const chargerPlanOuvrier = \(planId\) => supabase\.rpc\("ouvrier_plan_data", \{ p_plan_id: planId \}\);/);
  assert.match(viewer, /chargerPlan = chargerPlanOuvrier/);
  assert.match(code, /const chargerPlanSousTraitant = \(planId\) => supabase\.rpc\("sous_traitant_plan", \{ p_plan_id: planId \}\);/);
  // L'affichage ne touche jamais la base.
  const ecran = sansCommentaires(ECRAN);
  assert.ok(!/supabase|\.rpc\(|\.from\(|fetch\(/.test(ecran));
  assert.ok(!/src\/access|access\.js/.test(ESPACE + ECRAN), "aucune page enregistrée dans access.js");
  assert.ok(!/espace-sous-traitant|SousTraitant\//.test(lire("src/access.js")), "access.js non modifié");
});

// ─── B. Aucun chiffre Profero ───────────────────────────────────────────────
// Réponse de la base « piégée » : des champs interdits ajoutés partout (exemple issu des tests, données fictives).
const PIEGES = { prix_unitaire: 987.65, total_ht: 43210.98, marge: 11111.11, cout_reel: 22222.22, heures_vendues: 333, taux_horaire: 44.44, montant_devis_ht: 55555.55, facture: 66666.66, prix_vente: 77777.77 };
const VALEURS_PIEGES = ["987", "43 210", "43210", "11 111", "11111", "22 222", "22222", "333", "44,44", "44.44", "55 555", "55555", "66 666", "66666", "77 777", "77777"];
const CHANTIER = {
  id: "ch-1", nom: "Maison Fictive", operation: "Opération Fictive", adresse: "1 rue de l'Exemple, 49000 Ville", statut: "en_cours",
  intervention_debut: "2027-01-04", intervention_fin: "2027-01-15", montant_contrat_ht: 13500, archive: false,
  consignes: "Clés chez le voisin.\nAccès par la cour.", ouvrages_etat: "ok",
  ouvrages: [
    { id: "o1", libelle: "Peinture", quantite: 120.5, unite: "m²", avancement: 50, avancement_connu: true, ...PIEGES },
    { id: "o2", libelle: "Enduit", quantite: 3, unite: "u", avancement: null, avancement_connu: false, ...PIEGES },
  ],
  plans: [{ id: "p1", nom: "RDC", maj: "2026-12-10T08:00:00Z", ...PIEGES }],
  ...PIEGES,
};
const LISTE = [
  { id: "ch-1", nom: "Maison Fictive", operation: "Opération Fictive", adresse: "1 rue", statut: "en_cours", intervention_debut: "2027-01-04", intervention_fin: null, montant_contrat_ht: 13500, archive: false, ...PIEGES },
  { id: "ch-0", nom: "Ancien Fictif", operation: null, adresse: null, statut: "termine", intervention_debut: null, intervention_fin: null, montant_contrat_ht: null, archive: true, ...PIEGES },
];

await test("8. aucun champ ni chiffre Profero dans ce que l'espace affiche, même si la base en renvoyait par erreur", () => {
  const l = listeChantiers({ data: LISTE, error: null });
  const f = ficheChantier({ data: CHANTIER, error: null });
  assert.equal(f.etat, "ok");
  assert.deepEqual(clesInterditesTrouvees(l), []);
  assert.deepEqual(clesInterditesTrouvees(f), []);
  const texte = JSON.stringify([l, f]);
  for (const v of VALEURS_PIEGES) assert.ok(!texte.includes(v), `valeur interdite affichée : ${v}`);
  assert.equal(f.fiche.montant.texte, "13 500,00 € HT", "seul montant : celui de SON contrat");
  assert.deepEqual(Object.keys(f.fiche.ouvrages.liste[0]).sort(), ["aConfirmer", "avancement", "id", "libelle", "quantite"]);
  assert.deepEqual(Object.keys(f.fiche.plans[0]).sort(), ["id", "maj", "nom"]);
  // Le contrôle lui-même détecte une fuite.
  assert.ok(clesInterditesTrouvees({ a: [{ prix_unitaire: 1 }] }).length === 1);
  assert.ok(clesInterditesTrouvees({ marge_prevue: 1, cout: 2, ratio: 3 }).length === 3);
});

await test("9. liste : en cours d'abord, archivés à part et marqués ; erreur ≠ aucun chantier", () => {
  const l = listeChantiers({ data: [LISTE[1], LISTE[0]], error: null });
  assert.deepEqual(l.enCours.map((c) => c.id), ["ch-1"]);
  assert.deepEqual(l.archives.map((c) => c.id), ["ch-0"]);
  assert.equal(l.archives[0].archive, true);
  assert.deepEqual(listeChantiers({ data: [], error: null }), { etat: "vide" });
  assert.deepEqual(listeChantiers({ data: null, error: { message: "x" } }), { etat: "erreur" });
  assert.deepEqual(listeChantiers(null), { etat: "erreur" });
  assert.equal(carteChantier(LISTE[1]).adresse, null);
  assert.equal(carteChantier(LISTE[1]).periode, "Dates d'intervention pas encore communiquées");
  assert.equal(periodeIntervention("2027-01-04", "2027-01-15"), "Du 04/01/2027 au 15/01/2027");
  assert.equal(periodeIntervention("2027-01-04", null), "À partir du 04/01/2027");
  assert.equal(periodeIntervention(null, "2027-01-15"), "Jusqu'au 15/01/2027");
  assert.equal(periodeIntervention("2027-01-04", "2027-01-04"), "Le 04/01/2027");
  assert.deepEqual(montantContrat(null), { connu: false, texte: "Montant de votre contrat pas encore renseigné" }, "jamais « 0 € »");
  assert.equal(montantContrat(655.2).texte, "655,20 € HT");
  assert.equal(quantiteOuvrage(120.5, "m²"), "120,5 m²");
  assert.equal(quantiteOuvrage(1500, "ml"), "1 500 ml");
  assert.equal(quantiteOuvrage(null, "m²"), null);
  assert.equal(libelleStatut("a_l_etude"), "À l'étude");
  assert.equal(libelleStatut("statut_inconnu"), "statut inconnu", "clé inconnue lisible, jamais une clé technique");
  assert.equal(libelleStatut(null), null);
});

await test("10. fiche : « à confirmer », ouvrages absents / à vérifier expliqués, consignes absentes ≠ aucune consigne, saisie fermée si archivé", () => {
  const f = ficheChantier({ data: CHANTIER, error: null }).fiche;
  assert.deepEqual(f.ouvrages.liste.map((o) => [o.avancement, o.aConfirmer]), [[50, false], [null, true]]);
  assert.equal(ouvrageAffiche({ avancement: 30, avancement_connu: false }).aConfirmer, true, "la base dit inconnu : à confirmer");
  assert.equal(f.saisieOuverte, true);
  assert.equal(ficheChantier({ data: { ...CHANTIER, archive: true }, error: null }).fiche.saisieOuverte, false);
  for (const etat of ["aucun_ouvrage", "a_verifier_par_profero", "nouveau_cas"]) {
    const g = ficheChantier({ data: { ...CHANTIER, ouvrages_etat: etat, ouvrages: etat === "aucun_ouvrage" ? [] : null }, error: null }).fiche;
    assert.equal(g.ouvrages.liste.length, 0);
    assert.ok(g.ouvrages.message && g.ouvrages.message === messageOuvrages(etat), etat);
    assert.equal(g.saisieOuverte, false);
  }
  assert.match(messageOuvrages("a_verifier_par_profero"), /vérification par Profero/);
  assert.equal(messageOuvrages("ok"), null);
  assert.deepEqual(ficheChantier({ data: null, error: null }), { etat: "introuvable" }, "pas le sien : introuvable");
  assert.deepEqual(ficheChantier({ data: null, error: { message: "x" } }), { etat: "erreur" });
  assert.equal(consignesChantier({ consignes: "  " }).etat, "vide");
  assert.equal(consignesChantier({ consignes: null }).etat, "vide");
  assert.equal(consignesChantier({}).etat, "indisponible", "fonction pas encore à jour : « bientôt », pas « aucune consigne »");
  assert.equal(consignesChantier({ consignes: "Clés" }).texte, "Clés");
});

// ─── D. Saisie ──────────────────────────────────────────────────────────────
await test("11. saisie : un message clair pour chaque code de la base ; erreur réseau et accès coupé distincts", () => {
  const CODES = ["enregistre", "inchange", "pourcentage_invalide", "chantier_introuvable", "phasage_introuvable", "phasage_ambigu", "ouvrage_introuvable", "ouvrage_ambigu"];
  const messages = new Set();
  for (const code of CODES) {
    const ok = code === "enregistre" || code === "inchange";
    const r = resultatSaisie({ data: { ok, code, avancement: ok ? 50 : undefined }, error: null });
    assert.equal(r.ok, ok, code);
    assert.ok(r.message && !/_/.test(r.message), `${code} : message lisible`);
    messages.add(r.message);
  }
  assert.equal(messages.size, CODES.length, "un message par code");
  assert.equal(resultatSaisie({ data: { ok: true, code: "enregistre", avancement: 50 }, error: null }).avancement, 50);
  const inconnu = resultatSaisie({ data: { ok: false, code: "nouveau_code" }, error: null });
  assert.equal(inconnu.ok, false);
  assert.match(inconnu.message, /nouveau code/);
  assert.match(resultatSaisie({ data: null, error: { code: "42501" } }).message, /accès n'est plus ouvert/);
  assert.match(resultatSaisie({ data: null, error: { code: "" } }).message, /connexion/);
  assert.match(resultatSaisie(null).message, /connexion/);
  // Les codes de la base (tâche 10) sont bien ceux-ci.
  const t10 = "supabase/migrations/20261212065940_acces_sous_traitant.sql";
  if (existsSync(join(racine, t10))) {
    const sql = lire(t10);
    const codesBase = [...sql.matchAll(/'code', '([a-z_]+)'/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(codesBase)].sort(), [...CODES].sort());
  }
});

await test("12. % saisi : même arrondi et mêmes bornes que l'écran du conducteur", () => {
  for (const v of [null, "", "abc", 0, 100, 101, -5, 49.5, 50.4, "50", "50 %", "33,3", " 12 ", Infinity, NaN, "1e2"]) {
    assert.equal(normaliserPourcentage(v), normaliserPourcentageSaisi(v), String(v));
  }
});

// ─── E. Consignes ───────────────────────────────────────────────────────────
await test("13. consignes : colonne lue et écrite par le circuit des chantiers, jamais dans donnees ; effacer = null", () => {
  assert.ok(COLONNES_LECTURE_CHANTIERS.split(",").map((s) => s.trim()).includes("consignes_sous_traitant"));
  assert.ok(COLONNES_CHANTIER.includes("consignes_sous_traitant"));
  const ligne = { id: "a", operation_id: "op", nom: "A", couleur: "#111111", statut: null, ordre: 0, donnees: {}, created_at: "2026-12-12T00:00:00Z", mode_execution: "sous_traite", consignes_sous_traitant: "Clés" };
  const o = depuisLigneChantier(ligne);
  assert.equal(o.consignes_sous_traitant, "Clés");
  assert.deepEqual(versChampsChantier(o).donnees, {});
  const connues = new Map([["a", ligne]]);
  assert.deepEqual(calculerEcritures(connues, [o]), { inserts: [], updates: [] }, "rien de changé : aucune écriture");
  const maj = calculerEcritures(connues, [{ ...o, ...validerConsignes("  Nouvelles\nconsignes ").champs }]);
  assert.deepEqual(maj.updates, [{ id: "a", patch: { consignes_sous_traitant: "Nouvelles\nconsignes" } }]);
  const efface = calculerEcritures(connues, [{ ...o, ...validerConsignes("   ").champs }]);
  assert.deepEqual(efface.updates, [{ id: "a", patch: { consignes_sous_traitant: null } }]);
  const sansCle = { ...o }; delete sansCle.consignes_sous_traitant;
  assert.deepEqual(calculerEcritures(connues, [sansCle]).updates, [], "objet qui ne connaît pas la colonne : rien d'effacé");
  assert.equal(validerConsignes("x".repeat(CONSIGNES_LONGUEUR_MAX + 1)).ok, false);
  assert.equal(brouillonConsignes({ consignes_sous_traitant: "Clés" }), "Clés");
  assert.equal(brouillonConsignes(null), "");
  const bloc = sansCommentaires(lire("src/Renovation/BlocExecutionChantier.jsx"));
  assert.match(bloc, /Consignes pour le sous-traitant/);
  assert.match(bloc, /const r = await onEnregistrer\(v\.champs\);[\s\S]*Consignes enregistrées/, "même circuit d'enregistrement que le réglage");
});

await test("14. migration additive : une colonne et sa contrainte, rien d'autre", () => {
  const sql = lire("supabase/migrations/20261212074514_chantiers_consignes_sous_traitant.sql").replace(/--.*$/gm, "").trim();
  const instructions = sql.split(";").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  assert.deepEqual(instructions, ["alter table public.chantiers add column if not exists consignes_sous_traitant text, add constraint chantiers_consignes_sous_traitant_longueur check (consignes_sous_traitant is null or char_length(consignes_sous_traitant) <= 4000)"]);
  assert.equal(CONSIGNES_LONGUEUR_MAX, 4000, "même limite à l'écran et en base");
});

await test("15. migration de droits : sous_traitant_chantier = version en base + le seul champ « consignes »", () => {
  const corps = (sql) => {
    const m = /\bas \$(function)?\$\n([\s\S]*?)\$(function)?\$/i.exec(sql);
    assert.ok(m, "corps de fonction trouvé");
    return m[2].split("\n").map((l) => l.replace(/\s+--.*$/, "").replace(/^\s*--.*$/, "")).join("\n").replace(/\s+/g, " ").trim();
  };
  const prod = lire("scripts/fixtures/sous-traitant-chantier-prod-20261212.sql");
  const mig = lire("supabase/migrations/20261212092631_sous_traitant_chantier_consignes.sql");
  const attendu = corps(prod)
    .replace("c.montant_sous_traite_ht, c.archive_le into v_c", "c.montant_sous_traite_ht, c.archive_le, c.consignes_sous_traitant into v_c")
    .replace("'archive', v_c.archive_le is not null, 'ouvrages_etat'", "'archive', v_c.archive_le is not null, 'consignes', nullif(btrim(v_c.consignes_sous_traitant), ''), 'ouvrages_etat'");
  assert.notEqual(attendu, corps(prod), "les deux ajouts ont trouvé leur place");
  assert.equal(corps(mig), attendu);
  const code = mig.replace(/--.*$/gm, "");
  assert.match(code, /create or replace function public\.sous_traitant_chantier\(p_chantier_id text\)\s+returns jsonb\s+language plpgsql\s+stable\s+security definer\s+set search_path = ''/);
  assert.equal((code.match(/create or replace function/g) || []).length, 1, "une seule fonction touchée");
  assert.ok(!/create (table|policy|view)|alter (table|policy)|drop |grant (select|insert|update|delete)|invest_dossier_etapes/i.test(code), "rien d'autre");
  assert.match(code, /revoke all on function public\.sous_traitant_chantier\(text\) from public, anon;\s*grant execute on function public\.sous_traitant_chantier\(text\) to authenticated;/);
  assert.match(code, /raise exception 'Accès refusé' using errcode = '42501'/);
});

// ─── Rendu réel des écrans ──────────────────────────────────────────────────
const require = createRequire(import.meta.url);
await test("16. écrans rendus (esbuild + react-dom/server) : aucun chiffre Profero, « à confirmer », messages d'état, archivés marqués", async () => {
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-espace-sous-traitant");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "ecran.mjs");
  const r = await esbuild.build({
    entryPoints: [join(racine, "src/SousTraitant/EspaceSousTraitantEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", metafile: true, resolveExtensions: [".jsx", ".js", ".mjs", ".json"],
    plugins: [{ name: "interdit-supabase", setup(b) { b.onResolve({ filter: /supabase/ }, (a) => ({ errors: [{ text: `import interdit dans l'affichage : ${a.path}` }] })); } }],
  });
  const fichiers = Object.keys(r.metafile.inputs).map((x) => x.replace(/\\/g, "/").replace(/^.*src\//, "")).sort();
  // 17/12/2026 : l'affichage n'emploie plus que les classes du cadre (plus de palette importée).
  assert.deepEqual(fichiers, ["Portail/portailVue.mjs", "SousTraitant/EspaceSousTraitantEcran.jsx", "SousTraitant/espaceSousTraitantVue.mjs"]);
  const M = await import(`file://${sortie.replace(/\\/g, "/")}?t=${Date.now()}`);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const actions = { ouvrirChantier() {}, retour() {}, recharger() {}, ouvrirPlan() {}, saisirAvancement: async () => ({ ok: true }), deconnexion() {} };
  const html = (el) => renderToStaticMarkup(el).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/<style>[\s\S]*?<\/style>/g, "");
  const visible = (h) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const liste = visible(html(React.createElement(M.ListeChantiers, { liste: listeChantiers({ data: LISTE, error: null }), actions })));
  const fiche = visible(html(React.createElement(M.FicheChantier, { fiche: ficheChantier({ data: CHANTIER, error: null }), actions })));
  for (const v of VALEURS_PIEGES) { assert.ok(!liste.includes(v), `liste : ${v}`); assert.ok(!fiche.includes(v), `fiche : ${v}`); }
  assert.ok(liste.includes("Chantiers archivés") && liste.includes("Archivé") && liste.indexOf("Maison Fictive") < liste.indexOf("Ancien Fictif"));
  for (const t of ["1 rue de l'Exemple", "Du 04/01/2027 au 15/01/2027", "13 500,00 € HT", "Clés chez le voisin.", "RDC", "Peinture", "120,5 m²", "50 %", "à confirmer", "Enduit"]) assert.ok(fiche.includes(t), `fiche : ${t}`);
  assert.ok(!/€/.test(fiche.replace("13 500,00 € HT", "")), "un seul montant en euros : son contrat");
  const aVerifier = visible(html(React.createElement(M.FicheChantier, { fiche: ficheChantier({ data: { ...CHANTIER, ouvrages_etat: "a_verifier_par_profero", ouvrages: null }, error: null }), actions })));
  assert.ok(aVerifier.includes("en cours de vérification par Profero") && !aVerifier.includes("Peinture"));
  const erreur = visible(html(React.createElement(M.ListeChantiers, { liste: listeChantiers({ data: null, error: { message: "x" } }), actions })));
  assert.ok(erreur.includes("Impossible de charger vos chantiers") && !/Aucun chantier/.test(erreur), "erreur jamais présentée comme « aucun chantier »");
  const vide = visible(html(React.createElement(M.ListeChantiers, { liste: listeChantiers({ data: [], error: null }), actions })));
  assert.ok(vide.includes("Aucun chantier ne vous est confié"));
  const archive = html(React.createElement(M.FicheChantier, { fiche: ficheChantier({ data: { ...CHANTIER, archive: true }, error: null }), actions }));
  assert.ok(!/type="range"/.test(archive) && visible(archive).includes("saisie de l'avancement est fermée"));
  const ouvert = html(React.createElement(M.FicheChantier, { fiche: ficheChantier({ data: CHANTIER, error: null }), actions }));
  assert.equal((ouvert.match(/type="range"/g) || []).length, 2, "un curseur par ouvrage");
  // Vouvoiement : aucun tutoiement dans l'espace.
  assert.ok(!/(?<![\p{L}])(tu|toi|ton|ta|tes)(?![\p{L}])/iu.test(liste + fiche + aVerifier + erreur + vide));
});

// ─── F. Habillage Rénovation (demande de François du 17/12/2026) ────────────
await test("17. héro en haut de chaque écran, avec le logo du GROUPE Profero ; style Rénovation ; cibles tactiles ≥ 44 px", () => {
  const CADRE = lire("src/SousTraitant/CadreSousTraitant.jsx");
  const cadre = sansCommentaires(CADRE);
  // Héro = bandeau commun des pages Rénovation, logo du groupe (pas celui de la Rénovation ni d'Invest).
  assert.match(cadre, /import \{ MobileHero, CARD_SHADOW, HERO \} from "\.\.\/mobileUI";/);
  assert.match(cadre, /<MobileHero accent=\{OR\} logo=\{LOGO_GROUPE_H\}/, "héro avec le logo du groupe");
  assert.ok(!/LOGO_(RENO|INVEST|PLAN|ENERGIE)_/.test(cadre), "aucun autre logo");
  assert.match(lire("src/constants.js"), /export const LOGO_GROUPE_H = "\/logos\/groupe-profero-h\.png";/);
  assert.ok(existsSync(join(racine, "public/logos/groupe-profero-h.png")), "fichier du logo présent");
  // Le héro est rendu AVANT le contenu, dans la colonne de la page.
  assert.ok(cadre.indexOf("<MobileHero") < cadre.indexOf("{children}"), "héro en haut");
  // Couleurs et polices : charte Rénovation (aucune palette bleu nuit, aucun code couleur recopié hors blanc).
  assert.match(cadre, /from "\.\.\/Renovation\/charteDocProfero\.mjs";/);
  assert.ok(!/CHARTE_NUIT/.test(cadre + ECRAN + lire("src/SousTraitant/EnvoisSousTraitant.jsx")), "plus de fond bleu nuit uni");
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(sansCommentaires(ECRAN) + sansCommentaires(lire("src/SousTraitant/EnvoisSousTraitant.jsx"))), "écrans : aucune couleur en dur");
  // Tous les écrans de l'espace passent par ce cadre.
  const espace = sansCommentaires(ESPACE);
  assert.equal((espace.match(/<Cadre\b/g) || []).length, 7, "connexion, mot de passe, lien expiré, refus, erreur, chargement, espace");
  assert.match(espace, /onRetour=\{chantierId \? actions\.retour : null\} onQuitter=\{onDeconnexion\}/);
  assert.match(espace, /sousTitre=\{!chantierId && moi\?\.nom \? `Bonjour \$\{moi\.nom\}` : null\}/, "« Bonjour » dans le héro");
  assert.match(espace, /const surtitre = moi\?\.entreprise \? `Profero Rénovation · \$\{moi\.entreprise\}` : "Profero Rénovation";/, "entreprise dans le héro");
  // Téléphone : boutons et champs de 44 px au moins, aucun débordement horizontal.
  const M = /export const CSS_ESPACE_SOUS_TRAITANT = `([\s\S]*?)`;/.exec(CADRE);
  assert.ok(M, "feuille de style trouvée");
  const css = M[1].replace(/\$\{[^}]*\}/g, "VALEUR");   // valeurs interpolées (jetons de la charte) neutralisées
  const regle = (sel) => (new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`).exec(css) || [])[1] || "";
  const px = (r, prop) => Number((new RegExp(`(?:^|;)${prop}:(\\d+)px`).exec(r) || [])[1]);
  for (const sel of [".st-btn", ".st-btn-hero", ".st-input", ".st-plan", ".st-chantier", ".st-pct", ".st-retirer-photo"]) {
    const r = regle(sel);
    assert.ok(r, `${sel} : règle présente`);
    const h = Math.max(px(r, "min-height") || 0, px(r, "height") || 0);
    assert.ok(h >= 44, `${sel} : ${h} px`);
  }
  assert.ok(px(regle(".st-input"), "font-size") >= 16, "champs en 16 px (pas de zoom automatique)");
  assert.match(regle(".st-racine"), /overflow-x:hidden/);
  assert.match(css, /\.st-racine \*,\.st-racine \*::before,\.st-racine \*::after\{box-sizing:border-box\}/);
});

console.log(`\n${n}/${total} vérifications OK (espace sous-traitant, tâche 12)`);
