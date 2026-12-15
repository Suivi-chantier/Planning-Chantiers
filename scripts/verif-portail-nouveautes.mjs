// Vérification de la pastille « Nouveau » de l'espace client (lancement du portail, tâche 4h, C5).
//
//   node scripts/verif-portail-nouveautes.mjs
//
// Contrôle sans réseau, sans base et sans dépendance : module pur nouveautesVue.mjs et lecture du code des écrans.
// On vérifie :
//   - la mémoire de visite (première visite, suite de visite, nouvelle visite, mémoire illisible, horloge revenue en
//     arrière, stockage indisponible) — l'horloge est TOUJOURS passée en paramètre ;
//   - la comparaison des dates (avec heure : instant ; sans heure : jour de Paris strictement après) ;
//   - les rubriques et éléments marqués, les exclusions (messages du client, rubriques sans date), première visite
//     sans aucune pastille ;
//   - rien en base, aucun e-mail : seul le stockage du téléphone est lu / écrit, par l'écran du client seulement ;
//     l'aperçu « Voir comme le client » ne lit ni n'écrit aucune mémoire et n'affiche aucune pastille ;
//   - accessibilité : texte écrit « Nouveau » (jamais la couleur seule), lu par un lecteur d'écran, contraste suffisant.
// Exemples issus des tests, données fictives.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import {
  VERSION_VISITE, DUREE_VISITE_MS, TEXTE_NOUVEAU, RUBRIQUES_DATEES, RUBRIQUES_SANS_DATE,
  cleVisite, visiteAOuverture, jourParis, estNouveau, nouveautesEspace, elementNouveau,
} from "../src/Portail/nouveautesVue.mjs";
import { sectionActualites } from "../src/Portail/actualitesVue.mjs";
import { etatSection } from "../src/Portail/portailVue.mjs";
import { C as CHARTE_PORTAIL } from "../src/Portail/portailCharte.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (r) => readFileSync(join(racine, r), "utf8");
const sansCommentaires = (s) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const MODULE = sansCommentaires(lire("src/Portail/nouveautesVue.mjs"));
const MEMOIRE = sansCommentaires(lire("src/Portail/memoireVisite.js"));
const PORTAIL = sansCommentaires(lire("src/Portail/PortailClient.jsx"));
const ECRAN = sansCommentaires(lire("src/Portail/PortailEcran.jsx"));
const MESSAGES = sansCommentaires(lire("src/Portail/MessagesEcran.jsx"));
const ACTUS = sansCommentaires(lire("src/Portail/ActualitesEcran.jsx"));
const APERCU = sansCommentaires(lire("src/Invest/crm/ApercuClient.jsx"));
const cas = [];
const test = (n, f) => cas.push([n, f]);

// Exemple issu des tests, données fictives.
const ID = "00000000-0000-4000-8000-0000000000aa";
const T0 = "2026-12-09T10:00:00.000Z";
const plus = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();
const section = (lignes, erreur = null) => etatSection({ data: lignes, error: erreur });

// ── Mémoire de la visite ─────────────────────────────────────────────────────
test("1. clé versionnée, propre au compte ; compte inconnu ou douteux : rien n'est mémorisé", () => {
  assert.equal(VERSION_VISITE, 1);
  assert.equal(cleVisite(ID), `profero-invest.visite.v1.${ID}`);
  for (const x of [null, undefined, "", "  ", "a/b", "x".repeat(65), 42]) assert.equal(cleVisite(x), null, String(x));
});
test("2. première visite : AUCUNE pastille, la date d'ouverture est mémorisée", () => {
  const v = visiteAOuverture({ ok: true, valeur: null }, T0);
  assert.equal(v.reference, null);
  assert.equal(v.motif, "premiere");
  assert.deepEqual(JSON.parse(v.ecrire), { debut: T0, derniere: T0, reference: null });
});
test("3. stockage indisponible (ou horloge illisible) : aucune pastille, rien écrit", () => {
  assert.deepEqual(visiteAOuverture({ ok: false }, T0), { reference: null, ecrire: null, motif: "indisponible" });
  assert.deepEqual(visiteAOuverture(undefined, T0), { reference: null, ecrire: null, motif: "indisponible" });
  assert.equal(visiteAOuverture({ ok: true, valeur: null }, "pas une date").ecrire, null);
});
test("4. réouverture dans la même visite (page rechargée) : mêmes pastilles, même référence", () => {
  const v1 = visiteAOuverture({ ok: true, valeur: null }, T0);
  const v2 = visiteAOuverture({ ok: true, valeur: v1.ecrire }, plus(T0, 10 * 60 * 1000));
  assert.equal(v2.motif, "suite");
  assert.equal(v2.reference, null, "toujours la première visite : toujours aucune pastille");
  const v3 = visiteAOuverture({ ok: true, valeur: v2.ecrire }, plus(T0, 2 * 86400000));
  assert.equal(v3.motif, "nouvelle");
  assert.equal(v3.reference, plus(T0, 10 * 60 * 1000), "référence = dernière ouverture de la visite précédente");
  const v4 = visiteAOuverture({ ok: true, valeur: v3.ecrire }, plus(T0, 2 * 86400000 + 5 * 60 * 1000));
  assert.equal(v4.motif, "suite");
  assert.equal(v4.reference, v3.reference, "rechargée 5 min après : la pastille reste");
});
test("5. une visite dure 30 minutes à partir de son ouverture, pas davantage", () => {
  assert.equal(DUREE_VISITE_MS, 30 * 60 * 1000);
  const v1 = visiteAOuverture({ ok: true, valeur: JSON.stringify({ debut: T0, derniere: T0, reference: "2026-12-01T08:00:00.000Z" }) }, plus(T0, DUREE_VISITE_MS - 1));
  assert.equal(v1.motif, "suite");
  const v2 = visiteAOuverture({ ok: true, valeur: JSON.stringify({ debut: T0, derniere: plus(T0, 20 * 60 * 1000), reference: "2026-12-01T08:00:00.000Z" }) }, plus(T0, DUREE_VISITE_MS));
  assert.equal(v2.motif, "nouvelle");
  assert.equal(v2.reference, plus(T0, 20 * 60 * 1000));
});
test("6. mémoire illisible ou horloge revenue en arrière : aucune pastille (jamais tout « nouveau »), mémoire réécrite", () => {
  for (const valeur of ["{", "[]", "null", "\"x\"", JSON.stringify({ debut: "x", derniere: T0, reference: null }), JSON.stringify({ debut: T0, derniere: T0, reference: "hier" }),
    JSON.stringify({ debut: plus(T0, 1000), derniere: T0, reference: null }), "x".repeat(400)]) {
    const v = visiteAOuverture({ ok: true, valeur }, T0);
    assert.equal(v.reference, null, valeur);
    assert.equal(v.motif, "illisible", valeur);
    assert.deepEqual(JSON.parse(v.ecrire), { debut: T0, derniere: T0, reference: null });
  }
  const h = visiteAOuverture({ ok: true, valeur: JSON.stringify({ debut: plus(T0, 86400000), derniere: plus(T0, 86400000), reference: null }) }, T0);
  assert.equal(h.motif, "horloge");
  assert.equal(h.reference, null);
});

// ── Dates ────────────────────────────────────────────────────────────────────
test("7. dates avec heure : strictement après la référence ; fractions de seconde de la base comprises", () => {
  const ref = "2026-12-10T09:00:00.000Z";
  assert.equal(estNouveau("2026-12-10T09:00:00.000001+00:00", ref), false, "même milliseconde : pas nouveau");
  assert.equal(estNouveau("2026-12-10T09:00:01.125289+00:00", ref), true);
  assert.equal(estNouveau("2026-12-10T08:59:59+00:00", ref), false);
  assert.equal(estNouveau("2026-12-10T10:30:00+01:00", ref), true);
});
test("8. dates sans heure : jour strictement après le jour (heure de Paris) de la référence ; le jour même n'est pas marqué", () => {
  assert.equal(jourParis("2026-12-09T23:30:00Z"), "2026-12-10", "minuit passé à Paris");
  assert.equal(estNouveau("2026-12-10", "2026-12-09T22:30:00Z"), true);
  assert.equal(estNouveau("2026-12-10", "2026-12-09T23:30:00Z"), false, "même jour à Paris");
  assert.equal(estNouveau("2026-12-09", "2026-12-09T08:00:00Z"), false);
});
test("9. date absente, illisible ou référence absente : jamais nouveau (on ne devine pas)", () => {
  for (const d of [null, undefined, "", "demain", 20261210, "10/12/2026"]) assert.equal(estNouveau(d, T0), false, String(d));
  for (const r of [null, undefined, "", "2026-12-09", "x"]) assert.equal(estNouveau("2030-01-01T00:00:00Z", r), false, String(r));
});

// ── Rubriques et éléments ───────────────────────────────────────────────────
const REF = "2026-12-12T08:00:00.000Z";
const ESPACE = {
  dossiers: section([{ id: "d1", statut: "actif" }]),
  etapes: section([{ id: "e1", dossier_id: "d1", etape: "signature", statut: "terminee", date_debut: "2026-12-01", date_fin: "2026-12-13" },
    { id: "e2", dossier_id: "d1", etape: "analyse", statut: "en_cours", date_debut: "2026-12-13", date_fin: null },
    { id: "e3", dossier_id: "d1", etape: "collecte", statut: "a_venir", date_debut: null, date_fin: null }]),
  documents: section([{ id: "doc-ancien", libelle: "Ancien", partage_le: "2026-12-01T10:00:00+00:00" }, { id: "doc-neuf", libelle: "Neuf", partage_le: "2026-12-14T10:00:00+00:00" }]),
  evenements: section([{ id: 7, resume: "Nouvelle fictive", survenu_le: "2026-12-12T09:00:00+00:00" }]),
  biens: section([{ id: "b1", ville: "Ville fictive", statut: "propose", propose_le: "2026-12-14" }, { id: "b2", ville: "Autre ville", statut: "propose", propose_le: "2026-12-12" }]),
  propositions: section([{ id: "p1", titre: "Proposition fictive", envoye_le: "2026-12-14T10:00:00+00:00", repondu_le: "2026-12-15T10:00:00+00:00" }]),
  messages: section([{ id: "m1", auteur: "client", envoye_le: "2026-12-14T10:00:00+00:00" }, { id: "m2", auteur: "profero", envoye_le: "2026-12-14T11:00:00+00:00" },
    { id: "m3", auteur: "profero", envoye_le: "2026-12-11T11:00:00+00:00" }]),
  conseiller: section([{ nom_complet: "Conseiller fictif" }]),
  recherche: section([{ budget: 100000 }]),
  taches: section([{ id: "t1", status: "fait", completed_at: "2026-12-14T10:00:00+00:00", due_date: "2026-12-20" }]),
  actualites: sectionActualites({ data: { visible: true, ouvert_aux_clients: true, articles: [
    { id: "a1", statut: "valide", titre: "Article fictif récent", edition: "2026-12-14", decide_le: "2026-12-14T08:40:56.125289+00:00" },
    { id: "a2", statut: "valide", titre: "Article fictif ancien", edition: "2026-12-10", decide_le: "2026-12-10T08:00:00+00:00" },
    { id: "a3", statut: "valide", titre: "Article fictif sans date de publication", edition: "2026-12-14" }] }, error: null }),
};
test("10. rubriques et éléments arrivés depuis la référence, et seulement eux", () => {
  const n = nouveautesEspace({ espace: ESPACE, depuis: REF });
  assert.deepEqual(n.elements, {
    projet: ["e1", "e2"], biens: ["b1"], propositions: ["p1"], messages: ["m2"], documents: ["doc-neuf"], evenements: ["7"], actualites: ["a1"],
  });
  assert.deepEqual(Object.keys(n.rubriques).sort(), Object.keys(RUBRIQUES_DATEES).sort());
  assert.equal(n.nombre, 8);
  assert.equal(elementNouveau(n, "evenements", 7), true, "identifiant numérique comparé en texte");
  assert.equal(elementNouveau(n, "documents", "doc-ancien"), false);
  assert.equal(elementNouveau(null, "documents", "doc-neuf"), false);
});
test("11. première visite, aperçu ou référence illisible : aucune pastille nulle part", () => {
  for (const depuis of [null, undefined, "", "2026-12-12", "x"]) assert.deepEqual(nouveautesEspace({ espace: ESPACE, depuis }), { rubriques: {}, elements: {}, nombre: 0 }, String(depuis));
  assert.deepEqual(nouveautesEspace(), { rubriques: {}, elements: {}, nombre: 0 });
});
test("12. jamais de pastille sur ce que le client a fait : son message, sa réponse, ses dépôts, ses informations", () => {
  const seulClient = { ...ESPACE, messages: section([{ id: "m1", auteur: "client", envoye_le: "2026-12-14T10:00:00+00:00" }]),
    propositions: section([{ id: "p1", envoye_le: "2026-12-01T10:00:00+00:00", repondu_le: "2026-12-15T10:00:00+00:00" }]) };
  const n = nouveautesEspace({ espace: seulClient, depuis: REF });
  assert.ok(!n.rubriques.messages && !n.rubriques.propositions, "le message et la réponse du client ne comptent pas");
  for (const cle of Object.keys(RUBRIQUES_SANS_DATE)) assert.ok(!(cle in n.rubriques), `${cle} : jamais de pastille`);
  assert.ok(!/depots|depose_le|repondu_le|soumis_le|modifie_le|completed_at|due_date/.test(MODULE), "aucune date d'un geste du client ni d'échéance n'est lue");
});
test("13. rubriques sans date fiable : listées, jamais marquées (conseiller, recherche, actions, informations, pièces)", () => {
  assert.deepEqual(Object.keys(RUBRIQUES_SANS_DATE).sort(), ["conseiller", "infos", "pieces", "recherche", "taches"]);
  for (const cle of Object.keys(RUBRIQUES_SANS_DATE)) assert.ok(!(cle in RUBRIQUES_DATEES));
});
test("14. erreur, chargement ou rubrique masquée : jamais une pastille (une erreur reste une erreur)", () => {
  const e = { ...ESPACE, documents: section(null, { message: "x" }), messages: undefined, biens: { etat: "erreur", lignes: [] },
    actualites: sectionActualites(undefined), dossiers: section([]) };
  const n = nouveautesEspace({ espace: e, depuis: REF });
  for (const cle of ["documents", "messages", "biens", "actualites", "projet"]) assert.ok(!(cle in n.rubriques), cle);
});

// ── Rien en base, aucun e-mail ; seul le téléphone mémorise ─────────────────
test("15. module pur : aucun accès réseau, stockage, horloge ni navigateur", () => {
  assert.ok(!/supabase|fetch\(|localStorage|sessionStorage|window\.|document\.|navigator\.|Date\.now|new Date\(\)|Math\.random/.test(MODULE));
  assert.deepEqual([...MODULE.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]).sort(), ["./biensVue.mjs", "./propositionsVue.mjs"]);
});
test("16. mémoire du téléphone : une lecture et une écriture protégées, rien d'autre", () => {
  assert.equal((MEMOIRE.match(/localStorage/g) || []).length, 2);
  assert.ok(/try \{ return \{ ok: true, valeur: window\.localStorage\.getItem\(cle\) \}; \} catch \{ return \{ ok: false \}; \}/.test(MEMOIRE));
  assert.ok(/try \{ window\.localStorage\.setItem\(cle, valeur\); \} catch/.test(MEMOIRE));
  assert.ok(!/import|supabase|fetch\(|sessionStorage|cookie/.test(MEMOIRE));
});
test("17. écran du client : décidé une fois l'espace chargé, date d'ouverture mémorisée, référence passée à l'affichage ; aucune écriture en base", () => {
  const bloc = PORTAIL.slice(PORTAIL.indexOf("const [nouveautesDepuis"), PORTAIL.indexOf("useMonDossier()"));
  assert.ok(/if \(!espaceCharge \|\| visiteDecidee\.current\) return;/.test(bloc));
  assert.ok(/visiteAOuverture\(lireMemoireVisite\(cle\), new Date\(\)\.toISOString\(\)\)/.test(bloc), "horloge lue par l'écran, passée au module");
  assert.ok(/if \(v\.ecrire\) ecrireMemoireVisite\(cle, v\.ecrire\);/.test(bloc));
  assert.ok(/const cle = cleVisite\(idCompte\);/.test(bloc), "clé : le compte de connexion");
  assert.ok(!/\.from\(|\.rpc\(|functions\.|fetch\(|invoke/.test(bloc), "rien en base, aucun e-mail");
  assert.match(PORTAIL, /<EcranPortail [\s\S]*lectureSeule=\{false\}[\s\S]*nouveautesDepuis=\{nouveautesDepuis\} \/>/);
});
test("18. aperçu « Voir comme le client » : aucune mémoire lue ni écrite, aucune pastille", () => {
  assert.ok(!/memoireVisite|cleVisite|visiteAOuverture|nouveautesDepuis|localStorage/.test(APERCU));
  assert.ok(/<EspaceClientEcran [^>]*lectureSeule=\{true\}/.test(APERCU));
  assert.ok(/nouveautesEspace\(\{ espace, depuis: lectureSeule \? null : nouveautesDepuis \}\)/.test(ECRAN), "lecture seule : aucune référence");
  for (const f of [ECRAN, MESSAGES, ACTUS]) assert.ok(!/memoireVisite|localStorage|visiteAOuverture/.test(f), "l'affichage ne touche pas la mémoire");
});

// ── Accessibilité et charte ─────────────────────────────────────────────────
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
test("19. pastille : texte « Nouveau » écrit (jamais la couleur seule), lu par un lecteur d'écran, bleu nuit sur or (contraste ≥ 4,5)", () => {
  assert.equal(TEXTE_NOUVEAU, "Nouveau");
  assert.match(ECRAN, /export const Nouveau = \(\) => <span className="pc-nouveau" data-nouveau=""><span className="pc-sr">, <\/span>\{TEXTE_NOUVEAU\}<\/span>;/);
  assert.match(ECRAN, /\.pc-nouveau\{[^}]*color:\$\{C\.marine\};background:\$\{C\.or\}/);
  assert.ok(!/\.pc-nouveau\{[^}]*(display:none|visibility:hidden|aria-hidden)/.test(ECRAN));
  const c = contraste(CHARTE_PORTAIL.marine, CHARTE_PORTAIL.or);
  assert.ok(c >= 4.5, `contraste ${c.toFixed(2)}`);
  for (const f of [MESSAGES, ACTUS]) assert.match(f, /<span className="pc-sr">, <\/span>/, "même lecture « nouveau » dans les messages et les actualités");
});
test("20. pastille posée sur le titre de chaque rubrique datée et sur l'élément précis", () => {
  for (const motif of [/nouveautes\?\.rubriques\.biens && <Nouveau \/>/, /elementNouveau\(nouveautes, "biens", b\.id\)/, /nouveautes\?\.rubriques\.propositions && <Nouveau \/>/,
    /elementNouveau\(nouveautes, "propositions", p\.id\)/, /elementNouveau\(nouveautes, "projet", e\.id\)/, /nouveau=\{!!nouveautes\.rubriques\.documents\}/,
    /elementNouveau\(nouveautes, "documents", doc\.id\)/, /nouveau=\{!!nouveautes\.rubriques\.evenements\}/, /elementNouveau\(nouveautes, "evenements", e\.id\)/,
    /nouveau=\{!!nouveautes\.rubriques\.messages\} nouveaux=\{nouveautes\.elements\.messages\}/, /nouveau=\{!!nouveautes\.rubriques\.actualites\} nouveaux=\{nouveautes\.elements\.actualites\}/])
    assert.match(ECRAN, motif);
  assert.match(MESSAGES, /\(m\.nouveau \|\| \(!m\.deClient && nouveaux\.includes\(String\(m\.id\)\)\)\)/, "jamais sur un message du client");
});

let ok = 0;
for (const [nom, f] of cas) {
  try { f(); ok++; console.log(`  ✔ ${nom}`); } catch (e) { console.log(`  ✘ ${nom}\n      ${e.message.split("\n")[0]}`); process.exitCode = 1; }
}
console.log(`\n${ok}/${cas.length} contrôles conformes`);
