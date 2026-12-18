// Vérifie le lot 1 du projet « Passerelles Invest ↔ Rénovation » (une même
// personne des deux côtés) : règles pures (interrupteur, ressemblances,
// recherche, pré-remplissages, opérations des clients liés) et garde-fous
// du code (écritures `clients` par le seul module clientsDonnees.js, blocs et
// boutons conditionnés à l'interrupteur, migration purement additive).
//
// Toutes les personnes, sociétés, opérations et chantiers ci-dessous sont des
// exemples issus des tests, données fictives. Aucun réseau, aucune base.
//   node scripts/verif-passerelles-lot1.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as P from "../src/Passerelles/passerellesInvestRenovation.mjs";
import { chercherDoublon } from "../src/Invest/prospectsUnifies.mjs";
import { controlerFiche } from "../src/Renovation/reglesSaisieProgbat.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
let n = 0;
const test = (nom, f) => { f(); n++; console.log("ok -", nom); };

// ─── Exemples issus des tests, données fictives ─────────────────────────────
const INVEST_SEUL = { id: "inv-1", nom: "EXEMPLE", prenom: "Alice", email: "Alice.Exemple@exemple.test", telephone: "+33 6 11 22 33 44", conseiller: "Conseiller A" };
const INVEST_COUPLE = { id: "inv-2", nom: "ZOE et ZACK", prenom: "", email: "couple@exemple.test", telephone: "" };
const RENO = [
  { id: "r1", type: "particulier", nom: "Exemple", prenom: "Alice", email: "alice.exemple@exemple.test", telephone: "0611223344", ville: "Villefictive" },
  { id: "r2", type: "societe", raison_sociale: "SCI DU TEST", contact_nom: "Alice Exemple", email: "contact@sci-test.exemple", telephone: "0699999999", ville: "Villefictive" },
  { id: "r3", type: "particulier", nom: "Autre", prenom: "Bruno", email: "bruno@exemple.test", telephone: "0600000002", ville: "Ailleurs" },
  { id: "r4", type: "particulier", nom: "Exemple", prenom: "Carla", email: "", telephone: "", ville: "Ailleurs", invest_client_id: "inv-9" },
  { id: "r5", type: "particulier", nom: "Exemple", prenom: "Alice", email: "alice.exemple@exemple.test", archive_le: "2026-01-01" },
];

// ─── 1. Interrupteur ────────────────────────────────────────────────────────
test("1. interrupteur 3 positions : mode reconnu, ancien actif:true sans mode ⇒ « tous », tout le reste ⇒ « coupe »", () => {
  assert.equal(P.CLE_PASSERELLES, "passerelles_invest_renovation");
  assert.deepEqual(P.MODES_PASSERELLES.map((m) => [m.id, m.label]), [["coupe", "Coupé"], ["admin", "Admins seulement (tests)"], ["tous", "Tout le monde"]]);
  for (const v of [null, undefined, "", "true", 1, [], {}, { actif: "true" }, { actif: 1 }, { actif: false }, { mode: "inconnu" }, { mode: "inconnu", actif: true }, { mode: "coupe", actif: true }]) {
    assert.equal(P.lireInterrupteurPasserelles(v).mode, "coupe", JSON.stringify(v));
    assert.equal(P.lireInterrupteurPasserelles(v).actif, false, JSON.stringify(v));
  }
  assert.equal(P.lireInterrupteurPasserelles({ actif: true }).mode, "tous", "compatibilité");
  assert.equal(P.lireInterrupteurPasserelles({ mode: "admin" }).mode, "admin");
  assert.equal(P.lireInterrupteurPasserelles({ mode: "tous" }).mode, "tous");
  const r = P.lireInterrupteurPasserelles({ mode: "admin", responsable_transmissions_id: " u-1 ", modifie_par: "Admin", modifie_le: "2026-12-09T10:00:00Z" });
  assert.deepEqual(r, { mode: "admin", actif: true, responsableTransmissionsId: "u-1", modifiePar: "Admin", modifieLe: "2026-12-09T10:00:00Z" });
});
test("1b. passerellesVisiblesPour : coupe → personne ; admin → admins seulement ; tous → tout le monde", () => {
  for (const estAdmin of [true, false]) {
    assert.equal(P.passerellesVisiblesPour({ mode: "coupe" }, { estAdmin }), false);
    assert.equal(P.passerellesVisiblesPour({ mode: "admin" }, { estAdmin }), estAdmin);
    assert.equal(P.passerellesVisiblesPour({ mode: "tous" }, { estAdmin }), true);
    assert.equal(P.passerellesVisiblesPour(null, { estAdmin }), false);
    assert.equal(P.passerellesVisiblesPour({ actif: true }, { estAdmin }), true, "ancienne valeur brute");
    assert.equal(P.passerellesVisiblesPour(P.lireInterrupteurPasserelles({ mode: "admin" }), { estAdmin }), estAdmin, "valeur lue");
  }
  assert.equal(P.passerellesVisiblesPour({ mode: "admin" }), false, "admin non précisé ⇒ non");
});
test("1c. administrateur = rôle admin du profil (notion déjà en place), commercial ou comptable ⇒ non", () => {
  for (const role of ["admin", "Admin", "super_admin", "Super Admin"]) assert.equal(P.estAdminProfil({ role }), true, role);
  for (const role of ["commercial", "conseiller", "direction", "comptable", "conducteur", "ouvrier", "", null]) assert.equal(P.estAdminProfil({ role }), false, String(role));
  assert.equal(P.estAdminProfil(null), false);
});
test("2. valeur enregistrée : mode, actif seulement pour « tous », responsable conservé, date fournie par l'appelant", () => {
  const v = P.valeurInterrupteurPasserelles({ mode: "admin", responsableTransmissionsId: "u-1", auteur: "Admin", le: "2026-12-09T10:00:00Z" });
  assert.deepEqual(v, { mode: "admin", actif: false, responsable_transmissions_id: "u-1", modifie_par: "Admin", modifie_le: "2026-12-09T10:00:00Z" });
  assert.equal(P.valeurInterrupteurPasserelles({ mode: "tous" }).actif, true);
  assert.equal(P.valeurInterrupteurPasserelles({ mode: "oui" }).mode, "coupe");
  for (const mode of ["coupe", "admin", "tous"]) assert.equal(P.lireInterrupteurPasserelles(P.valeurInterrupteurPasserelles({ mode })).mode, mode, `aller-retour ${mode}`);
});

// ─── 2. Ressemblances ───────────────────────────────────────────────────────
test("3. ressemblances : même e-mail (casse ignorée), même téléphone (+33 = 06), même nom ; fiche archivée écartée", () => {
  const r = P.ressemblancesClientsRenovation(INVEST_SEUL, RENO);
  const ids = r.map((x) => x.client.id);
  assert.deepEqual(ids, ["r1", "r2", "r4"]);
  assert.deepEqual(r[0].raisons, ["email", "telephone", "nom"]);
  assert.equal(r[0].libelle, "même e-mail, même téléphone, même nom");
  assert.deepEqual(r[1].raisons, ["nom"], "société : le nom figure dans le contact");
  assert.deepEqual(r[2].raisons, ["nom"], "homonyme proposé, jamais lié d'office");
  assert.ok(!ids.includes("r5"), "archivée");
  assert.ok(!ids.includes("r3"));
});
test("4. ressemblances : fiches déjà liées exclues ; personne vide → aucune ressemblance", () => {
  assert.deepEqual(P.ressemblancesClientsRenovation(INVEST_SEUL, RENO, { exclureIds: ["r1"] }).map((x) => x.client.id), ["r2", "r4"]);
  assert.deepEqual(P.ressemblancesClientsRenovation({}, RENO), []);
  assert.deepEqual(P.ressemblancesClientsRenovation(INVEST_SEUL, null), []);
});
test("5. couple sans prénom : retrouvé par l'e-mail, jamais par un prénom deviné", () => {
  const renoCouple = [{ id: "c1", type: "particulier", nom: "Zoe", prenom: "", email: "COUPLE@exemple.test" }, { id: "c2", type: "particulier", nom: "Zack", prenom: "Zoe" }];
  const r = P.ressemblancesClientsRenovation(INVEST_COUPLE, renoCouple);
  assert.deepEqual(r.map((x) => [x.client.id, x.raisons]), [["c1", ["email"]]]);
});
test("6. liaison : une fiche liée à un AUTRE client Invest n'est jamais re-liée d'office", () => {
  assert.equal(P.liaisonPossible(RENO[0], "inv-1").possible, true);
  const autre = P.liaisonPossible(RENO[3], "inv-1");
  assert.equal(autre.possible, false);
  assert.match(autre.raison, /délier d'abord/);
  assert.equal(P.liaisonPossible({ invest_client_id: "inv-1" }, "inv-1").possible, false);
});
test("7. recherche libre : tous les mots, accents et casse ignorés ; vide → rien", () => {
  assert.deepEqual(P.rechercherClientsRenovation("", RENO), []);
  assert.deepEqual(P.rechercherClientsRenovation("sci test", RENO).map((c) => c.id), ["r2"]);
  assert.deepEqual(P.rechercherClientsRenovation("EXEMPLE ville", RENO).map((c) => c.id), ["r1", "r2"]);
  assert.deepEqual(P.rechercherClientsRenovation("0600000002", RENO).map((c) => c.id), ["r3"]);
  assert.ok(!P.rechercherClientsRenovation("exemple", RENO).some((c) => c.id === "r5"), "archivée écartée");
});

// ─── 3. Pré-remplissage de la fiche Rénovation ─────────────────────────────
test("8. « En son nom » : particulier, nom / prénom / e-mail / téléphone repris ; adresse à saisir (règles existantes)", () => {
  const f = P.ficheRenovationDepuisInvest(INVEST_SEUL, "en_son_nom");
  assert.deepEqual(f, { type: "particulier", nom: "EXEMPLE", prenom: "Alice", raison_sociale: "", contact_nom: "", email: "Alice.Exemple@exemple.test", telephone: "+33 6 11 22 33 44", pays: "France" });
  const manque = controlerFiche("client", f).map((m) => m.champ);
  assert.deepEqual(manque, ["adresse", "code_postal", "ville"], "les champs obligatoires viennent de reglesSaisieProgbat.mjs");
});
test("9. couple sans prénom : le prénom reste VIDE et le formulaire l'exige", () => {
  const f = P.ficheRenovationDepuisInvest(INVEST_COUPLE, "en_son_nom");
  assert.equal(f.prenom, "");
  assert.equal(f.nom, "ZOE et ZACK");
  assert.ok(controlerFiche("client", f).some((m) => m.champ === "prenom"));
});
test("10. « Via une société » : raison sociale et adresse à saisir, contact pré-rempli", () => {
  const f = P.ficheRenovationDepuisInvest(INVEST_SEUL, "via_societe");
  assert.equal(f.type, "societe");
  assert.equal(f.raison_sociale, "");
  assert.equal(f.contact_nom, "Alice EXEMPLE");
  const manque = controlerFiche("client", f).map((m) => m.champ);
  assert.ok(manque.includes("raison_sociale") && manque.includes("adresse"));
  assert.ok(!manque.includes("contact_nom") && !manque.includes("prenom"));
  assert.equal(P.ficheRenovationDepuisInvest(INVEST_COUPLE, "via_societe").contact_nom, "ZOE et ZACK");
  assert.equal(P.ficheRenovationDepuisInvest(INVEST_SEUL, "autre"), null);
  assert.deepEqual(P.MODES_CREATION.map((m) => m.label), ["En son nom", "Via une société"]);
});

// ─── 4. Prospect Invest depuis une fiche Rénovation ────────────────────────
test("11. prospect : sans responsable (« À attribuer »), source « Client Rénovation », provenance mémorisée", () => {
  const p = P.prospectDepuisClientRenovation({ ...RENO[0], adresse: "1 rue Fictive", adresse_complement: "Bât. B", code_postal: "00000", pays: "France" }, { auteur: "conseiller@exemple.test" });
  assert.equal(p.responsable, "");
  assert.equal(p.source, "Client Rénovation");
  assert.equal(p.statut, "nouveau");
  assert.equal(p.adresse, "1 rue Fictive, Bât. B");
  assert.deepEqual(p.donnees, { provenance: { type: "client_renovation", client_renovation_id: "r1" } });
  assert.equal(p.created_by, "conseiller@exemple.test");
  assert.equal(P.prospectVientDuClient(p, "r1"), true);
  assert.equal(P.prospectVientDuClient(p, "r2"), false);
  assert.equal(P.prospectVientDuClient({ donnees: {} }, "r1"), false);
});
test("12. prospect depuis une société : raison sociale dans « société », contact jamais découpé", () => {
  const p = P.prospectDepuisClientRenovation(RENO[1]);
  assert.equal(p.societe, "SCI DU TEST");
  assert.equal(p.nom, "Alice Exemple");
  assert.equal(p.prenom, "");
  assert.equal(p.created_by, "Profero");
});
test("13. doublons : règle existante chercherDoublon, parmi prospects ET clients Invest", () => {
  const p = P.prospectDepuisClientRenovation(RENO[0]);
  const d = chercherDoublon(p, { prospects: [], clients: [INVEST_SEUL] });
  assert.equal(d.type, "client");
  assert.equal(d.fort, true, "même e-mail : on bloque");
  const homonyme = chercherDoublon(p, { prospects: [{ id: "p1", nom: "Exemple", prenom: "Alice", is_deleted: false }], clients: [] });
  assert.equal(homonyme.fort, false, "même nom seulement : proposé, pas bloqué");
  assert.equal(chercherDoublon(P.prospectDepuisClientRenovation(RENO[2]), { prospects: [], clients: [INVEST_SEUL] }), null);
});

// ─── 5. Opérations des clients liés (statuts existants) ────────────────────
test("14. opérations : client de l'opération ou client propre du chantier ; statuts de statutsChantier.mjs", () => {
  const operations = [
    { id: "o1", nom: "Opération Fictive A", client_id: "r1" },
    { id: "o2", nom: "Opération Fictive B", client_id: "rX" },
    { id: "o3", nom: "Opération Fictive C", client_id: "rX" },
    { id: "o4", nom: "Opération Fictive D", client_id: "r2" },
    { id: "o5", nom: "Opération Archivée", client_id: "r1", archive_le: "2026-01-01" },
  ];
  const chantiers = [
    { id: "c1", operation_id: "o1", nom: "Logement 1", statut: "en_cours" },
    { id: "c2", operation_id: "o1", nom: "Logement 2", statut: "a_l_etude" },
    { id: "c3", operation_id: "o1", nom: "Logement 3", statut: "termine", client_id: "rX" },
    { id: "c4", operation_id: "o2", nom: "Logement B1", statut: "planifie", client_id: "r1" },
    { id: "c5", operation_id: "o2", nom: "Logement B2", statut: "termine" },
    { id: "c6", operation_id: "o3", nom: "Logement C1", statut: "en_cours" },
    { id: "c7", operation_id: "o1", nom: "Logement archivé", statut: "en_cours", archive_le: "2026-01-01" },
  ];
  const r = P.operationsDesClientsRenovation({ clientIds: ["r1", "r2"], operations, chantiers });
  assert.deepEqual(r.map((o) => o.operation.id), ["o1", "o2", "o4"]);
  const [a, b, d] = r;
  assert.deepEqual(a.chantiers.map((c) => [c.chantier.id, c.statut]), [["c1", "en_cours"], ["c2", "a_l_etude"]], "c3 a son propre client, c7 archivé");
  assert.equal(a.statut.statut, "en_cours");
  assert.equal(a.clientId, "r1");
  assert.deepEqual(b.chantiers.map((c) => c.chantier.id), ["c4"]);
  assert.equal(b.clientId, "r1");
  assert.equal(d.statut.statut, "vide", "opération sans chantier : « Sans chantier », jamais « Terminée »");
  assert.equal(d.statut.label, "Sans chantier");
  assert.deepEqual(P.operationsDesClientsRenovation({ clientIds: [], operations, chantiers }), []);
});

// ─── 6. Garde-fous du code ──────────────────────────────────────────────────
function fichiers(dir) {
  const out = [];
  for (const nom of readdirSync(join(racine, dir))) {
    const rel = `${dir}/${nom}`;
    if (statSync(join(racine, rel)).isDirectory()) out.push(...fichiers(rel));
    else if (/\.(js|jsx|mjs)$/.test(nom)) out.push(rel);
  }
  return out;
}
const SRC = fichiers("src");
// Fichiers du lot 1. Le lot 2 (transmission d'un bien, opérations écrites par
// chantiersDonnees.js, notification par send-push) a ses propres garde-fous :
// scripts/verif-passerelles-lot2.mjs.
const LOT1 = ["BlocRenovationInvest.jsx", "PasserellesFicheClientRenovation.jsx", "ReglagesPasserellesAdmin.jsx", "passerellesDonnees.js", "passerellesInvestRenovation.js", "passerellesInvestRenovation.mjs"];
const PASSERELLES = SRC.filter((f) => f.startsWith("src/Passerelles/") && LOT1.includes(f.slice("src/Passerelles/".length)));

test("15. écritures dans `clients` : uniquement src/Renovation/clientsDonnees.js", () => {
  const ecrit = /from\(\s*["'`]clients["'`]\s*\)\s*\.\s*(insert|update|upsert|delete)\s*\(/;
  const fautifs = SRC.filter((f) => f !== "src/Renovation/clientsDonnees.js" && ecrit.test(sansCommentaires(lire(f))));
  assert.deepEqual(fautifs, []);
  const cd = lire("src/Renovation/clientsDonnees.js");
  assert.match(cd, /export async function lierClientInvest\(clientId, investClientId\)/);
  assert.match(cd, /\.update\(\{ invest_client_id: investClientId \|\| null \}\)/, "le lien n'écrit que la colonne invest_client_id");
  // Lot 2 : operations.invest_client_id (l'acquéreur, autre table) est préparé par
  // passerellesTransmission.mjs et écrit par chantiersDonnees.js seulement
  // (contrôlé par scripts/verif-passerelles-lot2.mjs).
  const LOT2_OPERATIONS = ["src/Passerelles/passerellesTransmission.mjs"];
  const fautifsLien = SRC.filter((f) => f !== "src/Renovation/clientsDonnees.js" && !LOT2_OPERATIONS.includes(f) && /invest_client_id\s*:/.test(sansCommentaires(lire(f))));
  assert.deepEqual(fautifsLien, [], "invest_client_id n'est écrit nulle part ailleurs");
});
test("16. colonne pas encore appliquée tolérée : les lectures existantes ne la demandent pas", () => {
  const cols = lire("src/Renovation/clientsDonnees.js").match(/const COLS_CLIENT = "([^"]*)"/)[1];
  assert.ok(!cols.includes("invest_client_id"), "COLS_CLIENT sans invest_client_id");
  const lecteurs = SRC.filter((f) => /chargerClientsLiesInvest|chargerClientsAvecLienInvest|chargerLienInvestClient|lierClientInvest\(/.test(sansCommentaires(lire(f))));
  assert.deepEqual(lecteurs.filter((f) => !f.startsWith("src/Passerelles/") && f !== "src/Renovation/clientsDonnees.js"), [], "seuls les écrans Passerelles appellent ces fonctions");
});
test("17. interrupteur coupé : blocs et boutons non montés (Invest et Rénovation)", () => {
  const don = sansCommentaires(lire("src/Passerelles/passerellesDonnees.js"));
  assert.match(don, /const \[actif, setActif\] = useState\(false\)/, "coupé tant que rien n'est lu");
  assert.match(don, /if \(r\.reglages\.mode !== "admin"\) \{ setActif\(passerellesVisiblesPour\(r\.reglages, \{ estAdmin: false \}\)\); return; \}/, "coupé ou tous : aucune autre requête");
  assert.match(don, /setActif\(passerellesVisiblesPour\(r\.reglages, \{ estAdmin: estAdminProfil\(p\) \}\)\)/, "admins seulement : rôle du profil courant");
  const fiche = sansCommentaires(lire("src/Invest/crm/FicheClientV2.jsx"));
  assert.match(fiche, /const passerellesActives = usePasserellesActives\(profil\);/, "côté Invest : profil courant");
  // Projet fiche-client-salesforce, tâche 7 : le bloc Rénovation suit la relation client dans l'onglet Dossier (Suivi retiré).
  assert.match(fiche, /onglet === "dossier" && \(\s*<div id="fiche-relation"[\s\S]*?\{passerellesActives && \(\s*<SectionBloc T=\{T\} titre="Rénovation">\s*<Carte T=\{T\}><BlocRenovationInvest /);
  const modale = sansCommentaires(lire("src/Renovation/ComposantsCommerciaux.jsx"));
  assert.match(modale, /const passerellesActives = usePasserellesActives\(\);/);
  assert.match(modale, /\{!nouveau && passerellesActives && <PasserellesFicheClientRenovation /);
  // Lot 2 : le bloc « Rénovation » est aussi monté par la fenêtre « Transmettre
  // à la Rénovation » (étape 2), elle-même conditionnée à l'interrupteur
  // (vérifié par scripts/verif-passerelles-lot2.mjs).
  const attendus = { BlocRenovationInvest: ["src/Invest/crm/FicheClientV2.jsx", "src/Passerelles/TransmissionBienRenovation.jsx"], PasserellesFicheClientRenovation: ["src/Renovation/ComposantsCommerciaux.jsx"] };
  for (const [comp, ou] of Object.entries(attendus)) {
    const usages = SRC.filter((f) => new RegExp(`<${comp}\\b`).test(sansCommentaires(lire(f))));
    assert.deepEqual(usages.sort(), [...ou].sort(), `${comp} monté seulement là où l'interrupteur est vérifié`);
  }
  const prop = sansCommentaires(lire("src/Passerelles/PasserellesFicheClientRenovation.jsx"));
  assert.match(prop, /if \(!peutProposer\) return null;/, "« Proposer à Invest » masqué sans droit de création de prospect");
  assert.match(don, /supabase\.rpc\("invest_peut_voir", \{ page: "prospection" \}\)/);
  assert.match(don, /supabase\.rpc\("invest_peut_voir", \{ page: "crm" \}\)/);
  assert.match(prop, /if \(!invest\.lisible\) return <div style=\{cadre\}>Investisseur suivi par Profero Invest\.<\/div>;/, "invest_clients illisible : mention simple, sans erreur");
});
test("18. Réglages : onglet admin seulement ; source « Client Rénovation » dans Prospection", () => {
  const reg = sansCommentaires(lire("src/Passerelles/ReglagesPasserellesAdmin.jsx"));
  assert.match(reg, /type="radio"/, "trois choix radio");
  assert.match(reg, /MODES_PASSERELLES\.map/);
  const admin = lire("src/Renovation/Admin.jsx");
  assert.match(admin, /\.\.\.\(isAdmin \? \[\["passerelles", "Passerelles Invest", Plug\]\] : \[\]\)/);
  assert.match(admin, /\{adminTab==="passerelles" && isAdmin && \(\s*<ReglagesPasserellesAdmin T=\{T\} profil=\{profil\}\/>/);
  const sources = lire("src/Invest/prospectionSources.mjs").match(/export const SOURCES_PROPOSEES = \[([\s\S]*?)\];/)[1]; // liste des sources de la fiche Prospection
  assert.ok(sources.includes(`"${P.SOURCE_CLIENT_RENOVATION}"`));
});
test("19. périmètre : rien vers ProGBat, invest_dossier_etapes, opérations ou chantiers ; un seul ajout Invest (prospect)", () => {
  const tout = PASSERELLES.map((f) => sansCommentaires(lire(f))).join("\n");
  assert.ok(!/invest_dossier_etapes|progbat-|functions\.invoke/.test(tout));
  assert.ok(!/from\(\s*["'`](operations|chantiers|invest_clients)["'`]\s*\)\s*\.\s*(insert|update|upsert|delete)/.test(tout), "Rénovation et clients Invest en lecture seule");
  assert.equal((tout.match(/\.insert\(/g) || []).length, 1, "une seule écriture Invest");
  assert.match(tout, /from\("invest_prospects"\)\.insert\(payload\)/);
  assert.ok(!/\.delete\(/.test(tout));
  assert.ok(!/lucide/.test(sansCommentaires(lire("src/Passerelles/BlocRenovationInvest.jsx"))), "fiche CRM : pas d'icône Lucide");
  assert.ok(!/from\s+["'](\.\.\/)+access(\.js)?["']/.test(tout), "access.js ni importé ni touché");
});
test("20. modules purs : ni base, ni horloge ; façade .js", () => {
  const pur = sansCommentaires(lire("src/Passerelles/passerellesInvestRenovation.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(|fetch\(/.test(pur));
  assert.match(lire("src/Passerelles/passerellesInvestRenovation.js"), /export \* from "\.\/passerellesInvestRenovation\.mjs";/);
});
test("21. migration : purement additive (colonne facultative + index), ON DELETE SET NULL, aucun droit touché", () => {
  const noms = readdirSync(join(racine, "supabase/migrations")).filter((f) => /_passerelles_clients_invest\.sql$/.test(f));
  assert.equal(noms.length, 1);
  assert.ok(noms[0] > "20261209134302", "horodatage postérieur");
  const sql = lire(`supabase/migrations/${noms[0]}`).replace(/--[^\n]*/g, "").toLowerCase();
  assert.match(sql, /alter table public\.clients\s+add column if not exists invest_client_id uuid\s+references public\.invest_clients\(id\) on delete set null;/);
  assert.match(sql, /create index if not exists clients_invest_client_id_idx\s+on public\.clients \(invest_client_id\);/);
  const reste = sql.replace("on delete set null", "");
  assert.ok(!/\bdrop\b|\bdelete\b|\btruncate\b|\bupdate\b|\binsert\b|\bpolicy\b|\bgrant\b|\brevoke\b|security\s+definer|create\s+(or\s+replace\s+)?function|create table|not null|\bunique\b/.test(reste), "rien d'autre que créer");
});
test("22. journal des mises à jour : entrée en langage métier, désactivé par défaut", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /Passerelles Invest ↔ Rénovation/);
  assert.match(j, /désactivé par défaut/);
});

console.log(`${n} tests passés`);
