// scripts/verif-invest-calcul-opportunite.mjs — preuves du calcul des
// opportunités investisseurs `src/Invest/calcul/calculOpportunite.mjs`
// (Opportunités investisseurs, tâche 3 ; réponses de Matthieu appliquées en
// tâche 4b).
//
// Deux modes :
//
//   node scripts/verif-invest-calcul-opportunite.mjs
//     Cas fictifs (DONNÉES FICTIVES, écrites pour le test) : chaque formule,
//     absence de double comptage (prix FAI / net vendeur, imprévus), donnée
//     absente = non évaluable, 0 déclaré = 0, apport supérieur à
//     l'investissement, indicateurs par stratégie, adaptateur depuis une
//     simulation, et cohérence avec le Simulateur. C'est ce mode qui tourne
//     sur GitHub.
//
//   node scripts/verif-invest-calcul-opportunite.mjs --export <fichier.json>
//     Export réel des simulations (fourni par Matthieu, JAMAIS dans le dépôt,
//     résultat jamais commité). Pour chaque simulation, compare
//     l'investissement global et la rentabilité brute du nouveau calcul au
//     coût total et au rendement brut du Simulateur, et classe :
//       (a) identique ;
//       (b) différent parce qu'une donnée est maintenant « à confirmer » au
//           lieu d'une valeur par défaut (les données sont listées) ;
//       (c) différence inexpliquée → ÉCHEC.
//     Sortie en Markdown sur la sortie standard.
//
// Aucune dépendance, aucun accès à la base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  calculerOperation, indicateursParStrategie, entreesDepuisSimulation, STRATEGIES, POSTES_COMPLEMENTAIRES,
} from "../src/Invest/calcul/calculOpportunite.mjs";
import { calculerSimulation, pmt } from "../src/Invest/calcul/calculOperation.mjs";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");

const argExport = (() => {
  const i = process.argv.indexOf("--export");
  if (i >= 0) return process.argv[i + 1] || "";
  const eq = process.argv.find((a) => a.startsWith("--export="));
  return eq ? eq.slice("--export=".length) : null;
})();

if (argExport !== null) modeExport(argExport);
else modeFixtures();

// ═════════════════════════════════════════════════════════════════════════════
// MODE 1 — cas fictifs (données fictives, écrites pour le test)
// ═════════════════════════════════════════════════════════════════════════════
function modeFixtures() {
  let controles = 0;
  const ok = (msg) => { controles++; console.log(`  ✓ ${msg}`); };
  const E = (valeur, nature = "estime") => ({ valeur, nature });
  const proche = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg} : ${a} ≠ ${b}`);

  // Opération fictive complète (données fictives).
  const complet = () => ({
    prixAffiche: E(220000, "reel"),
    prixAcquisition: E(200000),
    prixFAI: E(false, "reel"),
    fraisAgence: E(10000, "reel"),
    tauxNotaire: E(0.08),
    travaux: E(50000),
    honoraires: E(8000),
    mobilier: E(5000),
    raccordements: E(2000),
    fraisFinanciers: E(1500),
    lots: E([{ type: "T2", loyer: 500, valeur: 90000 }, { type: "T2", loyer: 600, valeur: 100000 }, { type: "T3", loyer: 700, valeur: 130000 }]),
    vacancePct: E(5),
    taxeFonciere: E(1200), assurancePNO: E(300), gestion: E(1000), chargesNonRecuperables: E(400),
    provisionEntretien: E(500), comptabilite: E(600),
    apport: E(42500), tauxEmprunt: E(4), dureeAnnees: E(20), assuranceEmprunteurPct: E(0.3),
    prixRevente: E(350000), dureeMois: E(18),
    lotsExistants: E(1, "reel"), lotsProjetes: E(3), surfaceExistante: E(150, "reel"), surfaceProjetee: E(160),
    surface: E(150, "reel"), valeurPatrimoniale: E(330000),
  });

  // 1. Formules.
  {
    const r = calculerOperation(complet());
    const ig = 200000 + 10000 + 16000 + 50000 + 8000 + 5000 + 2000 + 1500;
    assert.equal(r.investissement.fraisNotaire.valeur, 16000);
    assert.equal(r.investissement.fraisNotaire.nature, "calcule");
    assert.equal(r.investissement.investissementGlobal.valeur, ig);
    assert.equal(r.investissement.investissementHorsFinancement.valeur, ig - 1500);
    assert.deepEqual(r.investissement.investissementGlobal.aConfirmer, []);
    assert.deepEqual(r.investissement.lignes.map((l) => l.cle),
      ["prixAcquisition", "fraisAgence", "fraisNotaire", "travaux", "honoraires", "mobilier", "raccordements", "fraisFinanciers"]);
    assert.equal(r.investissement.lignes.find((l) => l.cle === "honoraires").valeur, 8000);
    assert.equal(r.investissement.lignes.reduce((s, l) => s + l.valeur, 0), ig, "plan de financement : la somme des lignes = investissement global");
    assert.equal(r.investissement.prixAffiche.nature, "reel");
    ok("investissement : notaire = taux × prix hors frais d'agence, 8 lignes distinctes (honoraires Profero compris), total = somme des lignes");

    const loyersAn = 1800 * 12, vac = loyersAn * 0.05, charges = 1200 + 300 + 1000 + 400 + 500 + 600;
    assert.equal(r.exploitation.loyersMensuels.valeur, 1800);
    assert.equal(r.exploitation.loyersAnnuels.valeur, loyersAn);
    assert.equal(r.exploitation.vacance.valeur, vac);
    assert.equal(r.exploitation.chargesAnnuelles.valeur, charges);
    proche(r.exploitation.rentabiliteBrute.valeur, loyersAn / ig, "rentabilité brute");
    proche(r.exploitation.rentabiliteNette.valeur, (loyersAn - vac - charges) / ig, "rentabilité nette");
    assert.equal(r.exploitation.rentabiliteBrute.nature, "calcule");
    ok("exploitation : loyers, vacance (% des loyers), charges, rentabilités brute et nette avant financement");

    const emprunt = ig - 42500, m = pmt(emprunt, 4, 20), assur = emprunt * 0.003 / 12;
    assert.equal(r.financement.montantEmprunte.valeur, emprunt);
    proche(r.financement.mensualite.valeur, m, "mensualité");
    proche(r.financement.assuranceEmprunteurMensuelle.valeur, assur, "assurance emprunteur");
    proche(r.financement.mensualiteAvecAssurance.valeur, m + assur, "mensualité + assurance");
    proche(r.financement.cashflowMensuel.valeur, (loyersAn - vac - charges) / 12 - m - assur, "cash-flow");
    ok("financement : emprunt = investissement − apport, mensualité (pmt), assurance emprunteur, cash-flow avant fiscalité");

    assert.equal(r.achatRevente.coutRevient.valeur, ig);
    assert.equal(r.achatRevente.margePrevisionnelle.valeur, 350000 - ig);
    proche(r.achatRevente.margePct.valeur, (350000 - ig) / ig, "marge %");
    assert.equal(r.achatRevente.capitauxMobilises.valeur, 42500);
    assert.equal(r.achatRevente.dureeMois.valeur, 18);
    assert.equal(r.achatRevente.prixRevente.nature, "estime", "une donnée reprise garde sa nature");
    ok("achat-revente : coût de revient (frais financiers compris une fois), marge en € et en %, capitaux mobilisés, durée");

    assert.equal(r.division.lotsCrees.valeur, 2);
    assert.equal(r.division.coutTransformation.valeur, 52000);
    assert.equal(r.division.valeurFinale.valeur, 320000);
    assert.equal(r.division.creationValeur.valeur, 320000 - ig);
    assert.equal(r.division.surfaceProjetee.valeur, 160);
    ok("division : lots créés, coût de transformation (travaux + raccordements), valeur finale, création de valeur");

    proche(r.patrimonial.prixM2.valeur, ig / 150, "prix au m²");
    assert.equal(r.patrimonial.valeurPatrimoniale.valeur, 330000);
    assert.equal(r.patrimonial.potentielValorisation.valeur, 330000 - ig);
    ok("patrimonial : prix au m², valeur patrimoniale, potentiel de valorisation");
  }

  // 2. Pas de double comptage : prix FAI contre net vendeur.
  {
    const net = calculerOperation(complet());
    const fai = calculerOperation({ ...complet(), prixAcquisition: E(210000), prixFAI: E(true, "reel") });
    assert.equal(fai.investissement.investissementGlobal.valeur, net.investissement.investissementGlobal.valeur,
      "même opération décrite en FAI ou en net vendeur : même investissement");
    assert.equal(fai.investissement.fraisNotaire.valeur, 16000, "notaire sur le prix hors frais d'agence");
    const l = fai.investissement.lignes.find((x) => x.cle === "fraisAgence");
    assert.equal(l.inclusDansLePrix, true); assert.equal(l.valeur, 10000);
    assert.equal(fai.investissement.lignes.filter((x) => x.cle !== "fraisAgence").reduce((s, x) => s + x.valeur, 0),
      fai.investissement.investissementGlobal.valeur, "en FAI, la ligne d'agence est affichée pour information, pas ajoutée");
    // Montant d'agence saisi sans dire si le prix est FAI : non évaluable.
    const flou = calculerOperation({ ...complet(), prixFAI: undefined });
    assert.equal(flou.investissement.investissementGlobal.valeur, null);
    assert.ok(flou.investissement.investissementGlobal.manquants.includes("prixFAI"));
    // FAI sans montant d'agence et notaire au taux : assiette inconnue.
    const faiSansMontant = calculerOperation({ ...complet(), prixFAI: E(true), fraisAgence: undefined });
    assert.equal(faiSansMontant.investissement.fraisNotaire.valeur, null);
    assert.ok(faiSansMontant.investissement.fraisNotaire.manquants.includes("fraisAgence"));
    const faiNotaireSaisi = calculerOperation({ ...complet(), prixFAI: E(true), fraisAgence: undefined, fraisNotaire: E(15000, "reel") });
    assert.equal(faiNotaireSaisi.investissement.investissementGlobal.valeur, 200000 + 15000 + 50000 + 8000 + 5000 + 2000 + 1500);
    // Net vendeur sans montant : non évaluable.
    const netSansMontant = calculerOperation({ ...complet(), fraisAgence: undefined });
    assert.equal(netSansMontant.investissement.investissementGlobal.valeur, null);
    assert.deepEqual(netSansMontant.investissement.investissementGlobal.manquants, ["fraisAgence"]);
    ok("frais d'agence comptés une seule fois (FAI = inclus, net vendeur = ajoutés, ambigu = non évaluable)");
  }

  // 3. Imprévus : restent dans les travaux, aucune ligne en plus.
  {
    const r = calculerOperation({ ...complet(), travaux: E(55000) });
    assert.ok(!r.investissement.lignes.some((l) => /imprev/i.test(l.cle)), "aucune ligne d'imprévus");
    assert.equal(r.investissement.investissementGlobal.valeur - calculerOperation(complet()).investissement.investissementGlobal.valeur, 5000);
    const sim = entreesDepuisSimulation({ inputs: { budgetTravaux: 110000, imprevusPct: 10 }, lots: [] });
    assert.equal(sim.travaux.valeur, 110000, "l'adaptateur ne rajoute pas les imprévus");
    assert.ok(!Object.keys(sim).some((k) => /imprev/i.test(k)));
    ok("imprévus : compris dans les travaux, jamais ajoutés une deuxième fois");
  }

  // 4. Donnée absente → null + manquants (jamais 0).
  {
    const sansPrix = complet(); delete sansPrix.prixAcquisition;
    const r = calculerOperation(sansPrix);
    for (const [bloc, cle] of [["investissement", "investissementGlobal"], ["investissement", "fraisNotaire"], ["exploitation", "rentabiliteBrute"],
      ["exploitation", "rentabiliteNette"], ["financement", "montantEmprunte"], ["financement", "mensualite"], ["financement", "cashflowMensuel"],
      ["achatRevente", "margePrevisionnelle"], ["division", "creationValeur"], ["patrimonial", "prixM2"]]) {
      const i = r[bloc][cle];
      assert.equal(i.valeur, null, `${cle} doit être non évaluable sans prix`);
      assert.equal(i.nature, "a_confirmer");
      assert.ok(i.manquants.includes("prixAcquisition"), `${cle} : prixAcquisition dans manquants`);
    }
    assert.equal(r.exploitation.loyersAnnuels.valeur, 21600, "ce qui ne dépend pas du prix reste calculé");
    // Champ de nature « à confirmer », texte vide, null : manquant aussi.
    for (const v of [E(8000, "a_confirmer"), E(null), E(""), E(NaN), {}]) {
      const x = calculerOperation({ ...complet(), honoraires: v });
      assert.equal(x.investissement.investissementGlobal.valeur, null);
      assert.deepEqual(x.investissement.investissementGlobal.manquants, ["honoraires"]);
    }
    // Lot sans loyer : signalé, pas NaN.
    const lotsTrou = calculerOperation({ ...complet(), lots: E([{ type: "T2", loyer: 500 }, { type: "Sélectionner", loyer: 0 }, { type: "T3" }]) });
    assert.equal(lotsTrou.exploitation.loyersAnnuels.valeur, null);
    assert.deepEqual(lotsTrou.exploitation.loyersAnnuels.manquants, ["lots[2].loyer"]);
    assert.equal(calculerOperation({ ...complet(), lots: E([]) }).exploitation.rentabiliteBrute.valeur, null, "aucun lot = non évaluable, pas 0 %");
    // Taux d'emprunt absent.
    const sansTaux = calculerOperation({ ...complet(), tauxEmprunt: undefined });
    assert.equal(sansTaux.financement.mensualite.valeur, null);
    assert.deepEqual(sansTaux.financement.cashflowMensuel.manquants, ["tauxEmprunt"]);
    // Entrée vide.
    const vide = calculerOperation({});
    assert.equal(vide.investissement.investissementGlobal.valeur, null);
    assert.deepEqual(vide.investissement.investissementGlobal.manquants.sort(), ["honoraires", "prixAcquisition", "raccordements", "tauxNotaire", "travaux"]);
    ok("donnée absente (ou « à confirmer », vide, non numérique) → null + liste des manquants, jamais 0 ; lot sans loyer signalé");
  }

  // 5. Postes complémentaires absents : non comptés mais listés « à confirmer ».
  {
    const e = complet();
    for (const k of POSTES_COMPLEMENTAIRES) delete e[k];
    e.prixFAI = undefined;
    const r = calculerOperation(e);
    assert.equal(r.investissement.investissementGlobal.valeur, 200000 + 16000 + 50000 + 8000 + 2000);
    assert.deepEqual(r.investissement.investissementGlobal.aConfirmer.sort(), ["fraisAgence", "fraisFinanciers", "mobilier"]);
    assert.deepEqual(r.exploitation.rentabiliteNette.aConfirmer.sort(), ["chargesNonRecuperables", "fraisAgence", "fraisFinanciers", "mobilier", "vacancePct"]);
    assert.ok(r.financement.cashflowMensuel.aConfirmer.includes("assuranceEmprunteurPct"));
    assert.deepEqual(r.exploitation.loyersAnnuels.aConfirmer, [], "les loyers ne dépendent d'aucun poste complémentaire");
    ok("postes complémentaires absents : non comptés, et signalés « à confirmer » sur chaque indicateur qui en dépend");
  }

  // 6. 0 déclaré → 0.
  {
    const r = calculerOperation({ ...complet(), honoraires: E(0), travaux: E(0, "reel"), mobilier: E(0), fraisFinanciers: E(0),
      vacancePct: E(0), chargesNonRecuperables: E(0), assuranceEmprunteurPct: E(0), fraisNotaire: E(0, "reel") });
    assert.equal(r.investissement.investissementGlobal.valeur, 200000 + 10000 + 0 + 0 + 0 + 0 + 2000 + 0);
    assert.deepEqual(r.investissement.investissementGlobal.aConfirmer, []);
    assert.equal(r.exploitation.vacance.valeur, 0); assert.deepEqual(r.exploitation.vacance.aConfirmer, []);
    assert.equal(r.financement.assuranceEmprunteurMensuelle.valeur, 0);
    assert.equal(r.investissement.fraisNotaire.nature, "reel", "un notaire saisi garde sa nature");
    // Prêt à 0 % : remboursement en parts égales (pmt renvoie 0 pour un taux nul).
    const z = calculerOperation({ ...complet(), tauxEmprunt: E(0) });
    proche(z.financement.mensualite.valeur, z.financement.montantEmprunte.valeur / 240, "prêt à 0 %");
    // Apport exactement égal à l'investissement : emprunt 0, mensualité 0.
    const igc = calculerOperation(complet()).investissement.investissementGlobal.valeur;
    const egal = calculerOperation({ ...complet(), apport: E(igc) });
    assert.equal(egal.financement.montantEmprunte.valeur, 0); assert.equal(egal.financement.mensualite.valeur, 0);
    ok("0 déclaré par le consultant = 0 (frais, vacance, assurance) ; prêt à 0 % ; apport = investissement → emprunt 0");
  }

  // 7. Apport supérieur à l'investissement.
  {
    const r = calculerOperation({ ...complet(), apport: E(400000) });
    assert.equal(r.financement.montantEmprunte.valeur, null);
    assert.match(r.financement.montantEmprunte.motif, /apport supérieur/);
    assert.equal(r.financement.mensualite.valeur, null, "pas de mensualité négative");
    assert.match(r.financement.mensualite.motif, /apport supérieur/);
    assert.equal(r.financement.cashflowMensuel.valeur, null);
    assert.equal(r.achatRevente.capitauxMobilises.valeur, 400000);
    ok("apport supérieur à l'investissement → emprunt non évaluable avec motif, aucune mensualité négative");
  }

  // 8. Indicateurs par stratégie.
  {
    const r = calculerOperation(complet());
    const attendus = {
      locatif: ["investissementGlobal", "loyersAnnuels", "rentabiliteNette", "cashflowMensuel", "apport", "creationValeur"],
      achat_revente: ["coutRevient", "prixRevente", "margePrevisionnelle", "margePct", "capitauxMobilises", "dureeMois"],
      division: ["surfaceExistante", "lotsCrees", "coutTransformation", "valeurFinale", "loyersAnnuels", "prixRevente"],
      patrimonial: ["prixM2", "valeurPatrimoniale", "rentabiliteNette", "potentielValorisation"],
    };
    assert.deepEqual(STRATEGIES, Object.keys(attendus));
    for (const s of STRATEGIES) {
      const x = indicateursParStrategie(r, s);
      assert.deepEqual(x.misEnAvant.map((i) => i.cle), attendus[s], s);
      assert.ok(x.misEnAvant.length >= 4 && x.misEnAvant.length <= 6, `${s} : 4 à 6 indicateurs`);
      assert.deepEqual(x.aConfirmer, []);
      for (const i of x.misEnAvant) assert.ok(i.libelle && i.valeur !== null);
    }
    assert.deepEqual(indicateursParStrategie(r, "achat_revente").horsCalcul, ["risques"]);
    assert.deepEqual(indicateursParStrategie(r, "patrimonial").horsCalcul, ["emplacement", "qualiteActif"]);
    // Données partielles : les indicateurs non évaluables passent « à confirmer ».
    const p = complet(); delete p.prixRevente; delete p.valeurPatrimoniale; p.lots = E([{ type: "T2", loyer: 500 }, { type: "T3", loyer: 700 }]);
    const rp = calculerOperation(p);
    const div = indicateursParStrategie(rp, "division");
    assert.deepEqual(div.misEnAvant.map((i) => i.cle), ["surfaceExistante", "lotsCrees", "coutTransformation", "loyersAnnuels"]);
    assert.deepEqual(div.aConfirmer.map((i) => i.cle), ["valeurFinale", "prixRevente"]);
    assert.deepEqual(div.aConfirmer[0].manquants, ["lots[1].valeur", "lots[2].valeur"]);
    const pat = indicateursParStrategie(rp, "patrimonial");
    assert.deepEqual(pat.aConfirmer.map((i) => i.cle), ["valeurPatrimoniale", "potentielValorisation"]);
    const loc = indicateursParStrategie(rp, "locatif");
    assert.deepEqual(loc.aConfirmer.map((i) => i.cle), ["creationValeur"]);
    assert.deepEqual(indicateursParStrategie(rp, "achat_revente").aConfirmer.map((i) => i.cle), ["prixRevente", "margePrevisionnelle", "margePct"]);
    assert.throws(() => indicateursParStrategie(r, "inconnue"));
    ok("indicateurs par stratégie (locatif, achat-revente, division, patrimonial) ; non évaluables renvoyés à part « à confirmer »");
  }

  // 9. Adaptateur depuis une simulation enregistrée (données fictives).
  {
    const d = {
      inputs: { prixAffiche: 280000, prixNegocie: 250000, tauxNotaire: 0.08, fraisNotaireManuel: null, surface: 0,
        budgetTravaux: 90000, honoraires: 0, enedis: 3000, taxeFonciere: 0, assurance: 650, compta: 900, provisions: 0,
        apport1: 30000, apport2: 0, taux1: 4.1, taux2: 3.5, duree1: 20, duree2: 25, imprevusPct: 10, coefEtat: 1 },
      selects: { gestionActive: true, modeDetention: "IS", tmi: "0.30", selectedScenario: 1 },
      lots: [{ type: "T2", loyer: 500 }, { type: "Studio", loyer: 400 }, { type: "Sélectionner", loyer: 0 }],
    };
    const e = entreesDepuisSimulation(d);
    assert.deepEqual(e.prixAffiche, { valeur: 280000, nature: "reel" });
    assert.deepEqual(e.prixAcquisition, { valeur: 250000, nature: "estime" });
    for (const absent of ["surface", "honoraires", "taxeFonciere", "fraisNotaire", "fraisAgence", "prixFAI", "mobilier", "vacancePct",
      "chargesNonRecuperables", "assuranceEmprunteurPct", "prixRevente", "fraisFinanciers", "valeurPatrimoniale", "dureeMois"]) {
      assert.equal(e[absent], undefined, `${absent} doit être absent`);
    }
    assert.deepEqual(e.provisionEntretien, { valeur: 0, nature: "estime" }, "provisions à 0 conservées (le Simulateur les garde)");
    assert.deepEqual(e.gestion, { valeur: (40.8 + 42) * 12, nature: "estime" }, "gestion au barème Profero");
    assert.equal(e.apport.valeur, 30000); assert.equal(e.tauxEmprunt.valeur, 4.1); assert.equal(e.dureeAnnees.valeur, 20);
    const s2 = entreesDepuisSimulation(d, { scenario: 2 });
    assert.equal(s2.apport, undefined, "apport S2 à 0 → absent (le Simulateur mettrait 20 000 €)");
    assert.equal(s2.tauxEmprunt.valeur, 3.5);
    const r = calculerOperation(e);
    assert.equal(r.investissement.investissementGlobal.valeur, null);
    assert.deepEqual(r.investissement.investissementGlobal.manquants, ["honoraires"]);
    assert.deepEqual(entreesDepuisSimulation({ inputs: { fraisNotaireManuel: 0 } }).fraisNotaire, { valeur: 0, nature: "estime" });
    assert.equal(entreesDepuisSimulation({ inputs: {}, selects: { gestionActive: false }, lots: [] }).gestion.valeur, 0);
    assert.equal(entreesDepuisSimulation({ inputs: {}, selects: {}, lots: [] }).gestion, undefined, "gestion non précisée → absente");
    assert.equal(entreesDepuisSimulation({}).lots, undefined, "lots absents → absents (pas les lots par défaut)");
    ok("adaptateur : prix affiché réel, autres champs estimés, valeurs par défaut du Simulateur → absentes, champs nouveaux absents");
  }

  // 9 bis. Réponses de Matthieu du 30/11/2026 (données fictives).
  {
    const base = {
      inputs: { prixAffiche: 280000, prixNegocie: 250000, tauxNotaire: 0.08, budgetTravaux: 90000, honoraires: 9000, enedis: 3000,
        taxeFonciere: 1100, assurance: 650, compta: 900, provisions: 0, apport1: 30000, taux1: 4.1, duree1: 20 },
      selects: { gestionActive: false, selectedScenario: 1 },
      lots: [{ type: "T2", loyer: 500 }, { type: "Studio", loyer: 400 }],
    };
    const complete = calculerOperation(entreesDepuisSimulation(base));
    assert.ok(complete.investissement.investissementGlobal.valeur !== null, "simulation complète : investissement évaluable");
    assert.equal(complete.exploitation.loyersAnnuels.valeur, 900 * 12);

    // 1. Honoraires et raccordements à 0 (nombre ou texte) → « à confirmer », pas 0.
    for (const z of [0, "0"]) {
      const e = entreesDepuisSimulation({ ...base, inputs: { ...base.inputs, honoraires: z, enedis: z } });
      assert.equal(e.honoraires, undefined, "honoraires à 0 → absents");
      assert.equal(e.raccordements, undefined, "raccordements à 0 → absents");
      const r = calculerOperation(e);
      assert.equal(r.investissement.investissementGlobal.valeur, null);
      assert.deepEqual(r.investissement.investissementGlobal.manquants.sort(), ["honoraires", "raccordements"]);
      for (const cle of ["honoraires", "raccordements"]) {
        const l = r.investissement.lignes.find((x) => x.cle === cle);
        assert.equal(l.valeur, null); assert.equal(l.nature, "a_confirmer");
      }
      assert.equal(r.division.coutTransformation.valeur, null, "coût de transformation non évaluable sans raccordements");
    }
    // … et un 0 saisi explicitement par le consultant dans l'opportunité vaut 0.
    const e0 = { ...entreesDepuisSimulation({ ...base, inputs: { ...base.inputs, honoraires: 0, enedis: 0 } }),
      honoraires: E(0, "reel"), raccordements: E(0, "reel") };
    assert.equal(calculerOperation(e0).investissement.investissementGlobal.valeur,
      complete.investissement.investissementGlobal.valeur - 9000 - 3000);
    ok("réponse 1 : honoraires et raccordements à 0 dans une simulation → « à confirmer » ; 0 saisi dans l'opportunité → 0");

    // 2. Aucune valeur de départ pour la vacance et l'assurance emprunteur.
    for (const d of [base, { ...base, inputs: { ...base.inputs, vacance: 5, vacancePct: 5, assuranceEmprunteur: 0.3, assuranceEmprunteurPct: 0.3 } }, {}]) {
      const e = entreesDepuisSimulation(d);
      assert.equal(e.vacancePct, undefined, "vacance : aucune valeur de départ");
      assert.equal(e.assuranceEmprunteurPct, undefined, "assurance emprunteur : aucune valeur de départ");
    }
    const r2 = calculerOperation(entreesDepuisSimulation(base));
    assert.ok(r2.exploitation.vacance.aConfirmer.includes("vacancePct"));
    assert.ok(r2.exploitation.rentabiliteNette.aConfirmer.includes("vacancePct"));
    assert.ok(r2.financement.assuranceEmprunteurMensuelle.aConfirmer.includes("assuranceEmprunteurPct"));
    assert.ok(r2.financement.cashflowMensuel.aConfirmer.includes("vacancePct"));
    assert.ok(r2.financement.cashflowMensuel.aConfirmer.includes("assuranceEmprunteurPct"));
    const src = readFileSync(join(racine, "src/Invest/calcul/calculOpportunite.mjs"), "utf8").replace(/^\s*\/\/.*$/gm, "");
    assert.ok(!/vacancePct\s*:\s*\{?\s*valeur\s*:\s*\d/.test(src) && !/assuranceEmprunteurPct\s*:\s*\{?\s*valeur\s*:\s*\d/.test(src),
      "aucune valeur de départ écrite dans le module");
    ok("réponse 2 : vacance et assurance emprunteur sans valeur de départ, signalées « à confirmer » sur la rentabilité nette et le cash-flow");

    // 3. Lot avec un loyer à 0 (ou absent, ou vide) → loyer à confirmer pour ce lot.
    for (const loyerTrou of [0, "0", "", null, undefined]) {
      const d = { ...base, lots: [{ type: "T2", loyer: 500 }, { type: "T3", loyer: loyerTrou }, { type: "Sélectionner", loyer: 0 }] };
      const e = entreesDepuisSimulation(d);
      assert.equal(e.lots.valeur[1].loyer, null, `loyer ${JSON.stringify(loyerTrou)} → à confirmer`);
      assert.equal(e.lots.valeur[0].loyer, 500, "un vrai loyer est gardé");
      const r = calculerOperation(e);
      assert.equal(r.exploitation.loyersParLot[0].valeur, 500);
      assert.equal(r.exploitation.loyersParLot[1].valeur, null);
      assert.equal(r.exploitation.loyersParLot.length, 2, "le lot « Sélectionner » n'est pas un lot");
      for (const [bloc, cle] of [["exploitation", "loyersMensuels"], ["exploitation", "loyersAnnuels"], ["exploitation", "vacance"],
        ["exploitation", "revenuNetAnnuel"], ["exploitation", "rentabiliteBrute"], ["exploitation", "rentabiliteNette"],
        ["financement", "cashflowMensuel"]]) {
        assert.equal(r[bloc][cle].valeur, null, `${cle} non évaluable`);
        assert.ok(r[bloc][cle].manquants.includes("lots[2].loyer"), `${cle} : lots[2].loyer dans manquants`);
      }
      assert.ok(r.investissement.investissementGlobal.valeur !== null, "l'investissement ne dépend pas des loyers");
      assert.ok(r.financement.mensualite.valeur !== null, "la mensualité ne dépend pas des loyers");
      const loc = indicateursParStrategie(r, "locatif");
      assert.ok(loc.aConfirmer.some((i) => i.cle === "loyersAnnuels") && loc.aConfirmer.some((i) => i.cle === "cashflowMensuel"));
    }
    // Tous les loyers à 0 : rentabilité brute non évaluable, pas 0 %.
    const tous0 = calculerOperation(entreesDepuisSimulation({ ...base, lots: [{ type: "T2", loyer: 0 }, { type: "T3", loyer: 0 }] }));
    assert.equal(tous0.exploitation.rentabiliteBrute.valeur, null);
    assert.deepEqual(tous0.exploitation.rentabiliteBrute.manquants, ["lots[1].loyer", "lots[2].loyer"]);
    ok("réponse 3 : lot avec un loyer à 0 ou absent → loyer « à confirmer » ; loyers, rentabilités et cash-flow non évaluables");
  }

  // 10. Cohérence avec le Simulateur (simulations fictives sans valeur à 0).
  {
    let n = 0;
    const rnd = mulberry32(20261130);
    const tire = (a, b) => Math.round(a + rnd() * (b - a));
    for (let i = 0; i < 40; i++) {
      const types = ["Studio", "T1", "T2", "T3", "T4", "T5"];
      const lots = Array.from({ length: tire(1, 6) }, () => ({ type: types[tire(0, 5)], m2: tire(20, 90), loyer: tire(300, 1100) }));
      if (i % 5 === 0) lots.push({ type: "Sélectionner", m2: 0, loyer: 0 });
      const d = {
        inputs: {
          prixAffiche: tire(80000, 600000), prixNegocie: tire(70000, 550000) + rnd(), tauxNotaire: [0.08, 0.075, 0.03][i % 3],
          ...(i % 4 === 0 ? { fraisNotaireManuel: tire(2000, 40000) } : {}),
          surface: tire(40, 400), budgetTravaux: tire(5000, 300000) + rnd(), honoraires: tire(3000, 25000), enedis: tire(500, 9000),
          taxeFonciere: tire(300, 4000), assurance: tire(150, 1500), compta: tire(300, 2000), provisions: i % 2 ? tire(100, 2000) : 0,
          apport1: tire(5000, 80000), apport2: tire(5000, 80000), taux1: 1 + rnd() * 4, taux2: 1 + rnd() * 4, duree1: tire(10, 25), duree2: tire(10, 25),
          imprevusPct: tire(5, 15), coefEtat: 1,
        },
        selects: { gestionActive: i % 3 === 0, modeDetention: "IS", tmi: "0.30", selectedScenario: (i % 2) + 1 },
        lots,
      };
      const avant = calculerSimulation(d);
      const apres = calculerOperation(entreesDepuisSimulation(d));
      const ig = apres.investissement.investissementGlobal.valeur;
      assert.ok(ig !== null, `cas ${i} : investissement non évaluable (${apres.investissement.investissementGlobal.manquants})`);
      assert.ok(Math.abs(ig - avant.coutTotal) < 0.005, `cas ${i} : ${ig} ≠ ${avant.coutTotal}`);
      assert.equal(apres.exploitation.rentabiliteBrute.valeur, avant.rb, `cas ${i} : rentabilité brute`);
      n++;
    }
    ok(`cohérence : ${n} simulations fictives sans nouveaux champs ni valeur à 0 → investissement global = coût total du Simulateur au centime, rentabilité brute identique`);
  }

  // 11. Module pur et façade ; le moteur du Simulateur n'est pas touché par ce module.
  {
    const src = readFileSync(join(racine, "src/Invest/calcul/calculOpportunite.mjs"), "utf8").replace(/^\s*\/\/.*$/gm, "");
    for (const interdit of [/supabase/i, /\bnew Date\b|Date\.now/, /Math\.random/, /localStorage|window\.|document\./, /\bfetch\(/, /console\./]) {
      assert.ok(!interdit.test(src), `calculOpportunite.mjs : ${interdit} interdit dans un module pur`);
    }
    assert.equal(readFileSync(join(racine, "src/Invest/calcul/calculOpportunite.js"), "utf8").trim(), 'export * from "./calculOpportunite.mjs";');
    const simu = readFileSync(join(racine, "src/Invest/Simulateur.jsx"), "utf8");
    assert.ok(!simu.includes("calculOpportunite"), "le Simulateur ne doit pas changer dans cette tâche");
    ok("module pur (aucun accès base, horloge ni effet de bord), façade calculOpportunite.js, Simulateur inchangé");
  }

  console.log(`\n✓ ${controles} contrôles verts — données fictives, écrites pour le test.`);
}

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ═════════════════════════════════════════════════════════════════════════════
// MODE 2 — export réel (local uniquement, résultat jamais commité)
// ═════════════════════════════════════════════════════════════════════════════
function modeExport(chemin) {
  if (!chemin) { console.error("Indiquer le fichier : --export <fichier.json>"); process.exit(2); }
  let biens;
  try { biens = JSON.parse(readFileSync(chemin, "utf8")); }
  catch (e) { console.error(`Lecture impossible de ${chemin} : ${e.message}`); process.exit(2); }
  if (!Array.isArray(biens)) { console.error("L'export doit être un tableau de biens."); process.exit(2); }

  const donneesDe = (s) => (s && typeof s === "object" && s.donnees && typeof s.donnees === "object") ? s.donnees : s;
  const eur = (v) => (typeof v === "number" && Number.isFinite(v)) ? v.toFixed(2) + " €" : "non évaluable";
  const pct = (v) => (typeof v === "number" && Number.isFinite(v)) ? (v * 100).toFixed(2) + " %" : "non évaluable";

  // Donnée « à confirmer » qui remplace une valeur par défaut du Simulateur :
  // la donnée manquante doit correspondre à un champ absent ou à 0 dans la
  // simulation (le Simulateur y mettait sa valeur par défaut).
  const SOURCE = {
    prixAcquisition: "prixNegocie", tauxNotaire: "tauxNotaire", travaux: "budgetTravaux", honoraires: "honoraires",
    raccordements: "enedis",
  };
  const vautDefaut = (d, cle) => {
    const v = d?.inputs?.[SOURCE[cle]];
    return v === undefined || v === null || v === 0 || v === "" || v === "0";
  };
  const expliquer = (d, manquants) => manquants.map((m) => {
    if (SOURCE[m] && vautDefaut(d, m)) return `${m} (${SOURCE[m]} à 0 ou absent dans la simulation)`;
    if (m === "lots" && (!Array.isArray(d?.lots) || !d.lots.some((l) => l?.type !== "Sélectionner"))) return "lots (aucun lot renseigné)";
    // Loyer d'un lot à 0 ou absent → « à confirmer » (réponse de Matthieu du
    // 30/11/2026). L'indice suit les lots renseignés (hors « Sélectionner »).
    const lm = /^lots\[(\d+)\]\.loyer$/.exec(m);
    if (lm) {
      const actifs = Array.isArray(d?.lots) ? d.lots.filter((l) => (l?.type ?? "") !== "Sélectionner") : [];
      const lot = actifs[Number(lm[1]) - 1];
      if (!lot) return null;
      const v = typeof lot.loyer === "string" && lot.loyer.trim() !== "" ? Number(lot.loyer) : lot.loyer;
      return (typeof v !== "number" || !Number.isFinite(v) || v === 0) ? `${m} (loyer à 0 ou absent dans la simulation)` : null;
    }
    return null;
  });

  const lignes = [];
  const cat = { a: 0, b: 0, c: 0 };
  const causes = {};
  let nbSim = 0;
  for (const bien of biens) {
    const sims = [];
    for (const s of (Array.isArray(bien.simulateurs) ? bien.simulateurs : [])) sims.push({ libelle: s?.nom || s?.id || "(sans nom)", donnees: donneesDe(s) });
    if (bien.simulateur_actif) sims.push({ libelle: "simulation active", donnees: donneesDe(bien.simulateur_actif) });
    for (const s of sims) {
      nbSim++;
      const avant = calculerSimulation(s.donnees);
      const r = calculerOperation(entreesDepuisSimulation(s.donnees));
      const ig = r.investissement.investissementGlobal, rb = r.exploitation.rentabiliteBrute;
      const igOk = ig.valeur !== null && Math.abs(ig.valeur - avant.coutTotal) < 0.005;
      const rbOk = rb.valeur !== null && Math.abs(rb.valeur - avant.rb) < 1e-9;
      let categorie, detail;
      if (igOk && rbOk) { categorie = "a"; detail = "identique"; }
      else {
        const pb = [];
        if (!igOk && ig.valeur !== null) pb.push("investissement global différent alors qu'il est évaluable");
        if (!rbOk && rb.valeur !== null) pb.push("rentabilité brute différente alors qu'elle est évaluable");
        const manquants = [...new Set([...(igOk ? [] : ig.manquants), ...(rbOk ? [] : rb.manquants)])];
        const expl = expliquer(s.donnees, manquants);
        if (!manquants.length) pb.push(`non évaluable sans donnée manquante (${ig.motif || rb.motif || "?"})`);
        expl.forEach((x, i) => { if (!x) pb.push(`donnée manquante inexpliquée : ${manquants[i]}`); });
        if (pb.length) { categorie = "c"; detail = "ÉCHEC : " + pb.join(" ; "); }
        else { categorie = "b"; detail = "à confirmer : " + expl.join(", "); for (const m of manquants) causes[m] = (causes[m] || 0) + 1; }
      }
      cat[categorie]++;
      lignes.push([bien.reference || bien.id, s.libelle, eur(avant.coutTotal), eur(ig.valeur), pct(avant.rb), pct(rb.valeur), `(${categorie}) ${detail}`]);
    }
  }

  console.log(`# Tâches 3 et 4b — écarts Simulateur / calcul des opportunités (données réelles, hors dépôt)\n`);
  console.log(`Export : ${chemin} — ${biens.length} bien(s), ${nbSim} simulation(s).\n`);
  console.log("« Simulateur » = calculerSimulation (chiffres affichés aujourd'hui) ; « opportunité » = calculerOperation(entreesDepuisSimulation(...)).\n");
  const entete = ["Bien", "Simulation", "Coût total Simulateur", "Investissement global opportunité", "Rdt brut Simulateur", "Rentabilité brute opportunité", "Catégorie"];
  console.log("| " + entete.join(" | ") + " |");
  console.log("|" + entete.map(() => "---").join("|") + "|");
  for (const l of lignes) console.log("| " + l.join(" | ") + " |");
  console.log(`\n## Synthèse\n\n- (a) identiques : ${cat.a}\n- (b) différentes car une donnée est « à confirmer » au lieu d'une valeur par défaut : ${cat.b}\n- (c) différences inexpliquées : ${cat.c}\n`);
  console.log("Données « à confirmer » en cause (nombre de simulations) :\n");
  for (const [k, v] of Object.entries(causes).sort((x, y) => y[1] - x[1])) console.log(`- ${k} : ${v}`);
  if (cat.c) { console.error(`✗ ${cat.c} simulation(s) avec une différence inexpliquée.`); process.exit(1); }
  console.error(`✓ ${nbSim} simulations : a=${cat.a}, b=${cat.b}, c=0.`);
}
