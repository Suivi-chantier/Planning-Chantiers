#!/usr/bin/env node
// Vérifie l'avancement d'une étude et le bouton « Étape suivante » de Profero Plan
// (projet design-profero-plan, tâche 4, constat A1 de l'audit).
//
//   node scripts/verif-plan-design-avancement.mjs
//
// Affichage seulement, aucun calcul changé : les états sont DÉDUITS des statuts déjà
// calculés (statut du niveau, bilan de préparation, scénario retenu, saisie des usages).
//   1. étude vide → message d'accueil, étape suivante « Ajouter le bâtiment et ses niveaux » (onglet Niveaux) ;
//   2. niveaux sans plan → « Importer le relevé » ; géométrie validée → contraintes et relevé technique ;
//      scénario retenu → usages ; usages confirmés → export, étude « au mieux préfaisable à confirmer » ;
//   3. donnée non lue → « non lu », jamais « fait » ni « à faire » ; blocage → « bloqué : raison » ;
//   4. plusieurs niveaux : « 1 niveau sur 2 », l'étape suivante vise le premier niveau en retard ;
//   5. module pur + façade, barre branchée sous l'en-tête, journal des mises à jour.
//
// Bilans de préparation et états de variantes : cas de test de Profero Plan (tests/division/,
// données fictives), passés tels quels par les fonctions existantes. Node pur, aucune base, aucun réseau.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const charger = (rel) => import(pathToFileURL(join(racine, rel)).href);
let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb += 1; console.log("ok -", msg); };

const DOS = "src/Division/ecrans";
const A = await charger(`${DOS}/etude/avancementEtude.mjs`);
const { bilanPreparation, NO_ENTRANCE_MSG } = await charger("src/Division/releve/bilan.mjs");
const REL = JSON.parse(lire("tests/division/releve/cas-releve.json"));
const USA = JSON.parse(lire("tests/division/usages/cas-usages.json"));

// ── Données de test (fictives) ───────────────────────────────────────────────
const bilanDe = (nom) => {
  const b = REL.bilans.find((x) => x.nom === nom);
  assert.ok(b, `cas de bilan « ${nom} » introuvable`);
  const e = b.entrees;
  return bilanPreparation({ niveau: e.niveau, nbNiveaux: e.nb_niveaux, ficheNiveau: e.fiche_niveau, ficheBatiment: e.fiche_batiment,
    plan: e.plan, statutGeometrie: e.statut_geometrie, preparation: e.preparation, reglesNonEvaluables: e.regles_non_evaluables, aVariante: e.a_variante });
};
const PRET = bilanDe("plateau préparé (setup des tests : variante redécoupée, usages proposés)");
const SANS_ENTREE = bilanDe("plateau : aucune entrée");
const etats = USA.parcours[0].etapes.map((x) => x.attendu?.state).filter(Boolean);
const PROPOSES = etats.find((st) => Object.values(st.use_status || {}).includes("PROPOSED"));
const COMPLET = (() => { // dernier état du parcours, chaque pièce avec un usage confirmé (données fictives)
  const st = structuredClone(etats[etats.length - 1]);
  for (const id of Object.keys(st.spaces)) { st.uses[id] ??= "STORAGE"; (st.use_status ||= {})[id] = "PROJECTED_CONFIRMED"; }
  return st;
})();
const variante = (etat) => ({ variante: { id: "v1", origine: "MANUAL" }, revision: { revision: 1, etat } });

const NIV = [{ id: "rdc", libelle: "RDC" }, { id: "r1", libelle: "R+1" }];
const lus = (liste) => ({ charge: true, liste, erreur: null });
const statut = (g, t = "NONE") => ({ geometry: { status: g }, technical: { status: t }, available_for_generator: g === "VALIDATED" });
const lecture = (x = {}) => ({ charge: true, erreur: null, bilan: PRET, erreurPreparation: null, selection: null, generations: [], variantes: [],
  usages: { variante: null, revision: null }, ...x });
const avancement = ({ niveaux = [NIV[0]], plans = { rdc: { version: 1 } }, statuts = { rdc: statut("VALIDATED") }, lectures = { rdc: lecture() }, plansErreur = null, statutsErreur = null } = {}) =>
  A.avancementEtude({ niveaux: lus(niveaux), plans: { charge: true, parNiveau: plans, erreur: plansErreur },
    statuts: { charge: true, parNiveau: statuts, erreur: statutsErreur }, lectures });
const etat = (av, cle) => av.etapes.find((x) => x.cle === cle);
const resume = (av) => av.etapes.map((x) => `${x.numero}.${x.court}=${x.libelleEtat}`).join(" ");

// ── 0. Étapes ────────────────────────────────────────────────────────────────
ok(A.ETAPES_AVANCEMENT.map((x) => x.libelle).join(" | ") === "Niveaux et plan importé | Géométrie validée | Contraintes et relevé technique | Découpe (scénario retenu) | Usages des pièces | Export",
  "6 étapes : Niveaux et plan importé, Géométrie validée, Contraintes et relevé technique, Découpe (scénario retenu), Usages des pièces, Export");
ok(JSON.stringify(Object.values(A.ETATS_ETAPE).map((x) => x.libelle)) === JSON.stringify(["fait", "en cours", "à faire", "bloqué", "non lu"]),
  "états d'une étape : fait, en cours, à faire, bloqué, non lu");
ok(A.ETAPES_AVANCEMENT.map((x) => x.cible.onglet).join() === "plan,plan,plan,decoupes,usages,exports" && etat({ etapes: A.ETAPES_AVANCEMENT }, "releve").cible.vuePlan === "contraintes",
  "chaque étape mène à son onglet (contraintes et relevé : onglet Plan › Contraintes)");

// ── 1. Étude vide ────────────────────────────────────────────────────────────
{
  const av = A.avancementEtude({ niveaux: lus([]), plans: { charge: true, parNiveau: {}, erreur: null }, statuts: { charge: true, parNiveau: {}, erreur: null } });
  ok(av.vide && /1\. Ajoutez le bâtiment et ses niveaux, puis importez le relevé iMapper/.test(av.accueil), `étude vide : « ${av.accueil} »`);
  ok(av.suivante.cle === "plan" && av.suivante.texte === "Ajouter le bâtiment et ses niveaux" && av.suivante.cible.onglet === "niveaux",
    "étude vide : étape suivante « Ajouter le bâtiment et ses niveaux » → onglet Niveaux");
  ok(av.etapes.every((x) => x.etat === "a_faire"), "étude vide : aucune étape « fait »");
}

// ── 2. Parcours ──────────────────────────────────────────────────────────────
{
  const av = avancement({ plans: {}, statuts: {}, lectures: {} });
  ok(etat(av, "plan").etat === "a_faire" && av.suivante.texte === "Importer le relevé" && av.suivante.cible.onglet === "plan" && av.suivante.cible.vuePlan === "plan"
    && av.suivante.cible.niveauId === "rdc", `niveau sans plan → « Étape suivante : ${av.suivante.texte} » (onglet Plan, niveau RDC) — ${resume(av)}`);
}
{
  const av = avancement({ statuts: { rdc: statut("NONE") } });
  ok(etat(av, "plan").etat === "fait" && etat(av, "geometrie").etat === "a_faire" && av.suivante.texte === "Valider la géométrie",
    `plan importé, géométrie non validée → « ${av.suivante.texte} » — ${resume(av)}`);
  const st = avancement({ statuts: { rdc: statut("STALE") } });
  ok(etat(st, "geometrie").etat === "a_faire" && /à revalider/.test(etat(st, "geometrie").detail), "plan modifié après validation : géométrie « à revalider », pas « fait »");
}
{
  const av = avancement();
  ok(etat(av, "geometrie").etat === "fait" && av.suivante.cle === "releve" && av.suivante.cible.onglet === "plan" && av.suivante.cible.vuePlan === "contraintes",
    `géométrie validée → étape suivante « ${av.suivante.libelle} » : « ${av.suivante.texte} » (onglet Plan › Contraintes) — ${resume(av)}`);
  ok(etat(av, "releve").etat === "en_cours" && /validation technique à faire/.test(etat(av, "releve").detail), `bilan prêt, sans validation technique : « ${etat(av, "releve").detail} »`);
}
{
  const av = avancement({ statuts: { rdc: statut("VALIDATED", "VALIDATED") }, lectures: { rdc: lecture({ generations: [{ statut: "COMPLETED" }] }) } });
  ok(etat(av, "releve").etat === "fait" && etat(av, "decoupe").etat === "en_cours" && av.suivante.texte === "Retenir un scénario",
    `recherche faite sans scénario retenu → « ${av.suivante.texte} » — ${resume(av)}`);
}
{
  const av = avancement({ statuts: { rdc: statut("VALIDATED", "VALIDATED") }, lectures: { rdc: lecture({ selection: { scenario_id: "s1" } }) } });
  ok(etat(av, "decoupe").etat === "fait" && av.suivante.cle === "usages" && av.suivante.cible.onglet === "usages",
    `scénario retenu → étape suivante « ${av.suivante.libelle} » (onglet Usages) — ${resume(av)}`);
  ok(/copie de travail/.test(etat(av, "usages").detail), `sans variante : « ${etat(av, "usages").detail} »`);
}
{
  const av = avancement({ statuts: { rdc: statut("VALIDATED", "VALIDATED") }, lectures: { rdc: lecture({ selection: { scenario_id: "s1" }, usages: variante(PROPOSES) }) } });
  ok(PROPOSES && etat(av, "usages").etat === "en_cours" && /proposé\(s\) à confirmer/.test(etat(av, "usages").detail),
    `usages proposés (cas de test Profero Plan) : « ${etat(av, "usages").detail} »`);
}
{
  const av = avancement({ statuts: { rdc: statut("VALIDATED", "VALIDATED") }, lectures: { rdc: lecture({ selection: { scenario_id: "s1" }, usages: variante(COMPLET) }) } });
  ok(etat(av, "usages").etat === "fait" && av.suivante.cle === "export" && av.suivante.texte === "Exporter l'étude", `usages confirmés → « ${av.suivante.texte} » — ${resume(av)}`);
  ok(etat(av, "export").etat !== "fait" && av.synthese === "au mieux préfaisable à confirmer", `tout est fait : « ${av.synthese} », export jamais « fait »`);
}

// ── 3. Non lu, bloqué ────────────────────────────────────────────────────────
const jamaisFait = (av, cles, msg) => ok(cles.every((c) => etat(av, c).etat === "inconnu"), `${msg} — ${resume(av)}`);
jamaisFait(avancement({ plansErreur: "réseau" }), ["plan", "geometrie", "releve", "decoupe", "usages", "export"], "plans illisibles : toutes les étapes « non lu »");
jamaisFait(avancement({ statutsErreur: "réseau" }), ["geometrie", "releve", "decoupe", "usages", "export"], "statuts illisibles : géométrie et suivantes « non lu »");
jamaisFait(avancement({ lectures: {} }), ["releve", "decoupe", "usages", "export"], "bilan et scénarios pas encore lus : « non lu »");
jamaisFait(avancement({ lectures: { rdc: { charge: true, erreur: "délai dépassé" } } }), ["releve", "decoupe", "usages", "export"], "lecture en échec : « non lu »");
jamaisFait(avancement({ lectures: { rdc: lecture({ erreurPreparation: "rapport impossible" }) } }), ["releve"], "rapport de préparation impossible : « non lu »");
{
  const av = avancement({ statuts: { rdc: statut("VALIDATED", "VALIDATED") }, lectures: { rdc: lecture({ selection: { scenario_id: "s1" }, usages: { variante: { id: "v" }, revision: null } }) } });
  ok(etat(av, "usages").etat === "inconnu" && etat(av, "export").etat === "inconnu", "révision de la variante introuvable : usages « non lu »");
  const nl = A.avancementEtude({ niveaux: { charge: false, liste: [], erreur: null } });
  ok(nl.etapes.every((x) => x.etat === "inconnu") && !nl.vide && nl.suivante === null, "niveaux pas encore lus : jamais « étude vide », aucune étape suivante affirmée");
  ok(avancement({ lectures: {} }).suivante.texte.startsWith("Vérifier : "), "étape suivante non lue : « Vérifier : … », pas une action affirmée");
}
{
  const av = avancement({ lectures: { rdc: lecture({ bilan: SANS_ENTREE }) } });
  ok(etat(av, "releve").etat === "bloque" && etat(av, "releve").libelleEtat === "bloqué" && etat(av, "releve").detail.includes(NO_ENTRANCE_MSG),
    `blocage du bilan (cas « plateau : aucune entrée ») : « bloqué : ${etat(av, "releve").detail} »`);
  ok(etat(av, "decoupe").etat === "bloque" && av.suivante.cle === "releve" && av.suivante.etat === "bloque" && av.suivante.texte === "Placer l'entrée"
    && av.suivante.cible.vuePlan === "contraintes" && av.suivante.cible.demande?.choix === "ENTRANCE",
    "découpe « bloqué » aussi, étape suivante : « Placer l'entrée » (Contraintes, Entrée présélectionnée ; tâche 1 du projet plan-decoupe-premiers-retours)");
  ok(!etat(av, "releve").detail.includes("Géométrie validée sur la version courante"), "blocages déjà portés par les étapes 1–2 non répétés");
  const ref = avancement({ statuts: { rdc: statut("REFUSED") } });
  ok(etat(ref, "geometrie").etat === "bloque" && /refusée/.test(etat(ref, "geometrie").detail), "validation de la géométrie refusée : « bloqué : … », jamais « fait »");
  const tr = avancement({ statuts: { rdc: statut("VALIDATED", "REFUSED") } });
  ok(etat(tr, "releve").etat === "bloque", "validation technique refusée : « bloqué »");
  const gr = avancement({ statuts: { rdc: statut("VALIDATED", "VALIDATED") }, lectures: { rdc: lecture({ generations: [{ statut: "REFUSED", diagnostics: { reasons: ["Aucune pièce fermée"] } }] }) } });
  ok(etat(gr, "decoupe").etat === "bloque" && /Aucune pièce fermée/.test(etat(gr, "decoupe").detail), `dernière recherche refusée : « bloqué : ${etat(gr, "decoupe").detail} »`);
}

// ── 4. Plusieurs niveaux ─────────────────────────────────────────────────────
{
  const av = avancement({ niveaux: NIV });
  ok(etat(av, "plan").etat === "en_cours" && etat(av, "plan").compte === "1 niveau sur 2" && av.suivante.cle === "plan" && av.suivante.cible.niveauId === "r1"
    && av.suivante.texte === "Importer le relevé (R+1)", `2 niveaux, 1 plan : « ${etat(av, "plan").compte} », étape suivante « ${av.suivante.texte} »`);
  const deux = avancement({ niveaux: NIV, plans: { rdc: { version: 1 }, r1: { version: 1 } }, statuts: { rdc: statut("VALIDATED"), r1: statut("NONE") },
    lectures: { rdc: lecture(), r1: lecture() } });
  ok(etat(deux, "geometrie").etat === "en_cours" && deux.suivante.cible.niveauId === "r1" && etat(deux, "geometrie").niveaux.length === 2,
    "géométrie validée sur 1 niveau sur 2 : « en cours », étape suivante vers R+1, détail par niveau");
  const bl = avancement({ niveaux: NIV, plans: { rdc: { version: 1 }, r1: { version: 1 } }, statuts: { rdc: statut("VALIDATED"), r1: statut("VALIDATED") },
    lectures: { rdc: lecture(), r1: lecture({ bilan: SANS_ENTREE }) } });
  ok(etat(bl, "releve").etat === "bloque" && etat(bl, "releve").detail.startsWith("R+1 : ") && bl.suivante.cible.niveauId === "r1",
    "un niveau bloqué : l'étape est « bloqué », raison préfixée du niveau, étape suivante vers ce niveau");
}

// ── 5. Interdits d'affichage, module pur, branchement ────────────────────────
const M = lire(`${DOS}/etude/avancementEtude.mjs`);
ok(!/\b(terminée?|faisable)\b/i.test(M.replace(/préfaisable/g, "")), "aucun « terminé » ni « faisable » : au mieux « préfaisable à confirmer »");
ok(!/supabase|Date\.now|new Date|Math\.random|window|document/.test(M) && lire(`${DOS}/etude/avancementEtude.js`).trim() === 'export * from "./avancementEtude.mjs";',
  "avancementEtude.mjs : module pur, façade .js");
ok(/from "\.\.\/\.\.\/usages\/catalogue\.mjs"/.test(M) && /bilanSaisie/.test(M) && !/bilanPreparation\(|rapportPreparation\(|statutNiveau\(/.test(M),
  "déduction seule : lit le bilan, le statut et la saisie des usages, ne les recalcule pas");
const H = lire(`${DOS}/etude/useAvancementEtude.js`);
ok(/calculerBilan\(/.test(H) && /lireEntreesBilan\(/.test(H) && /lireSelection\(/.test(H) && /listerGenerations\(/.test(H) && /listerVariantes\(/.test(H),
  "lectures : mêmes services que les onglets (bilan de l'onglet Relevé technique, scénario retenu, recherches, variantes)");
const B = lire(`${DOS}/etude/BarreAvancement.jsx`);
ok(/Étape suivante : \{suivante\.texte\}/.test(B) && /s\.boutonPrincipal\(\)/.test(B) && /data-plan-avancement-accueil/.test(B), "bouton « Étape suivante : … » (bouton principal), message d'accueil");
ok(/overflowX: "auto"/.test(B) && /flexWrap: etroit \? "wrap" : "nowrap"/.test(B), "une ligne sur ordinateur ; étapes défilantes et bouton dessous sur téléphone");
ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(B), "aucune couleur codée en dur (couleurs d'état de couleursPlan.mjs)");
const E = lire(`${DOS}/EcranEtude.jsx`);
ok(E.indexOf("<AvancementEtude ") > E.indexOf("data-plan-etude-entete") && E.indexOf("<AvancementEtude ") < E.indexOf("<BarreOngletsEtude "),
  "barre d'avancement sous l'en-tête de l'étude, au-dessus des onglets");
ok(/setNiveauOuvert\(n\); if \(v\) setVuePlan\(v\); setOnglet\(o\);/.test(E), "« Étape suivante » ouvre l'onglet, le sous-onglet du plan et le niveau où agir");
const { JOURNAL_MAJ } = await charger("src/Renovation/journalMaj.js");
const j = JOURNAL_MAJ.find((x) => x.date === "2026-12-16" && /étape suivante/i.test(x.titre));
ok(j && j.quoi && j.comment && j.pages?.some((p) => p.id === "plan_v2"), "journal des mises à jour : entrée du 16/12/2026 (étape suivante)");

console.log(`verif-plan-design-avancement : OK (${nb} contrôles)`);
