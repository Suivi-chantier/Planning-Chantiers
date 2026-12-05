// Vérifie l'argent PRÉVU du Planning semaine (argentPlanningSemaineV1.mjs).
// Exemples issus des tests, données fictives.
import { readFileSync } from "node:fs";
import { argentPrevuLigne, argentPrevuCases, indexerTachesPhasage } from "../src/Renovation/argentPlanningSemaineV1.mjs";
import { valeurDevisTache } from "../src/chantierFinance.mjs";

let ko = 0;
const eq = (nom, a, b) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  console.log(`${ok ? "OK " : "KO "} ${nom}${ok ? "" : ` — obtenu ${JSON.stringify(a)}, attendu ${JSON.stringify(b)}`}`);
  if (!ok) ko++;
};

// Ouvrage fictif : 1 000 € HT, 10 h prévues ; tâche A 60 % (6 h), B 40 % (4 h), C hors devis.
const ouvrage = (avA = 0) => ({
  id: "o1", prix_ht: 1000, heures_devis: 10,
  taches: [
    { id: "A", nom: "Tâche A", ratio: 60, avancement: avA },
    { id: "B", nom: "Tâche B", ratio: 40, avancement: 0 },
    { id: "C", nom: "Tâche C", hors_devis: true, heures_estimees: 3, avancement: 0 },
  ],
});
const o = ouvrage();
const vA = valeurDevisTache(o.taches[0], o);
eq("valeur au devis de A = 600 €", Math.round(vA.valeur), 600);
eq("heures prévues de A = 6 h", Math.round(vA.heures), 6);
eq("tâche hors devis : hors de l'avancement", valeurDevisTache(o.taches[2], o).compte, false);

const idx = indexerTachesPhasage([o]);
const L = (extra) => ({ text: "x", tache_id: "A", duree: 3, ouvriers: ["Ouvrier 1"], ...extra });
eq("3 h × 1 ouvrier sur A → 300 €", argentPrevuLigne({ ligne: L(), index: idx }).montant, 300);
eq("3 h × 2 ouvriers sur A → 600 €", argentPrevuLigne({ ligne: L({ ouvriers: ["Ouvrier 1", "Ouvrier 2"] }), index: idx }).montant, 600);
eq("sans ouvrier sur la ligne : ouvriers de la case", argentPrevuLigne({ ligne: L({ ouvriers: [] }), ouvriersCase: ["Ouvrier 1", "Ouvrier 2"], index: idx }).montant, 600);
eq("plafond : jamais plus que la tâche", argentPrevuLigne({ ligne: L({ duree: 8, ouvriers: ["Ouvrier 1", "Ouvrier 2"] }), index: idx }).montant, 600);
eq("plafond : reste à faire (A à 50 %) → 300 €",
  argentPrevuLigne({ ligne: L({ duree: 8 }), index: indexerTachesPhasage([ouvrage(50)]) }).montant, 300);
eq("tâche hors devis → 0 € (réellement nul)", argentPrevuLigne({ ligne: L({ tache_id: "C" }), index: idx }), { statut: "zero", montant: 0 });
eq("ligne pas liée → non chiffrée (jamais 0 €)", argentPrevuLigne({ ligne: { text: "Pose carrelage", duree: 4 }, index: idx }).montant, null);
eq("ligne libre « pas une tâche » → 0 €", argentPrevuLigne({ ligne: { text: "Dépôt", hors_phasage: true }, index: idx }).montant, 0);
eq("ligne liée sans durée → non chiffrée", argentPrevuLigne({ ligne: L({ duree: null }), index: idx }).statut, "sans_duree");
eq("tâche introuvable → non chiffrée", argentPrevuLigne({ ligne: L({ tache_id: "Z" }), index: idx }).statut, "tache_introuvable");

const phasages = { c1: { ouvrages: [o] } };
const tot = argentPrevuCases({ cases: [{ chantierId: "c1", ouvriers: ["Ouvrier 1"], taches: [L(), L({ tache_id: "B", duree: 2 })] }], phasages });
eq("total du jour : 300 + 200 = 500 €", tot.total, 500);
eq("texte du total", tot.texte.replace(/\s/g, " "), "500 €");
const inc = argentPrevuCases({ cases: [{ chantierId: "c1", ouvriers: [], taches: [L(), { text: "Pose carrelage", duree: 4 }] }], phasages });
eq("ligne non chiffrée : total inconnu, minimum connu 300 €", [inc.total, inc.totalConnu, inc.nbNonChiffrees], [null, 300, 1]);
eq("ligne non chiffrée : signalée par « + »", inc.texte.endsWith("+"), true);
const ill = argentPrevuCases({ cases: [{ chantierId: "c1", taches: [L()] }], phasages: null });
eq("phasage illisible : jamais 0 €", [ill.total, ill.texte], [null, "prévu : phasage illisible"]);
eq("aucune ligne : « — »", argentPrevuCases({ cases: [], phasages }).texte, "—");

const planning = readFileSync(new URL("../src/Renovation/Planning.jsx", import.meta.url), "utf8");
eq("Planning.jsx branche useArgentPlanningSemaine", /useArgentPlanningSemaine\(/.test(planning), true);
const hook = readFileSync(new URL("../src/Renovation/useArgentPlanningSemaine.js", import.meta.url), "utf8");
eq("réel : même service que Validation (productionJourneeV1)", /productionJourneeV1\(/.test(hook) && /productionSemaineV1\(/.test(hook), true);

if (ko) { console.error(`${ko} vérification(s) en échec`); process.exit(1); }
console.log("Toutes les vérifications passent.");
