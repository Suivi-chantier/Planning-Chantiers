// Vérifie l'argent PRÉVU du Planning semaine (argentPlanningSemaineV1.mjs).
// Exemples issus des tests, données fictives.
import { readFileSync } from "node:fs";
import { argentPrevuLigne, argentPrevuCases, indexerTachesPhasage, argentPrevuFenetreV1, texteArgentLigneV1, totalJourneeFenetreV1, totalAvecFenetreV1 } from "../src/Renovation/argentPlanningSemaineV1.mjs";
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

// ── Fenêtre d'une case (17/12/2026) : mêmes fonctions, sur le brouillon ────
// Exemple issu des tests, données fictives.
{
  const draft = { ouvriers: ["Ouvrier 1", "Ouvrier 2"], taches: [L({ ouvriers: [] }), { text: "Pose carrelage", duree: 4 }, { text: "Dépôt", hors_phasage: true }, L({ tache_id: "C" })] };
  const f = argentPrevuFenetreV1({ chantierId: "c1", draft, phasage: { ouvrages: [o] } });
  eq("fenêtre : même total que la grille", [f.case.totalConnu, f.case.nbNonChiffrees],
    [argentPrevuCases({ cases: [{ chantierId: "c1", ...draft }], phasages }).totalConnu, 1]);
  eq("fenêtre : ligne chiffrée (ouvriers de la case)", f.parLigne(draft.taches[0]).texte.replace(/\s/g, " "), "prévu 600 €");
  eq("fenêtre : ligne pas liée", f.parLigne(draft.taches[1]).texte, "prévu : non chiffrée (pas liée au phasage)");
  eq("fenêtre : ligne libre, rien d'affiché", f.parLigne(draft.taches[2]), null);
  eq("fenêtre : hors devis, 0 € dit", f.parLigne(draft.taches[3]).texte, "prévu 0 € (hors devis ou reprise)");
  const plus = argentPrevuFenetreV1({ chantierId: "c1", draft: { ...draft, taches: [L({ ouvriers: [], duree: 1.5 })] }, phasage: { ouvrages: [o] } });
  eq("fenêtre : le montant suit la durée modifiée", plus.case.total, 300);
  const charge = argentPrevuFenetreV1({ chantierId: "c1", draft, phasage: undefined });
  eq("fenêtre : phasage pas encore lu → chargement, pas 0 €", [charge.chargement, charge.case], [true, null]);
  const ill = argentPrevuFenetreV1({ chantierId: "c1", draft, phasage: null });
  eq("fenêtre : phasage illisible", [ill.case.total, ill.parLigne(draft.taches[0]).texte], [null, "prévu : non chiffrée (phasage illisible)"]);
  const sans = argentPrevuFenetreV1({ chantierId: "c1", draft: { ouvriers: [], taches: [{ text: "Dépôt", hors_phasage: true }] }, phasage: undefined });
  eq("fenêtre : aucune ligne liée, pas d'attente du phasage", sans.chargement, false);
  eq("texte : statut inconnu → rien", texteArgentLigneV1({ statut: "autre" }, L()), null);
  const cm = readFileSync(new URL("../src/Renovation/CellModal.jsx", import.meta.url), "utf8");
  eq("CellModal branche argentPrevuFenetreV1", /argentPrevuFenetreV1\(/.test(cm) && /EXPLICATION_ARGENT_PREVU/.test(cm), true);
}

// ── Total prévu de la journée, tous chantiers, dans la fenêtre (17/12/2026)
// Exemple issu des tests, données fictives : chantier c1 (fenêtre) + c2.
{
  const o2 = { id: "o2", prix_ht: 2000, heures_devis: 10, taches: [{ id: "Z", nom: "Tâche Z", ratio: 100, avancement: 0 }] };
  const phas2 = { c1: { ouvrages: [o] }, c2: { ouvrages: [o2] } };
  const caseC2 = { chantierId: "c2", ouvriers: ["Ouvrier 3"], taches: [{ text: "z", tache_id: "Z", duree: 2, ouvriers: ["Ouvrier 3"] }] };
  const draft = { ouvriers: ["Ouvrier 1"], taches: [L()] };
  const autres = argentPrevuCases({ cases: [caseC2], phasages: phas2 });
  const f = argentPrevuFenetreV1({ chantierId: "c1", draft, phasage: phas2.c1 });
  const j = totalJourneeFenetreV1({ autres, fenetre: f });
  const grille = argentPrevuCases({ cases: [{ chantierId: "c1", ...draft }, caseC2], phasages: phas2 });
  eq("journée : autres chantiers + case = total de la grille une fois enregistré", [j.total, j.texte], [grille.total, grille.texte]);
  eq("journée : 300 € (c1) + 400 € (c2)", j.total, 700);
  const fNon = argentPrevuFenetreV1({ chantierId: "c1", draft: { ouvriers: [], taches: [L(), { text: "Pose", duree: 2 }] }, phasage: phas2.c1 });
  const jNon = totalJourneeFenetreV1({ autres, fenetre: fNon });
  eq("journée : ligne non chiffrée → total minimum « + »", [jNon.total, jNon.texte.endsWith("+")], [null, true]);
  eq("journée : autres pas encore lus → chargement", totalJourneeFenetreV1({ autres: undefined, fenetre: f }), null);
  eq("journée : autres illisibles → jamais 0 €", totalJourneeFenetreV1({ autres: null, fenetre: f }).texte, "prévu : phasage illisible");
  const vide = totalJourneeFenetreV1({ autres: argentPrevuCases({ cases: [], phasages: phas2 }), fenetre: argentPrevuFenetreV1({ chantierId: "c1", draft: { taches: [] }, phasage: undefined }) });
  eq("journée : rien de planifié → « — »", vide.texte, "—");
  const pl = readFileSync(new URL("../src/Renovation/Planning.jsx", import.meta.url), "utf8");
  eq("Planning passe l'argent des autres chantiers du jour à la fenêtre", /argentAutresChantiersJour=\{argent\.prevuJourSans\(/.test(pl), true);
}

// ── Total prévu de la semaine dans la fenêtre (17/12/2026) ──────────────────
// Exemple issu des tests, données fictives : c1 lundi (fenêtre) + c1 mardi + c2 lundi.
{
  const o2 = { id: "o2", prix_ht: 2000, heures_devis: 10, taches: [{ id: "Z", nom: "Tâche Z", ratio: 100, avancement: 0 }] };
  const phas2 = { c1: { ouvrages: [o] }, c2: { ouvrages: [o2] } };
  const c2Lundi = { chantierId: "c2", ouvriers: ["Ouvrier 3"], taches: [{ text: "z", tache_id: "Z", duree: 2, ouvriers: ["Ouvrier 3"] }] };
  const c1Mardi = { chantierId: "c1", ouvriers: ["Ouvrier 1"], taches: [L({ tache_id: "B", duree: 1 })] };
  const draft = { ouvriers: ["Ouvrier 1"], taches: [L()] };
  const autresSemaine = argentPrevuCases({ cases: [c2Lundi, c1Mardi], phasages: phas2 });
  const f = argentPrevuFenetreV1({ chantierId: "c1", draft, phasage: phas2.c1 });
  const s = totalAvecFenetreV1({ autres: autresSemaine, fenetre: f });
  const grilleSemaine = argentPrevuCases({ cases: [{ chantierId: "c1", ...draft }, c2Lundi, c1Mardi], phasages: phas2 });
  eq("semaine : autres cases + case = total de la grille une fois enregistré", [s.total, s.texte], [grilleSemaine.total, grilleSemaine.texte]);
  eq("semaine : 300 € + 400 € + 100 €", s.total, 800);
  eq("semaine : même règle que la journée", totalJourneeFenetreV1({ autres: autresSemaine, fenetre: f }), s);
  const pl = readFileSync(new URL("../src/Renovation/Planning.jsx", import.meta.url), "utf8");
  eq("Planning passe l'argent des autres cases de la semaine à la fenêtre", /argentAutresCasesSemaine=\{argent\.prevuSemaineSans\(/.test(pl), true);
}

const planning = readFileSync(new URL("../src/Renovation/Planning.jsx", import.meta.url), "utf8");
eq("Planning.jsx branche useArgentPlanningSemaine", /useArgentPlanningSemaine\(/.test(planning), true);
const hook = readFileSync(new URL("../src/Renovation/useArgentPlanningSemaine.js", import.meta.url), "utf8");
eq("réel : même service que Validation (productionJourneeV1)", /productionJourneeV1\(/.test(hook) && /productionSemaineV1\(/.test(hook), true);

if (ko) { console.error(`${ko} vérification(s) en échec`); process.exit(1); }
console.log("Toutes les vérifications passent.");
