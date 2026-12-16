#!/usr/bin/env node
// Vérifie la tâche 1 du projet crm-frise-cartes : vue « Frise & cartes » du CRM Clients.
//
//   node scripts/verif-crm-frise-cartes.mjs
//
// Sans base ni réseau. Exemple issu des tests, données fictives : les dossiers ci-dessous sont inventés pour les
// besoins du contrôle, ils ne viennent pas de la base.
//   - le module est construit sur lignesAvancement (même source que l'Avancement), sans recalcul de pilotage ;
//   - chaque étape du parcours tombe dans exactement une grande étape ;
//   - somme des grandes étapes = nombre de cartes ; étape introuvable / absente → « Étape non renseignée », visible ;
//   - ordre d'urgence : bloqué > en retard (plus ancien d'abord) > sans date / sans action > sans étape en cours > dans les temps ;
//   - un dossier « bloqué » ou « en retard » sur la carte l'est aussi dans l'Avancement (mêmes signaux) ;
//   - badges, budget absent et numéro absent dits ; dossiers clos jamais en carte ;
//   - composant sans lecture ni écriture en base, branché dans CrmV2 sur les lignes filtrées de l'Avancement ;
//   - vue ajoutée à VUES_CRM (devenue la vue par défaut à la tâche 3 : verif-crm-frise-par-defaut) ; étape branchée dans le workflow.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lignesAvancement } from "../src/Invest/crm/avancementVue.mjs";
import { urgenceLigne } from "../src/Invest/crm/crmPresentation.mjs";
import { VUES_CRM } from "../src/Invest/crm/crmV2Vue.mjs";
import { VUE_PAR_DEFAUT } from "../src/Invest/crm/crmPresentation.mjs";
import { ETAPES_PARCOURS } from "../src/Invest/dossiers/parcours.mjs";
import { JALONS_OFFRE } from "../src/Invest/dossiers/offres.mjs";
import * as F from "../src/Invest/crm/friseCartes.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const MOD = lire("src/Invest/crm/friseCartes.mjs");
const COMP = sansCommentaires(lire("src/Invest/crm/CrmFriseCartes.jsx"));
const V2 = sansCommentaires(lire("src/Invest/crm/CrmV2.jsx"));
const WF = lire(".github/workflows/verifications.yml");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};

// ── Exemple issu des tests, données fictives ────────────────────────────────
const AUJ = "2026-12-16";
const moins = (n) => { const d = new Date(`${AUJ}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const plus = (n) => moins(-n);
const clients = [
  { id: "c1", nom: "FICTIF-A", prenom: "Alice", telephone: "06 11 22 33 44", budget: 250000 },
  { id: "c2", nom: "FICTIF-B", prenom: "Bruno", telephone: "", budget: 180000 },
  { id: "c3", nom: "FICTIF-C", prenom: "Chloé", telephone: "0611223344", budget: 300000 },
  { id: "c4", nom: "FICTIF-D", prenom: "Denis", telephone: null, budget: 400000 },
  { id: "c5", nom: "FICTIF-E", prenom: "Emma", telephone: null, budget: 120000 },
  { id: "c6", nom: "FICTIF-F", prenom: "Fanny", telephone: null, budget: 90000 },
  { id: "c7", nom: "FICTIF-G", prenom: "Gilles", telephone: null },                // budget absent
  { id: "c8", nom: "FICTIF-H", prenom: "Hugo", telephone: null, budget: 200000 },
  { id: "c9", nom: "FICTIF-I", prenom: "Inès", telephone: null, budget: 210000 },
];
const dossier = (id, client_id, statut = "actif", type_mission = "accompagnement_acquisition") => ({ id, client_id, reference: `REF-${id}`, statut, type_mission, conseiller_id: "u1" });
const dossiers = [
  dossier("d1", "c1"), dossier("d2", "c2"), dossier("d3", "c3"), dossier("d4", "c4"), dossier("d5", "c5", "actif", "audit_patrimonial"),
  dossier("d6", "c6"), dossier("d7", "c7"), dossier("d8", "c8", "clos"), dossier("d9", "c9"),
];
let n = 0;
const e = (dossier_id, etape, statut, extra = {}) => ({ id: `e${++n}`, dossier_id, operation_id: null, etape, statut, balle: ["en_cours", "en_attente", "bloquee"].includes(statut) ? "profero" : null, ...extra });
const finies = (d, jusqua) => ETAPES_PARCOURS.slice(0, jusqua).map((r) => e(d, r.cle, "terminee"));
const etapes = [
  ...finies("d1", 4), e("d1", "strategie", "bloquee", { blocage_motif: "Attente des avis d'imposition", balle: "client", prochaine_action: "Relancer le client", echeance: plus(5) }),
  ...finies("d2", 5), e("d2", "recherche", "en_cours", { prochaine_action: "Visiter trois biens", echeance: moins(10) }),
  ...finies("d3", 7), e("d3", "financement", "en_cours", { prochaine_action: "Envoyer le dossier bancaire", echeance: moins(3) }),
  ...finies("d4", 6), e("d4", "opportunites", "en_cours", { prochaine_action: "Présenter le bien" }),
  ...finies("d5", 1), e("d5", "collecte", "en_cours", { balle: "client" }),
  ...finies("d6", 11),
  ...finies("d7", 9), e("d7", "acquisition", "en_cours", { prochaine_action: "Signer le compromis", echeance: plus(10), balle: "notaire" }),
  ...finies("d8", 11),
  e("d9", "etape_inconnue", "en_cours", { prochaine_action: "Vérifier le dossier", echeance: plus(4) }),
];
const utilisateurs = [{ id: "u1", nom: "Conseiller fictif" }];
const lignes = lignesAvancement({ dossiers, clients, etapes, taches: [], utilisateurs, aujourdhui: AUJ });
const res = F.friseCartes({ lignes, clients, aujourdhui: AUJ });
const carte = (id) => res.cartes.find((c) => c.dossierId === id);

test("module pur construit sur lignesAvancement : import présent, aucun accès base, aucune horloge", () => {
  assert.match(MOD, /import \{ lignesAvancement \} from "\.\/avancementVue\.mjs"/);
  assert.match(MOD, /import \{ ouEnEstOn \} from "\.\/crmPresentation\.mjs"/);
  assert.ok(!/supabase|new Date\(\)|Date\.now\(/.test(MOD), "aucun accès base ni horloge");
  assert.ok(!/pilotageDossier|missionPilotee|etapeCourante\(/.test(sansCommentaires(MOD)), "aucun recalcul du pilotage");
  assert.equal(lire("src/Invest/crm/friseCartes.js").trim(), 'export * from "./friseCartes.mjs";');
});

test("chaque étape du parcours a exactement une grande étape ; 7 grandes étapes dans l'ordre du parcours", () => {
  assert.equal(F.GRANDES_ETAPES.length, 7);
  for (const r of ETAPES_PARCOURS) {
    const g = F.GRANDES_ETAPES.filter((x) => x.etapes.includes(r.cle));
    assert.equal(g.length, 1, `étape ${r.cle} : ${g.length} groupe(s)`);
  }
  const toutes = F.GRANDES_ETAPES.flatMap((g) => g.etapes);
  assert.deepEqual(toutes, ETAPES_PARCOURS.map((r) => r.cle), "groupes contigus, dans l'ordre du parcours");
  assert.equal(F.grandeEtapeDe("inconnue"), null);
  assert.equal(F.grandeEtapeDe(null), null);
  // Les jalons Offre 2 / Offre 3 portant des étapes ne sont jamais coupés en deux grandes étapes, sauf « Acquisition » (suivi à part) et « Projet ».
  for (const j of [...JALONS_OFFRE.offre2, ...JALONS_OFFRE.offre3]) {
    if (["acquisition", "projet"].includes(j.cle) || !j.etapes.length) continue;
    const gs = new Set(j.etapes.map((k) => F.grandeEtapeDe(k)?.cle));
    assert.equal(gs.size, 1, `jalon ${j.cle}`);
  }
});

test("somme des grandes étapes = nombre de cartes ; dossiers clos exclus et comptés à part", () => {
  const groupes = res.frise.filter((t) => t.cle !== "tous");
  assert.equal(groupes.reduce((s, t) => s + t.nombre, 0), res.cartes.length);
  assert.equal(res.frise[0].cle, "tous");
  assert.equal(res.frise[0].nombre, res.cartes.length);
  assert.equal(res.cartes.length, 8);
  assert.equal(res.exclus, 1);
  assert.ok(!carte("d8"), "dossier clos : pas de carte");
  for (const t of res.frise) assert.equal(t.traits.length, t.nombre, `un trait par dossier (${t.cle})`);
  assert.equal(res.frise[0].aTraiter, res.cartes.filter((c) => c.aTraiter).length);
});

test("étape introuvable → groupe « Étape non renseignée » visible, jamais perdu", () => {
  const nr = res.frise.find((t) => t.cle === "non_renseignee");
  assert.ok(nr, "tuile affichée");
  assert.equal(nr.libelle, "Étape non renseignée");
  assert.deepEqual(res.cartes.filter((c) => c.groupe === "non_renseignee").map((c) => c.dossierId).sort(), ["d6", "d9"]);
  assert.equal(carte("d9").etape, "Étape non renseignée");
  // Sans dossier dans ce cas, la tuile n'est pas ajoutée (7 grandes étapes + Tous).
  const sans = F.friseCartes({ lignes: lignes.filter((l) => !["d6", "d9"].includes(l.dossierId)), clients, aujourdhui: AUJ });
  assert.equal(sans.frise.length, 8);
});

test("grandes étapes des cartes", () => {
  assert.equal(carte("d1").groupe, "strategie");
  assert.equal(carte("d2").groupe, "recherche");
  assert.equal(carte("d3").groupe, "financement");
  assert.equal(carte("d4").groupe, "opportunites");
  assert.equal(carte("d5").groupe, "collecte");
  assert.equal(carte("d7").groupe, "acquisition");
  assert.equal(res.frise.find((t) => t.cle === "strategie").aTraiter, 1);
  assert.equal(res.frise.find((t) => t.cle === "acquisition").aTraiter, 0);
});

test("ordre d'urgence : bloqué > retard (plus ancien d'abord) > sans date / sans action > sans étape en cours > dans les temps", () => {
  assert.deepEqual(res.cartes.map((c) => c.dossierId), ["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d9"]);
  assert.deepEqual(res.cartes.map((c) => c.urgence.cle), ["bloque", "retard", "retard", "sans_date", "sans_date", "a_clore", "dans_les_temps", "dans_les_temps"]);
  assert.equal(carte("d2").urgence.jours, 10);
  assert.equal(carte("d3").urgence.jours, 3);
});

test("même signal que l'Avancement : bloqué / en retard sur la carte ⇔ trait rouge dans l'Avancement ; jours de retard de missionPilotee", () => {
  for (const l of lignes.filter((x) => x.enCours)) {
    const c = carte(l.dossierId);
    assert.equal(["bloque", "retard"].includes(c.urgence.cle), urgenceLigne(l, AUJ) === "retard", l.dossierId);
    assert.equal(c.urgence.cle === "bloque", l.signaux.bloquee, l.dossierId);
  }
  assert.equal(lignes.find((l) => l.dossierId === "d2").retardJours, 10, "lignesAvancement transmet retardJours de missionPilotee");
  // Sans retardJours sur la ligne : calcul depuis l'échéance et la date passée en paramètre.
  assert.equal(F.joursDeRetard({ signaux: { enRetard: true }, echeance: moins(7) }, AUJ), 7);
  assert.equal(F.joursDeRetard({ signaux: { enRetard: false }, echeance: moins(7) }, AUJ), null);
  assert.equal(F.joursDeRetard({ signaux: { enRetard: true }, echeance: null }, AUJ), null, "rien pour compter : null, jamais 0");
});

test("badges : bloqué plein, en retard N j, sans date, sans action, à clore ?, aucun pour dans les temps", () => {
  assert.deepEqual(carte("d1").urgence.badge, { libelle: "bloqué", style: "plein", ton: "rouge" });
  assert.equal(carte("d2").urgence.badge.libelle, "en retard 10 j");
  assert.equal(carte("d4").urgence.badge.libelle, "sans date");
  assert.equal(carte("d5").urgence.badge.libelle, "sans action");
  assert.equal(carte("d6").urgence.badge.libelle, "à clore ?");
  assert.equal(carte("d7").urgence.badge, null);
  assert.equal(carte("d7").aTraiter, false);
  assert.equal(carte("d6").aTraiter, true, "sans étape en cours : jamais « dans les temps »");
});

test("carte : étape, qui doit agir, prochaine action (ou « à écrire »), blocage", () => {
  assert.equal(carte("d1").etape, "5. Stratégie");
  assert.equal(carte("d1").quiDoitAgir, "Client");
  assert.equal(carte("d7").quiDoitAgir, "Notaire");
  assert.equal(carte("d2").actionLibelle, "→ Visiter trois biens");
  // Action proposée par le pilotage quand rien n'est écrit (même texte que l'Avancement).
  assert.equal(carte("d5").actionLibelle, "→ Suivre l'attente : Client (Collecte)");
  // Ligne sans aucune action (cas limite) : dit clairement.
  const l5 = { ...lignes.find((l) => l.dossierId === "d5"), action: null };
  assert.equal(F.friseCartes({ lignes: [l5], clients, aujourdhui: AUJ }).cartes[0].actionLibelle, "Aucune prochaine action — à écrire");
  assert.deepEqual(carte("d1").blocages, [{ etape: "Stratégie", motif: "Attente des avis d'imposition" }]);
});

test("mini-frise : passée en vert, en cours, à venir en gris", () => {
  assert.deepEqual(carte("d3").miniFrise.map((x) => x.etat), ["passee", "passee", "passee", "passee", "en_cours", "a_venir", "a_venir"]);
  assert.deepEqual(carte("d6").miniFrise.map((x) => x.etat), Array(7).fill("passee"));
  assert.ok(carte("d9").miniFrise.every((x) => x.etat === "a_venir"), "étape inconnue : aucun trait « en cours » inventé");
});

test("budget absent et numéro absent dits clairement", () => {
  assert.equal(carte("d7").budget, null);
  assert.equal(carte("d7").budgetLibelle, "budget non renseigné");
  assert.equal(carte("d1").budget, 250000);
  assert.equal(carte("d1").budgetLibelle, null);
  assert.ok(carte("d1").appel.startsWith("tel:"));
  assert.equal(carte("d2").appel, null);
  assert.equal(carte("d2").telephoneLibelle, "Pas de numéro");
});

test("filtre de la frise : « tous » ou une grande étape", () => {
  assert.equal(F.cartesDuGroupe(res.cartes, "tous").length, 8);
  assert.deepEqual(F.cartesDuGroupe(res.cartes, "recherche").map((c) => c.dossierId), ["d2"]);
  assert.equal(F.cartesDuGroupe(res.cartes, "apres_signature").length, 0);
});

test("composant : aucun calcul ni accès base, boutons Faire le point / Appeler / Fiche →", () => {
  assert.ok(!/supabase/.test(COMP), "aucun accès base dans le composant");
  assert.match(COMP, /friseCartes\(\{ lignes, clients, aujourdhui \}\)/);
  assert.match(COMP, /Faire le point/);
  assert.match(COMP, /href=\{c\.appel\}/);
  assert.match(COMP, /c\.telephoneLibelle/);
  assert.match(COMP, /Fiche →/);
  assert.match(COMP, /onClient\(c\.clientId, c\.dossierId\)/);
  assert.match(COMP, /rien d'urgent/);
  assert.match(COMP, /à traiter/);
  assert.match(COMP, /les plus urgentes d'abord/);
});

test("CrmV2 : vue « Frise & cartes » ajoutée, lignes filtrées de l'Avancement, fiche client avec la mission en avant ; vue par défaut = la frise (tâche 3)", () => {
  assert.deepEqual(VUES_CRM.find((v) => v.cle === "frise"), { cle: "frise", libelle: "Frise & cartes" });
  assert.equal(VUE_PAR_DEFAUT, "frise");
  assert.match(V2, /import CrmFriseCartes from "\.\/CrmFriseCartes"/);
  assert.match(V2, /vue === "frise" && <CrmFriseCartes T=\{T\} lignes=\{visiblesAvancement\} clients=\{donnees\.clients\}/);
  // Tâche 2 : « Faire le point » s'ouvre sur place (verif-crm-carte-faire-le-point) ; « Fiche → » ouvre toujours la fiche.
  assert.match(V2, /lignes=\{visiblesAvancement\} clients=\{donnees\.clients\} aujourdhui=\{aujourdhui\} erreur=\{erreurs\.pilotage \|\| erreurs\.actions\}\s*onClient=\{ouvrirFicheMission\}/);
});

test("workflow : une étape dans un lot rapides-*, if: !cancelled()", () => {
  const i = WF.indexOf("node scripts/verif-crm-frise-cartes.mjs");
  assert.ok(i > 0, "étape présente");
  assert.equal(WF.split("node scripts/verif-crm-frise-cartes.mjs").length, 2, "une seule étape");
  const lot = [...WF.slice(0, i).matchAll(/^  ([a-z0-9-]+):$/gm)].pop()[1];
  assert.match(lot, /^rapides-/);
  assert.match(WF.slice(WF.lastIndexOf("- name:", i), i), /if: \$\{\{ !cancelled\(\) \}\}/);
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec`); process.exit(1); }
console.log("\nToutes les vérifications réussies (exemple issu des tests, données fictives)");
