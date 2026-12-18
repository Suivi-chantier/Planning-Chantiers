// Vérification de l'organisation de l'espace client (lancement du portail, tâche 4l : maquettes du 17/12/2026,
// validées par Matthieu : « Oui, mets en place avec le bouton fixe et la date »).
//
//   node scripts/verif-portail-hierarchie.mjs
//
// Contrôle sans réseau, sans base et sans dépendance : module pur hierarchieVue.mjs (avec les vrais blocs
// d'ouEnEstLeProjet) et lecture du code des écrans. On vérifie :
//   - la phrase d'en-tête pour chaque état du projet (en cours, dernière étape, inconnu, pas commencé, entre deux
//     étapes, terminé, arrêté, erreur de lecture) ;
//   - « Dernière mise à jour le JJ/MM/AAAA » : la plus récente des étapes du dossier montré, jour de Paris ; date
//     absente, illisible ou colonne manquante → rien (jamais une date inventée ni la date du jour) ;
//   - « À faire de votre côté » pour chaque cas (pièces, actions, informations, étape qui attend le client,
//     proposition, message), « rien à faire », incertitude jamais présentée comme « rien », accompagnement terminé ;
//   - les accords singulier / pluriel ;
//   - la répartition des rubriques (aucune perdue), le prénom du bouton fixe ;
//   - les règles d'écran : bouton fixe jamais en lecture seule, sur ordinateur ni pendant la présentation de première
//     connexion ; numéro du conseiller écrit en toutes lettres ; anciens composants retirés.
// Exemples issus des tests, données fictives.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import {
  TEXTES_HIERARCHIE as TH, phraseSituation, derniereMiseAJour, aFaireClient, hierarchieEspace, prenomConseiller, PREPARE, ACTIONS,
} from "../src/Portail/hierarchieVue.mjs";
import { ouEnEstLeProjet } from "../src/Portail/ouEnEst.mjs";
import { rubriquesEspace } from "../src/Portail/rubriquesVue.mjs";
import { etatSection, libelleEtape } from "../src/Portail/portailVue.mjs";
import { CLES_ETAPES } from "../src/Invest/dossiers/parcours.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (r) => readFileSync(join(racine, r), "utf8");
const sansCommentaires = (s) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const MODULE = sansCommentaires(lire("src/Portail/hierarchieVue.mjs"));
const ECRAN = sansCommentaires(lire("src/Portail/PortailEcran.jsx"));
const CARTE = sansCommentaires(lire("src/Portail/CarteConseillerEcran.jsx"));
const cas = [];
const test = (n, f) => cas.push([n, f]);

// ── Données fictives (exemple issu des tests, données fictives) ──────────────────────────────────
const S = (lignes, erreur = null) => etatSection({ data: lignes, error: erreur });
const JOUR = "2026-12-17";
const D1 = { id: "d1", libelle: "Dossier fictif", statut: "actif", date_ouverture: "2026-09-01" };
const etape = (cle, statut, extra = {}) => ({ id: `${cle}-${statut}`, dossier_id: "d1", etape: cle, statut, ...extra });
const parcours = (statuts, extra = () => ({})) => CLES_ETAPES.map((cle, i) => etape(cle, statuts[i] ?? "a_venir", extra(cle, i)));
const PIECES_VIDES = { etat: "pret", demandees: [], depots: [] };
const INFOS_ENVOYEES = { etat: "pret", reponses: Object.fromEntries(["foyer", "flux", "patrimoine", "dettes", "objectifs"].map((s) => [s, { section: s, statut: "soumis" }])) };
const INFOS_RIEN = { etat: "pret", reponses: {} };
const CONSEILLER = S([{ nom_complet: "Camille Fictive", telephone: "06 00 00 00 01" }]);
const blocsDe = (o = {}) => ouEnEstLeProjet({ dossiers: S([D1]), etapes: S(parcours(["en_cours"])), taches: S([]), pieces: PIECES_VIDES, infos: INFOS_ENVOYEES,
  aujourdhui: JOUR, conseiller: CONSEILLER, ...o });
const g = (t) => `«\u00a0${t}\u00a0»`;

// ── A. Phrase d'en-tête ───────────────────────────────────────────────────────────────────────────
test("1. phrase d'en-tête, étape en cours : « Votre projet en est à l'étape « … ». Prochaine étape : « … ». »", () => {
  const p = phraseSituation(blocsDe());
  assert.equal(p, `Votre projet en est à l'étape ${g(libelleEtape("signature"))}. Prochaine étape\u00a0: ${g(libelleEtape("collecte"))}.`);
  const rech = phraseSituation(blocsDe({ etapes: S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "en_cours"])) }));
  assert.ok(rech.startsWith(`Votre projet en est à l'étape ${g(libelleEtape("recherche"))}.`), rech);
});
test("2. phrase d'en-tête, dernière étape : « C'est la dernière étape de votre accompagnement. »", () => {
  const p = phraseSituation(blocsDe({ etapes: S(parcours([...Array(10).fill("terminee"), "en_cours"])) }));
  assert.equal(p, `Votre projet en est à l'étape ${g(libelleEtape(CLES_ETAPES.at(-1)))}. ${TH.derniereEtape}`);
});
test("3. phrase d'en-tête, autres états : titre du bloc (jamais « en est à l'étape » sans étape), suite seulement si connue", () => {
  const etats = {
    pasCommence: blocsDe({ etapes: S(parcours([])) }),
    sansDossier: blocsDe({ dossiers: S([]), etapes: S([]) }),
    entreDeux: blocsDe({ etapes: S(parcours(["terminee"])) }),
    termine: blocsDe({ etapes: S(parcours(Array(11).fill("terminee"))) }),
    clos: blocsDe({ dossiers: S([{ ...D1, statut: "clos" }]) }),
    arrete: blocsDe({ dossiers: S([{ ...D1, statut: "abandonne" }]) }),
    inconnu: blocsDe({ etapes: S([etape("etape_future_x", "en_cours")]) }),
  };
  for (const [k, blocs] of Object.entries(etats)) {
    const p = phraseSituation(blocs);
    assert.ok(typeof p === "string" && p.length > 0, `${k} : une phrase`);
    assert.ok(!p.includes("en est à l'étape"), `${k} : pas d'étape inventée (${p})`);
    assert.ok(p.startsWith(blocs[0].titre.replace(/[.\s]+$/, "")) && !/\.\./.test(p), `${k} : ${p}`);
    assert.ok(!/etape_future_x|undefined|null/.test(p), `${k} : aucune clé technique`);
  }
  assert.equal(phraseSituation(etats.pasCommence), `Votre projet va bientôt démarrer. Prochaine étape\u00a0: ${g(libelleEtape("signature"))}.`);
  assert.equal(phraseSituation(etats.entreDeux), `Votre conseiller prépare la suite. Prochaine étape\u00a0: ${g(libelleEtape("collecte"))}.`);
  assert.equal(phraseSituation(etats.termine), "Toutes les étapes sont terminées.");
  assert.equal(phraseSituation(etats.arrete), "Votre accompagnement est arrêté.");
});
test("4. phrase d'en-tête : erreur de lecture ou aucun bloc → null (l'écran garde sa phrase générique, jamais un faux progrès)", () => {
  assert.equal(phraseSituation(blocsDe({ etapes: S(null, { message: "x" }) })), null);
  assert.equal(phraseSituation(blocsDe({ dossiers: S(null, { message: "x" }) })), null);
  for (const v of [[], null, undefined, [{}], [{ etat: "en_cours" }]]) assert.equal(phraseSituation(v), null, JSON.stringify(v));
});

// ── A. Date de mise à jour ────────────────────────────────────────────────────────────────────────
test("5. « Dernière mise à jour le JJ/MM/AAAA » : la plus récente des étapes du dossier montré, au jour de Paris", () => {
  const et = S([etape("signature", "terminee", { updated_at: "2026-12-10T07:07:33.165515+00:00" }), etape("collecte", "en_cours", { updated_at: "2026-12-16T09:10:00+00:00" }),
    { id: "x", dossier_id: "autre", etape: "analyse", statut: "en_cours", updated_at: "2026-12-17T08:00:00+00:00" }]);
  const blocs = blocsDe({ etapes: et });
  assert.equal(derniereMiseAJour(et, blocs), "Dernière mise à jour le 16/12/2026", "dossier montré seulement");
  assert.equal(derniereMiseAJour(et), "Dernière mise à jour le 17/12/2026", "sans blocs : toutes les étapes reçues");
  // 23 h 30 à Paris le 16/12 (22 h 30 UTC) : le jour affiché est celui de Paris.
  assert.equal(derniereMiseAJour(S([etape("signature", "en_cours", { updated_at: "2026-12-16T23:30:00+00:00" })])), "Dernière mise à jour le 17/12/2026");
  assert.equal(derniereMiseAJour(S([etape("signature", "en_cours", { updated_at: "2026-06-30T22:30:00Z" })])), "Dernière mise à jour le 01/07/2026", "heure d'été");
  assert.equal(derniereMiseAJour(S([etape("signature", "en_cours", { updated_at: "2026-12-10T07:07:33.165515+00:00" })])), "Dernière mise à jour le 10/12/2026", "microsecondes de Postgres");
});
test("6. date absente, illisible, colonne manquante, erreur, chargement : RIEN (null), jamais une date inventée ni la date du jour", () => {
  for (const [nom, s] of [["colonne absente", S(parcours(["en_cours"]))], ["date nulle", S([etape("signature", "en_cours", { updated_at: null })])],
    ["date illisible", S([etape("signature", "en_cours", { updated_at: "pas une date" })])], ["date numérique", S([etape("signature", "en_cours", { updated_at: 1765000000000 })])],
    ["aucune étape", S([])], ["erreur", S(null, { message: "x" })], ["chargement", undefined], ["vide", null]])
    assert.equal(derniereMiseAJour(s, blocsDe()), null, nom);
  const autre = S([{ id: "x", dossier_id: "autre", etape: "analyse", statut: "en_cours", updated_at: "2026-12-17T08:00:00Z" }]);
  assert.equal(derniereMiseAJour(autre, blocsDe()), null, "seulement un autre dossier que celui montré : rien");
  assert.ok(!/Date\.now|new Date\(\)/.test(MODULE), "aucune horloge dans le module");
});

// ── B. « À faire de votre côté » ──────────────────────────────────────────────────────────────────
const RECHERCHE = S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "en_cours"]));
const prop = (id, etat_reponse) => ({ id, etat_reponse });
const msg = (id, auteur, lu = null) => ({ id, auteur, lu_client_le: lu });
test("7. à faire : pièces, actions, informations (seulement quand l'étape les demande), étape qui attend le client — chacun avec son bouton", () => {
  const pieces = aFaireClient({ blocs: blocsDe({ etapes: RECHERCHE, pieces: { etat: "pret", demandees: [{ id: "p1", label: "Pièce fictive" }], depots: [] } }) });
  assert.equal(pieces.etat, "a_faire");
  assert.deepEqual(pieces.lignes.map((l) => [l.cle, l.ancre]), [["pieces", "pc-pieces"]]);
  assert.ok(pieces.lignes[0].texte.includes("1 document") && pieces.lignes[0].lien);
  const taches = aFaireClient({ blocs: blocsDe({ etapes: RECHERCHE, taches: S([{ id: "t1", dossier_id: "d1", action_title: "Action fictive", status: "a_faire", due_date: "2026-12-20" }]) }) });
  assert.deepEqual(taches.lignes.map((l) => l.cle), ["taches"]);
  const collecte = aFaireClient({ blocs: blocsDe({ etapes: S(parcours(["terminee", "en_cours"])), infos: INFOS_RIEN }) });
  assert.ok(collecte.lignes.some((l) => l.cle === "infos" && l.ancre === "pc-infos" && l.lien === "Compléter vos informations"), "collecte : informations à compléter");
  const recherche = aFaireClient({ blocs: blocsDe({ etapes: RECHERCHE, infos: INFOS_RIEN }) });
  assert.equal(recherche.etat, "rien", "hors collecte : informations facultatives, pas « à faire »");
  const agir = aFaireClient({ blocs: blocsDe({ etapes: S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "en_cours"], (c, i) => ({ client_doit_agir: i === 5 }))) }) });
  assert.equal(agir.etat, "a_faire");
  assert.deepEqual(agir.lignes.map((l) => [l.ancre, l.lien]), [["pc-conseiller", "Contacter votre conseiller"]]);
  for (const r of [pieces, taches, collecte, agir]) for (const l of r.lignes) assert.ok(l.texte && l.ancre && l.lien, `bouton présent : ${l.cle}`);
});
test("8. à faire : proposition qui attend une réponse et nouveau message du conseiller ; jamais une proposition répondue ni un message du client ou déjà lu", () => {
  const blocs = blocsDe({ etapes: RECHERCHE });
  const r = aFaireClient({ blocs, propositions: S([prop("o1", "en_attente"), prop("o2", "repondue"), prop("o3", "sans_reponse")]),
    messages: S([msg("m1", "profero"), msg("m2", "client"), msg("m3", "profero", "2026-12-16T10:00:00Z")]) });
  assert.equal(r.etat, "a_faire");
  assert.deepEqual(r.lignes.map((l) => [l.cle, l.ancre, l.lien, l.texte]), [
    ["propositions", "pc-propositions", "Répondre", "1 proposition attend votre réponse"],
    ["messages", "pc-messages", "Lire le message", "1 nouveau message de votre conseiller"]]);
  assert.equal(r.note, null);
  // Lectures en erreur ou en chargement : rien n'est inventé.
  assert.equal(aFaireClient({ blocs, propositions: S(null, { message: "x" }), messages: undefined }).etat, "rien");
  assert.equal(aFaireClient({ blocs, propositions: S([prop("o2", "repondue")]), messages: S([msg("m2", "client")]) }).etat, "rien");
});
test("9. accords singulier / pluriel", () => {
  const blocs = blocsDe({ etapes: RECHERCHE });
  const deux = aFaireClient({ blocs, propositions: S([prop("a", "en_attente"), prop("b", "en_attente")]), messages: S([msg("m1", "profero"), msg("m2", "profero"), msg("m3", "profero")]) });
  assert.deepEqual(deux.lignes.map((l) => [l.texte, l.lien]), [["2 propositions attendent votre réponse", "Répondre"], ["3 nouveaux messages de votre conseiller", "Lire les messages"]]);
  assert.equal(TH.bientotVoir(1), "Voir la rubrique à venir");
  assert.equal(TH.bientotVoir(2), "Voir les 2 rubriques à venir");
  assert.equal(TH.bientotVoir(6), "Voir les 6 rubriques à venir");
  const deuxPieces = aFaireClient({ blocs: blocsDe({ etapes: RECHERCHE, pieces: { etat: "pret", demandees: [{ id: "p1" }, { id: "p2" }], depots: [] } }) });
  assert.ok(/^2 documents /.test(deuxPieces.lignes[0].texte), deuxPieces.lignes[0].texte);
});
test("10. rien à faire : une ligne « Rien à faire pour le moment : votre conseiller s'en occupe. »", () => {
  const r = aFaireClient({ blocs: blocsDe({ etapes: RECHERCHE }) });
  assert.deepEqual(r, { etat: "rien", texte: "Rien à faire pour le moment : votre conseiller s'en occupe." });
  assert.equal(aFaireClient({ blocs: blocsDe({ dossiers: S([]), etapes: S([]) }) }).etat, "rien", "dossier en préparation : le conseiller s'en occupe");
});
test("11. on ne sait pas : texte d'incertitude, JAMAIS « rien à faire » ; avec d'autres lignes, l'incertitude reste écrite", () => {
  const err = aFaireClient({ blocs: blocsDe({ etapes: RECHERCHE, pieces: { etat: "erreur" } }) });
  assert.equal(err.etat, "inconnu");
  assert.ok(err.texte && err.texte !== TH.rien);
  const ch = aFaireClient({ blocs: blocsDe({ etapes: S(parcours(["terminee", "en_cours"])), infos: { etat: "chargement" } }) });
  assert.ok(["verification", "inconnu"].includes(ch.etat) && ch.texte !== TH.rien, JSON.stringify(ch));
  const mix = aFaireClient({ blocs: blocsDe({ etapes: RECHERCHE, pieces: { etat: "erreur" } }), propositions: S([prop("o1", "en_attente")]) });
  assert.equal(mix.etat, "a_faire");
  assert.deepEqual(mix.note, { etat: "inconnu", texte: err.texte }, "incertitude gardée sous les lignes");
});
test("12. accompagnement terminé ou arrêté, ou lecture impossible : pas de bloc (« aucun »), sauf ce qui attend vraiment le client", () => {
  for (const d of [{ ...D1, statut: "clos" }, { ...D1, statut: "abandonne" }]) assert.deepEqual(aFaireClient({ blocs: blocsDe({ dossiers: S([d]) }) }), { etat: "aucun" });
  assert.deepEqual(aFaireClient({ blocs: blocsDe({ etapes: S(null, { message: "x" }) }) }), { etat: "aucun" });
  assert.deepEqual(aFaireClient(), { etat: "aucun" });
  assert.equal(aFaireClient({ blocs: blocsDe({ dossiers: S([{ ...D1, statut: "clos" }]) }), messages: S([msg("m1", "profero")]) }).etat, "a_faire", "un message non lu reste à lire");
});

// ── Répartition des rubriques, prénom du bouton fixe ─────────────────────────────────────────────
test("13. répartition : aucune rubrique perdue ni doublée ; « Préparé pour vous » = seulement ce qui a du contenu ; actions juste après l'avancement", () => {
  const VIDES = { client: { prenom: "Alice" }, dossiers: S([D1]), etapes: RECHERCHE, taches: S([]), documents: S([]), evenements: S([]), conseiller: CONSEILLER,
    recherche: S([{}]), biens: S([]), propositions: S([]), messages: S([]) };
  const plein = { ...VIDES, taches: S([{ id: "t1", dossier_id: "d1", action_title: "Action fictive", status: "a_faire", due_date: "2026-12-20" }]),
    biens: S([{ id: "b1", type_bien: "Appartement", ville: "Villetest", statut: "propose" }]), propositions: S([{ id: "o1", titre: "Proposition fictive", etat_reponse: "en_attente" }]),
    documents: S([{ id: "doc1", libelle: "Document fictif" }]), actualites: { etat: "pret", articles: [] } };
  for (const espace of [VIDES, plein]) {
    const pieces = espace === plein ? { etat: "pret", demandees: [{ id: "p1" }], depots: [] } : PIECES_VIDES;
    const blocs = ouEnEstLeProjet({ ...espace, pieces, infos: INFOS_RIEN, aujourdhui: JOUR });
    const plan = rubriquesEspace({ espace, infos: INFOS_RIEN, pieces, aujourdhui: JOUR, blocs });
    const h = hierarchieEspace(plan);
    const places = [...h.actions, ...h.prepare, ...h.infos, ...h.autres, ...plan.ordre.filter((c) => ["projet", "conseiller", "messages"].includes(c)), ...(h.actualites ? ["actualites"] : [])];
    assert.deepEqual([...places].sort(), [...plan.ordre].sort(), "chaque rubrique a une place, une seule");
    for (const c of h.prepare) assert.ok(["contenu", "attente"].includes(plan.groupes[c]) && PREPARE.includes(c), c);
    for (const c of h.actions) assert.ok(ACTIONS.includes(c) && plan.groupes[c] === "attente", c);
    if (espace === plein) {
      assert.deepEqual(h.prepare, ["biens", "propositions", "documents"], "ordre de « Préparé pour vous »");
      assert.deepEqual(h.actions, ["pieces", "taches"]);
      assert.equal(h.actualites, true);
    } else assert.deepEqual(h.prepare, [], "rien de préparé : pas de rubrique « Préparé pour vous »");
  }
  assert.deepEqual(hierarchieEspace(), { actions: [], prepare: [], infos: [], autres: [], actualites: false });
});
test("14. bouton fixe : « Contacter <prénom> », sinon « Contacter votre conseiller »", () => {
  assert.equal(TH.contacter(prenomConseiller("Matthieu Fumoleau")), "Contacter Matthieu");
  assert.equal(TH.contacter(prenomConseiller("  Camille   Fictive ")), "Contacter Camille");
  for (const v of ["", "   ", null, undefined, "06 00 00 00 00", 42]) assert.equal(TH.contacter(prenomConseiller(v)), "Contacter votre conseiller", String(v));
});

// ── Règles d'écran (lecture du code) ──────────────────────────────────────────────────────────────
test("15. bouton fixe : jamais en lecture seule (aperçu), sur ordinateur, pendant la première connexion, ni sans moyen de contact ; espace en bas de page ; accessible", () => {
  assert.match(ECRAN, /const avecFixe = !lectureSeule && !large && !accueilOuvert && c\?\.etat === "pret" && !!\(c\.rdv \|\| c\.telephone \|\| c\.whatsapp \|\| ecrire\);/);
  assert.match(ECRAN, /\{avecFixe && <ContactFixe section=\{espace\.conseiller\} ecrire=\{ecrire\} \/>\}/);
  assert.equal((ECRAN.match(/<ContactFixe\b/g) || []).length, 1, "un seul bouton fixe, dans la mise en page téléphone");
  const debutLarge = ECRAN.indexOf("if (large) {");
  const large = ECRAN.slice(debutLarge, ECRAN.indexOf("\n  return (", debutLarge));
  assert.match(large, /pc-col-laterale/, "mise en page ordinateur lue en entier");
  assert.ok(!large.includes("ContactFixe"), "jamais sur ordinateur");
  assert.match(ECRAN, /<EspaceClientEcran \{\.\.\.props\} accueilOuvert=\{avecAccueil\} \/>/, "masqué pendant la présentation de première connexion");
  assert.match(ECRAN, /cadre\.classList\.add\("pc-avec-fixe"\)/, "espace réservé en bas de page");
  assert.match(ECRAN, /\.pc-racine\.pc-avec-fixe\{padding-bottom:calc\(/);
  assert.match(ECRAN, /@media \(min-width:600px\)\{\.pc-fixe,\.pc-fixe-voile\{display:none\}/, "téléphone seulement");
  const fixe = ECRAN.slice(ECRAN.indexOf("function ContactFixe"), ECRAN.indexOf("function introAccueil"));
  for (const [re, quoi] of [[/role="dialog" aria-modal="true" aria-labelledby=\{titreId\}/, "fenêtre de dialogue nommée"], [/ev\.key === "Escape"/, "Échap ferme"],
    [/ev\.key !== "Tab"/, "focus gardé dans la feuille"], [/elements\(\)\[0\]\?\.focus\(\)/, "focus au premier choix"], [/refBouton\.current\?\.focus/, "focus rendu au bouton"],
    [/\{TH\.fermer\}/, "bouton Fermer"], [/aria-haspopup="dialog"/, "bouton annoncé"], [/setSaisie/, "masqué pendant une saisie"]])
    assert.match(fixe, re, quoi);
  assert.ok(!/actions|onEnvoyer|rpc|fetch/.test(fixe), "aucune écriture : liens et navigation seulement");
  assert.match(lire("src/Invest/crm/ApercuClient.jsx"), /<EspaceClientEcran [^>]*lectureSeule=\{true\}/, "aperçu en lecture seule");
});
test("16. conseiller compact : numéro écrit en toutes lettres ; « Prendre rendez-vous » principal puis Appeler, WhatsApp, Écrire (vers les messages)", () => {
  const carte = CARTE.slice(CARTE.indexOf("export default function CarteConseiller"));
  assert.match(carte, /\{c\.telephone && <div className="pc-cons-tel">\{c\.telephone\.texte\}<\/div>\}/, "numéro écrit");
  const boutons = CARTE.slice(CARTE.indexOf("export function BoutonsContact"), CARTE.indexOf("export function Portrait"));
  const ordre = ["T.prendreRdv", "T.appeler", "T.whatsapp", "T.ecrire"].map((t) => boutons.indexOf(t));
  assert.ok(ordre.every((i, k) => i > 0 && (k === 0 || i > ordre[k - 1])), "ordre des boutons");
  assert.match(boutons, /pc-btn pc-btn-or pc-cons-rdv/, "rendez-vous en bouton principal");
  assert.match(boutons, /href="#pc-messages"/, "Écrire mène aux messages");
  assert.match(ECRAN, /const ecrire = !lectureSeule && /, "Écrire : jamais dans l'aperçu");
});
test("17. organisation à l'écran : ordre téléphone A → H, deux colonnes sur ordinateur ; anciens composants retirés", () => {
  const tel = ECRAN.slice(ECRAN.lastIndexOf("return (\n    <main className=\"pc-main\""));
  const pos = ["{entete}", "{debut}", 'rubrique("conseiller")', 'rubrique("messages")', "rubriques(h.infos)", "{actualites}", "{bientot}"].map((x) => tel.indexOf(x));
  assert.ok(pos.every((i, k) => i > 0 && (k === 0 || i > pos[k - 1])), `ordre téléphone : ${pos}`);
  const debut = ECRAN.slice(ECRAN.indexOf("const debut = ("), ECRAN.indexOf("const actualites ="));
  const pd = ["<AFaire", "<CarteAvancement", "rubriques(h.actions)", "TH.prepareTitre", "rubriques(h.prepare)", "rubriques(h.autres)"].map((x) => debut.indexOf(x));
  assert.ok(pd.every((i, k) => i > 0 && (k === 0 || i > pd[k - 1])), `ordre du début : ${pd}`);
  const large = ECRAN.slice(ECRAN.indexOf("if (large) {"), ECRAN.lastIndexOf("return (\n    <main className=\"pc-main\""));
  assert.ok(large.indexOf("{debut}") < large.indexOf("{actualites}") && large.indexOf("{actualites}") < large.indexOf("<aside"), "colonne gauche : A à D puis actualités");
  const droite = large.slice(large.indexOf("<aside"));
  const pr = ['rubrique("conseiller")', 'rubrique("messages")', "rubriques(h.infos)", "{bientot}"].map((x) => droite.indexOf(x));
  assert.ok(pr.every((i, k) => i > 0 && (k === 0 || i > pr[k - 1])), "colonne droite : conseiller, messages, vos informations, bientôt");
  for (const ancien of ["function OuEnEst(", "function CarteProjet(", "colonnesEspace", "Où en est votre projet ?", "function BientotCompact"]) assert.ok(!ECRAN.includes(ancien), `retiré : ${ancien}`);
  assert.ok(!lire("src/Portail/rubriquesVue.mjs").includes("export function colonnesEspace"), "colonnesEspace retirée (plus utilisée)");
  assert.ok(!/MAQUETTE|contact-fixe/.test(ECRAN + CARTE + MODULE), "plus aucune trace du code de maquette");
});
test("18. module pur, façade, branchement, journal", () => {
  assert.ok(!/supabase|fetch\(|\bwindow\.|\bdocument\.|localStorage|Date\.now/.test(MODULE), "module pur");
  assert.deepEqual([...MODULE.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["./portailVue.mjs"]);
  assert.equal(lire("src/Portail/hierarchieVue.js").trim(), 'export * from "./hierarchieVue.mjs";', "façade .js");
  assert.ok(existsSync(join(racine, "supabase/migrations/20261218120000_portail_etapes_date_mise_a_jour.sql")), "migration de la date");
  assert.match(lire(".github/workflows/verifications.yml"), /run: node scripts\/verif-portail-hierarchie\.mjs/);
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Espace client Invest : nouvelle organisation, l'essentiel d'abord/);
  assert.match(lire(".claude/skills/portail-client/SKILL.md"), /17\/12\/2026[^\n]*validé[^\n]*par Matthieu|validé[^\n]*par Matthieu[^\n]*17\/12\/2026/);
});

let ok = 0;
for (const [nom, f] of cas) {
  try { f(); ok++; console.log(`  ✔ ${nom}`); } catch (e) { console.log(`  ✘ ${nom}\n      ${e.message.split("\n")[0]}`); process.exitCode = 1; }
}
console.log(`\n${ok}/${cas.length} contrôles conformes`);
