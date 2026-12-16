#!/usr/bin/env node
// Projet « Profero Invest pensé pour le téléphone » — tâche 5a : les
// enregistrements de Prospection (création d'un prospect, compte rendu d'appel,
// relance) sont sortis de Prospection.jsx dans un module commun, pour que la
// future saisie rapide (bouton « + ») écrive exactement par le même chemin.
//
//   node scripts/verif-invest-prospection-enregistrements.mjs
//
// Échoue si
//   • ce qui est écrit en base pour une création, un appel ou une relance
//     change (table, colonnes, valeurs par défaut, ordre des écritures,
//     historique, mail de notification, messages d'erreur) ;
//   • une personne déjà connue peut être créée une deuxième fois ;
//   • Prospection.jsx recommence à écrire elle-même ces enregistrements, ou
//     gagne une écriture directe de plus dans invest_prospects ou
//     invest_prospect_actions, en dehors du module ;
//   • le module de préparation cesse d'être pur (base, horloge, navigateur).
//
// Node pur, aucune dépendance, aucun accès réseau, aucune base. TOUTES les
// fiches ci-dessous sont inventées pour le test (noms « FICTIF », adresses en
// exemple.test) : exemples issus des tests, données fictives. La base est une
// fausse base en mémoire qui note chaque appel.

process.env.TZ = "UTC";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as M from "../src/Invest/prospectionSaisie.mjs";
import * as E from "../src/Invest/prospectionEnregistrements.js";
import { MESSAGE_TROP_LOIN, libelleMotifPerte } from "../src/Invest/prospectionSuivi.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const compter = (src, re) => (src.match(re) || []).length;
const sansCommentaires = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

let n = 0;
const ok = async (libelle, fn) => { await fn(); n += 1; console.log(`  ✓ ${libelle}`); };

// ─── Données fictives ───────────────────────────────────────────────────────
const PROFIL_FICTIF = { email: "conseiller.fictif@exemple.test", nom: "FICTIF Conseiller", prenom: "Camille", role: "commercial" };
const JOUR = "2026-12-16";
const INSTANT = "2026-12-16T09:30:00.000Z";
const BLOC = "(bloc « Prochaine action » de la fiche)";

const prospectFictif = (plus = {}) => ({
  id: "prospect-fictif-1",
  nom: "FICTIF Martin",
  prenom: "Lou",
  societe: "",
  telephone: "06 00 00 00 02",
  email: "lou.fictif@exemple.test",
  source: "Salon fictif",
  responsable: "Camille",
  statut: "contact",
  objectif: "",
  budget_global: 200000,
  zone_recherche: "Ville fictive",
  prochaine_action: "Appeler",
  date_prochaine_action: "2026-12-10",
  date_rdv: null,
  honoraires_estimes_ht: null,
  ca_potentiel_ht: null,
  commentaire: "",
  donnees: { import_source: "fichier fictif", suivi: { reports_sans_echange: 1 } },
  is_deleted: false,
  ...plus,
});

// Fausse base : note chaque appel (table, opération, charge utile, filtres) et
// répond comme Supabase ({ data, error }). Aucune vraie base n'est jointe.
function fausseBase({ tables = {}, echec = {}, mail = { data: { ok: true, provider: "fictif" }, error: null } } = {}) {
  const journal = [];
  let compteur = 0;
  const copie = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  tables = copie(tables); // la base a ses propres lignes : jamais les objets de l'appelant
  const executer = (q) => {
    journal.push({ table: q.table, op: q.op, ...(q.op === "select" ? { colonnes: q.colonnes } : { charge: copie(q.charge) }), filtres: q.filtres });
    const refus = echec[`${q.table}.${q.op}`];
    if (refus) return { data: null, error: { message: refus } };
    const lignes = (tables[q.table] ||= []);
    const garde = (l) => q.filtres.every(([c, v]) => l[c] === v);
    if (q.op === "select") {
      const trouvees = lignes.filter(garde);
      return q.single ? { data: copie(trouvees[0]) || null, error: trouvees[0] ? null : { message: "ligne absente (base fictive)" } } : { data: copie(trouvees), error: null };
    }
    if (q.op === "insert") {
      compteur += 1;
      const ligne = { id: `cree-fictif-${compteur}`, ...copie(q.charge) };
      lignes.push(ligne);
      return { data: copie(ligne), error: null };
    }
    const cible = lignes.find(garde);
    if (!cible) return { data: null, error: { message: "ligne absente (base fictive)" } };
    Object.assign(cible, copie(q.charge));
    return { data: copie(cible), error: null };
  };
  const supabase = {
    from(table) {
      const q = { table, op: "select", colonnes: null, charge: undefined, filtres: [], single: false };
      const api = {
        select(colonnes) { if (q.op === "select") q.colonnes = colonnes; return api; },
        insert(charge) { q.op = "insert"; q.charge = charge; return api; },
        update(charge) { q.op = "update"; q.charge = charge; return api; },
        eq(colonne, valeur) { q.filtres.push([colonne, valeur]); return api; },
        single() { q.single = true; return api; },
        then(suite, rejet) { return Promise.resolve().then(() => executer(q)).then(suite, rejet); },
      };
      return api;
    },
    functions: {
      async invoke(nom, options) { journal.push({ fonction: nom, corps: copie(options.body) }); return mail; },
    },
  };
  return { supabase, journal, tables };
}

const contexte = (base, plus = {}) => ({ supabase: base.supabase, profil: PROFIL_FICTIF, jour: JOUR, maintenant: () => INSTANT, ...plus });
const resume = (journal) => journal.map((l) => l.ecran || (l.fonction ? `mail ${l.fonction}` : `${l.op} ${l.table}`));
// Fonctions d'écran : notées dans le même journal, pour vérifier l'ordre.
const ecran = (journal, noms, plus = {}) => Object.fromEntries([...noms.map((nom) => [nom, () => { journal.push({ ecran: `écran ${nom}` }); }]), ...Object.entries(plus)]);
const silence = async (fn) => { const w = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = w; } };

// ─── 1. Module de préparation : pur, façade, mêmes valeurs par défaut ───────
const srcSaisie = lire("src/Invest/prospectionSaisie.mjs");
const srcEnreg = lire("src/Invest/prospectionEnregistrements.js");
const jsx = lire("src/Invest/Prospection.jsx");

await ok("module de préparation pur (ni base, ni horloge, ni navigateur), façade .js, imports de modules purs seulement", () => {
  const code = sansCommentaires(srcSaisie);
  assert.ok(!/supabase|new Date\(\)|Date\.now|localStorage|sessionStorage|window\.|document\.|console\./.test(code));
  assert.deepEqual([...code.matchAll(/from "([^"]+)"/g)].map((m) => m[1]).sort(),
    ["./prospectionRelances.mjs", "./prospectionSources.mjs", "./prospectionSuivi.mjs"]);
  assert.match(lire("src/Invest/prospectionSaisie.js"), /export \* from "\.\/prospectionSaisie\.mjs";/);
});

await ok("module des écritures : le client Supabase est reçu en paramètre, jamais importé ; il n'importe que des modules purs", () => {
  const code = sansCommentaires(srcEnreg);
  assert.deepEqual([...code.matchAll(/from "([^"]+)"/g)].map((m) => m[1]).sort(),
    ["./prospectionRelances.mjs", "./prospectionSaisie.mjs", "./prospectionSuivi.mjs", "./prospectsUnifies.mjs"]);
  assert.ok(!/localStorage|sessionStorage|window\.|document\./.test(code), "aucun accès au navigateur : utilisable hors de la page");
  // Deux tables seulement, plus la lecture des fiches clients pour les doublons.
  assert.deepEqual([...new Set([...code.matchAll(/\.from\("([^"]+)"\)/g)].map((m) => m[1]))].sort(),
    ["invest_clients", "invest_prospect_actions", "invest_prospects"]);
  assert.equal(compter(code, /\.(delete|upsert|rpc)\(/g), 0, "ni suppression, ni upsert, ni fonction SQL");
  assert.equal(compter(code, /\.insert\(/g), 2, "création du prospect, entrée d'historique");
  assert.equal(compter(code, /\.update\(/g), 3, "fiche modifiée, changement d'étape, suite faite");
});

await ok("fiche vierge de « Nouveau prospect » : conseiller connecté, « Appeler » le jour même, étape « Nouveau »", () => {
  assert.deepEqual(M.formulaireNouveauProspect(PROFIL_FICTIF, JOUR), {
    nom: "", prenom: "", societe: "", telephone: "", email: "", source: "", responsable: "Camille", statut: "nouveau",
    objectif: "", budget_global: "", zone_recherche: "", prochaine_action: "Appeler", date_prochaine_action: JOUR,
    prochain_point_etape: "", date_prochain_point_etape: "", long_terme: false, justification_long_terme: "",
    date_rdv: "", honoraires_estimes_ht: "", commentaire: "",
  });
  assert.equal(M.formulaireNouveauProspect({ nom: "FICTIF Sans Prénom" }, JOUR).responsable, "FICTIF Sans Prénom");
  assert.equal(M.formulaireNouveauProspect(null, JOUR).responsable, "");
  assert.equal(M.auteur(PROFIL_FICTIF), "conseiller.fictif@exemple.test");
  assert.equal(M.auteur({}), "Profero");
  assert.equal(M.NEW_PROSPECT_NOTIFICATION_EMAIL, "matthieu.fumoleau@groupe-profero.com");
});

await ok("libellés d'étape de l'historique = ceux de la page (STATUTS), « converti » lu « Signé », relances « À relancer »", () => {
  for (const [id, libelle] of Object.entries(M.LIBELLES_ETAPES)) {
    assert.ok(jsx.includes(`{ id: "${id}", label: "${libelle}",`), `étape ${id} : « ${libelle} » dans la liste STATUTS de la page`);
  }
  assert.equal(compter(jsx.slice(jsx.indexOf("const STATUTS = ["), jsx.indexOf("];", jsx.indexOf("const STATUTS = ["))), /\{ id: "/g), Object.keys(M.LIBELLES_ETAPES).length);
  assert.equal(M.libelleEtape("converti"), "Signé");
  assert.equal(M.libelleEtape("relance_2"), "À relancer");
  assert.equal(M.libelleEtape("valeur inconnue"), "Nouveau");
  assert.equal(M.libelleEtape(undefined), "Nouveau");
});

// ─── 2. Création d'un prospect ──────────────────────────────────────────────
const formulaireCreation = (plus = {}) => ({
  ...M.formulaireNouveauProspect(PROFIL_FICTIF, JOUR),
  nom: "  FICTIF Dupont ", prenom: "Alex", telephone: "06 00 00 00 01", source: "Recommandation fictive", ...plus,
});
const CHARGE_CREATION = {
  nom: "FICTIF Dupont", prenom: "Alex", societe: "", telephone: "06 00 00 00 01", email: "", source: "Recommandation fictive",
  responsable: "Camille", statut: "nouveau", objectif: "", budget_global: null, zone_recherche: "",
  prochaine_action: "Appeler", date_prochaine_action: JOUR, date_rdv: null, honoraires_estimes_ht: null, ca_potentiel_ht: null,
  commentaire: "",
  donnees: { suivi: { prochain_point_etape: "", date_prochain_point_etape: null, long_terme: null } },
  updated_by: "conseiller.fictif@exemple.test", is_deleted: false, created_by: "conseiller.fictif@exemple.test",
};

await ok("création : doublons relus, prospect écrit, historique « création », puis écran, puis mail — dans cet ordre, avec ces valeurs", async () => {
  const base = fausseBase({ tables: { invest_prospects: [], invest_clients: [] } });
  const r = await E.enregistrerFicheProspect(contexte(base), { form: formulaireCreation(), fiche: null }, ecran(base.journal, ["apresEnregistrement"]));
  assert.deepEqual(resume(base.journal), [
    "select invest_prospects", "select invest_clients", "insert invest_prospects", "insert invest_prospect_actions",
    "écran apresEnregistrement", "mail notify-new-prospect",
  ]);
  assert.equal(base.journal[0].colonnes, "id,nom,prenom,email,telephone,statut,converted_client_id,is_deleted");
  assert.deepEqual(base.journal[0].filtres, [["is_deleted", false]]);
  assert.equal(base.journal[1].colonnes, "id,nom,prenom,email,telephone,statut");
  assert.deepEqual(base.journal[2].charge, CHARGE_CREATION);
  assert.deepEqual(base.journal[3].charge, {
    prospect_id: "cree-fictif-1", created_by: "conseiller.fictif@exemple.test", date_action: INSTANT,
    type_action: "création", resume: "Prospect créé dans le CRM Prospection.", resultat: "Création prospect",
    prochaine_action: "Appeler", date_prochaine_action: JOUR,
    donnees: { source: "CRM Prospection", auteur: "conseiller.fictif@exemple.test", historique_automatique: true, creation_prospect: true },
  });
  assert.deepEqual(base.journal[5].corps, {
    to: "matthieu.fumoleau@groupe-profero.com", mode: "création manuelle",
    prospect: {
      id: "cree-fictif-1", nom: "FICTIF Dupont", prenom: "Alex", societe: "", telephone: "06 00 00 00 01", email: "",
      source: "Recommandation fictive", responsable: "Camille", objectif: "", budget_global: null, zone_recherche: "",
      prochaine_action: "Appeler", date_prochaine_action: JOUR, date_rdv: null, honoraires_estimes_ht: null, commentaire: "",
      created_at: INSTANT,
    },
  });
  assert.equal(r.ok, true); assert.equal(r.isNew, true); assert.equal(r.prospect.id, "cree-fictif-1");
  assert.deepEqual(r.notification, { ok: true, message: "Mail envoyé via fictif." });
  assert.equal(r.notificationSignature, null);
});

await ok("création refusée avant toute lecture : sans nom, sans source, sans conseiller, sans prochaine action datée, à plus de 31 jours, long terme sans justification", async () => {
  const cas = [
    [{ nom: "", prenom: "" }, "Renseigne au minimum un prénom, un nom ou une société."],
    [{ source: "" }, "Pour créer un prospect, indique la source (bloc « Identité & contact » de la fiche)."],
    [{ responsable: "", source: " " }, "Pour créer un prospect, indique le conseiller / responsable et la source (bloc « Identité & contact » de la fiche)."],
    [{ prochaine_action: "" }, `Indique la prochaine action (appeler, envoyer un message…). ${BLOC}`],
    [{ date_prochaine_action: "" }, `Indique la date de la prochaine action. ${BLOC}`],
    [{ date_prochaine_action: "2026-12-15" }, `La date de la prochaine action est déjà passée : choisis aujourd'hui ou plus tard. ${BLOC}`],
    [{ date_prochaine_action: "2027-01-17" }, `${MESSAGE_TROP_LOIN} ${BLOC}`],
    [{ long_terme: true, justification_long_terme: " " }, `Prospect long terme : écris pourquoi (ex : projet prévu pour 2028, attend la vente de sa résidence). ${BLOC}`],
  ];
  for (const [plus, erreur] of cas) {
    const base = fausseBase();
    assert.deepEqual(await E.enregistrerFicheProspect(contexte(base), { form: formulaireCreation(plus), fiche: null }), { erreur });
    assert.deepEqual(base.journal, [], `rien lu ni écrit : ${erreur}`);
  }
  // 31 jours exactement : accepté ; au-delà avec « long terme » justifié : accepté, justification datée du jour.
  const limite = fausseBase();
  assert.equal((await E.enregistrerFicheProspect(contexte(limite), { form: formulaireCreation({ date_prochaine_action: "2027-01-16" }), fiche: null })).ok, true);
  const long = fausseBase();
  await E.enregistrerFicheProspect(contexte(long), { form: formulaireCreation({ date_prochaine_action: "2028-03-01", long_terme: true, justification_long_terme: " projet fictif 2028 " }), fiche: null });
  assert.deepEqual(long.journal[2].charge.donnees.suivi.long_terme, { justification: "projet fictif 2028", depuis: JOUR });
});

await ok("création : une personne déjà connue n'est jamais créée deux fois (même téléphone = jamais ; même nom = seulement sur décision)", async () => {
  const dejaLa = { id: "prospect-fictif-9", nom: "FICTIF Autre", prenom: "Sam", email: "", telephone: "0600000001", statut: "contact", is_deleted: false };
  const homonyme = { id: "prospect-fictif-8", nom: "FICTIF Dupont", prenom: "Alex", email: "", telephone: "", statut: "contact", is_deleted: false };
  const ecrit = (base) => base.journal.filter((l) => l.op === "insert" || l.op === "update" || l.fonction).length;

  // Même téléphone, sans décision possible : refus, rien d'écrit.
  let base = fausseBase({ tables: { invest_prospects: [dejaLa], invest_clients: [] } });
  let r = await E.enregistrerFicheProspect(contexte(base), { form: formulaireCreation(), fiche: null });
  assert.match(r.erreur, /^Sam FICTIF Autre existe déjà dans Prospection \(.+\)\. Rien n'a été créé\.$/);
  assert.equal(r.doublon.fort, true); assert.equal(ecrit(base), 0);
  // Même téléphone, même si l'écran répond « créer » : jamais créé.
  base = fausseBase({ tables: { invest_prospects: [dejaLa], invest_clients: [] } });
  r = await E.enregistrerFicheProspect(contexte(base), { form: formulaireCreation(), fiche: null }, { arbitrerDoublon: () => "creer" });
  assert.equal(r.arrete, true); assert.equal(r.erreur, undefined); assert.equal(ecrit(base), 0);
  // Fiche du CRM Clients au même téléphone : même refus.
  base = fausseBase({ tables: { invest_prospects: [], invest_clients: [{ ...dejaLa, id: "client-fictif-1" }] } });
  r = await E.enregistrerFicheProspect(contexte(base), { form: formulaireCreation(), fiche: null });
  assert.match(r.erreur, /existe déjà dans le CRM Clients/); assert.equal(ecrit(base), 0);
  // Homonyme (même nom + prénom) : pas créé sans décision ; pas créé si l'écran ouvre la fiche existante ; créé si « créer ».
  base = fausseBase({ tables: { invest_prospects: [homonyme], invest_clients: [] } });
  r = await E.enregistrerFicheProspect(contexte(base), { form: formulaireCreation(), fiche: null });
  assert.match(r.erreur, /Rien n'a été créé\.$/); assert.equal(r.doublon.fort, false); assert.equal(ecrit(base), 0);
  base = fausseBase({ tables: { invest_prospects: [homonyme], invest_clients: [] } });
  r = await E.enregistrerFicheProspect(contexte(base), { form: formulaireCreation(), fiche: null }, { arbitrerDoublon: () => "arreter" });
  assert.equal(r.arrete, true); assert.equal(ecrit(base), 0);
  base = fausseBase({ tables: { invest_prospects: [homonyme], invest_clients: [] } });
  r = await E.enregistrerFicheProspect(contexte(base), { form: formulaireCreation(), fiche: null }, { arbitrerDoublon: async ({ phrase }) => { assert.match(phrase, /existe déjà/); return "creer"; } });
  assert.equal(r.ok, true); assert.equal(ecrit(base), 3, "prospect, historique, mail");
  // Doublons illisibles : on ne crée pas à l'aveugle.
  base = fausseBase({ echec: { "invest_clients.select": "lecture refusée (fictif)" } });
  r = await E.enregistrerFicheProspect(contexte(base), { form: formulaireCreation(), fiche: null });
  assert.deepEqual(r, { erreur: "Impossible de vérifier les doublons (lecture refusée (fictif)) : rien n'a été créé." }); assert.equal(ecrit(base), 0);
});

await ok("création : écriture refusée par la base → message, ni historique ni mail ; mail non confirmé → prospect créé, échec du mail rendu", async () => {
  let base = fausseBase({ echec: { "invest_prospects.insert": "refus fictif" } });
  assert.deepEqual(await E.enregistrerFicheProspect(contexte(base), { form: formulaireCreation(), fiche: null }), { erreur: "refus fictif" });
  assert.deepEqual(resume(base.journal), ["select invest_prospects", "select invest_clients", "insert invest_prospects"]);
  base = fausseBase({ mail: { data: { ok: false, warning: "envoi non confirmé (fictif)" }, error: null } });
  const r = await silence(() => E.enregistrerFicheProspect(contexte(base), { form: formulaireCreation(), fiche: null }));
  assert.equal(r.ok, true); assert.deepEqual(r.notification, { ok: false, message: "envoi non confirmé (fictif)" });
});

// ─── 3. Relance planifiée (= fiche sauvegardée, deux champs changés) ────────
await ok("relance : suivi relu en base, fiche réécrite, historique « suivi » — report sans échange compté, reste de donnees conservé, aucun mail", async () => {
  const p = prospectFictif();
  // En base, donnees a bougé depuis l'affichage (clé ajoutée par un collègue) : c'est la valeur de la base qui sert.
  const base = fausseBase({ tables: { invest_prospects: [{ ...p, donnees: { ...p.donnees, cle_ajoutee_entre_temps: "fictif" } }] } });
  const demande = { prochaine_action: "Envoyer un message", date_prochaine_action: "2026-12-23" };
  assert.deepEqual(M.formulaireRelance(p, demande), { ...M.prospectToForm(p), ...demande }, "la fiche telle quelle, deux champs changés");
  const r = await E.planifierRelanceProspect(contexte(base), { prospect: p, ...demande }, ecran(base.journal, ["apresEnregistrement"]));
  assert.deepEqual(resume(base.journal), ["select invest_prospects", "update invest_prospects", "insert invest_prospect_actions", "écran apresEnregistrement"]);
  assert.equal(base.journal[0].colonnes, "donnees");
  assert.deepEqual(base.journal[0].filtres, [["id", "prospect-fictif-1"]]);
  assert.deepEqual(base.journal[1].filtres, [["id", "prospect-fictif-1"]]);
  assert.deepEqual(base.journal[1].charge, {
    nom: "FICTIF Martin", prenom: "Lou", societe: "", telephone: "06 00 00 00 02", email: "lou.fictif@exemple.test",
    source: "Salon fictif", responsable: "Camille", statut: "contact", objectif: "", budget_global: 200000, zone_recherche: "Ville fictive",
    prochaine_action: "Envoyer un message", date_prochaine_action: "2026-12-23", date_rdv: null,
    honoraires_estimes_ht: null, ca_potentiel_ht: null, commentaire: "",
    donnees: {
      import_source: "fichier fictif", cle_ajoutee_entre_temps: "fictif",
      suivi: { reports_sans_echange: 2, prochain_point_etape: "", date_prochain_point_etape: null, long_terme: null },
    },
    updated_by: "conseiller.fictif@exemple.test", is_deleted: false,
  });
  assert.deepEqual(base.journal[2].charge, {
    prospect_id: "prospect-fictif-1", created_by: "conseiller.fictif@exemple.test", date_action: INSTANT,
    type_action: "suivi", resume: "Prochaine action mise à jour : Envoyer un message · 23/12/2026", resultat: "Suivi commercial mis à jour",
    prochaine_action: "Envoyer un message", date_prochaine_action: "2026-12-23",
    donnees: {
      source: "CRM Prospection", auteur: "conseiller.fictif@exemple.test", historique_automatique: true,
      suivi_modifie: true, champ: "prochaine_action", ancienne_action: "Appeler", ancienne_date: "2026-12-10",
      nouvelle_action: "Envoyer un message", nouvelle_date: "2026-12-23",
    },
  });
  assert.equal(r.ok, true); assert.equal(r.isNew, false); assert.equal(r.notification, null); assert.equal(r.notificationSignature, null);
});

await ok("relance refusée sans rien écrire : 3e report sans échange, plus de 31 jours, fiche du CRM Clients, suivi illisible", async () => {
  const ecrit = (base) => base.journal.filter((l) => l.op !== "select").length;
  const p = prospectFictif();
  let base = fausseBase({ tables: { invest_prospects: [{ ...p, donnees: { suivi: { reports_sans_echange: 2 } } }] } });
  assert.deepEqual(await E.planifierRelanceProspect(contexte(base), { prospect: p, prochaine_action: "Appeler", date_prochaine_action: "2026-12-20" }),
    { erreur: "Date de la prochaine action non repoussée : 2 reports sans échange : note un échange, change l'étape ou classe perdu. Rien n'a été enregistré." });
  assert.equal(ecrit(base), 0);
  base = fausseBase({ tables: { invest_prospects: [p] } });
  assert.deepEqual(await E.planifierRelanceProspect(contexte(base), { prospect: p, prochaine_action: "Appeler", date_prochaine_action: "2027-02-01" }),
    { erreur: `${MESSAGE_TROP_LOIN} ${BLOC}` });
  assert.equal(ecrit(base), 0);
  base = fausseBase();
  assert.deepEqual(await E.planifierRelanceProspect(contexte(base), { prospect: { ...p, _depuisCrm: true }, prochaine_action: "Appeler", date_prochaine_action: "2026-12-20" }),
    { erreur: "Cette personne est une fiche du CRM Clients : sa relance se planifie dans le CRM." });
  assert.deepEqual(base.journal, []);
  assert.deepEqual(await E.planifierRelanceProspect(contexte(base), { prospect: null, prochaine_action: "Appeler", date_prochaine_action: "2026-12-20" }),
    { erreur: "Prospect introuvable : actualise la page." });
  base = fausseBase({ echec: { "invest_prospects.select": "lecture refusée (fictif)" } });
  assert.deepEqual(await E.planifierRelanceProspect(contexte(base), { prospect: p, prochaine_action: "Appeler", date_prochaine_action: "2026-12-20" }),
    { erreur: "Non enregistré : lecture du suivi impossible (lecture refusée (fictif))." });
  assert.equal(ecrit(base), 0);
  // Même action à une date plus proche : ce n'est pas un report (compteur inchangé).
  base = fausseBase({ tables: { invest_prospects: [prospectFictif({ date_prochaine_action: "2026-12-28" })] } });
  await E.planifierRelanceProspect(contexte(base), { prospect: prospectFictif({ date_prochaine_action: "2026-12-28" }), prochaine_action: "Appeler", date_prochaine_action: "2026-12-20" });
  assert.equal(base.journal[1].charge.donnees.suivi.reports_sans_echange, 1);
});

// ─── 4. Compte rendu d'appel (« Appelé ») ───────────────────────────────────
const suiteFictive = (plus = {}) => ({ prochaine_action: "  Envoyer une proposition ", date_prochaine_action: "2026-12-18", long_terme: false, justification_long_terme: "", ...plus });

await ok("appel sans changement d'étape : suivi relu, suite écrite (compteur de reports remis à 0), historique « appel » avec le résultat et la note", async () => {
  const p = prospectFictif({ date_prochaine_action: "2026-12-15" });
  const base = fausseBase({ tables: { invest_prospects: [p] } });
  const r = await E.enregistrerAppelProspect(contexte(base), { prospect: p, resultat: "echange", note: "  intéressé par Lyon ", suite: suiteFictive(), nouveauStatut: null },
    ecran(base.journal, ["avantEcriture", "apresEcriture", "apresHistorique", "termine", "suiteEcrite", "suiteHistorisee"]));
  assert.deepEqual(resume(base.journal), ["select invest_prospects", "update invest_prospects", "écran suiteEcrite", "insert invest_prospect_actions", "écran suiteHistorisee"]);
  assert.equal(base.journal[0].colonnes, "donnees");
  assert.deepEqual(base.journal[1].filtres, [["id", "prospect-fictif-1"]]);
  assert.deepEqual(base.journal[1].charge, {
    prochaine_action: "Envoyer une proposition", date_prochaine_action: "2026-12-18",
    donnees: { import_source: "fichier fictif", suivi: { reports_sans_echange: 0, long_terme: null } },
    updated_by: "conseiller.fictif@exemple.test",
  });
  assert.deepEqual(base.journal[3].charge, {
    prospect_id: "prospect-fictif-1", created_by: "conseiller.fictif@exemple.test", date_action: INSTANT,
    type_action: "appel",
    resume: "Appel · résultat : Échange · note : intéressé par Lyon · prochaine action : Envoyer une proposition le 18/12/2026",
    resultat: "Échange", prochaine_action: "Envoyer une proposition", date_prochaine_action: "2026-12-18",
    donnees: {
      source: "CRM Prospection", auteur: "conseiller.fictif@exemple.test", historique_automatique: true,
      saisie_rapide_appel: true, note: "intéressé par Lyon", resultat_fait: "echange",
      ancienne_action: "Appeler", ancienne_date: "2026-12-15", reports_sans_echange: 0,
    },
  });
  assert.equal(r.ok, true); assert.equal(r.changementEtape, false); assert.equal(r.avertissement, null);
  assert.equal(r.prospect.prochaine_action, "Envoyer une proposition");
});

await ok("appel : un répondeur compte comme un report (1 → 2) et est refusé au 3e ; résultat et suite obligatoires ; rien d'écrit en cas de refus", async () => {
  const p = prospectFictif();
  const ecrit = (base) => base.journal.filter((l) => l.op !== "select").length;
  let base = fausseBase({ tables: { invest_prospects: [p] } });
  await E.enregistrerAppelProspect(contexte(base), { prospect: p, resultat: "repondeur", note: "", suite: suiteFictive(), nouveauStatut: null });
  assert.equal(base.journal[1].charge.donnees.suivi.reports_sans_echange, 2);
  assert.equal(base.journal[2].charge.resume, "Appel · résultat : Répondeur / pas de réponse · prochaine action : Envoyer une proposition le 18/12/2026");
  assert.equal(base.journal[2].charge.donnees.note, null);
  assert.equal(base.journal[2].charge.donnees.reports_sans_echange, 2);
  // Le compteur lu est celui de la base, pas celui de la ligne affichée.
  base = fausseBase({ tables: { invest_prospects: [{ ...p, donnees: { suivi: { reports_sans_echange: 2 } } }] } });
  assert.deepEqual(await E.enregistrerAppelProspect(contexte(base), { prospect: p, resultat: "repondeur", note: "", suite: suiteFictive(), nouveauStatut: null }),
    { erreur: "Répondeur : 2 reports sans échange : note un échange, change l'étape ou classe perdu." });
  assert.equal(ecrit(base), 0);
  base = fausseBase({ tables: { invest_prospects: [p] } });
  assert.deepEqual(await E.enregistrerAppelProspect(contexte(base), { prospect: p, resultat: "", note: "", suite: suiteFictive(), nouveauStatut: null }),
    { erreur: "Choisis le résultat de l'action (répondeur, échange, RDV pris…)." });
  assert.deepEqual(await E.enregistrerAppelProspect(contexte(base), { prospect: p, resultat: "echange", note: "", suite: suiteFictive({ prochaine_action: " " }), nouveauStatut: null }),
    { erreur: "Indique la prochaine action (appeler, envoyer un message…)." });
  assert.deepEqual(await E.enregistrerAppelProspect(contexte(base), { prospect: p, resultat: "echange", note: "", suite: suiteFictive({ date_prochaine_action: "2027-03-01" }), nouveauStatut: null }),
    { erreur: MESSAGE_TROP_LOIN });
  assert.equal(ecrit(base), 0);
  base = fausseBase({ tables: { invest_prospects: [p] }, echec: { "invest_prospects.update": "refus fictif" } });
  assert.deepEqual(await E.enregistrerAppelProspect(contexte(base), { prospect: p, resultat: "echange", note: "", suite: suiteFictive(), nouveauStatut: null }),
    { erreur: "Non enregistré : refus fictif" });
  assert.equal(base.journal.filter((l) => l.table === "invest_prospect_actions").length, 0, "pas d'historique pour une suite non enregistrée");
});

await ok("appel : suite enregistrée mais historique refusé → c'est dit (l'appel ne serait pas tracé), jamais passé sous silence", async () => {
  const p = prospectFictif();
  const base = fausseBase({ tables: { invest_prospects: [p] }, echec: { "invest_prospect_actions.insert": "refus fictif" } });
  const r = await silence(() => E.enregistrerAppelProspect(contexte(base), { prospect: p, resultat: "echange", note: "", suite: suiteFictive(), nouveauStatut: null }));
  assert.equal(r.ok, true);
  assert.equal(r.avertissement, "Suite enregistrée, mais l'appel n'a pas pu être noté dans l'historique : note-le depuis la fiche du prospect.");
  // « Fait, prochaine étape » de la remise à plat (pas un appel) : même écriture, entrée « note », pas d'avertissement.
  const base2 = fausseBase({ tables: { invest_prospects: [p] } });
  const r2 = await E.enregistrerSuiteFaite(contexte(base2), { prospect: p, suite: suiteFictive(), nouveauStatut: null, resultatId: "echange" });
  assert.equal(base2.journal[2].charge.type_action, "note");
  assert.equal(base2.journal[2].charge.resume, "Remise à plat : « Appeler » faite · résultat : Échange · prochaine action : Envoyer une proposition le 18/12/2026");
  assert.deepEqual(base2.journal[2].charge.donnees, {
    source: "CRM Prospection", auteur: "conseiller.fictif@exemple.test", historique_automatique: true, remise_a_plat: true,
    resultat_fait: "echange", ancienne_action: "Appeler", ancienne_date: "2026-12-10", reports_sans_echange: 0,
  });
  assert.equal(r2.avertissement, null);
});

await ok("appel avec « Passer l'étape en RDV » : par le changement d'étape (statut, suite, compteur à 0), historique « appel », sur la ligne à jour de l'écran", async () => {
  const p = prospectFictif();
  const base = fausseBase({ tables: { invest_prospects: [p] } });
  const r = await E.enregistrerAppelProspect(contexte(base), { prospect: p, resultat: "rdv", note: "", suite: suiteFictive({ prochaine_action: "Programmer un RDV" }), nouveauStatut: "rdv" },
    ecran(base.journal, ["avantEcriture", "echecEcriture", "apresEcriture", "apresHistorique", "mailSignature", "termine", "suiteEcrite", "suiteHistorisee"]));
  assert.deepEqual(resume(base.journal), [
    "select invest_prospects", "select invest_prospects", "écran avantEcriture", "update invest_prospects", "écran apresEcriture",
    "insert invest_prospect_actions", "écran apresHistorique", "écran termine",
  ]);
  assert.deepEqual(base.journal[3].charge, {
    prochaine_action: "Programmer un RDV", date_prochaine_action: "2026-12-18",
    donnees: { import_source: "fichier fictif", suivi: { reports_sans_echange: 0, long_terme: null } },
    statut: "rdv", updated_by: "conseiller.fictif@exemple.test",
  });
  assert.deepEqual(base.journal[5].charge, {
    prospect_id: "prospect-fictif-1", created_by: "conseiller.fictif@exemple.test", date_action: INSTANT,
    type_action: "appel",
    resume: "Statut mis à jour : Contact → RDV · Appel · résultat : RDV pris · prochaine action : Programmer un RDV le 18/12/2026",
    resultat: "RDV pris", prochaine_action: "Programmer un RDV", date_prochaine_action: "2026-12-18",
    donnees: { source: "CRM Prospection", auteur: "conseiller.fictif@exemple.test", historique_automatique: true, changement_statut: true, ancien_statut: "contact", nouveau_statut: "rdv" },
  });
  assert.equal(r.ok, true); assert.equal(r.changementEtape, true); assert.equal(r.statut, "rdv");

  // La page fournit la ligne à jour de sa liste : c'est elle qui sert à l'étape d'avant.
  const base2 = fausseBase({ tables: { invest_prospects: [p] } });
  await E.enregistrerAppelProspect(contexte(base2, { trouverProspect: () => prospectFictif({ statut: "relance_1" }) }),
    { prospect: p, resultat: "rdv", note: "", suite: suiteFictive(), nouveauStatut: "rdv" });
  assert.match(base2.journal[3].charge.resume, /^Statut mis à jour : À relancer \(2e relance\) → RDV · Appel/);
  assert.equal(base2.journal[3].charge.donnees.ancien_statut, "relance_1");
  const base3 = fausseBase({ tables: { invest_prospects: [p] } });
  assert.deepEqual(await E.enregistrerAppelProspect(contexte(base3, { trouverProspect: () => undefined }), { prospect: p, resultat: "rdv", note: "", suite: suiteFictive(), nouveauStatut: "rdv" }),
    { erreur: "Prospect introuvable : actualise la page." });
  assert.equal(base3.journal.filter((l) => l.op !== "select").length, 0);
  // Écriture refusée : l'écran est prévenu, l'erreur est rendue, pas d'historique.
  const base4 = fausseBase({ tables: { invest_prospects: [p] }, echec: { "invest_prospects.update": "refus fictif" } });
  const r4 = await E.enregistrerAppelProspect(contexte(base4), { prospect: p, resultat: "rdv", note: "", suite: suiteFictive(), nouveauStatut: "rdv" }, ecran(base4.journal, ["echecEcriture", "termine"]));
  assert.deepEqual(r4, { erreur: "Non enregistré : refus fictif" });
  assert.deepEqual(resume(base4.journal).slice(-2), ["update invest_prospects", "écran echecEcriture"]);
});

await ok("appel « Pas intéressé » → classé perdu : motif, date de perte, suite effacée, historique « appel » avec le motif", async () => {
  const p = prospectFictif();
  const base = fausseBase({ tables: { invest_prospects: [p] } });
  const r = await E.classerPerduProspect(contexte(base), { prospect: p, raison: "prix", apresAppel: { resultat: "Pas intéressé", note: "trop cher (fictif)" } });
  assert.deepEqual(resume(base.journal), ["select invest_prospects", "update invest_prospects", "insert invest_prospect_actions"]);
  assert.deepEqual(base.journal[1].charge, {
    raison_perte: "prix", date_perte: JOUR, prochaine_action: null, date_prochaine_action: null,
    donnees: { import_source: "fichier fictif", suivi: { reports_sans_echange: 0 } },
    statut: "perdu", updated_by: "conseiller.fictif@exemple.test",
  });
  const h = base.journal[2].charge;
  assert.equal(h.type_action, "appel");
  assert.equal(h.resume, `Statut mis à jour : Contact → Perdu · motif : ${libelleMotifPerte("prix")} · Appel · résultat : Pas intéressé · note : trop cher (fictif)`);
  assert.equal(h.resultat, "Pas intéressé");
  assert.equal(h.prochaine_action, null); assert.equal(h.date_prochaine_action, null);
  assert.deepEqual(h.donnees, { source: "CRM Prospection", auteur: "conseiller.fictif@exemple.test", historique_automatique: true, changement_statut: true, ancien_statut: "contact", nouveau_statut: "perdu", raison_perte: "prix" });
  assert.equal(r.statut, "perdu");
  // Sans appel (fenêtre « Classer perdu » seule) : entrée « changement statut », résultat « Statut modifié ».
  const base2 = fausseBase({ tables: { invest_prospects: [p] } });
  await E.classerPerduProspect(contexte(base2), { prospect: p, raison: "prix" });
  assert.equal(base2.journal[2].charge.type_action, "changement statut");
  assert.equal(base2.journal[2].charge.resultat, "Statut modifié");
  assert.equal(base2.journal[2].charge.resume, `Statut mis à jour : Contact → Perdu · motif : ${libelleMotifPerte("prix")}`);
});

await ok("changement d'étape : retour d'un perdu (motif effacé), passage en « Signé » (mail de signature après l'historique)", async () => {
  const perdu = prospectFictif({ statut: "perdu", raison_perte: "prix", date_perte: "2026-11-01" });
  let base = fausseBase({ tables: { invest_prospects: [perdu] } });
  await E.appliquerStatutProspect(contexte(base), { prospect: perdu, nouveauStatut: "contact", extra: { prochaine_action: "Appeler", date_prochaine_action: "2026-12-17" }, resumeExtra: " · prochaine action : Appeler le 17/12/2026" });
  assert.deepEqual(base.journal[1].charge, {
    raison_perte: null, date_perte: null, prochaine_action: "Appeler", date_prochaine_action: "2026-12-17",
    donnees: { import_source: "fichier fictif", suivi: { reports_sans_echange: 0 } }, statut: "contact", updated_by: "conseiller.fictif@exemple.test",
  });
  assert.equal(base.journal[2].charge.resume, "Statut mis à jour : Perdu → Contact · prochaine action : Appeler le 17/12/2026");
  const p = prospectFictif({ statut: "proposition" });
  base = fausseBase({ tables: { invest_prospects: [p] } });
  const r = await E.appliquerStatutProspect(contexte(base), { prospect: p, nouveauStatut: "signe" }, ecran(base.journal, ["apresHistorique", "mailSignature", "termine"]));
  assert.deepEqual(resume(base.journal), ["select invest_prospects", "update invest_prospects", "insert invest_prospect_actions", "écran apresHistorique", "mail notify-new-prospect", "écran mailSignature", "écran termine"]);
  assert.equal(base.journal[4].corps.mode, "passage en signé");
  assert.deepEqual(r.notificationSignature, { ok: true, message: "Mail envoyé via fictif." });
  // « À relancer » choisi pour un prospect déjà en relance : le compteur de relance est gardé.
  const rel = prospectFictif({ statut: "relance_1" });
  base = fausseBase({ tables: { invest_prospects: [rel] } });
  await E.appliquerStatutProspect(contexte(base), { prospect: rel, nouveauStatut: "relance" });
  assert.equal(base.journal[1].charge.statut, "relance_1");
  assert.deepEqual(await E.appliquerStatutProspect(contexte(fausseBase()), { prospect: undefined, nouveauStatut: "rdv" }), { erreur: "Prospect introuvable : actualise la page." });
});

await ok("historique : rien d'écrit sans prospect ou sans texte ; mail : jamais d'exception, l'échec est rendu", async () => {
  const base = fausseBase();
  assert.equal(await E.ajouterHistoriqueProspect(contexte(base), { prospectId: "", resume: "texte fictif" }), null);
  assert.equal(await E.ajouterHistoriqueProspect(contexte(base), { prospectId: "prospect-fictif-1", resume: "   " }), null);
  assert.deepEqual(base.journal, []);
  assert.deepEqual(await E.notifierNouveauProspect(contexte(base), null), { ok: false, message: "Prospect introuvable pour la notification." });
  const casse = { functions: { invoke: async () => { throw new Error("réseau coupé (fictif)"); } } };
  assert.deepEqual(await silence(() => E.notifierNouveauProspect({ supabase: casse, profil: PROFIL_FICTIF }, prospectFictif())), { ok: false, message: "réseau coupé (fictif)" });
});

// ─── 5. Filet : la page passe par le module ─────────────────────────────────
await ok("Prospection.jsx : création, fiche, appel, « Fait », changement d'étape et « perdu » passent par le module", () => {
  assert.match(jsx, /\} from "\.\/prospectionEnregistrements\.js";/);
  assert.match(jsx, /const r = await enregistrerFicheProspect\(\{ supabase, profil \}, \{ form, fiche: selected \}, \{/);
  assert.match(jsx, /const r = await appliquerStatutProspect\(contexteSuivi\(\), \{ prospect, nouveauStatut: newStatus, extra, resumeExtra, options \}, ecranStatut\(prospectId\)\);/);
  assert.match(jsx, /return retourSuite\(await enregistrerSuiteFaite\(contexteSuivi\(\), \{ prospect, suite, nouveauStatut, resultatId, options \}, ecranSuite\(prospect\)\)\);/);
  assert.match(jsx, /const r = retourSuite\(await enregistrerAppelProspect\(contexteSuivi\(\), \{ prospect: p, resultat, note, suite, nouveauStatut \}, ecranSuite\(p\)\)\);/);
  assert.match(jsx, /const r = await classerPerduProspect\(contexteSuivi\(\),/);
  assert.match(jsx, /const addHistoryEntry = \(entree\) => ajouterHistoriqueProspect\(\{ supabase, profil \}, entree\);/);
  assert.match(jsx, /const lireDonnees = \(prospectId\) => lireDonneesProspect\(\{ supabase \}, prospectId\);/);
  assert.match(jsx, /const lireConnus = \(\) => lireConnusProspection\(\{ supabase \}\);/);
  assert.match(jsx, /notifierNouveauProspect\(\{ supabase \}, prospect, mode\)/);
  assert.match(jsx, /const fresh = formulaireNouveauProspect\(profil, todayIso\(\)\);/);
  // Même jour et même liste que l'écran pour les écritures de suivi.
  assert.match(jsx, /const contexteSuivi = \(\) => \(\{ supabase, profil, jour: jourSuivi, trouverProspect: \(id\) => prospects\.find\(\(p\) => p\.id === id\) \}\);/);
  // Chaque fonction du module n'est appelée qu'à un seul endroit de la page.
  for (const f of ["enregistrerFicheProspect", "appliquerStatutProspect", "enregistrerSuiteFaite", "enregistrerAppelProspect", "classerPerduProspect", "ajouterHistoriqueProspect", "lireDonneesProspect", "lireConnusProspection", "notifierNouveauProspect"]) {
    assert.equal(compter(jsx, new RegExp(`${f}\\(`, "g")), 1, `${f} : un seul appel dans la page`);
  }
});

await ok("Prospection.jsx : plus aucune copie des règles déplacées (définitions, textes d'historique, mail)", () => {
  const code = sansCommentaires(jsx);
  for (const def of ["const EMPTY_FORM", "function prospectToForm", "function formToPayload", "function auteur(", "function num(", "function txt(", "function dateOnly(", "function fmtDate(", "function isSignedStatus(", "const NEW_PROSPECT_NOTIFICATION_EMAIL"]) {
    assert.ok(!code.includes(def), `« ${def} » n'est plus défini dans la page (importé de prospectionSaisie.mjs)`);
  }
  for (const texte of [
    "Prospect créé dans le CRM Prospection.", "Création prospect", "Prochaine action mise à jour :", "Point d’étape mis à jour :",
    "Statut mis à jour :", "historique_automatique", "saisie_rapide_appel", "creation_prospect", "changement_statut",
    'functions.invoke("notify-new-prospect", {\n        body: {\n          to: NEW_PROSPECT_NOTIFICATION_EMAIL',
    "Renseigne au minimum un prénom, un nom ou une société.", "Impossible de vérifier les doublons (${connus.erreur}) : rien n'a été créé.",
    "Suite enregistrée, mais l'appel n'a pas pu être noté", "lecture du suivi impossible",
  ]) {
    assert.ok(!code.includes(texte), `« ${texte} » n'est écrit qu'à un seul endroit, hors de la page`);
    assert.equal(compter(srcSaisie + srcEnreg, new RegExp(texte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\n\s*/g, "\\s*"), "g")) >= 1 || texte.startsWith("functions.invoke"), true, `« ${texte} » présent dans le module`);
  }
});

await ok("Prospection.jsx : inventaire exact des écritures directes restantes — toute nouvelle écriture dans ces deux tables doit passer par le module", () => {
  // Ce qui reste dans la page n'est ni une création, ni un appel, ni une
  // relance planifiée : attribution à un conseiller, import en nombre, report
  // de la remise à plat, échange / tâche saisi dans la fiche, masquage,
  // conversion en client. Ajouter une ligne ici = décision explicite.
  const ATTENDU = [
    "handleDropConseiller update invest_prospects",
    "importParsedProspects insert invest_prospects",
    "reporterSuite update invest_prospects",
    "addAction insert invest_prospect_actions",
    "addAction update invest_prospects",
    "softDelete update invest_prospects",
    "markProspectAsConverted update invest_prospects",
    "markProspectAsConverted insert invest_prospect_actions",
    "convertClient update invest_prospects",
  ];
  const trouve = [];
  const re = /\.from\("(invest_prospects|invest_prospect_actions)"\)/g;
  let m;
  while ((m = re.exec(jsx))) {
    const op = (jsx.slice(m.index, m.index + 200).match(/\.(select|insert|update|upsert|delete)\(/) || [])[1];
    assert.ok(op, `opération illisible après ${m[0]} (caractère ${m.index})`);
    if (op === "select") continue;
    const fonctions = [...jsx.slice(0, m.index).matchAll(/\n  const (\w+) = (?:useCallback\()?(?:async )?\(/g)];
    trouve.push(`${fonctions.at(-1)?.[1]} ${op} ${m[1]}`);
  }
  assert.deepEqual(trouve, ATTENDU);
  // Aucun accès à ces tables par un autre nom (variable, gabarit) qui échapperait à l'inventaire.
  assert.equal(compter(jsx, /invest_prospects|invest_prospect_actions/g) - compter(jsx, /\.from\("(invest_prospects|invest_prospect_actions)"\)/g),
    compter(jsx, /^\s*(\/\/|\*).*(invest_prospects|invest_prospect_actions)/gm), "ces tables ne sont nommées ailleurs que dans des commentaires");
  // Les fonctions de la page qui enregistraient ne touchent plus la base elles-mêmes.
  for (const [debut, fin] of [["const saveProspect = async () => {", "const updateProspectStatus"], ["const appliquerStatut = async (", "const quickStatus"], ["const faitSuite = async (", "const perduRemiseAPlat"], ["const enregistrerAppel = async (", "const appelVersPerdu"], ["const validerPerteFenetre = async (", "const reporterSuite"]]) {
    const i = jsx.indexOf(debut);
    const corps = jsx.slice(i, jsx.indexOf(fin, i));
    assert.ok(i > 0 && corps.length > 100 && corps.length < 6000, `bloc « ${debut} » retrouvé`);
    assert.ok(!/supabase\s*\.from\(|\.insert\(|\.update\(|\.upsert\(|\.delete\(|functions\.invoke/.test(corps), `« ${debut} » : aucune écriture directe`);
  }
});

await ok("fenêtres « Appelé » et « Classer perdu » : exportées telles quelles, elles n'écrivent rien (le parent enregistre)", () => {
  assert.match(jsx, /\nexport function FenetreAppel\(\{ prospect, jour, onEnregistrer, onClasserPerdu, onAnnuler \}\) \{/);
  assert.match(jsx, /\nexport function FenetrePerte\(\{ prospect, onValider, onAnnuler \}\) \{/);
  assert.equal(compter(jsx, /\nexport default function Prospection\(/g), 1);
  const debut = jsx.indexOf("export function FenetreAppel(");
  const fenetre = jsx.slice(debut, jsx.indexOf("const CLE_AFFICHER_TERMINEES", debut));
  assert.ok(!/supabase|\.insert\(|\.update\(|ProspectP?\(ctx|enregistrerAppelProspect|enregistrerSuiteFaite/.test(fenetre));
  assert.match(fenetre, /const r = await onEnregistrer\(\{ resultat, note, suite, nouveauStatut: changement \? "rdv" : null \}\);/);
});

await ok("aucune page, aucun droit, aucune migration : src/access.js ne connaît pas ces modules ; branché comme UNE étape", () => {
  assert.ok(!/prospectionEnregistrements|prospectionSaisie/.test(lire("src/access.js")));
  const w = lire(".github/workflows/verifications.yml");
  assert.equal(compter(w, /node scripts\/verif-invest-prospection-enregistrements\.mjs/g), 1);
});

console.log(`\nOK verif-invest-prospection-enregistrements — ${n} vérifications : création, appel et relance écrivent ce qu'écrivait la page (exemples issus des tests, données fictives) ; la page passe par le module.`);
