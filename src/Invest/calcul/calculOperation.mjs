// src/Invest/calcul/calculOperation.mjs — moteur de calcul d'une opération
// d'investissement (Opportunités investisseurs, tâche 2).
//
// Extrait À L'IDENTIQUE du calcul qui était écrit directement dans
// `src/Invest/Simulateur.jsx` (bloc « Calculs dérivés », fiscalité rapide et
// détaillée, budget travaux). Mêmes formules, mêmes arrondis (aucun), mêmes
// conventions — y compris les 0 renvoyés quand une donnée manque. Les
// compléments (frais d'agence, mobilier, vacance, assurance emprunteur…) et le
// « non évaluable » viendront en tâche 3, pas ici.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données arrivent en paramètre. Façade front : `calculOperation.js`.
//
// Preuve d'identité : `scripts/verif-invest-calcul-operation.mjs` compare ce
// module à une copie figée de l'ancien calcul du Simulateur.

import {
  GESTION_PRICES, DEFAULT_LOTS, BUDGET_SECTIONS, pmt, actLots, initBudgetState,
} from "./constantesSimulation.mjs";

// Coefficient de TVA du budget travaux du Simulateur (TVA 10 %, rénovation) :
// budget détaillé HT × 1,10 = « Budget travaux TTC ». Exporté pour que les
// Passerelles Invest ↔ Rénovation (lot 4) estiment le HT d'un budget TTC avec
// le MÊME coefficient, sans le recopier.
export const COEF_TVA_TRAVAUX = 1.10;

export { GESTION_PRICES, DEFAULT_LOTS, BUDGET_SECTIONS, pmt, actLots, initBudgetState };

// ─── Lecture d'une simulation enregistrée ────────────────────────────────────
// Valeurs à l'ouverture d'une simulation (le Simulateur part de cette lecture,
// `Simulateur.jsx`, bloc « Entrées ») : une valeur ABSENTE est remplacée par la
// valeur par défaut de l'écran ; un 0 enregistré est CONSERVÉ.
// Correctif du 09/12/2026 : l'ancienne lecture `||` remplaçait aussi les 0
// (comptabilité saisie à 0 → revenait à 800 € à la réouverture ; idem taxe
// foncière, assurance, apport, taux, durée, surface, prix, imprévus, TMI).
export const ouDefaut = (v, defaut) => (v === 0 ? 0 : (v || defaut));
export function lireEntreesSimulation(donnees) {
  const d0 = donnees?.inputs || {};
  const s0 = donnees?.selects || {};
  const tmiLue = parseFloat(s0.tmi);
  const budgetInit = () => initBudgetState(donnees?.lots||DEFAULT_LOTS, ouDefaut(d0.surface, 237));
  const budgetQty = (() => {
    const b = budgetInit();
    if (donnees?.budgetQty) Object.assign(b.qty, donnees.budgetQty);
    return b.qty;
  })();
  const budgetPrice = (() => {
    const b = budgetInit();
    if (donnees?.budgetPrice) Object.assign(b.price, donnees.budgetPrice);
    return b.price;
  })();
  return {
    prixAffiche:        ouDefaut(d0.prixAffiche, 280000),
    prixNegocie:        ouDefaut(d0.prixNegocie, 250000),
    tauxNotaire:        ouDefaut(d0.tauxNotaire, 0.08),
    fraisNotaireManuel: d0.fraisNotaireManuel ?? null,
    surface:            ouDefaut(d0.surface, 237),
    budgetTravaux:      ouDefaut(d0.budgetTravaux, 0),
    honoraires:         ouDefaut(d0.honoraires, 0),
    enedis:             ouDefaut(d0.enedis, 0),
    taxeFonciere:       ouDefaut(d0.taxeFonciere, 1000),
    assurance:          ouDefaut(d0.assurance, 600),
    compta:             ouDefaut(d0.compta, 800),
    provisions:         d0.provisions ?? 0,
    apport1:            ouDefaut(d0.apport1, 20000),
    apport2:            ouDefaut(d0.apport2, 20000),
    taux1:              ouDefaut(d0.taux1, 4.32),
    taux2:              ouDefaut(d0.taux2, 3.14),
    duree1:             ouDefaut(d0.duree1, 20),
    duree2:             ouDefaut(d0.duree2, 25),
    coefEtat:           ouDefaut(d0.coefEtat, 1.0),
    imprevusPct:        ouDefaut(d0.imprevusPct, 10),
    gestionActive:      s0.gestionActive||false,
    modeDetention:      s0.modeDetention||"IS",
    tmi:                Number.isNaN(tmiLue) ? 0.30 : tmiLue,
    selectedScen:       s0.selectedScenario||1,
    lots:               donnees?.lots || DEFAULT_LOTS.map(l=>({...l})),
    budgetQty,
    budgetPrice,
    customDivers:       donnees?.customDivers||[],
  };
}

// ─── Calcul à partir des valeurs saisies ─────────────────────────────────────
// Prend les valeurs telles qu'elles sont à l'écran (aucune valeur par défaut
// appliquée) et renvoie tous les chiffres affichés par le Simulateur, sous les
// noms qu'il utilisait :
//   fn            frais de notaire          prixAchat    prix négocié + notaire
//   coutTotal     coût total de l'opération aLots        lots renseignés
//   totLoyer      loyers / mois             totLoyerAn   loyers / an
//   totGestMois   gestion / mois            totGestAn    gestion / an
//   totCharges    charges annuelles
//   af1, af2      montant financé (S1, S2)  m1, m2       mensualités
//   ann1, ann2    annuités                  rb, rn       rendements brut / net
//   cfm1, cfm2    cash-flow mensuel         ct1, ct2     charges + annuité
//   pe1, pe2      point d'équilibre (part des loyers) ; marge = 1 − pe
//   cfSel, peSel  valeurs du scénario sélectionné
//   res, ab, at, impotRapide, cfNetRapide  fiscalité rapide
//   rIS, isT1, isT2, cfIS, rf, irImp, irPS, cfIR, rL, lImp, cfL  fiscalité détaillée
//   budgetSub, budgetImp, budgetCoef, budgetTTC  budget travaux détaillé
export function calculerEntrees(entrees) {
  const {
    prixNegocie, tauxNotaire, fraisNotaireManuel, budgetTravaux, honoraires, enedis,
    taxeFonciere, assurance, compta, provisions,
    apport1, apport2, taux1, taux2, duree1, duree2,
    coefEtat, imprevusPct, gestionActive, modeDetention, tmi, selectedScen,
    lots, budgetQty, budgetPrice, customDivers,
  } = entrees;

  // ── Calculs dérivés ─────────────────────────────────────────────────────────
  const fn          = fraisNotaireManuel != null ? fraisNotaireManuel : prixNegocie * tauxNotaire;
  const prixAchat   = prixNegocie + fn;
  const coutTotal   = prixAchat + budgetTravaux + honoraires + enedis;
  const aLots       = actLots(lots);
  const totLoyer    = aLots.reduce((s,l)=>s+l.loyer,0);
  const totLoyerAn  = totLoyer*12;
  const totGestMois = gestionActive ? aLots.reduce((s,l)=>s+(GESTION_PRICES[l.type]||0),0) : 0;
  const totGestAn   = totGestMois*12;
  const totCharges  = taxeFonciere+assurance+compta+totGestAn+provisions;
  const af1=coutTotal-apport1, af2=coutTotal-apport2;
  const m1=pmt(af1,taux1,duree1), m2=pmt(af2,taux2,duree2);
  const ann1=m1*12, ann2=m2*12;
  const rb = coutTotal>0 ? totLoyerAn/coutTotal : 0;
  const rn = coutTotal>0 ? (totLoyerAn-totCharges)/coutTotal : 0;
  const cfm1=(totLoyerAn-totCharges)/12-m1, cfm2=(totLoyerAn-totCharges)/12-m2;
  const ct1=totCharges+ann1, ct2=totCharges+ann2;
  const pe1=totLoyerAn>0?ct1/totLoyerAn:0, pe2=totLoyerAn>0?ct2/totLoyerAn:0;
  const cfSel=selectedScen===1?cfm1:cfm2, peSel=selectedScen===1?pe1:pe2;

  // Fiscalité rapide
  const res=totLoyerAn-totCharges-ann1;
  const ab=coutTotal*0.85/30, at=budgetTravaux/10;
  let impotRapide=0;
  if(modeDetention==="IS"){const r2=totLoyerAn-totCharges-ann1*.7-ab;impotRapide=r2>0?Math.min(r2,42500)*.15+Math.max(r2-42500,0)*.25:0;}
  else if(modeDetention==="IR"){const rf=totLoyerAn-totCharges-ann1*.7;impotRapide=Math.max(rf,0)*(tmi+.172);}
  else{const rl=res-ab-at;impotRapide=Math.max(rl,0)*tmi;}
  const cfNetRapide=res-impotRapide;

  // Fiscalité détaillée
  const rIS=totLoyerAn-totCharges-ann1*.7-ab;
  const isT1=Math.min(Math.max(rIS,0),42500)*.15, isT2=Math.max(rIS-42500,0)*.25;
  const cfIS=res-(isT1+isT2);
  const rf=totLoyerAn-totCharges-ann1*.7;
  const irImp=Math.max(rf,0)*tmi, irPS=Math.max(rf,0)*.172, cfIR=res-irImp-irPS;
  const rL=res-ab-at, lImp=Math.max(rL,0)*tmi, cfL=res-lImp;

  // Budget travaux
  let budgetSub=0;
  BUDGET_SECTIONS.forEach(sec=>sec.items.forEach(item=>{budgetSub+=(budgetQty[item.id]||0)*(budgetPrice[item.id]||0);}));
  customDivers.forEach(cd=>{budgetSub+=(cd.qty||0)*(cd.price||0);});
  const budgetImp=budgetSub*(imprevusPct/100);
  const budgetCoef=(budgetSub+budgetImp)*coefEtat;
  const budgetTTC=budgetCoef*COEF_TVA_TRAVAUX;

  return {
    fn, prixAchat, coutTotal, aLots, totLoyer, totLoyerAn, totGestMois, totGestAn, totCharges,
    af1, af2, m1, m2, ann1, ann2, rb, rn, cfm1, cfm2, ct1, ct2, pe1, pe2, cfSel, peSel,
    res, ab, at, impotRapide, cfNetRapide,
    rIS, isT1, isT2, cfIS, rf, irImp, irPS, cfIR, rL, lImp, cfL,
    budgetSub, budgetImp, budgetCoef, budgetTTC,
  };
}

// ─── Fonction principale ─────────────────────────────────────────────────────
// `donnees` : la structure enregistrée par le Simulateur (inputs, selects, lots,
// budgetQty, budgetPrice, customDivers…). Renvoie les chiffres que le
// Simulateur affiche à l'ouverture de cette simulation.
export function calculerSimulation(donnees) {
  return calculerEntrees(lireEntreesSimulation(donnees));
}
