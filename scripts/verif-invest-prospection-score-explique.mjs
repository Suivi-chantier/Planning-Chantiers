// Vérifie la phrase qui explique le score de Prospection (module pur + branchements de Prospection.jsx).
// Les prospects ci-dessous sont des exemples issus des tests, données fictives.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as E from "../src/Invest/prospectionScoreExplication.mjs";

let n = 0;
const ok = (nom, f) => { f(); n++; console.log("ok -", nom); };
const jsx = fs.readFileSync(new URL("../src/Invest/Prospection.jsx", import.meta.url), "utf8");

// Exemple issu des tests, données fictives : RDV pris, budget renseigné.
const rdv = {
  score: 91, label: "Chaud",
  reasons: ["RDV identifié ou déjà calé.", "Prospect passé en étape RDV.", "Coordonnées exploitables.", "Budget renseigné.", "RDV prévu prochainement."],
  penalties: [],
  breakdown: { intention: 35, avancement: 20, qualification: 12, suivi: 15, penalty: 0 },
};
// Exemple issu des tests, données fictives : proposition envoyée, sans RDV.
const proposition = {
  score: 74, label: "Chaud",
  reasons: ["Signal d’intérêt positif détecté.", "Proposition envoyée.", "Coordonnées exploitables.", "Budget renseigné.", "Prochaine action planifiée."],
  penalties: [],
  breakdown: { intention: 25, avancement: 25, qualification: 12, suivi: 8, penalty: 0 },
};
// Exemple issu des tests, données fictives : prospect froid, rien de planifié.
const froid = {
  score: 12, label: "Froid",
  reasons: ["Lead entrant à traiter.", "Coordonnées exploitables."],
  penalties: ["Aucune prochaine action planifiée.", "Action de relance en retard."],
  breakdown: { intention: 0, avancement: 5, qualification: 5, suivi: 0, penalty: -20 },
};

ok("une phrase courte, qui commence par la température", () => {
  for (const d of [rdv, proposition, froid]) {
    const { phrase } = E.expliquerScore(d);
    assert.ok(phrase.startsWith(`${d.label} : `), phrase);
    assert.ok(phrase.length < 110, phrase);
  }
  assert.equal(E.expliquerScore(rdv).phrase, "Chaud : RDV pris et étape RDV atteinte");
});

ok("l'écart RDV 91 / proposition 74 est expliqué honnêtement : le RDV pèse le plus", () => {
  assert.match(E.expliquerScore(rdv).pesePlus, /pèse le plus : l'intention .*35 points sur 35/);
  assert.match(E.expliquerScore(rdv).phrase, /RDV pris/);
  assert.match(E.expliquerScore(proposition).phrase, /intérêt exprimé/);
  assert.match(E.expliquerScore(proposition).phrase, /proposition envoyée/);
});

ok("un prospect froid dit d'abord ce qui manque", () => {
  assert.equal(E.expliquerScore(froid).phrase, "Froid : aucune prochaine action planifiée et relance en retard ; acquis : nouveau contact à traiter");
});

ok("perdu et signé ont une phrase fixe ; entrée vide sans plantage", () => {
  assert.equal(E.expliquerScore({ label: "Perdu" }).phrase, "Perdu : prospect classé perdu.");
  assert.equal(E.expliquerScore({ label: "Signé" }).phrase, "Signé : devenu client.");
  assert.ok(E.expliquerScore(undefined).pesePlus.length > 0);
});

ok("le score et la température ne sont pas touchés (seuils et pondérations d'origine)", () => {
  assert.match(jsx, /if \(score >= 70\) \{/);
  assert.match(jsx, /else if \(score >= 40\) \{/);
  assert.match(jsx, /const rawScore = intention \+ avancement \+ qualification \+ suivi \+ penalty;/);
});

ok("toutes les raisons calculées par Prospection.jsx ont une formulation métier", () => {
  const raisons = [...jsx.matchAll(/reasons\.push\("([^"]+)"\)/g)].map((m) => m[1]);
  const vigilances = [...jsx.matchAll(/penalties\.push\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(raisons.length >= 18 && vigilances.length >= 5);
  for (const r of raisons) if (!r.startsWith("Prospect classé") && !r.startsWith("Prospect transformé")) assert.ok(r in E.RAISONS, `raison sans formulation : ${r}`);
  for (const v of vigilances) assert.ok(v in E.POINTS_VIGILANCE, `vigilance sans formulation : ${v}`);
});

ok("affichage : carte, planning, liste, fiche compacte ; barre du bas qui ne recouvre plus", () => {
  assert.equal((jsx.match(/data-phrase-score="oui"/g) || []).length, 4);
  assert.match(jsx, /data-score-compact="oui"/);
  assert.match(jsx, /Voir le détail du score/);
  assert.match(jsx, /bottom: -16px;/);
  assert.match(jsx, /background: var\(--inv-fiche-fond/);
  const bloc = jsx.slice(jsx.indexOf("function ProspectSummaryCard"), jsx.indexOf("function ScoreTransformationCard"));
  assert.ok(!bloc.includes('position: "sticky"'));
});

console.log(`${n} contrôles OK`);
