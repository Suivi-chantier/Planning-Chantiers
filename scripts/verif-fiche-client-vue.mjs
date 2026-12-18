#!/usr/bin/env node
// Projet fiche-client-salesforce, tâche 1 : module pur de la nouvelle fiche client (maquette B).
//
//   node scripts/verif-fiche-client-vue.mjs
//
// Sans base (Node pur), sur des données fictives (exemple issu des tests, données fictives) :
//   1. module pur : aucun import Supabase, aucune horloge (pas de new Date() sans paramètre, pas de Date.now) ;
//      relit friseCartes / besoinClient / capaciteEmprunt (tâche 7 : champ structuré, sinon capaciteBancaire) / vueJalons / derniersContacts / lignesArchive, sans
//      recalcul du pilotage ni des jalons ; façade .js ;
//   2. en-tête : donnée absente = « non renseigné », jamais 0 € ni valeur inventée (budget 0 compris) ;
//   3. même prochaine action, échéance, retard, qui agit, conseiller et phase que la carte de la frise ;
//   4. bouton « Cocher « <jalon> » » : présent pour un jalon en cours non prouvé, absent si prouvé, décalé, clos,
//      hors frise, phase illisible ;
//   5. dernier échange : même date que la Synthèse, type, résumé court ; « aucun échange noté » ; lecture impossible ;
//   6. missions empilées : en cours d'abord (la plus récente en haut), archivées repliées avec motif ;
//   7. workflow : une étape dans un lot « rapides-* ».
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as V from "../src/Invest/crm/ficheClientVue.mjs";
import * as F from "../src/Invest/crm/friseCartes.mjs";
import * as S from "../src/Invest/crm/sourcesPhases.mjs";
import { lignesAvancement } from "../src/Invest/crm/avancementVue.mjs";
import { derniersContacts } from "../src/Invest/crm/crmV2Vue.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (src) => src.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.stack || e.message}`); }
};

// ── Exemple issu des tests, données fictives ────────────────────────────────
const AUJ = "2026-12-17";
const moins = (n) => { const d = new Date(`${AUJ}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const plus = (n) => moins(-n);
const clients = [
  { id: "c1", nom: "Fictif-a", prenom: "Alice", telephone: "06 11 22 33 44", budget: 210000, strategie_data: { apport: "25000" } },
  { id: "c2", nom: "Fictif-b", prenom: "Bruno", budget: 0, strategie_data: { budget_max: "", apport: "" }, conseiller: "Ancien conseiller" },
  { id: "c3", nom: "Fictif-c", prenom: "Chloé", budget: 300000 },
  { id: "c4", nom: "Fictif-d", prenom: "Denis", budget: 150000 },
];
const dossier = (id, client_id, statut = "actif", extra = {}) => ({ id, client_id, reference: `REF-${id}`, statut, type_mission: "accompagnement_acquisition", conseiller_id: "u1", ...extra });
const dossiers = [
  dossier("d1", "c1", "actif", { date_ouverture: "2026-06-02" }),
  dossier("d0", "c1", "clos", { date_ouverture: "2025-01-10", date_cloture: "2026-01-15", motif_cloture: "Projet terminé (bien loué / revendu)" }),
  dossier("dA", "c1", "abandonne", { date_ouverture: "2025-05-01", date_cloture: null, motif_cloture: "Autre : déménagement" }),
  dossier("d2", "c2", "actif", { conseiller_id: null }),
  dossier("d3", "c3", "suspendu", { decale_le: "2026-12-01T10:00:00Z", date_reprise_prevue: "2027-03-01", motif_decalage: "Financement à retravailler" }),
  dossier("d4", "c4", "actif"),
];
let n = 0;
const ORDRE = ["signature", "collecte", "documents", "analyse", "strategie", "recherche", "opportunites", "financement", "structuration", "acquisition", "suivi"];
const e = (dossier_id, etape, statut, extra = {}) => ({ id: `e${++n}`, dossier_id, operation_id: null, etape, statut, date_fin: statut === "terminee" ? "2026-06-01" : null, balle: ["en_cours", "en_attente", "bloquee"].includes(statut) ? "profero" : null, ...extra });
const finies = (d, jusqua) => ORDRE.slice(0, jusqua).map((k) => e(d, k, "terminee"));
const etapes = [
  // d1 : Achat, financement en cours, la banque a la main, action en retard de 3 jours ; compromis prouvé (onglet Acquisition).
  ...finies("d1", 7), e("d1", "financement", "en_cours", { prochaine_action: "Relancer la banque fictive", echeance: moins(3), balle: "banque" }), e("d1", "acquisition", "a_venir"),
  // d2 : Recherche en cours, aucune prochaine action, budget 0 sur la fiche.
  ...finies("d2", 5), e("d2", "recherche", "en_cours"),
  // d3 : décalé, Recherche.
  ...finies("d3", 5), e("d3", "recherche", "en_cours", { prochaine_action: "Rappeler le client", echeance: plus(80) }),
  // d4 : Mission & stratégie, Documents en cours (jalon « Documents reçus » à faire d'après l'étape).
  ...finies("d4", 2), e("d4", "documents", "en_cours", { prochaine_action: "Relancer les pièces", echeance: plus(4), balle: "client" }),
  ...finies("d0", 11),
];
const complements = dossiers.map((d) => ({ id: d.id, lettre_mission_statut: "signee", lettre_mission_signee_le: "2026-01-10", reprise: null, suivi_offre2: null }));
const sources = {
  dossiers: complements, taches: [], pieces: [], propositions: [], financements: [], banques: [], jalons: [],
  acquisitions: [{ dossier_id: "d1", offre_acceptee_le: "2026-10-20", compromis_signe_le: "2026-11-28", abandon_le: null }],
};
const utilisateurs = [{ id: "u1", nom: "Conseiller fictif" }];
const lignes = lignesAvancement({ dossiers, clients, etapes, taches: [], utilisateurs, aujourdhui: AUJ });
const parDossier = S.donneesPhasesParDossier({ dossiers, etapes, sources });
const phases = { erreurs: [], parDossier };
const frise = F.friseCartes({ lignes, clients, aujourdhui: AUJ, phases });
const ligne = (id) => lignes.find((l) => l.dossierId === id);
const client = (id) => clients.find((c) => c.id === id);
const carteFrise = (id) => frise.cartes.find((c) => c.dossierId === id);
const chiffre = (t, cle) => t.chiffres.find((c) => c.cle === cle);
const tete = (id, cid, extra = {}) => V.enTeteFiche({ client: client(cid), ligne: ligne(id), phases, ...extra }, AUJ);

test("1. module pur : ni Supabase ni horloge, relit les modules de la frise, façade .js", () => {
  const src = lire("src/Invest/crm/ficheClientVue.mjs");
  const code = sansCommentaires(src);
  assert.ok(!/supabase/i.test(code), "aucun accès Supabase");
  assert.ok(!/new Date\(\s*\)|Date\.now\(/.test(code), "aucune horloge");
  assert.ok(!/import[^;]*from\s+"[^"]*\.js"/.test(code), "importe des modules .mjs seulement");
  for (const m of ["friseCartes, joursDeRetard", "besoinClient", "capaciteEmprunt", "vueJalons", "derniersContacts", "lignesArchive"]) {
    assert.ok(code.includes(m), `relit ${m}`);
  }
  // Tâche 3 (onglet Dossier) : l'étape où agir est relue par pilotageDossier → etapeAAgir (fonctions appelées, jamais
  // réécrites) — la même étape dont actionDuJour tire la prochaine action de la carte.
  assert.ok(!/missionPilotee|etapeCourante\(|jalonsDuDossier\(|jaugePhase\(|ouEnEstOn\(|echeanceEnClair\(|function pilotageDossier|function etapeAAgir/.test(code), "aucun recalcul parallèle du pilotage ni des jalons");
  assert.ok(!/pilotageDossier/.test(code) || /etapeAAgir\(pilotageDossier|etapeAAgir\(p\)/.test(code), "pilotage relu par etapeAAgir");
  assert.equal(lire("src/Invest/crm/ficheClientVue.js").trim().split("\n").at(-1), 'export * from "./ficheClientVue.mjs";');
});

test("2. en-tête : « non renseigné » jamais 0 € ; 6 chiffres dans l'ordre de la maquette", () => {
  const t1 = tete("d1", "c1");
  assert.deepEqual(t1.chiffres.map((c) => c.libelle), ["Budget", "Apport", "Capacité d'emprunt", "Conseiller", "Qui agit", "Prochaine action"]);
  assert.equal(chiffre(t1, "budget").texte, "210 000 €");
  assert.equal(chiffre(t1, "apport").texte, "25 000 €");
  assert.equal(chiffre(t1, "capacite").renseigne, false);
  assert.equal(chiffre(t1, "capacite").texte, "non renseigné");
  assert.equal(t1.nom, "FICTIF-A Alice");
  assert.equal(t1.reference, "REF-d1");
  const t2 = tete("d2", "c2");
  for (const cle of ["budget", "apport", "capacite"]) {
    const c = chiffre(t2, cle);
    assert.equal(c.valeur, null, `${cle} : null`);
    assert.equal(c.texte, "non renseigné", `${cle} : « non renseigné »`);
  }
  for (const t of [t1, t2]) for (const c of t.chiffres) assert.ok(!/^0\s*€|^0$/.test(String(c.texte)), `jamais 0 (${c.cle})`);
  const avecCapacite = tete("d1", "c1", { structuration: { donnees: { analyse: { analyse_bancaire: "190 000 € sur 25 ans" } } } });
  assert.equal(chiffre(avecCapacite, "capacite").texte, "190 000 € sur 25 ans");
  // Sans mission en cours / lecture impossible : dit, jamais une action ni un conseiller inventés.
  const sans = V.enTeteFiche({ client: client("c2"), ligne: null }, AUJ);
  assert.equal(chiffre(sans, "prochaine_action").texte, "aucune mission en cours");
  assert.equal(chiffre(sans, "qui_agit").texte, "aucune mission en cours");
  assert.equal(chiffre(sans, "conseiller").texte, "Ancien conseiller");
  const ill = V.enTeteFiche({ client: client("c1"), ligne: ligne("d1"), illisible: true }, AUJ);
  assert.equal(chiffre(ill, "prochaine_action").texte, "lecture impossible");
  assert.equal(chiffre(ill, "conseiller").texte, "lecture impossible");
  assert.equal(chiffre(ill, "budget").texte, "210 000 €", "le budget vient de la fiche client, toujours lisible");
});

test("3. même prochaine action, retard, qui agit, conseiller et phase que la frise", () => {
  for (const [id, cid] of [["d1", "c1"], ["d2", "c2"], ["d3", "c3"], ["d4", "c4"]]) {
    const t = tete(id, cid);
    const c = carteFrise(id);
    assert.ok(c, `carte de la frise pour ${id}`);
    assert.deepEqual(t.carte, c, `${id} : carte identique à celle de la frise`);
    assert.equal(t.prochaineAction.action, c.action, `${id} : action`);
    assert.deepEqual(t.prochaineAction.etat === "aucune" ? null : t.prochaineAction.echeance, c.action ? c.echeance : null, `${id} : échéance`);
    assert.equal(t.prochaineAction.retardJours, F.joursDeRetard(ligne(id), AUJ), `${id} : retard`);
    const qui = chiffre(t, "qui_agit");
    if (qui.renseigne) assert.equal(qui.valeur, c.quiDoitAgir, `${id} : qui agit`);
    assert.equal(chiffre(t, "conseiller").valeur, c.conseiller, `${id} : conseiller`);
    const ch = V.cheminFiche({ dossier: dossiers.find((d) => d.id === id), phases, aujourdhui: AUJ });
    assert.equal(ch.phase?.cle, c.phase?.cle, `${id} : phase`);
    assert.equal(ch.enCours?.cle ?? null, c.jalonEnCours?.cle ?? null, `${id} : jalon en cours`);
    assert.equal(ch.phase ? `${ch.phase.atteints}/${ch.phase.total}` : null, c.jauge ? `${c.jauge.atteints}/${c.jauge.total}` : null, `${id} : jauge`);
  }
  const t1 = tete("d1", "c1");
  assert.equal(t1.prochaineAction.action, "Relancer la banque fictive");
  assert.equal(t1.prochaineAction.retardJours, 3);
  assert.equal(t1.prochaineAction.enRetard, true);
  assert.equal(t1.prochaineAction.detail, `${moins(3).slice(8, 10)}/${moins(3).slice(5, 7)} · retard 3 j`);
  assert.equal(chiffre(t1, "qui_agit").valeur, "Banque");
  // Étape sans prochaine action : le texte proposé par le pilotage, tel que la carte de la frise l'affiche.
  assert.equal(chiffre(tete("d2", "c2"), "prochaine_action").texte, carteFrise("d2").action);
  assert.equal(chiffre(tete("d2", "c2"), "qui_agit").renseigne, true, "balle par défaut de l'étape en cours");
  assert.ok(tete("d3", "c3").decalage?.libelle.startsWith("Décalé · reprise le 01/03/2027"));
});

test("4. chemin : 4 phases fait / en cours / à venir ; bouton « Cocher » présent ou absent selon les règles", () => {
  const c1 = V.cheminFiche({ dossier: dossiers.find((d) => d.id === "d1"), phases, aujourdhui: AUJ });
  assert.deepEqual(c1.phases.map((p) => p.etat), ["fait", "fait", "en_cours", "a_venir"]);
  assert.equal(c1.phases[2].jauge, `${c1.phase.atteints}/${c1.phase.total}`);
  assert.equal(c1.enCours.cle, "dossier_bancaire");
  assert.deepEqual(c1.bouton, { libelle: "Cocher « Dossier bancaire »", jalon: "dossier_bancaire" });
  assert.equal(c1.jalons.length, 4);
  assert.equal(c1.jalons.filter((j) => j.enCours).length, 1);
  // Jalon en cours prouvé par les données (dossier bancaire « transmis ») : il passe, le suivant devient le jalon en cours.
  const avecFin = S.donneesPhasesParDossier({ dossiers, etapes, sources: { ...sources, financements: [{ dossier_id: "d1", dossier_statut: "transmis", transmis_le: "2026-12-03" }] } });
  const c1b = V.cheminFiche({ dossier: dossiers.find((d) => d.id === "d1"), phases: { erreurs: [], parDossier: avecFin }, aujourdhui: AUJ });
  assert.equal(c1b.enCours.cle, "offre_pret");
  assert.equal(c1b.bouton.libelle, "Cocher « Offre de prêt »");
  // Jalon « à faire » d'après l'étape (non prouvé) : cochable, même règle que le bloc « Jalons » (jalonCochable).
  const d4 = dossiers.find((d) => d.id === "d4");
  const c4 = V.cheminFiche({ dossier: d4, phases, aujourdhui: AUJ });
  assert.equal(c4.enCours.cle, "documents_recus");
  assert.ok(c4.bouton, "jalon « à faire » non prouvé : cochable, comme dans le bloc Jalons");
  // Décalé : pas de bouton.
  const c3 = V.cheminFiche({ dossier: dossiers.find((d) => d.id === "d3"), phases, aujourdhui: AUJ });
  assert.equal(c3.bouton, null);
  assert.match(c3.boutonAbsent, /décalé/);
  assert.equal(c3.etat, "ok", "un dossier décalé garde sa phase (carte grisée dans sa phase)");
  // Clos : pas de bouton, phase atteinte figée (même fonction que les Archives).
  const c0 = V.cheminFiche({ dossier: dossiers.find((d) => d.id === "d0"), phases, aujourdhui: AUJ });
  assert.equal(c0.etat, "archive");
  assert.equal(c0.bouton, null);
  assert.match(c0.boutonAbsent, /consultation seule/);
  // Hors frise (mission non signée) : pas de bouton.
  const nonSigne = S.donneesPhasesParDossier({ dossiers, etapes: etapes.filter((x) => x.dossier_id !== "d4" || x.etape !== "signature"),
    sources: { ...sources, dossiers: complements.map((c) => (c.id === "d4" ? { ...c, lettre_mission_statut: "envoyee", lettre_mission_signee_le: null } : c)) } });
  const c4h = V.cheminFiche({ dossier: d4, phases: { erreurs: [], parDossier: nonSigne }, aujourdhui: AUJ });
  assert.equal(c4h.etat, "hors_frise");
  assert.equal(c4h.bouton, null);
  // Phase illisible / pas encore lue : pas de bouton, aucune phase inventée.
  const ci = V.cheminFiche({ dossier: d4, phases: { erreurs: ["banques : refus"], parDossier }, aujourdhui: AUJ });
  assert.equal(ci.etat, "illisible");
  assert.equal(ci.bouton, null);
  assert.ok(ci.phases.every((p) => p.etat === "inconnu"));
  assert.equal(V.cheminFiche({ dossier: d4, phases: null }).etat, "chargement");
  // Tous les jalons de la phase atteints (Suivi : tout coché à la main) : pas de bouton.
  const tout = S.donneesPhasesParDossier({ dossiers, etapes, sources: { ...sources,
    acquisitions: [{ dossier_id: "d1", offre_acceptee_le: "2026-10-20", compromis_signe_le: "2026-11-28", acte_signe_le: "2026-12-10", abandon_le: null }],
    jalons: ["dossier_bancaire", "offre_pret", "travaux", "mise_en_location", "bien_loue"].map((j) => ({ dossier_id: "d1", jalon: j, etat: "fait", date_jalon: "2026-12-12" })) } });
  const cTout = V.cheminFiche({ dossier: dossiers.find((d) => d.id === "d1"), phases: { erreurs: [], parDossier: tout }, aujourdhui: AUJ });
  assert.equal(cTout.phase.cle, "suivi");
  assert.equal(cTout.bouton, null);
  assert.match(cTout.boutonAbsent, /tous les jalons/);
});

test("5. dernier échange : même date que la Synthèse, type, résumé court ; aucun ; lecture impossible", () => {
  const notes = [
    { id: "n1", client_id: "c1", date: "2026-12-12T15:00:00Z", type: "appel", contenu: "Accord de principe obtenu.\nDétails fictifs." },
    { id: "n2", client_id: "c1", date: "2026-12-14T09:00:00Z", type: "commentaire", contenu: "Note interne (pas un échange)" },
    { id: "n3", client_id: "c1", date: "2026-11-02T09:00:00Z", type: "relance", contenu: "Relance fictive" },
  ];
  const d = V.dernierEchange(notes, "c1");
  assert.equal(d.date, derniersContacts(notes).get("c1"), "même date que la colonne « Dernier échange » de la Synthèse");
  assert.equal(d.date, "2026-12-12");
  assert.equal(d.type, "Appel");
  assert.equal(d.resume, "Accord de principe obtenu.");
  assert.equal(d.texte, "appel 12/12, « Accord de principe obtenu. »");
  const long = V.dernierEchange([{ client_id: "c1", date: "2026-12-01", type: "rendez-vous", contenu: "x".repeat(200) }], "c1");
  assert.equal(long.resume.length, V.LONGUEUR_RESUME);
  assert.ok(long.resume.endsWith("…"));
  assert.equal(V.dernierEchange([], "c1").texte, "aucun échange noté");
  assert.equal(V.dernierEchange([notes[1]], "c1").texte, "aucun échange noté", "une note interne n'est pas un échange");
  assert.equal(V.dernierEchange(null, "c1").etat, "illisible");
});

test("6. missions empilées : en cours d'abord (plus récente en haut), archivées repliées avec motif", () => {
  const pile = V.missionsEmpilees([
    ...dossiers.filter((d) => d.client_id === "c1"),
    dossier("d1b", "c1", "ouvert", { date_ouverture: "2026-11-01" }),
  ], AUJ);
  assert.deepEqual(pile.map((m) => m.dossierId), ["d1b", "d1", "d0", "dA"]);
  assert.deepEqual(pile.map((m) => m.depliee), [true, true, false, false]);
  assert.deepEqual(pile.map((m) => m.enCours), [true, true, false, false]);
  assert.equal(pile[2].dateClotureLibelle, "15/01/2026");
  assert.equal(pile[2].motifCategorie, "Projet terminé (bien loué / revendu)");
  assert.equal(pile[3].dateClotureLibelle, "date de clôture non renseignée");
  assert.equal(pile[3].motif, "Autre : déménagement");
  assert.equal(V.missionsEmpilees([dossiers.find((x) => x.id === "d3")], AUJ)[0].decalage.decale, true);
  assert.deepEqual(V.missionsEmpilees([]), []);
});

test("7. workflow : une étape dans un lot « rapides-* », jamais annulée par un échec précédent", () => {
  const wf = lire(".github/workflows/verifications.yml");
  const i = wf.indexOf("run: node scripts/verif-fiche-client-vue.mjs");
  assert.ok(i > 0, "étape présente");
  const avant = wf.slice(0, i);
  const lot = [...avant.matchAll(/^  ([a-z0-9-]+):\s*$/gm)].at(-1)?.[1];
  assert.match(lot ?? "", /^rapides-/, `lot rapides-* (trouvé : ${lot})`);
  assert.match(avant.slice(avant.lastIndexOf("- name:")), /if: \$\{\{ !cancelled\(\) \}\}/);
});

if (echecs) { console.error(`\n${echecs} contrôle(s) en échec`); process.exit(1); }
console.log("\nfiche client (vue) : tous les contrôles passent");
