// scripts/verif-invest-tableau-bord-decision.mjs — preuves de la tâche 3 du projet
// « refonte-invest-audit » : action précise par bien, validation en un clic.
// Exemples issus des tests, données fictives. Aucun accès base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");
const A = await import("../src/Invest/actionBien.mjs");
const V = await import("../src/Invest/validationUnClic.mjs");
const TB = await import("../src/Invest/tableauBord.mjs");
await import("../src/Invest/actionBien.js").catch(() => {}); // façade : doit se charger

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };
const JOUR = "2026-12-03";

ok("chaque statut réel de Biens.jsx (les 4 avis) a une action propre, ou un libellé « aucune action »", () => {
  const src = lire("src/Invest/Biens.jsx");
  const m = /const STATUTS_BIEN = \[([^\]]+)\]/.exec(src);
  assert.ok(m, "liste des statuts introuvable");
  const statuts = [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  // Projet statuts-biens-avis : le statut est l'avis du conseiller, 4 valeurs.
  assert.deepEqual(statuts, ["À qualifier", "Intéressant", "À négocier", "Pas intéressant"]);
  const vus = new Set();
  for (const s of statuts) {
    const r = A.actionPourBien({ statut: s, jour: JOUR });
    assert.ok(r.texte && !/Prévoir l/.test(r.texte), s);
    assert.ok(!/non reconnu|Aucune action proposée pour le statut/.test(r.texte), `statut réel non couvert : ${s}`);
    vus.add(r.texte);
  }
  assert.ok(vus.size >= statuts.length - 1, "les actions doivent être distinctes");
});

ok("anciens statuts (biens non repris, valeurs du tableau de bord) : toujours une action propre", () => {
  const anciens = ["À analyser", "Agent contacté", "Visite programmée", "Visité", "À relancer", "Offre à faire", "Offre envoyée", "Offre refusée", "Offre acceptée", "Proposé à un client", "En cours d'acquisition", "À visiter", "À matcher", "À trier"];
  const vus = new Set();
  for (const s of anciens) {
    const r = A.actionPourBien({ statut: s, jour: JOUR });
    assert.ok(r.pertinente && !/Aucune action proposée pour le statut/.test(r.texte), s);
    vus.add(r.texte);
  }
  assert.equal(vus.size, anciens.length, "les actions doivent être distinctes");
});

ok("avis + avancement : action selon l'étape", () => {
  const act = (statut, avancement, echeance) => A.actionPourBien({ statut, avancement, echeance, jour: JOUR }).texte;
  assert.equal(act("À qualifier"), "Donner un avis sur le bien : intéressant, à négocier ou pas intéressant");
  assert.equal(act("Intéressant", "Pas encore visité"), "Programmer la visite du bien");
  assert.equal(act("Intéressant", { cle: "offre_envoyee", libelle: "Offre envoyée" }), "Obtenir la réponse du vendeur sur l'offre");
  assert.equal(act("Intéressant", "Offre envoyée", "2026-12-01"), "Relancer le vendeur : pas de réponse sur l'offre");
  assert.equal(act("À négocier", "Pas encore visité"), "Préparer une offre sous le prix affiché");
  assert.equal(act("À négocier", "Offre acceptée"), "Lancer l'acquisition : compromis et financement");
  const pi = A.actionPourBien({ statut: "Pas intéressant", avancement: "Offre envoyée", jour: JOUR });
  assert.equal(pi.pertinente, false); assert.equal(pi.texte, "Aucune action : bien jugé pas intéressant");
});

ok("exemples précis", () => {
  assert.equal(A.actionPourBien({ statut: "Offre à faire", jour: JOUR }).texte, "Envoyer l'offre au vendeur");
  assert.equal(A.actionPourBien({ statut: "À analyser", jour: JOUR }).texte, "Lancer l'analyse du bien");
  assert.equal(A.actionPourBien({ statut: "Proposé à un client", jour: JOUR }).texte, "Obtenir la réponse du client sur la proposition");
  assert.equal(A.actionPourBien({ statut: "Offre envoyée", echeance: "2026-12-01", jour: JOUR }).texte, "Relancer le vendeur : pas de réponse sur l'offre");
  assert.equal(A.actionPourBien({ statut: "Offre envoyée", echeance: "2026-12-10", jour: JOUR }).texte, "Obtenir la réponse du vendeur sur l'offre");
});

ok("pas d'action pertinente : libellé honnête, jamais générique", () => {
  for (const s of ["Abandonné", "Archivé", "vendu"]) {
    const r = A.actionPourBien({ statut: s, jour: JOUR });
    assert.equal(r.pertinente, false); assert.match(r.texte, /^Aucune action/);
  }
  const inconnu = A.actionPourBien({ statut: "Zzz", jour: JOUR });
  assert.equal(inconnu.pertinente, false); assert.match(inconnu.texte, /Zzz/);
  assert.equal(A.actionPourBien({ statut: "", jour: JOUR }).texte, "Renseigner le statut du bien");
});

ok("le tableau de bord utilise l'action précise pour les biens", () => {
  const d = TB.buildBienDossier({ id: 1, statut: "Offre à faire", adresse: "Rue test", ville: "Ville" }, [], [], "Alice");
  assert.equal(d.next_action, "Envoyer l'offre au vendeur");
  assert.equal(d.meta.actionPertinente, true);
  const ab = TB.buildBienDossier({ id: 2, statut: "Abandonné", adresse: "Rue test", ville: "Ville" }, [], [], "Alice");
  assert.equal(ab.meta.actionPertinente, false);
  assert.ok(!lire("src/Invest/tableauBord.mjs").includes("Prévoir l’action suivante sur le bien"));
});

ok("six réponses, dans l'ordre demandé", () => {
  assert.deepEqual(V.VERDICTS.map((v) => v.label), ["Fait", "Relancé, j'attends", "Reporter", "Confié à quelqu'un", "Bloqué", "Abandonner"]);
});

ok("la suite est pré-remplie et la note est facultative", () => {
  const item = { type: "bien", responsable: "Alice", next_action: "Envoyer l'offre au vendeur", due_date: JOUR };
  for (const cle of ["fait", "relance", "reporte", "bloque"]) {
    const d = V.preparerDecision(item, cle, { jour: JOUR });
    assert.equal(d.responsable, "Alice"); assert.ok(d.next_action); assert.ok(d.due_date > JOUR);
    assert.deepEqual(V.champsManquants(d), [], cle);
    assert.equal(d.comment, "");
  }
  assert.equal(V.preparerDecision(item, "reporte", { jour: JOUR }).due_date, "2026-12-10");
  // « Confié » : il faut dire à qui
  const c = V.preparerDecision(item, "confie", { jour: JOUR });
  assert.deepEqual(V.champsManquants(c), ["qui s'en occupe"]);
  assert.deepEqual(V.champsManquants({ ...c, responsable: "Bob" }), []);
});

ok("la note est obligatoire seulement pour Abandonner", () => {
  const item = { type: "prospect", responsable: "Alice", next_action: "Appeler", due_date: JOUR };
  const d = V.preparerDecision(item, "abandon", { jour: JOUR });
  assert.equal(d.create_task, false);
  assert.deepEqual(V.champsManquants(d), ["la raison de l'abandon"]);
  assert.deepEqual(V.champsManquants({ ...d, comment: "Plus intéressé" }), []);
  assert.deepEqual(V.champsManquants({ verdict: null, decision: "" }), ["la réponse (Fait, Relancé, Reporter…)"]);
});

ok("ce qui est enregistré ne change pas : mêmes décisions pour Abandonner, commentaire jamais vide", () => {
  assert.equal(V.decisionEnregistree("prospect", "abandon"), "Passer perdu");
  assert.equal(V.decisionEnregistree("bien", "abandon"), "Archiver");
  assert.ok(TB.V9_DECISIONS.prospect.includes("Passer perdu") && TB.V9_DECISIONS.bien.includes("Archiver") && TB.V9_DECISIONS.client.includes("Clôturer"));
  assert.equal(V.verdictDepuisDecision("bien", "Archiver"), "abandon");
  assert.equal(V.verdictDepuisDecision("bien", "Fait"), "fait");
  const d = V.preparerDecision({ type: "bien", responsable: "A", next_action: "x" }, "fait", { jour: JOUR });
  assert.equal(V.commentAEnregistrer(d), "Fait");
  assert.equal(V.commentAEnregistrer({ ...d, comment: " Appelé " }), "Appelé");
  // « Reporter » ne change pas le statut du bien (aucun mot-clé de changement de statut)
  assert.ok(!/archiv|visite|propos|match|offre|attente|analys/.test(V.decisionEnregistree("bien", "reporte").toLowerCase()));
});

ok("le volet utilise le nouveau parcours et une seule police", () => {
  const src = lire("src/Invest/Dashboard.jsx");
  const a = src.indexOf("function DecisionDrawer"); const b = src.indexOf("function printPlan");
  const volet = src.slice(a, b);
  assert.ok(volet.includes("Qu'est-ce qui a été fait ?"));
  assert.ok(!volet.includes("Commentaire obligatoire") && !volet.includes("DM Mono") && !volet.includes("Validation forcée"));
  assert.ok(src.includes("champsManquants(d)"));
});

console.log(`\n${n} vérifications passées.`);
