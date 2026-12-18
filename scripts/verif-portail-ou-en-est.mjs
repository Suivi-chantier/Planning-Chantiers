#!/usr/bin/env node
// Vérifie l'accueil « Où en est votre projet ? » de l'espace client (/espace-client, tâche 5 du
// projet portail client Invest v2) : textes par étape, étape inconnue lisible, cas « rien en cours »
// distincts, qui agit, aucun mot interdit, rendu identique dans l'aperçu en lecture seule.
// Lancement 4c : frise d'avancement « Étape N sur M » (friseVue.mjs) et repères de la liste « Votre projet ».
// Lancement 4l (organisation validée par Matthieu le 17/12/2026) : « qui agit » s'affiche en tête de page dans
// « À faire de votre côté » ; l'étape, la frise et la liste des étapes (repliée) dans « Votre avancement ». Le haut
// de page contrôlé ici = ces deux blocs, dans cet ordre.
// Tâche 5b : indication client_doit_agir de la vue portail_etapes (« Nous avons besoin de vous » même sans
// tâche ni pièce, renvoi vers la carte du conseiller), comportement inchangé si la colonne est absente.
// Exemples issus des tests, données fictives : aucune donnée réelle, aucune connexion à la base.
//   npm ci && node scripts/verif-portail-ou-en-est.mjs   (esbuild, react et react-dom pour le rendu)
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ouEnEstLeProjet, TEXTES_ETAPES, ETAPE_INCONNUE, texteEtape, repereParcours, infosAttendues, presentationInfos, infosOuvertes, texteRienAFaire, TEXTES_INFOS, TEXTES_RIEN_A_FAIRE } from "../src/Portail/ouEnEst.mjs";
import { biensSelectionnes, TEXTES_BIENS } from "../src/Portail/biensVue.mjs";
import { criteresRecherche, TEXTES_RECHERCHE } from "../src/Portail/rechercheVue.mjs";
import { propositionsRecues, TEXTES_PROPOSITIONS } from "../src/Portail/propositionsVue.mjs";
import { propsApercu } from "../src/Portail/apercuVue.mjs";
import { etatSection, libelleEtape } from "../src/Portail/portailVue.mjs";
import { motsInterditsTrouves } from "../src/Portail/portailCharte.mjs";
import { CLES_ETAPES, STATUTS_ETAPE } from "../src/Invest/dossiers/parcours.mjs";
import { friseEspace, friseDuBloc, etapesReperees, TEXTES_FRISE } from "../src/Portail/friseVue.mjs";
import { TEXTES_HIERARCHIE } from "../src/Portail/hierarchieVue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (r) => readFileSync(join(racine, r), "utf8");
let n = 0, total = 0;
const test = async (nom, fn) => { total++; try { await fn(); n++; console.log(`  ✔ ${nom}`); } catch (e) { console.log(`  ✘ ${nom}\n      ${e.message.split("\n")[0]}`); process.exitCode = 1; } };

// ── Données fictives (exemple issu des tests, données fictives) ─────────────────────────────────
const S = (lignes, erreur = null) => etatSection({ data: lignes, error: erreur });
const ERR = S(null, { message: "lecture impossible (fictif)" });
const JOUR = "2026-12-09";
const D1 = { id: "d1", libelle: "Dossier fictif", statut: "actif", date_ouverture: "2026-09-01" };
const etape = (cle, statut, extra = {}) => ({ id: `${cle}-${statut}`, dossier_id: "d1", etape: cle, statut, ...extra });
const parcours = (statuts) => CLES_ETAPES.map((cle, i) => etape(cle, statuts[i] ?? "a_venir"));
const PIECES_VIDES = { etat: "pret", demandees: [], depots: [] };
const INFOS_ENVOYEES = { etat: "pret", reponses: Object.fromEntries(["foyer", "flux", "patrimoine", "dettes", "objectifs"].map((s) => [s, { section: s, statut: "soumis" }])) };
const calc = (o = {}) => ouEnEstLeProjet({ dossiers: S([D1]), etapes: S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "en_cours"])),
  taches: S([]), pieces: PIECES_VIDES, infos: INFOS_ENVOYEES, aujourdhui: JOUR, ...o });
const un = (o) => { const b = calc(o); assert.equal(b.length, 1, "un seul bloc attendu"); return b[0]; };
const textes = (b) => [b.titre, b.texte, b.depuis, b.enAttente, ...b.paralleles, b.prochaine?.titre, b.prochaine?.texte,
  b.qui?.titre, b.qui?.texte, ...(b.qui?.besoins || []).flatMap((x) => [x.texte, x.lien])].filter(Boolean).join(" · ");

await test("1. un texte client pour CHAQUE étape du référentiel du code (parcours.mjs) et de la contrainte de la base", () => {
  assert.deepEqual(Object.keys(TEXTES_ETAPES), [...CLES_ETAPES], "mêmes étapes, même ordre que ETAPES_PARCOURS");
  const sql = lire("supabase/migrations/20260930190000_invest_dossiers_tranche1.sql");
  const m = sql.match(/etape\s+text not null check \(etape in \(([^)]*)\)/);
  assert.ok(m, "contrainte des étapes trouvée dans la migration");
  assert.deepEqual([...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).sort(), [...CLES_ETAPES].sort(), "la base n'accepte que ces étapes");
  for (const cle of CLES_ETAPES) {
    const t = TEXTES_ETAPES[cle];
    assert.equal(t.titre, libelleEtape(cle), `${cle} : titre = nom de l'étape à l'écran`);
    assert.ok(t.maintenant.length > 40 && t.ensuite.length > 20, `${cle} : explication et suite rédigées`);
    assert.ok(["client", "conseiller"].includes(t.acteur), `${cle} : qui agit par défaut`);
    assert.ok(/\b(vous|votre|vos)\b/i.test(t.maintenant), `${cle} : texte adressé au client (vouvoiement)`);
    assert.match(t.attente, /^Votre conseiller attend .*\bvotre\b/, `${cle} : attente du conseiller rédigée (tâche 5b)`);
  }
  assert.ok(Object.keys(STATUTS_ETAPE).every((s) => ["a_venir", "en_cours", "en_attente", "bloquee", "terminee", "non_applicable"].includes(s)), "statuts connus du module");
});

await test("2. étape en cours : titre, explication, date de début, prochaine étape réelle (une étape sans objet est sautée)", () => {
  const b = un({ etapes: S([...parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "terminee", "en_cours", "non_applicable"]).map((e) => (e.etape === "opportunites" ? { ...e, date_debut: "2026-11-02" } : e))]) });
  assert.equal(b.etat, "en_cours");
  assert.equal(b.titre, libelleEtape("opportunites"));
  assert.equal(b.texte, TEXTES_ETAPES.opportunites.maintenant);
  assert.equal(b.depuis, "En cours depuis le 02/11/2026");
  assert.equal(b.prochaine.titre, libelleEtape("structuration"), "financement sans objet : la prochaine est structuration");
  assert.equal(b.prochaine.texte, TEXTES_ETAPES.structuration.ensuite);
  const dern = un({ etapes: S(parcours(Array(10).fill("terminee").concat(["en_cours"]))) });
  assert.equal(dern.prochaine, null); assert.equal(dern.derniere, true, "dernière étape signalée, pas un bloc vide");
  const par = un({ etapes: S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "terminee", "terminee", "en_cours", "a_venir", "en_cours"])) });
  assert.equal(par.titre, libelleEtape("financement")); assert.deepEqual(par.paralleles, [libelleEtape("acquisition")], "étapes menées en parallèle citées");
  const att = un({ etapes: S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "bloquee"])) });
  assert.equal(att.titre, libelleEtape("recherche")); assert.match(att.enAttente, /attend un élément/);
});

await test("3. étape inconnue (valeur absente de la table) : texte lisible et neutre, jamais la clé brute ni un bloc vide", () => {
  for (const cle of ["etape_future_x", "", null]) {
    const b = un({ etapes: S([etape("signature", "terminee"), { id: "z", dossier_id: "d1", etape: cle, statut: "en_cours" }]) });
    assert.equal(b.etat, "inconnu");
    assert.equal(b.titre, ETAPE_INCONNUE.titre); assert.equal(b.texte, ETAPE_INCONNUE.maintenant);
    assert.match(b.texte, /Votre conseiller fait avancer votre projet/);
    if (cle) assert.ok(!textes(b).includes(cle) && !textes(b).includes("etape future"), "aucun code brut");
    assert.ok(b.qui, "qui agit toujours indiqué");
    assert.equal(b.derniere, false, "une étape inconnue n'est jamais annoncée comme la dernière");
  }
  assert.equal(texteEtape("zzz"), ETAPE_INCONNUE);
  const st = un({ etapes: S([etape("signature", "terminee"), etape("collecte", "statut_futur")]) });
  assert.equal(st.etat, "inconnu", "statut inconnu : ni terminé, ni pas commencé");
  assert.ok(!textes(st).includes("statut_futur"));
});

await test("4. aucune étape en cours : « tout est terminé », « pas encore commencé » et « données indisponibles » sont trois états distincts", () => {
  const termine = [un({ etapes: S(parcours(Array(11).fill("terminee"))) }), un({ dossiers: S([{ ...D1, statut: "clos" }]) })];
  const pasCommence = [un({ etapes: S(parcours([])) }), un({ etapes: S([]) }), un({ dossiers: S([]) })];
  const indispo = [un({ etapes: ERR }), un({ dossiers: ERR }), un({ dossiers: undefined })];
  for (const b of termine) assert.equal(b.etat, "termine");
  for (const b of pasCommence) assert.equal(b.etat, "pas_commence");
  for (const b of indispo) { assert.equal(b.etat, "indisponible"); assert.match(b.texte, /^Impossible d'afficher où en est votre projet/); assert.equal(b.qui, null, "une erreur ne dit pas qui agit"); }
  const t = (l) => new Set(l.map((b) => b.titre + b.texte));
  const [a, p, i] = [t(termine), t(pasCommence), t(indispo)];
  for (const x of a) assert.ok(!p.has(x) && !i.has(x)); for (const x of p) assert.ok(!i.has(x));
  for (const b of [...pasCommence, ...indispo]) assert.ok(!/termin/i.test(b.titre + b.texte), "jamais « terminé » par défaut");
  for (const b of [...termine, ...indispo]) assert.ok(!/bientôt démarrer/.test(b.titre));
  const entre = un({ etapes: S(parcours(["terminee", "terminee", "a_venir"])) });
  assert.equal(entre.etat, "entre_deux"); assert.equal(entre.prochaine.titre, libelleEtape("documents"));
  assert.equal(un({ dossiers: S([{ ...D1, statut: "abandonne" }]) }).etat, "arrete");
  assert.match(un({ dossiers: S([{ ...D1, statut: "suspendu" }]) }).enAttente, /en pause/);
});

await test("5. qui agit = client quand une tâche client est en attente ou une pièce est demandée ; sinon le conseiller", () => {
  const conseiller = un();
  assert.equal(conseiller.qui.acteur, "conseiller"); assert.equal(conseiller.qui.titre, "Votre conseiller s'en occupe");
  const tache = un({ taches: S([{ id: "t1", action_title: "Action fictive", status: "a_faire", due_date: "2026-12-01" }]) });
  assert.equal(tache.qui.acteur, "client"); assert.equal(tache.qui.titre, "Nous avons besoin de vous");
  assert.deepEqual(tache.qui.besoins.map((x) => [x.cle, x.ancre]), [["taches", "pc-taches"]]);
  assert.match(tache.qui.besoins[0].texte, /1 action vous attend, à faire au plus vite/);
  const piece = un({ pieces: { etat: "pret", demandees: [{ id: "p1", label: "Pièce fictive" }], depots: [] } });
  assert.equal(piece.qui.acteur, "client"); assert.deepEqual(piece.qui.besoins.map((x) => x.ancre), ["pc-pieces"]);
  const refusee = un({ pieces: { etat: "pret", demandees: [{ id: "p1" }], depots: [{ piece_cle: "p1", statut: "refuse" }] } });
  assert.equal(refusee.qui.acteur, "client", "pièce refusée : à renvoyer");
  for (const statut of ["a_verifier", "accepte"]) assert.equal(un({ pieces: { etat: "pret", demandees: [{ id: "p1" }], depots: [{ piece_cle: "p1", statut }] } }).qui.acteur, "conseiller", `pièce ${statut} : rien à faire`);
  for (const status of ["fait", "non_concerne"]) assert.equal(un({ taches: S([{ id: "t", status }]) }).qui.acteur, "conseiller", `tâche ${status} : rien à faire`);
  assert.equal(un({ taches: S([{ id: "t", dossier_id: "autre", status: "a_faire" }]) }).qui.acteur, "conseiller", "tâche d'un autre dossier ignorée");
  const aRevoir = un({ infos: { etat: "pret", reponses: { ...INFOS_ENVOYEES.reponses, flux: { statut: "refuse" } } } });
  assert.equal(aRevoir.qui.acteur, "client"); assert.deepEqual(aRevoir.qui.besoins.map((x) => x.ancre), ["pc-infos"]);
  const collecte = parcours(["terminee", "en_cours"]);
  assert.equal(un({ etapes: S(collecte), infos: { etat: "pret", reponses: {} } }).qui.acteur, "client", "collecte : informations à compléter");
  assert.equal(un({ etapes: S(collecte), infos: INFOS_ENVOYEES }).qui.acteur, "conseiller", "collecte : tout est envoyé, le conseiller relit");
  assert.equal(un({ infos: { etat: "pret", reponses: {} } }).qui.acteur, "conseiller", "hors collecte : des informations non envoyées ne bloquent pas");
  const tout = un({ taches: S([{ id: "t", status: "a_faire" }, { id: "u", status: "a_faire", due_date: "2027-01-01" }]), pieces: { etat: "pret", demandees: [{ id: "p1" }, { id: "p2" }], depots: [] } });
  assert.deepEqual(tout.qui.besoins.map((x) => x.texte), ["2 actions vous attendent", "2 documents à nous transmettre"]);
});

await test("6. une rubrique illisible n'est jamais présentée comme « rien à faire » ; en chargement, on l'annonce", () => {
  for (const o of [{ taches: ERR }, { pieces: { etat: "erreur" } }]) {
    const b = un(o);
    assert.equal(b.qui.acteur, "inconnu"); assert.ok(!/s'en occupe|rien à faire pour le moment/.test(b.qui.titre + b.qui.texte));
  }
  const mixte = un({ taches: ERR, pieces: { etat: "pret", demandees: [{ id: "p1" }], depots: [] } });
  assert.equal(mixte.qui.acteur, "client"); assert.match(mixte.qui.texte, /pas pu être vérifiées/);
  assert.equal(un({ pieces: { etat: "chargement" } }).qui.acteur, "verification");
});

await test("7. plusieurs dossiers : le dossier en cours ; sinon le plus récent des dossiers terminés ; un bloc par dossier en cours", () => {
  const clos = { id: "d0", libelle: "Ancien dossier fictif", statut: "clos", date_ouverture: "2025-01-01" };
  const b = calc({ dossiers: S([clos, D1]) });
  assert.equal(b.length, 1); assert.equal(b[0].dossierId, "d1");
  const h = calc({ dossiers: S([clos, { ...clos, id: "d2", statut: "clos", date_ouverture: "2026-02-01" }]) });
  assert.equal(h.length, 1); assert.equal(h[0].dossierId, "d2"); assert.equal(h[0].etat, "termine");
  const deux = calc({ dossiers: S([D1, { ...D1, id: "d3", libelle: "Second dossier fictif" }]) });
  assert.deepEqual(deux.map((x) => x.dossierId), ["d1", "d3"]);
  assert.equal(deux[1].etat, "pas_commence", "les étapes d'un dossier ne débordent pas sur l'autre");
  const sql = lire("supabase/migrations/20260930190000_invest_dossiers_tranche1.sql");
  assert.match(sql, /create unique index if not exists invest_dossiers_un_non_clos_par_client\s+on public\.invest_dossiers \(client_id\) where statut in \('ouvert','actif','suspendu'\)/, "au plus un dossier en cours par client (base)");
});

await test("8. aucun mot interdit (skill portail-client) : table des textes et tous les blocs calculés", () => {
  const tous = [ETAPE_INCONNUE, ...Object.values(TEXTES_ETAPES)].flatMap((t) => [t.titre, t.maintenant, t.ensuite, t.attente]);
  for (const t of tous) assert.deepEqual(motsInterditsTrouves(t), [], `« ${t} »`);
  for (const t of tous) assert.ok(!/honoraire|vendeu|agence|n[ée]goci|commission/i.test(t), `jamais d'honoraires, de vendeur, d'agence ni de négociation : « ${t} »`);
  const scenarios = [];
  for (const cle of [...CLES_ETAPES, "etape_inconnue"]) for (const statut of ["en_cours", "en_attente", "bloquee"])
    scenarios.push({ etapes: S([etape("signature", "terminee"), etape(cle, statut)]), taches: S([{ id: "t", status: "a_faire", due_date: "2026-01-01" }]),
      pieces: { etat: "pret", demandees: [{ id: "p" }], depots: [] }, infos: { etat: "pret", reponses: { foyer: { statut: "refuse" } } } },
      { etapes: S([etape("signature", "terminee"), etape(cle, statut, { client_doit_agir: true })]), conseiller: S([{ nom_complet: "Conseiller fictif" }]) },
      { etapes: S([etape("signature", "terminee"), etape(cle, statut, { client_doit_agir: true })]), conseiller: S([]) });
  scenarios.push({ etapes: ERR }, { dossiers: S([]) }, { dossiers: S([{ ...D1, statut: "clos" }]) }, { dossiers: S([{ ...D1, statut: "abandonne" }]) },
    { dossiers: S([{ ...D1, statut: "suspendu" }]) }, { etapes: S(parcours(["terminee", "a_venir"])) }, { taches: ERR }, { pieces: { etat: "chargement" } });
  for (const o of scenarios) for (const b of calc(o)) assert.deepEqual(motsInterditsTrouves(textes(b)), [], textes(b));
  const code = lire("src/Portail/ouEnEst.mjs").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/supabase|Date\.now|new Date|\bDate\(|fetch\(|\bwindow\.|\bdocument\./.test(code), "module pur : aucune base, aucune horloge, aucun effet de bord");
  assert.deepEqual([...code.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]).sort(), ["./portailChamps.mjs", "./portailVue.mjs"]);
  assert.equal(lire("src/Portail/ouEnEst.js").trim(), 'export * from "./ouEnEst.mjs";', "façade .js");
});

// ── Rendu réel (react-dom/server) : l'écran du client et l'aperçu en lecture seule ─────────────────
const require = createRequire(import.meta.url);
let M = null;
await test("9. l'écran se construit avec le bloc (bundle esbuild, sans supabase)", async () => {
  const esbuild = require("esbuild");
  const cache = join(racine, "node_modules", ".cache", "verif-portail-ou-en-est");
  mkdirSync(cache, { recursive: true });
  const sortie = join(cache, "ecran.mjs");
  await esbuild.build({ entryPoints: [join(racine, "src/Portail/PortailEcran.jsx")], outfile: sortie, bundle: true, format: "esm", platform: "node",
    packages: "external", logLevel: "silent", resolveExtensions: [".jsx", ".js", ".mjs", ".json"],
    plugins: [{ name: "interdit-supabase", setup(b) { b.onResolve({ filter: /supabase/ }, (a) => ({ errors: [{ text: `import interdit : ${a.path}` }] })); } }] });
  M = await import(`file://${sortie.replace(/\\/g, "/")}?t=${Date.now()}`);
});
const ESPACE = {
  client: { prenom: "Alice", nom: "Exemple" }, dossiers: S([D1]),
  etapes: S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "en_cours"])),
  taches: S([{ id: "t1", dossier_id: "d1", action_title: "Action fictive", status: "a_faire", due_date: "2026-12-20" }]),
  documents: S([]), evenements: S([]),
};
const PIECES = { etat: "pret", demandees: [{ id: "p1", label: "Pièce fictive" }], depots: [] };
const CONSEILLER = S([{ nom_complet: "Conseiller fictif", photo: null, telephone: "01 00 00 00 00", whatsapp: null, lien_rdv: null }]);
const ETAPES_AGIR = S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "en_cours"]).map((e) => ({ ...e, client_doit_agir: e.statut === "en_cours" })));
const html = (props) => {
  if (!M) throw new Error("rendu indisponible (contrôle 9 en échec)");
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  return renderToStaticMarkup(React.createElement(M.EspaceClientEcran, { aujourdhui: JOUR, actions: {}, ...props })).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
};
// Haut de page (lancement 4l) : « À faire de votre côté » (carte, ou ligne « Rien à faire ») puis « Votre avancement ».
const bloc = (h) => {
  const a = h.match(/<section class="pc-carte pc-afaire" id="pc-a-faire"[\s\S]*?<\/section>|<p class="pc-afaire-rien" id="pc-a-faire"[^>]*>[^<]*<\/p>/);
  const m = h.match(/<section class="pc-carte" id="pc-ou-en-est">[\s\S]*?<\/section>/);
  assert.ok(m, "bloc « Votre avancement » rendu");
  if (a) assert.ok(h.indexOf(a[0]) < h.indexOf(m[0]), "« À faire de votre côté » avant « Votre avancement »");
  return (a ? a[0] : "") + m[0];
};
const RIEN = TEXTES_HIERARCHIE.rien; // « Rien à faire pour le moment : votre conseiller s'en occupe. »
const A_FAIRE = TEXTES_HIERARCHIE.aFaireTitre; // « À faire de votre côté »
const texteVisible = (h) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

await test("10. 4l : juste après l'accueil « Bonjour … », « À faire de votre côté » renvoyant aux rubriques, puis l'étape et la suite", () => {
  const h = html({ espace: ESPACE, infos: INFOS_ENVOYEES, pieces: PIECES });
  assert.match(h, /<\/section><section class="pc-carte pc-afaire" id="pc-a-faire" data-a-faire="a_faire">/, "premier bloc après l'accueil");
  assert.match(h, /<\/section><section class="pc-carte" id="pc-ou-en-est">/, "« Votre avancement » juste après");
  assert.ok(h.indexOf("Bonjour Alice") < h.indexOf(A_FAIRE) && h.indexOf(A_FAIRE) < h.indexOf("Votre avancement"));
  const b = bloc(h);
  for (const t of ["En ce moment", "Recherche de biens", TEXTES_ETAPES.recherche.maintenant, "Prochaine étape", libelleEtape("opportunites"), A_FAIRE, "1 action vous attend", "1 document à nous transmettre"])
    assert.ok(b.includes(t), `attendu : ${t}`);
  for (const a of ["pc-taches", "pc-pieces"]) { assert.ok(b.includes(`href="#${a}"`), `lien vers ${a}`); assert.ok(h.includes(`id="${a}"`), `rubrique ${a} présente`); }
  assert.ok(h.includes('id="pc-infos"'));
  const c = bloc(html({ espace: { ...ESPACE, taches: S([]) }, infos: INFOS_ENVOYEES, pieces: PIECES_VIDES }));
  assert.ok(c.includes(RIEN) && !c.includes(A_FAIRE) && !/<a /.test(c));
});

await test("11. rendu identique en lecture seule (aperçu du bureau) : liens de navigation seulement, aucune écriture", () => {
  const cas = [
    { espace: ESPACE, infos: INFOS_ENVOYEES, pieces: PIECES },
    { espace: { ...ESPACE, taches: S([]) }, infos: INFOS_ENVOYEES, pieces: PIECES_VIDES },
    { espace: { ...ESPACE, etapes: ERR }, infos: { etat: "erreur" }, pieces: { etat: "erreur" } },
    { espace: { ...ESPACE, dossiers: S([]) }, infos: { etat: "chargement" }, pieces: { etat: "chargement" } },
    { espace: { ...ESPACE, etapes: S(parcours(Array(11).fill("terminee"))) }, infos: INFOS_ENVOYEES, pieces: PIECES_VIDES },
    { espace: { ...ESPACE, etapes: S([etape("etape_inconnue", "en_cours")]) }, infos: INFOS_ENVOYEES, pieces: PIECES },
    { espace: { ...ESPACE, taches: S([]), etapes: ETAPES_AGIR, conseiller: CONSEILLER }, infos: INFOS_ENVOYEES, pieces: PIECES_VIDES },
    { espace: { ...ESPACE, taches: S([]), etapes: ETAPES_AGIR, conseiller: ERR }, infos: INFOS_ENVOYEES, pieces: PIECES_VIDES },
  ];
  for (const props of cas) {
    const client = bloc(html({ ...props, lectureSeule: false }));
    const apercu = bloc(html({ ...props, lectureSeule: true }));
    assert.equal(apercu, client, "même bloc pour le client et l'aperçu");
    assert.ok(!/<button|<input|<form|<select|<textarea/.test(apercu), "aucun bouton ni champ dans le bloc");
    for (const a of apercu.match(/<a [^>]*>/g) || []) assert.match(a, /^<a class="pc-btn pc-btn-or" href="#pc-(taches|pieces|infos|conseiller|propositions|messages)"/, "seulement des liens vers une rubrique de la page");
    assert.deepEqual(motsInterditsTrouves(texteVisible(apercu)), [], "aucun mot interdit à l'écran");
  }
  const code = lire("src/Portail/PortailEcran.jsx");
  const lien = code.match(/function LienRubrique[\s\S]*?\n}\n/)[0];
  assert.ok(!/actions|\ba\.|onDeposer|onEnregistrer|rpc|fetch|location/.test(lien), "le lien ne déclenche que la navigation dans la page");
  assert.match(code, /<CarteAvancement blocs=\{blocs\} frises=\{parcours\.frises\} dossiers=\{dossiers\} etapes=\{etapes\} reperes=\{parcours\.reperes\} nouveautes=\{nouveautes\} \/>/,
    "« Votre avancement » ne reçoit aucune action (seulement les blocs et la frise calculés une fois pour toute la page, lancement 4c)");
  assert.match(code, /<AFaire r=\{aFaire\} \/>/, "« À faire de votre côté » ne reçoit aucune action");
  assert.match(code, /const aFaire = aFaireClient\(\{ blocs, propositions: espace\.propositions, messages: espace\.messages \}\);/, "mêmes blocs que « Votre avancement »");
  assert.match(lire("src/Invest/crm/ApercuClient.jsx"), /<EspaceClientEcran [^>]*lectureSeule=\{true\}/, "l'aperçu affiche le même composant");
});

await test("12. étape inconnue et erreur à l'écran : textes lisibles, erreur annoncée comme telle", () => {
  // 4l : la liste détaillée des étapes (repliée, même carte) garde le libellé lisible de portailVue (« etape inconnue ») ;
  // le contrôle porte sur le texte de l'étape en cours, hors de cette liste.
  const inc = texteVisible(bloc(html({ espace: { ...ESPACE, etapes: S([etape("etape_inconnue", "en_cours")]) }, infos: INFOS_ENVOYEES, pieces: PIECES_VIDES })).replace(/<ol class="pc-etapes"[\s\S]*?<\/ol>/, ""));
  assert.ok(inc.includes(ETAPE_INCONNUE.titre) && inc.includes("Votre conseiller fait avancer votre projet") && !inc.includes("etape"), inc);
  const err = bloc(html({ espace: { ...ESPACE, etapes: ERR }, infos: INFOS_ENVOYEES, pieces: PIECES_VIDES }));
  assert.match(err, /role="alert"[^>]*>Impossible d'afficher où en est votre projet/);
  assert.ok(!/s'en occupe|Nous avons besoin|À faire de votre côté|bientôt démarrer|terminé/.test(err));
});

// ── Tâche 5b : le bureau indique que l'étape attend le client (client_doit_agir) ─────────────────
const agir = (statuts, drapeau = (e) => e.statut !== "terminee" && e.statut !== "a_venir") =>
  S(parcours(statuts).map((e) => ({ ...e, client_doit_agir: drapeau(e) })));
const EN_RECHERCHE = ["terminee", "terminee", "terminee", "terminee", "terminee", "en_cours"];

await test("13. 5b : étape en cours marquée « attend le client », sans tâche ni pièce → « Nous avons besoin de vous » avec le texte de l'étape", () => {
  const sans = un({ etapes: agir(EN_RECHERCHE) });
  assert.equal(sans.qui.acteur, "client"); assert.equal(sans.qui.titre, "Nous avons besoin de vous");
  assert.deepEqual(sans.qui.besoins, [{ cle: "etape-recherche", texte: `${TEXTES_ETAPES.recherche.attente} : n'hésitez pas à le contacter.`, ancre: null, lien: null }],
    "sans carte du conseiller affichée : texte seul, jamais un lien mort");
  assert.equal(sans.qui.texte, "");
  const avec = un({ etapes: agir(EN_RECHERCHE), conseiller: S([{ nom_complet: "Conseiller fictif" }]) });
  assert.deepEqual(avec.qui.besoins.map((x) => [x.ancre, x.lien]), [["pc-conseiller", "Contacter votre conseiller"]], "renvoi vers la carte du conseiller");
  for (const c of [S([]), ERR, undefined, { etat: "chargement" }]) assert.equal(un({ etapes: agir(EN_RECHERCHE), conseiller: c }).qui.besoins[0].ancre, null, "carte vide, illisible ou en chargement : pas de lien");
  for (const cle of CLES_ETAPES) {
    const b = un({ etapes: S([etape(cle, "en_cours", { client_doit_agir: true })]) });
    assert.equal(b.qui.acteur, "client", cle);
    assert.ok(b.qui.besoins[0].texte.startsWith(`${TEXTES_ETAPES[cle].attente} : `), `${cle} : texte propre à l'étape`);
  }
  const inc = un({ etapes: S([{ id: "z", dossier_id: "d1", etape: "etape_future_x", statut: "en_cours", client_doit_agir: true }]) });
  assert.equal(inc.qui.acteur, "client"); assert.equal(inc.qui.besoins[0].texte, `${ETAPE_INCONNUE.attente} : n'hésitez pas à le contacter.`);
  const att = un({ etapes: agir(["terminee", "terminee", "terminee", "terminee", "terminee", "en_attente"]) });
  assert.equal(att.enAttente, "Cette étape attend un retour de votre part pour avancer.", "étape en attente du client : pas « votre conseiller vous tient informé »");
});

await test("14. 5b : une tâche, une pièce ou une information précise passe AVANT le texte générique ; étape parallèle marquée ; rubrique illisible signalée", () => {
  const tache = un({ etapes: agir(EN_RECHERCHE), taches: S([{ id: "t1", status: "a_faire" }]) });
  assert.deepEqual(tache.qui.besoins.map((x) => x.cle), ["taches"], "le précis remplace le générique");
  const piece = un({ etapes: agir(EN_RECHERCHE), pieces: { etat: "pret", demandees: [{ id: "p1" }], depots: [] } });
  assert.deepEqual(piece.qui.besoins.map((x) => x.cle), ["pieces"]);
  const par = un({ etapes: agir(["terminee", "terminee", "terminee", "terminee", "terminee", "terminee", "terminee", "en_cours", "a_venir", "en_cours"], (e) => e.etape === "acquisition") });
  assert.equal(par.titre, libelleEtape("financement"));
  assert.deepEqual(par.qui.besoins.map((x) => x.cle), ["etape-acquisition"], "étape menée en parallèle qui attend le client");
  const deux = un({ etapes: agir(["terminee", "terminee", "terminee", "terminee", "terminee", "terminee", "terminee", "en_cours", "a_venir", "en_cours"]) });
  assert.deepEqual(deux.qui.besoins.map((x) => x.cle), ["etape-financement", "etape-acquisition"]);
  const err = un({ etapes: agir(EN_RECHERCHE), taches: ERR });
  assert.equal(err.qui.acteur, "client", "on sait que le client doit agir, même si une rubrique est illisible");
  assert.match(err.qui.texte, /pas pu être vérifiées/);
  const charge = un({ etapes: agir(EN_RECHERCHE), pieces: { etat: "chargement" } });
  assert.equal(charge.qui.acteur, "client");
  const finie = un({ etapes: S(parcours(EN_RECHERCHE).map((e) => ({ ...e, client_doit_agir: e.statut === "terminee" }))) });
  assert.equal(finie.qui.acteur, "conseiller", "seules les étapes EN COURS comptent");
});

await test("15. 5b : colonne absente (ancienne vue), fausse, nulle ou mal typée → exactement le comportement de la tâche 5", () => {
  const ref = calc();
  for (const v of [false, null, "true", 1, undefined]) {
    const b = calc({ etapes: S(parcours(EN_RECHERCHE).map((e) => ({ ...e, client_doit_agir: v }))) });
    assert.deepEqual(b, ref, `client_doit_agir = ${JSON.stringify(v)}`);
  }
  assert.deepEqual(calc({ conseiller: S([{ nom_complet: "Conseiller fictif" }]) }), ref, "la carte du conseiller seule ne change rien");
  assert.equal(ref[0].qui.titre, "Votre conseiller s'en occupe");
  const att = calc({ etapes: S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "bloquee"])) })[0];
  assert.match(att.enAttente, /votre conseiller vous tient informé/);
});

await test("16. 5b : chargement côté client (colonne lue, repli sur l'ancienne vue) et aperçu du bureau qui suit automatiquement", () => {
  const code = lire("src/Portail/PortailClient.jsx").replace(/\/\/.*$/gm, "");
  assert.match(code, /lire\("portail_etapes", "id,dossier_id,etape,statut,date_debut,date_fin,client_doit_agir"\)/);
  assert.match(code, /const COLONNES_ETAPES_T5 = "id,dossier_id,etape,statut,date_debut,date_fin";/);
  assert.match(code, /if \(!r\.error \|\| !\/client_doit_agir\/\.test\([^)]*\)\) return r;\s*return supabase\.from\("portail_etapes"\)\.select\(COLONNES_ETAPES_T5\);/,
    "repli seulement si la colonne manque ; toute autre erreur reste une erreur");
  assert.match(code, /etapes: etatSection\(et\)/);
  const ecran = lire("src/Portail/PortailEcran.jsx");
  assert.match(ecran, /ouEnEstLeProjet\(\{ [^}]*conseiller: espace\.conseiller \}\)/);
  assert.match(ecran, /\{x\.ancre && <LienRubrique ancre=\{x\.ancre\} or>\{x\.lien\}<\/LienRubrique>\}/, "pas de lien sans ancre");
  // Aperçu : la réponse de portail_apercu_client (exemple issu des tests, données fictives) donne le même bloc.
  const p = propsApercu({ error: null, data: { compte_portail: true, client: { prenom: "Alice" }, dossiers: [D1],
    etapes: ETAPES_AGIR.lignes, taches: [], documents: [], evenements: [], conseiller: CONSEILLER.lignes, reponses: [],
    donnees_dossier: {}, pieces_demandees: [], depots: [] } });
  const viaApercu = ouEnEstLeProjet({ dossiers: p.espace.dossiers, etapes: p.espace.etapes, taches: p.espace.taches, pieces: p.pieces,
    infos: { etat: "pret", reponses: INFOS_ENVOYEES.reponses }, aujourdhui: JOUR, conseiller: p.espace.conseiller });
  const direct = ouEnEstLeProjet({ dossiers: S([D1]), etapes: ETAPES_AGIR, taches: S([]), pieces: PIECES_VIDES, infos: INFOS_ENVOYEES, aujourdhui: JOUR, conseiller: CONSEILLER });
  assert.deepEqual(viaApercu, direct); assert.equal(direct[0].qui.besoins[0].ancre, "pc-conseiller");
});

await test("17. 5b à l'écran (4l : dans « À faire de votre côté ») : texte de l'étape et lien vers la carte du conseiller présente dans la page ; aucun mot interdit", () => {
  const h = html({ espace: { ...ESPACE, taches: S([]), etapes: ETAPES_AGIR, conseiller: CONSEILLER }, infos: INFOS_ENVOYEES, pieces: PIECES_VIDES });
  const b = bloc(h);
  assert.ok(b.includes(A_FAIRE) && b.includes(TEXTES_ETAPES.recherche.attente) && b.includes("n'hésitez pas à le contacter"), texteVisible(b));
  assert.ok(b.includes('href="#pc-conseiller"') && b.includes("Contacter votre conseiller"));
  assert.ok(h.includes('id="pc-conseiller"'), "la carte visée existe dans la page");
  assert.ok(!b.includes("s'en occupe"));
  const sansCarte = bloc(html({ espace: { ...ESPACE, taches: S([]), etapes: ETAPES_AGIR, conseiller: S([]) }, infos: INFOS_ENVOYEES, pieces: PIECES_VIDES }));
  assert.ok(sansCarte.includes(A_FAIRE) && !/<a /.test(sansCarte), "aucun conseiller présenté : texte sans lien");
  for (const x of [b, sansCarte]) assert.deepEqual(motsInterditsTrouves(texteVisible(x)), [], texteVisible(x));
  const ancien = bloc(html({ espace: { ...ESPACE, taches: S([]), conseiller: CONSEILLER }, infos: INFOS_ENVOYEES, pieces: PIECES_VIDES }));
  assert.ok(ancien.includes(RIEN), "sans l'indication : comportement de la tâche 5 (le conseiller s'en occupe)");
});

// ── Lancement 4a : textes qui suivent l'étape réelle, « Vos informations » repliée et cohérente ─────────
// Exemples issus des tests, données fictives.
const INFOS_RIEN = { etat: "pret", reponses: {} };
const SCENARIOS_4A = {
  sansDossier: { dossiers: S([]), etapes: S([]) },
  signature: { etapes: S(parcours(["en_cours"])) },
  collecte: { etapes: S(parcours(["terminee", "en_cours"])) },
  strategie: { etapes: S(parcours(["terminee", "terminee", "terminee", "terminee", "en_cours"])) },
  apresStrategie: { etapes: S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee"])) },
  recherche: {},
  opportunites: { etapes: S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "terminee", "en_cours"])) },
  termine: { etapes: S(parcours(Array(11).fill("terminee"))) },
  inconnue: { etapes: S([etape("etape_inconnue", "en_cours")]) },
  erreur: { etapes: ERR },
};
const rep = (k, o = {}) => repereParcours(calc({ ...SCENARIOS_4A[k], ...o }));

await test("18. 4a : repère du parcours lu dans les blocs du haut de page (avant / pendant / après chaque étape)", () => {
  const r = Object.fromEntries(Object.keys(SCENARIOS_4A).map((k) => [k, rep(k)]));
  assert.deepEqual([r.sansDossier.connu, r.sansDossier.rang, r.sansDossier.position.recherche], [true, -1, "avant"], "rien d'affiché : rien n'a commencé");
  assert.deepEqual([r.signature.rang, r.signature.enCours, r.signature.position.collecte, r.signature.position.signature], [0, ["signature"], "avant", "pendant"]);
  assert.deepEqual([r.strategie.position.strategie, r.strategie.position.recherche], ["pendant", "avant"]);
  assert.deepEqual([r.apresStrategie.rang, r.apresStrategie.position.strategie, r.apresStrategie.position.recherche], [4.5, "apres", "avant"], "entre deux étapes");
  assert.deepEqual([r.recherche.position.recherche, r.recherche.position.strategie], ["pendant", "apres"]);
  assert.deepEqual([r.termine.rang, r.termine.position.recherche, r.termine.position.suivi], [100, "apres", "apres"]);
  for (const k of ["inconnue", "erreur"]) assert.deepEqual(r[k], { connu: false, rang: null, enCours: [], position: {} }, `${k} : position jamais devinée`);
  const deux = repereParcours(calc({ etapes: S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "en_cours", "en_cours"])) }));
  assert.deepEqual([deux.enCours, deux.position.recherche, deux.position.opportunites], [["recherche", "opportunites"], "pendant", "pendant"], "étapes en parallèle");
});

await test("19. 4a : biens, critères, propositions — jamais « sélectionne des biens » avant la recherche ; erreur et chargement inchangés", () => {
  const vide = S([]);
  const biens = (k) => biensSelectionnes(vide, rep(k)).texte;
  assert.equal(biens("sansDossier"), TEXTES_BIENS.avantStrategie);
  assert.equal(biens("signature"), TEXTES_BIENS.avantStrategie);
  assert.equal(biens("strategie"), TEXTES_BIENS.avantStrategie);
  assert.equal(biens("apresStrategie"), TEXTES_BIENS.avantRecherche);
  assert.equal(biens("recherche"), TEXTES_BIENS.vide);
  assert.equal(biens("opportunites"), TEXTES_BIENS.apresRecherche);
  assert.equal(biens("termine"), TEXTES_BIENS.apresRecherche);
  for (const k of ["inconnue", "erreur"]) assert.equal(biens(k), TEXTES_BIENS.neutre);
  assert.equal(biensSelectionnes(vide).texte, TEXTES_BIENS.vide, "sans repère : texte historique (bureau, anciens appels)");
  for (const k of Object.keys(SCENARIOS_4A)) if (k !== "recherche") assert.ok(!biens(k).includes("sélectionne"), `${k} : « sélectionne » seulement pendant la recherche`);
  const crit = (k) => criteresRecherche(S([{}]), rep(k)).texte;
  assert.deepEqual(["signature", "strategie", "recherche", "inconnue"].map(crit),
    [TEXTES_RECHERCHE.avantStrategie, TEXTES_RECHERCHE.pendantStrategie, TEXTES_RECHERCHE.apresStrategie, TEXTES_RECHERCHE.vide]);
  assert.ok(TEXTES_RECHERCHE.avantStrategie.includes(`« ${libelleEtape("strategie")} »`), "nom d'étape repris de libelleEtape()");
  const prop = (k) => propositionsRecues(vide, JOUR, rep(k)).texte;
  assert.deepEqual(["sansDossier", "apresStrategie", "recherche", "opportunites", "erreur"].map(prop),
    [TEXTES_PROPOSITIONS.avantRecherche, TEXTES_PROPOSITIONS.avantRecherche, TEXTES_PROPOSITIONS.vide, TEXTES_PROPOSITIONS.vide, TEXTES_PROPOSITIONS.vide]);
  for (const k of Object.keys(SCENARIOS_4A)) {
    const r = rep(k);
    assert.equal(biensSelectionnes(ERR, r).etat, "erreur"); assert.equal(criteresRecherche(ERR, r).etat, "erreur"); assert.equal(propositionsRecues(ERR, JOUR, r).etat, "erreur");
    assert.equal(biensSelectionnes(undefined, r).etat, "chargement");
  }
  const tous = [...Object.values(TEXTES_BIENS), ...Object.values(TEXTES_RECHERCHE), TEXTES_PROPOSITIONS.avantRecherche, ...Object.values(TEXTES_INFOS), ...Object.values(TEXTES_RIEN_A_FAIRE)];
  for (const t of tous) assert.deepEqual(motsInterditsTrouves(t), [], t);
});

await test("20. 4a : « Vos informations » attendue SEULEMENT quand le haut de page le demande ; sinon facultative, avec un texte selon l'étape", () => {
  const pres = (k, infos = INFOS_RIEN, o = {}) => { const blocs = calc({ ...SCENARIOS_4A[k], infos, ...o }); return { blocs, p: presentationInfos({ infos, blocs }) }; };
  const sig = pres("signature");
  assert.deepEqual([sig.p.etat, sig.p.texte, sig.p.bouton, sig.blocs[0].qui.acteur], ["facultatif", TEXTES_INFOS.avantCollecte, TEXTES_INFOS.ouvrir, "conseiller"],
    "signature : « Votre conseiller s'en occupe » en haut, donc facultatif plus bas");
  assert.ok(TEXTES_INFOS.avantCollecte.includes(`« ${libelleEtape("collecte")} »`));
  const col = pres("collecte");
  assert.deepEqual([col.p.etat, col.p.bouton, col.blocs[0].qui.acteur], ["attendu", TEXTES_INFOS.ouvrirAttendu, "client"], "collecte : demandé en haut ET ici");
  assert.equal(col.p.progression, "0 partie sur 5 envoyée");
  assert.deepEqual([pres("collecte", INFOS_ENVOYEES).p.etat, pres("collecte", INFOS_ENVOYEES).p.texte], ["facultatif", TEXTES_INFOS.toutEnvoye]);
  assert.equal(pres("collecte", INFOS_ENVOYEES).p.progression, "5 parties sur 5 envoyées");
  const refuse = { etat: "pret", reponses: { ...INFOS_ENVOYEES.reponses, flux: { section: "flux", statut: "refuse" } } };
  assert.equal(pres("recherche", refuse).p.etat, "attendu", "une partie à revoir est toujours demandée");
  assert.deepEqual([pres("recherche").p.etat, pres("recherche").p.texte], ["facultatif", TEXTES_INFOS.facultatif]);
  assert.equal(pres("inconnue").p.texte, TEXTES_INFOS.facultatif);
  assert.equal(pres("signature", { etat: "erreur" }).p.etat, "erreur"); assert.equal(pres("signature", { etat: "chargement" }).p.etat, "chargement");
  assert.equal(presentationInfos({ infos: undefined, blocs: [] }).etat, "chargement");
  // Cohérence d'ensemble, sur tous les cas : « attendu » ⇔ le haut de page demande ces informations ; jamais « attendu » sous « s'en occupe ».
  for (const k of Object.keys(SCENARIOS_4A)) for (const infos of [INFOS_RIEN, INFOS_ENVOYEES, refuse]) {
    const { blocs, p } = pres(k, infos);
    assert.equal(p.etat === "attendu", infosAttendues(blocs), `${k}`);
    if (blocs.every((b) => b.qui?.acteur === "conseiller")) assert.notEqual(p.etat, "attendu", `${k} : « rien à faire » en haut`);
  }
});

await test("21. 4a : « Ce qui vous concerne » vide ne dit plus « rien à faire » quand le haut de page dit « Nous avons besoin de vous »", () => {
  assert.equal(texteRienAFaire(calc({})), TEXTES_RIEN_A_FAIRE.conseiller);
  assert.equal(texteRienAFaire(calc({ pieces: PIECES })), TEXTES_RIEN_A_FAIRE.voirHaut);
  assert.equal(texteRienAFaire(calc({ ...SCENARIOS_4A.collecte, infos: INFOS_RIEN })), TEXTES_RIEN_A_FAIRE.voirHaut);
  assert.equal(texteRienAFaire(calc({ pieces: { etat: "erreur" } })), TEXTES_RIEN_A_FAIRE.neutre, "« À vérifier de votre côté » en haut");
  assert.equal(texteRienAFaire([]), TEXTES_RIEN_A_FAIRE.conseiller);
});

await test("22. 4a à l'écran : « Vos informations » (repliée hors collecte), texte selon l'étape, lien du haut de page qui la déplie ; aperçu sans écriture", () => {
  const carteInfos = (h) => { const m = h.match(/<section class="pc-carte" id="pc-infos"[\s\S]*?<\/section>/); assert.ok(m, "rubrique rendue"); return m[0]; };
  const sig = html({ espace: { ...ESPACE, taches: S([]), etapes: S(parcours(["en_cours"])), recherche: S([{}]), biens: S([]), propositions: S([]) }, infos: INFOS_RIEN, pieces: PIECES_VIDES });
  const c = carteInfos(sig);
  assert.match(c, /<details class="pc-depliable" data-depliable="">/, "repliée par défaut (pas d'attribut open)");
  assert.ok(c.includes(TEXTES_INFOS.avantCollecte) && c.includes(">Voir mes informations</summary>") && c.includes('data-attendu="non"'));
  assert.ok(bloc(sig).includes(RIEN), "aucune contradiction : facultatif sous « s'en occupe »");
  // Lancement 4b : « Ce qui vous concerne » sans action = doublon du haut de page, retiré.
  assert.ok(!sig.includes('id="pc-taches"') && !texteVisible(sig).includes(TEXTES_RIEN_A_FAIRE.conseiller));
  const col = html({ espace: { ...ESPACE, taches: S([]), etapes: S(parcours(["terminee", "en_cours"])) }, infos: INFOS_RIEN, pieces: PIECES_VIDES });
  const cc = carteInfos(col);
  assert.ok(cc.includes(">Replier mes informations</summary>") && cc.includes('pc-btn pc-btn-or') && cc.includes('data-attendu="oui"') && cc.includes(TEXTES_INFOS.attendu) && /<details[^>]*\sopen=""/.test(cc), "4i : ouverte d'office pendant la collecte");
  assert.ok(bloc(col).includes('href="#pc-infos"') && bloc(col).includes(A_FAIRE), "le haut de page renvoie à la rubrique");
  assert.ok(!col.includes('id="pc-taches"') && !texteVisible(col).includes("Rien à faire de votre côté"), "doublon retiré, jamais « rien à faire »");
  const err = carteInfos(html({ espace: ESPACE, infos: { etat: "erreur" }, pieces: PIECES }));
  assert.ok(/role="alert"[^>]*>Impossible d'afficher vos informations/.test(err) && !err.includes("<details"), "erreur visible sans rien déplier");
  assert.ok(carteInfos(html({ espace: ESPACE, infos: { etat: "chargement" }, pieces: PIECES })).includes(TEXTES_INFOS.chargement));
  const apercu = carteInfos(html({ espace: { ...ESPACE, taches: S([]), etapes: S(parcours(["terminee", "en_cours"])) }, infos: INFOS_RIEN, pieces: PIECES_VIDES, lectureSeule: true }));
  assert.ok(apercu.includes(">Replier mes informations</summary>") && !/Envoyer à mon conseiller|Enregistrer le brouillon/.test(apercu), "aperçu : même rubrique, sans écriture");
  const lien = lire("src/Portail/PortailEcran.jsx").match(/function LienRubrique[\s\S]*?\n}\n/)[0];
  assert.match(lien, /querySelector\("details\[data-depliable\]"\)[\s\S]*\.open = true/, "le lien « Compléter vos informations » déplie la rubrique");
  // Textes des rubriques vides à l'écran : même repère que le haut de page.
  const t = texteVisible(sig);
  assert.ok(t.includes(TEXTES_BIENS.avantStrategie) && t.includes(TEXTES_RECHERCHE.avantStrategie) && t.includes(TEXTES_PROPOSITIONS.avantRecherche) && !t.includes("sélectionne des biens"));
});

// ── Lancement 4c : frise d'avancement (exemples issus des tests, données fictives) ─────────────────
const frise = (o = {}) => { const p = { ...SCENARIOS_4A.recherche, ...o }; const blocs = calc(p); return { blocs, f: friseEspace({ blocs, etapes: p.etapes ?? calc.etapesParDefaut }) }; };
calc.etapesParDefaut = S(parcours(["terminee", "terminee", "terminee", "terminee", "terminee", "en_cours"]));
const fr = (o) => { const { blocs, f } = frise(o); return blocs[0].dossierId ? f.frises[blocs[0].dossierId] : null; };

await test("23. 4c cas normal : « Étape N sur M » = l'étape du titre du haut de page, segments terminés / actuelle / à venir, légende", () => {
  const { blocs, f } = frise({});
  const x = f.frises.d1;
  assert.equal(x.compteur, "Étape 6 sur 11");
  assert.equal(x.segments[x.numero - 1].titre, blocs[0].titre, "même étape actuelle que « Où en est »");
  assert.deepEqual(x.segments.map((s) => s.marque), [...Array(5).fill("fait"), "actuelle", ...Array(5).fill("a_venir")]);
  assert.deepEqual(x.segments.map((s) => s.titre), CLES_ETAPES.map(libelleEtape), "libellés de libelleEtape(), ordre du parcours");
  assert.deepEqual(x.legende.map((l) => l.texte), ["5 terminées", "1 en cours", "5 à venir"]);
  // Ordre des lignes indifférent ; parallèle et étape en attente distinguées.
  const melange = S([...parcours(["terminee", "en_cours", "en_attente"])].reverse());
  const y = fr({ etapes: melange });
  assert.equal(y.compteur, "Étape 2 sur 11");
  assert.deepEqual(y.segments.slice(0, 4).map((s) => s.marque), ["fait", "actuelle", "attente", "a_venir"]);
  assert.ok(y.legende.some((l) => l.texte === "1 en attente"));
  // Étape actuelle elle-même en attente (bloquée côté bureau) : toujours l'étape du titre.
  assert.equal(fr({ etapes: S(parcours(["terminee", "bloquee"])) }).compteur, "Étape 2 sur 11");
});

await test("24. 4c « Sans objet » : exclue du compte (N et M), gardée dans « Votre projet » sans numéro", () => {
  const etapes = S(parcours(["terminee", "terminee", "non_applicable", "terminee", "terminee", "en_cours", "a_venir", "a_venir", "non_applicable"]));
  const { blocs, f } = frise({ etapes });
  const x = f.frises.d1;
  assert.equal(x.compteur, "Étape 5 sur 9");
  assert.ok(x.segments.every((s) => s.marque !== "sans_objet") && x.total === 9);
  assert.ok(x.legende.some((l) => l.marque === "sans_objet" && l.texte === "2 étapes sans objet non comptées"));
  const r = f.reperes("d1");
  assert.equal(r.length, 11, "la liste garde toutes les étapes");
  assert.deepEqual(r.map((e) => e.numero), [1, 2, null, 3, 4, 5, 6, 7, null, 8, 9]);
  assert.equal(r.find((e) => e.marque === "actuelle").titre, blocs[0].titre);
});

await test("25. 4c tout terminé : « Accompagnement terminé » (barre pleine seulement si tout est réellement terminé) ; arrêté : pas de frise", () => {
  const x = fr(SCENARIOS_4A.termine);
  assert.deepEqual([x.compteur, x.barre, x.segments.every((s) => s.marque === "fait")], [TEXTES_FRISE.termine, true, true]);
  const clos = fr({ dossiers: S([{ ...D1, statut: "clos" }]), etapes: S(parcours(["terminee", "terminee", "terminee"])) });
  assert.deepEqual([clos.compteur, clos.barre, clos.legende.length], [TEXTES_FRISE.termine, false, 0], "dossier clos avec des étapes jamais faites : pas de barre trompeuse");
  assert.equal(fr({ dossiers: S([{ ...D1, statut: "abandonne" }]) }), null);
});

await test("26. 4c aucune étape en cours / étape inconnue : la frise ne devine pas (jamais « Étape 1 » par défaut)", () => {
  const pasCommence = fr({ etapes: S(parcours([])) });
  assert.deepEqual([pasCommence.compteur, pasCommence.numero], ["Votre accompagnement compte 11 étapes", null]);
  const entre = fr(SCENARIOS_4A.apresStrategie);
  assert.deepEqual([entre.compteur, entre.numero, entre.segments.some((s) => s.marque === "actuelle")], ["5 étapes terminées sur 11", null, false]);
  const inconnue = fr({ etapes: S([etape("signature", "terminee"), etape("etape_inconnue", "en_cours"), etape("collecte", "a_venir")]) });
  assert.ok(!/^Étape \d/.test(inconnue.compteur) && inconnue.numero === null, inconnue.compteur);
  assert.ok(!inconnue.segments.some((s) => s.marque === "actuelle"));
  const statutInconnu = fr({ etapes: S([etape("signature", "terminee"), etape("collecte", "statut_futur")]) });
  assert.ok(!/^Étape \d/.test(statutInconnu.compteur) && statutInconnu.segments[1].marque === "inconnu");
  for (const o of [{}, SCENARIOS_4A.apresStrategie, SCENARIOS_4A.inconnue, { etapes: S(parcours([])) }]) {
    const { blocs, f } = frise(o);
    const x = f.frises.d1;
    if (x?.numero) assert.equal(blocs[0].etat, "en_cours", "un numéro seulement quand le haut de page affiche une étape en cours connue");
  }
});

await test("27. 4c pas de dossier / aucune étape / erreur : pas de frise, jamais « Étape 0 sur 0 », l'erreur reste affichée", () => {
  assert.deepEqual(frise(SCENARIOS_4A.sansDossier).f.frises, {});
  assert.equal(fr({ etapes: S([]) }), null, "dossier sans étape : pas de frise");
  assert.equal(fr({ etapes: S(parcours(Array(11).fill("non_applicable"))) }), null, "tout sans objet : pas de « Étape 0 sur 0 »");
  assert.deepEqual(frise(SCENARIOS_4A.erreur).f.frises, {}, "étapes illisibles : bloc « indisponible », aucune frise");
  assert.equal(friseDuBloc({ etat: "en_cours", dossierId: "d1", cle: "recherche" }, []), null);
  assert.equal(friseDuBloc(null, parcours(["en_cours"])), null);
  assert.deepEqual(etapesReperees(undefined), []);
  const h = html({ espace: { ...ESPACE, etapes: ERR }, infos: INFOS_ENVOYEES, pieces: PIECES });
  assert.ok(!h.includes("pc-frise") && /Impossible d'afficher/.test(bloc(h)), "erreur : message, aucune frise");
  for (const k of ["sansDossier", "erreur"]) assert.ok(!/Étape 0|sur 0/.test(texteVisible(html({ espace: { ...ESPACE, ...SCENARIOS_4A[k] }, infos: INFOS_ENVOYEES, pieces: PIECES }))));
  assert.ok(!html({ espace: { ...ESPACE, ...SCENARIOS_4A.sansDossier }, infos: INFOS_ENVOYEES, pieces: PIECES }).includes("pc-frise"));
});

await test("28. 4c à l'écran : frise dans « Où en est », repères cohérents dans « Votre projet », aperçu identique, aucun mot interdit", () => {
  const h = html({ espace: ESPACE, infos: INFOS_ENVOYEES, pieces: PIECES });
  const b = bloc(h);
  assert.ok(b.includes('<p class="pc-frise-compteur">Étape 6 sur 11</p>') && b.indexOf("pc-frise") < b.indexOf("En ce moment"), "compteur au-dessus de l'étape");
  assert.equal((b.match(/class="pc-frise-seg"/g) || []).length, 11);
  // 4l : la liste des étapes est désormais dans la même carte (repliée) ; une marque « étape actuelle » dans la frise, une dans la liste.
  const frise = b.match(/<div class="pc-frise"[\s\S]*?<\/div>/)[0];
  assert.equal((frise.match(/aria-current="step"/g) || []).length, 1);
  assert.equal((b.match(/aria-current="step"/g) || []).length, 2, "frise + liste des étapes, même carte");
  assert.match(b, /Étape 6 : Recherche de biens, étape actuelle/, "lisible sans voir les couleurs");
  const projet = h.match(/<ol class="pc-etapes"[\s\S]*?<\/ol>/)[0];
  assert.equal((projet.match(/data-marque="fait"/g) || []).length, 5);
  assert.match(projet, /data-marque="actuelle" aria-current="step">[\s\S]*?Étape actuelle[\s\S]*?Recherche de biens/, "même étape mise en évidence");
  assert.match(projet, /data-marque="a_venir"[^>]*><span class="pc-etape-gauche"><span class="pc-etape-num" aria-hidden="true">7</);
  const apercu = html({ espace: ESPACE, infos: INFOS_ENVOYEES, pieces: PIECES, lectureSeule: true });
  assert.equal(bloc(apercu).match(/<div class="pc-frise"[\s\S]*?<\/div>/)[0], b.match(/<div class="pc-frise"[\s\S]*?<\/div>/)[0], "aperçu : même frise");
  const so = html({ espace: { ...ESPACE, etapes: S(parcours(["terminee", "non_applicable", "en_cours"])) }, infos: INFOS_ENVOYEES, pieces: PIECES });
  assert.ok(/data-marque="sans_objet">[\s\S]*?>–<[\s\S]*?Sans objet</.test(so) && bloc(so).includes("Étape 2 sur 10"), "sans objet : sans numéro, grisée");
  for (const x of [h, so, html({ espace: { ...ESPACE, ...SCENARIOS_4A.termine }, infos: INFOS_ENVOYEES, pieces: PIECES })]) assert.deepEqual(motsInterditsTrouves(texteVisible(x)), []);
  const code = lire("src/Portail/friseVue.mjs").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/supabase|Date\.now|new Date|\bDate\(|fetch\(|\bwindow\.|\bdocument\./.test(code), "module pur");
  assert.deepEqual([...code.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]), ["./portailVue.mjs"]);
  assert.equal(lire("src/Portail/friseVue.js").trim(), 'export * from "./friseVue.mjs";', "façade .js");
});

// ── Lancement 4i : « Vos informations » ouverte d'office pendant la collecte (exemples issus des tests, données fictives) ──
await test("29. 4i : ouverte d'office EXACTEMENT quand elle est demandée (collecte, partie à revoir) ; repliée sinon ; le choix du client l'emporte", () => {
  const pres = (k, infos = INFOS_RIEN) => presentationInfos({ infos, blocs: calc({ ...SCENARIOS_4A[k], infos }) });
  const refuse = { etat: "pret", reponses: { ...INFOS_ENVOYEES.reponses, flux: { section: "flux", statut: "refuse" } } };
  assert.equal(pres("collecte").ouverteParDefaut, true, "collecte en cours");
  assert.equal(pres("recherche", refuse).ouverteParDefaut, true, "partie à revoir");
  assert.equal(pres("signature").ouverteParDefaut, false, "avant la collecte : facultatif, repliée");
  assert.equal(pres("collecte", INFOS_ENVOYEES).ouverteParDefaut, false, "tout envoyé : remerciement, repliée");
  assert.equal(pres("recherche").ouverteParDefaut, false);
  assert.equal(pres("inconnue").ouverteParDefaut, false, "étape inconnue : repliée");
  for (const e of ["erreur", "chargement"]) assert.notEqual(pres("collecte", { etat: e }).ouverteParDefaut, true, `${e} : jamais de formulaire ouvert`);
  // Même règle que la mise en avant (pas de deuxième calcul) : ouverte ⇔ « attendu » ⇔ le haut de page demande ces informations.
  for (const k of Object.keys(SCENARIOS_4A)) for (const infos of [INFOS_RIEN, INFOS_ENVOYEES, refuse]) {
    const blocs = calc({ ...SCENARIOS_4A[k], infos }); const p = presentationInfos({ infos, blocs });
    assert.equal(p.ouverteParDefaut === true, p.etat === "attendu", k); assert.equal(p.etat === "attendu", infosAttendues(blocs), k);
  }
  // Choix du client : il l'emporte toujours, dans les deux sens.
  const col = pres("collecte"), sig = pres("signature");
  assert.deepEqual([infosOuvertes(null, col), infosOuvertes(false, col), infosOuvertes(null, sig), infosOuvertes(true, sig), infosOuvertes(null, undefined)], [true, false, false, true, false]);
});

await test("30. 4i à l'écran : ouverte d'office pendant la collecte, aussi dans l'aperçu (lecture seule) ; défaut figé une fois, gardé hors de la carte", () => {
  const carteInfos = (h) => h.match(/<section class="pc-carte" id="pc-infos"[\s\S]*?<\/section>/)[0];
  const collecte = { ...ESPACE, taches: S([]), etapes: S(parcours(["terminee", "en_cours"])) };
  const c = carteInfos(html({ espace: collecte, infos: INFOS_RIEN, pieces: PIECES_VIDES }));
  assert.ok(/<details class="pc-depliable" data-depliable="" open="">/.test(c) && c.includes(">Replier mes informations</summary>"), "ouverte, bouton « Replier »");
  assert.ok(!c.includes('<div class="pc-meta">0 partie sur 5 envoyée</div>'), "formulaire ouvert : la ligne de progression au-dessus est masquée, comme quand le client le déplie");
  const ap = carteInfos(html({ espace: collecte, infos: INFOS_RIEN, pieces: PIECES_VIDES, lectureSeule: true }));
  assert.ok(/<details[^>]*\sopen=""/.test(ap) && !/Envoyer à mon conseiller|Enregistrer le brouillon/.test(ap), "aperçu : même ouverture, aucune écriture");
  const sig = carteInfos(html({ espace: { ...collecte, etapes: S(parcours(["en_cours"])) }, infos: INFOS_RIEN, pieces: PIECES_VIDES }));
  assert.ok(!/<details[^>]*\sopen/.test(sig) && sig.includes(">Voir mes informations</summary>") && sig.includes('<div class="pc-meta">0 partie sur 5 envoyée</div>'), "hors collecte : repliée, progression au-dessus");
  const err = carteInfos(html({ espace: collecte, infos: { etat: "erreur" }, pieces: PIECES }));
  assert.ok(/role="alert"/.test(err) && !err.includes("<details"), "erreur inchangée");
  const src = lire("src/Portail/PortailEcran.jsx");
  const carte = src.match(/function CarteInfos[\s\S]*?\n}\n/)[0];
  assert.ok(!/useState/.test(carte), "le choix n'est pas gardé dans la carte (elle change de place au passage une / deux colonnes)");
  assert.match(src, /const \[choixInfos, setChoixInfos\] = useState\(null\)/);
  assert.match(carte, /choix === null[^\n]*setChoix\(ouvert\)/, "défaut figé au premier affichage du formulaire : jamais rouvert de force");
  assert.match(carte, /infosOuvertes\(choix, p\)/, "même règle que le module pur");
});

console.log(`\n${n}/${total} contrôles conformes`);
