// scripts/verif-invest-calcul-operation.mjs — preuve que le moteur de calcul
// `src/Invest/calcul/calculOperation.mjs` donne EXACTEMENT les mêmes chiffres
// que l'ancien calcul écrit dans le Simulateur (Opportunités investisseurs,
// tâche 2).
//
// Deux modes :
//
//   node scripts/verif-invest-calcul-operation.mjs
//     Jeu de cas fictifs (générés de façon déterministe + cas limites).
//     Chaque sortie du moteur est comparée à la copie figée de l'ancien
//     calcul : égalité stricte, au centime près et au-delà (aucune tolérance).
//     C'est ce mode qui tourne sur GitHub.
//
//   node scripts/verif-invest-calcul-operation.mjs --export <fichier.json>
//     Export réel des simulations des biens (fourni par Matthieu, jamais dans
//     le dépôt) : tableau avant / après par bien et par simulation (coût total,
//     rendement brut, rendement net, cash-flow S1) avec l'écart. Échoue si un
//     seul écart n'est pas nul. Format attendu : tableau d'objets
//     {id, reference, prix_vente, prix_travaux, cout_total, rendement_brut,
//      cashflow_estime, simulateur_actif, simulateurs:[{id, nom, donnees, …}]}
//     où `simulateur_actif` est soit {donnees:{…}}, soit directement les
//     données de la simulation.
//
// Aucune dépendance, aucun accès à la base.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as moteur from "../src/Invest/calcul/calculOperation.mjs";

const racine = join(dirname(fileURLToPath(import.meta.url)), "..");

// ═════════════════════════════════════════════════════════════════════════════
// RÉFÉRENCE FIGÉE — copie de Simulateur.jsx au commit 5363149bb1541ea77bb4b960235be8154371f9bd
// (et des constantes de src/Invest/_shared.jsx au même commit).
// Recopiée textuellement avant l'extraction ; seuls les `useState(x)` des
// valeurs initiales sont devenus `x` (c'est la valeur que prend le champ à
// l'ouverture d'une simulation). NE PAS MODIFIER : c'est l'étalon.
// ═════════════════════════════════════════════════════════════════════════════
const REF = (() => {
  const GESTION_PRICES = {Studio:42,T1:45.6,T2:40.8,T3:44.4,T4:44.4,T5:46.8,T6:49.2,Commerce:60,"Sélectionner":0};
  const DEFAULT_LOTS = [
    {type:"T4",m2:134,loyer:900,niveau:"RDC",comment:""},
    {type:"Studio",m2:27,loyer:380,niveau:"R+1",comment:""},
    {type:"T2",m2:40,loyer:490,niveau:"R+1",comment:""},
    {type:"T2",m2:36,loyer:490,niveau:"R+2",comment:""},
  ];
  const BUDGET_SECTIONS = [
    {id:"elec",sec:"⚡ Électricité",items:[
      {id:"elec-studio",label:"Studio",base:"/ logement",autoFn:(l)=>l.filter(x=>x.type.startsWith("Studio")).length,price:7012.1},
      {id:"elec-t1",label:"T1",base:"/ logement",autoFn:(l)=>l.filter(x=>x.type==="T1").length,price:7012.1},
      {id:"elec-t2",label:"T2",base:"/ logement",autoFn:(l)=>l.filter(x=>x.type==="T2").length,price:9271.69},
      {id:"elec-t3",label:"T3",base:"/ logement",autoFn:(l)=>l.filter(x=>x.type==="T3").length,price:11968},
      {id:"elec-t4",label:"T4+",base:"/ logement",autoFn:(l)=>l.filter(x=>["T4","T5","T6"].includes(x.type)).length,price:13625.9},
    ]},
    {id:"plomb",sec:"🔧 Réseaux Plomberie",items:[
      {id:"plomb-cpt",label:"Compteur divisionnaire",base:"/ logement",autoFn:(l)=>l.filter(x=>x.type!=="Sélectionner").length,price:312.6},
      {id:"plomb-gen",label:"Réseau général",base:"/ logement",autoFn:(l)=>l.filter(x=>x.type!=="Sélectionner").length,price:2500},
      {id:"plomb-int",label:"Distribution interne",base:"/ logement",autoFn:(l)=>l.filter(x=>x.type!=="Sélectionner").length,price:1800},
    ]},
    {id:"sdb",sec:"🚿 Salle de Bain",items:[
      {id:"sdb-std",label:"Salle de bain complète",base:"/ unité",autoFn:(l)=>l.filter(x=>x.type!=="Sélectionner").length,price:5884.53},
      {id:"sdb-exist",label:"SDB — éléments conservés",base:"/ unité",autoFn:()=>0,price:3600},
    ]},
    {id:"cuis",sec:"🍳 Cuisine",items:[
      {id:"cuis-droite",label:"Cuisine droite",base:"/ unité",autoFn:(l)=>l.filter(x=>x.type!=="Sélectionner").length,price:2100},
    ]},
    {id:"clois",sec:"🧱 Cloisons",items:[
      {id:"clois-dist",label:"Distribution + isolation phonique",base:"m²",autoFn:()=>0,price:89},
      {id:"clois-dbl",label:"Doublage sans isolation",base:"m²",autoFn:()=>0,price:89},
      {id:"clois-dbli",label:"Doublage avec isolation",base:"m²",autoFn:()=>0,price:100},
    ]},
    {id:"sol",sec:"🏠 Revêtement de Sol",items:[
      {id:"sol-pq",label:"Parquet stratifié + plinthes",base:"m²",autoFn:(_,s)=>s,price:62},
    ]},
    {id:"peinture",sec:"🎨 Peinture",items:[
      {id:"peinture-neuf",label:"Peinture sur placo neuf",base:"m²",autoFn:(_,s)=>Math.round(s*2.5),price:20},
      {id:"peinture-anc",label:"Peinture sur ancien",base:"m²",autoFn:()=>0,price:30},
    ]},
    {id:"plafond",sec:"🏛️ Plafond",items:[
      {id:"plaf-ramp",label:"Faux plafond rampant",base:"m²",autoFn:(_,s)=>s,price:86},
    ]},
    {id:"menext",sec:"🪟 Menuiseries Extérieures",items:[
      {id:"men-fen",label:"Fenêtre double vitrage",base:"/ unité",autoFn:()=>0,price:1400},
      {id:"men-velux",label:"Vélux",base:"/ unité",autoFn:()=>0,price:700},
      {id:"men-baie",label:"Baie vitrée",base:"/ unité",autoFn:()=>0,price:3000},
      {id:"men-pext",label:"Porte extérieure",base:"/ unité",autoFn:(l)=>l.filter(x=>x.type!=="Sélectionner").length,price:1650},
    ]},
    {id:"menint",sec:"🚪 Menuiseries Intérieures",items:[
      {id:"meni-pal",label:"Porte palière 83",base:"/ unité",autoFn:(l)=>l.filter(x=>x.type!=="Sélectionner").length,price:950},
      {id:"meni-por83",label:"Porte intérieure 83",base:"/ unité",autoFn:(l)=>l.filter(x=>x.type!=="Sélectionner").length*3,price:310},
    ]},
    {id:"divers",sec:"🔩 Divers",items:[
      {id:"div-deb",label:"Démolition (à la journée)",base:"journée",autoFn:()=>1,price:300},
    ]},
  ];

  const pmt = (P,r,n) => { if(!P||!r||!n)return 0; const rm=r/100/12,nm=n*12; return rm?P*rm/(1-Math.pow(1+rm,-nm)):P/nm; };
  const actLots = (lots) => lots.filter(l=>l.type!=="Sélectionner");

  // État initial du budget
  const initBudgetState = (lots, surface) => {
    const qty={}, price={};
    BUDGET_SECTIONS.forEach(sec=>sec.items.forEach(item=>{
      qty[item.id]  = item.autoFn ? item.autoFn(lots, surface||0) : 0;
      price[item.id]= item.price;
    }));
    return { qty, price };
  };

  // Simulateur.jsx, bloc « Entrées » (valeurs à l'ouverture d'une simulation)
  function lire(projet) {
    const d0 = projet?.donnees?.inputs || {};
    const s0 = projet?.donnees?.selects || {};
    const prixAffiche = d0.prixAffiche||280000;
    const prixNegocie = d0.prixNegocie||250000;
    const tauxNotaire = d0.tauxNotaire||0.08;
    const fraisNotaireManuel = d0.fraisNotaireManuel ?? null;
    const surface = d0.surface||237;
    const budgetTravaux = d0.budgetTravaux||0;
    const honoraires = d0.honoraires||0;
    const enedis = d0.enedis||0;
    const taxeFonciere = d0.taxeFonciere||1000;
    const assurance = d0.assurance||600;
    const compta = d0.compta||800;
    const provisions = d0.provisions ?? 0;
    const apport1 = d0.apport1||20000;
    const apport2 = d0.apport2||20000;
    const taux1 = d0.taux1||4.32;
    const taux2 = d0.taux2||3.14;
    const duree1 = d0.duree1||20;
    const duree2 = d0.duree2||25;
    const coefEtat = d0.coefEtat||1.0;
    const imprevusPct = d0.imprevusPct||10;
    const gestionActive = s0.gestionActive||false;
    const modeDetention = s0.modeDetention||"IS";
    const tmi = parseFloat(s0.tmi)||0.30;
    const selectedScen = s0.selectedScenario||1;
    const lots = projet?.donnees?.lots || DEFAULT_LOTS.map(l=>({...l}));
    const budgetQty = (()=>{
      const b=initBudgetState(projet?.donnees?.lots||DEFAULT_LOTS, d0.surface||237);
      if(projet?.donnees?.budgetQty) Object.assign(b.qty, projet.donnees.budgetQty);
      return b.qty;
    })();
    const budgetPrice = (()=>{
      const b=initBudgetState(projet?.donnees?.lots||DEFAULT_LOTS, d0.surface||237);
      if(projet?.donnees?.budgetPrice) Object.assign(b.price, projet.donnees.budgetPrice);
      return b.price;
    })();
    const customDivers = projet?.donnees?.customDivers||[];
    return {prixAffiche,prixNegocie,tauxNotaire,fraisNotaireManuel,surface,budgetTravaux,honoraires,enedis,taxeFonciere,assurance,compta,provisions,apport1,apport2,taux1,taux2,duree1,duree2,coefEtat,imprevusPct,gestionActive,modeDetention,tmi,selectedScen,lots,budgetQty,budgetPrice,customDivers};
  }

  // Simulateur.jsx, « Calculs dérivés » → budget travaux
  function calc(e) {
    const {prixNegocie,tauxNotaire,fraisNotaireManuel,budgetTravaux,honoraires,enedis,taxeFonciere,assurance,compta,provisions,apport1,apport2,taux1,taux2,duree1,duree2,coefEtat,imprevusPct,gestionActive,modeDetention,tmi,selectedScen,lots,budgetQty,budgetPrice,customDivers} = e;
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
    const budgetTTC=budgetCoef*1.10;
    return {fn,prixAchat,coutTotal,aLots,totLoyer,totLoyerAn,totGestMois,totGestAn,totCharges,af1,af2,m1,m2,ann1,ann2,rb,rn,cfm1,cfm2,ct1,ct2,pe1,pe2,cfSel,peSel,res,ab,at,impotRapide,cfNetRapide,rIS,isT1,isT2,cfIS,rf,irImp,irPS,cfIR,rL,lImp,cfL,budgetSub,budgetImp,budgetCoef,budgetTTC};
  }

  return { lire, calc, GESTION_PRICES, DEFAULT_LOTS, BUDGET_SECTIONS, pmt, actLots, initBudgetState };
})();
// ═════════════════════════ fin de la référence figée ═════════════════════════

// ─── Correctif du 09/12/2026 : un 0 enregistré est conservé à l'ouverture ────
// La copie figée lit les champs avec `||` : un 0 saisi (comptabilité, taxe
// foncière, apport…) redevenait la valeur par défaut (800 €, 1 000 €, 20 000 €…)
// à chaque réouverture. Règle attendue désormais : valeur ABSENTE → valeur par
// défaut (inchangé), valeur 0 enregistrée → 0. L'étalon reste la copie figée ;
// seuls les champs enregistrés à 0 sont remis à 0 (et le budget travaux
// recalculé avec une surface de 0 quand c'est elle qui vaut 0).
const CHAMPS_ZERO_CONSERVE = ["prixAffiche", "prixNegocie", "tauxNotaire", "surface", "budgetTravaux", "honoraires", "enedis",
  "taxeFonciere", "assurance", "compta", "apport1", "apport2", "taux1", "taux2", "duree1", "duree2", "coefEtat", "imprevusPct"];
function lireAttendue(donnees) {
  const r = REF.lire({ donnees });
  const d0 = donnees?.inputs || {};
  for (const k of CHAMPS_ZERO_CONSERVE) if (d0[k] === 0) r[k] = 0;
  const tmi = parseFloat(donnees?.selects?.tmi);
  if (tmi === 0) r.tmi = 0;
  if (d0.surface === 0) {
    const b = REF.initBudgetState(donnees?.lots || REF.DEFAULT_LOTS, 0);
    r.budgetQty = Object.assign(b.qty, donnees?.budgetQty || {});
    r.budgetPrice = Object.assign(b.price, donnees?.budgetPrice || {});
  }
  return r;
}
const referenceSimulation = (donnees) => REF.calc(lireAttendue(donnees));

// Égalité stricte de chaque sortie (Object.is : 0 et -0 distincts, NaN = NaN).
function ecartsSorties(avant, apres) {
  const cles = new Set([...Object.keys(avant), ...Object.keys(apres)]);
  const ecarts = [];
  for (const k of cles) {
    if (!(k in avant) || !(k in apres)) { ecarts.push(`${k} : présent d'un seul côté`); continue; }
    const a = avant[k], b = apres[k];
    if (typeof a === "object" && a !== null) {
      try { assert.deepStrictEqual(b, a); } catch { ecarts.push(`${k} : contenu différent`); }
    } else if (!Object.is(a, b)) {
      ecarts.push(`${k} : ${a} → ${b}`);
    }
  }
  return ecarts;
}

const argExport = (() => {
  const i = process.argv.indexOf("--export");
  if (i >= 0) return process.argv[i + 1] || "";
  const eq = process.argv.find((a) => a.startsWith("--export="));
  return eq ? eq.slice("--export=".length) : null;
})();

if (argExport !== null) modeExport(argExport);
else modeFixtures();

// ═════════════════════════════════════════════════════════════════════════════
// MODE 1 — cas fictifs (données fictives, générées pour le test)
// ═════════════════════════════════════════════════════════════════════════════
function modeFixtures() {
  let controles = 0;
  const ok = (msg) => { controles++; console.log(`  ✓ ${msg}`); };

  // 1. Constantes déplacées : identiques à la copie figée.
  assert.deepStrictEqual(moteur.GESTION_PRICES, REF.GESTION_PRICES);
  assert.deepStrictEqual(moteur.DEFAULT_LOTS, REF.DEFAULT_LOTS);
  assert.equal(moteur.BUDGET_SECTIONS.length, REF.BUDGET_SECTIONS.length);
  moteur.BUDGET_SECTIONS.forEach((sec, i) => {
    const r = REF.BUDGET_SECTIONS[i];
    assert.equal(sec.id, r.id); assert.equal(sec.sec, r.sec);
    assert.equal(sec.items.length, r.items.length);
    sec.items.forEach((it, j) => {
      const ri = r.items[j];
      for (const k of ["id", "label", "base", "price"]) assert.equal(it[k], ri[k], `${it.id}.${k}`);
      assert.equal(String(it.autoFn).replace(/\s+/g, " "), String(ri.autoFn).replace(/\s+/g, " "), `${it.id}.autoFn`);
    });
  });
  const texte = (f) => String(f).replace(/\s+/g, " ");
  assert.equal(texte(moteur.pmt), texte(REF.pmt));
  assert.equal(texte(moteur.actLots), texte(REF.actLots));
  assert.equal(texte(moteur.initBudgetState), texte(REF.initBudgetState));
  ok("constantes du Simulateur (gestion, lots par défaut, budget travaux, mensualité) identiques à la copie figée");

  // 2. Cas fictifs.
  const cas = [...casLimites(), ...casGeneres(40)];
  let comparaisons = 0;
  for (const { nom, donnees } of cas) {
    // a) Ouverture d'une simulation enregistrée : calculerSimulation(donnees).
    const ecartsLecture = ecartsSorties(lireAttendue(donnees), moteur.lireEntreesSimulation(donnees));
    assert.deepEqual(ecartsLecture, [], `[${nom}] lecture des données : ${ecartsLecture.join(" ; ")}`);
    const ecarts = ecartsSorties(referenceSimulation(donnees), moteur.calculerSimulation(donnees));
    assert.deepEqual(ecarts, [], `[${nom}] calculerSimulation : ${ecarts.join(" ; ")}`);
    comparaisons++;

    // b) Calcul « à l'écran » : valeurs saisies telles quelles, sans valeur
    //    par défaut (c'est ce que fait le Simulateur à chaque frappe). On part
    //    des données lues, puis on remet à zéro certains champs comme après
    //    « Réinitialiser » — les zéros ne sont alors pas remplacés.
    const entrees = { ...lireAttendue(donnees), ...(donnees?.__ecran || {}) };
    const ecartsEcran = ecartsSorties(REF.calc(entrees), moteur.calculerEntrees(entrees));
    assert.deepEqual(ecartsEcran, [], `[${nom}] calculerEntrees : ${ecartsEcran.join(" ; ")}`);
    comparaisons++;
  }
  // Le cas qui a provoqué le correctif : comptabilité saisie à 0.
  assert.equal(moteur.lireEntreesSimulation({ inputs: { compta: 0 } }).compta, 0, "comptabilité 0 enregistrée → doit rester 0 (revenait à 800 €)");
  assert.equal(moteur.lireEntreesSimulation({ inputs: {} }).compta, 800, "comptabilité absente → valeur par défaut 800 €");
  assert.equal(moteur.lireEntreesSimulation({ inputs: { taxeFonciere: 0, assurance: 0, apport1: 0, taux1: 0 } }).taux1, 0);
  assert.equal(moteur.lireEntreesSimulation({ selects: { tmi: "0" } }).tmi, 0, "TMI 0 % conservée");
  ok("un 0 enregistré reste 0 à la réouverture (comptabilité, charges, apport, taux, TMI) ; une valeur absente prend la valeur par défaut");

  ok(`${cas.length} cas fictifs × 2 (ouverture d'une simulation enregistrée, calcul à l'écran) = ${comparaisons} comparaisons, toutes les sorties strictement égales`);

  // 3. Le Simulateur est bien branché sur le moteur, sans calcul parallèle.
  const simu = readFileSync(join(racine, "src/Invest/Simulateur.jsx"), "utf8");
  assert.match(simu, /import \{ calculerEntrees, lireEntreesSimulation \} from "\.\/calcul\/calculOperation";/);
  // Ouverture d'une simulation : une seule lecture, celle du moteur (plus de `d0.x||défaut` dans l'écran).
  assert.match(simu, /useState\(\(\) => lireEntreesSimulation\(projet\?\.donnees\)\)/, "le Simulateur doit lire la simulation avec lireEntreesSimulation");
  assert.ok(!/\bd0\.\w+\s*\|\|/.test(simu), "lecture `d0.x || défaut` encore présente dans Simulateur.jsx : un 0 saisi serait remplacé");
  for (const ancien of ["pmt(af1,taux1,duree1)", "const fn          =", "budgetTTC=budgetCoef*1.10", "impotRapide=Math.max"]) {
    assert.ok(!simu.includes(ancien), `ancien calcul encore présent dans Simulateur.jsx : ${ancien}`);
  }
  const bloc = simu.match(/const \{([^}]*)\} = calculerEntrees\(\{([^}]*)\}\);/);
  assert.ok(bloc, "appel de calculerEntrees introuvable dans Simulateur.jsx");
  const noms = (s) => s.split(",").map((x) => x.trim()).filter(Boolean).sort();
  const sorties = Object.keys(moteur.calculerSimulation({})).sort();
  assert.deepEqual(noms(bloc[1]), sorties, "le Simulateur reprend toutes les sorties du moteur, sous les mêmes noms");
  assert.deepEqual(noms(bloc[2]), Object.keys(REF.lire({})).filter((k) => !["prixAffiche", "surface"].includes(k)).sort(),
    "le Simulateur transmet au moteur toutes les valeurs saisies utiles au calcul");
  ok("Simulateur.jsx appelle le moteur et ne contient plus l'ancien calcul");

  // 4. _shared.jsx réexporte les constantes déplacées (les autres écrans n'y voient rien).
  const shared = readFileSync(join(racine, "src/Invest/_shared.jsx"), "utf8");
  assert.match(shared, /import \{ GESTION_PRICES, DEFAULT_LOTS, BUDGET_SECTIONS, pmt, actLots, initBudgetState \} from "\.\/calcul\/calculOperation";/);
  for (const nom of ["GESTION_PRICES", "DEFAULT_LOTS", "BUDGET_SECTIONS", "pmt", "actLots", "initBudgetState"]) {
    assert.ok(!new RegExp(`^const ${nom}\\b`, "m").test(shared), `${nom} encore déclaré dans _shared.jsx`);
    assert.match(shared, new RegExp(`^  ${nom},$`, "m"), `${nom} n'est plus réexporté par _shared.jsx`);
  }
  ok("_shared.jsx réimporte et réexporte les constantes déplacées");

  // 5. Modules purs : ni base, ni horloge, ni effet de bord ; façade .js.
  for (const f of ["calculOperation.mjs", "constantesSimulation.mjs"]) {
    const src = readFileSync(join(racine, "src/Invest/calcul", f), "utf8");
    const code = src.replace(/^\s*\/\/.*$/gm, "");
    for (const interdit of [/supabase/i, /\bnew Date\b|Date\.now/, /Math\.random/, /localStorage|window\.|document\./, /\bfetch\(/, /console\./]) {
      assert.ok(!interdit.test(code), `${f} : ${interdit} interdit dans un module pur`);
    }
  }
  assert.equal(readFileSync(join(racine, "src/Invest/calcul/calculOperation.js"), "utf8").trim(), 'export * from "./calculOperation.mjs";');
  ok("modules purs (aucun accès base, horloge ni effet de bord) et façade calculOperation.js");

  console.log(`\n✓ ${controles} contrôles verts — ${cas.length} cas fictifs (données fictives, générées pour le test), ${comparaisons} comparaisons, 0 écart.`);
}

// Générateur pseudo-aléatoire déterministe (mêmes cas à chaque exécution).
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function casGeneres(n) {
  const r = mulberry32(20261130);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const entier = (a, b, pas = 1) => Math.round((a + r() * (b - a)) / pas) * pas;
  const parfois = (p, v) => (r() < p ? v : undefined);
  const TYPES = ["Sélectionner", "Studio", "T1", "T2", "T3", "T4", "T5", "T6", "Commerce"];
  const ids = REF.BUDGET_SECTIONS.flatMap((s) => s.items.map((i) => i.id));
  const out = [];
  for (let k = 0; k < n; k++) {
    const nbLots = entier(0, 8);
    const lots = Array.from({ length: nbLots }, () => ({
      type: pick(TYPES), m2: entier(12, 140), loyer: entier(0, 1300, 5),
      niveau: pick(["RDC", "R+1", "R+2", "Autre"]), comment: "",
    }));
    const inputs = {
      prixAffiche: entier(60000, 950000, 1000),
      prixNegocie: parfois(0.9, entier(50000, 900000, 500)),
      tauxNotaire: pick([0.08, 0.075, 0.03, 0.025, undefined]),
      fraisNotaireManuel: pick([null, null, null, undefined, entier(2000, 70000, 10), 0]),
      surface: parfois(0.85, entier(20, 600)),
      budgetTravaux: pick([0, entier(5000, 400000, 100), entier(1000, 90000, 1) + 0.5]),
      honoraires: pick([0, undefined, entier(3000, 30000, 100)]),
      enedis: pick([0, undefined, entier(500, 12000, 50)]),
      taxeFonciere: parfois(0.8, entier(0, 6000, 10)),
      assurance: parfois(0.8, entier(0, 2500, 10)),
      compta: parfois(0.8, entier(0, 2000, 10)),
      provisions: parfois(0.7, entier(0, 3000, 10)),
      apport1: parfois(0.85, entier(0, 150000, 500)),
      apport2: parfois(0.85, entier(0, 150000, 500)),
      taux1: pick([0, 3.1, 3.85, 4.2, 4.32, 5.05, undefined]),
      taux2: pick([0, 2.9, 3.14, 3.7, 4.6, undefined]),
      duree1: pick([0, 10, 15, 20, 25, undefined]),
      duree2: pick([0, 15, 20, 25, 30, undefined]),
      coefEtat: pick([0.8, 1, 1.15, 1.3, 1.5, undefined]),
      imprevusPct: pick([0, 5, 10, 15, 20, undefined]),
    };
    const selects = {
      gestionActive: pick([true, false, undefined]),
      modeDetention: pick(["IS", "IR", "LMNP", undefined]),
      tmi: pick(["0", "0.11", "0.30", "0.41", "0.45", undefined]),
      selectedScenario: pick([1, 2, undefined]),
    };
    const donnees = { version: 4, projectName: `Cas généré ${k + 1}`, inputs, selects, lots };
    if (r() < 0.6) {
      donnees.budgetQty = Object.fromEntries(ids.filter(() => r() < 0.4).map((id) => [id, entier(0, 40)]));
    }
    if (r() < 0.4) {
      donnees.budgetPrice = Object.fromEntries(ids.filter(() => r() < 0.3).map((id) => [id, entier(50, 15000, 0.01)]));
    }
    if (r() < 0.4) {
      donnees.customDivers = Array.from({ length: entier(1, 3) }, (_, i) => ({ label: `Divers ${i}`, qty: pick([0, 1, 2, 3.5, undefined]), price: pick([0, 150, 1200.4, undefined]) }));
    }
    // Écran : champs remis à zéro (zéros conservés, pas de valeur par défaut).
    if (r() < 0.5) {
      const champs = ["prixNegocie", "taxeFonciere", "assurance", "compta", "apport1", "apport2", "taux1", "taux2", "duree1", "duree2", "coefEtat", "imprevusPct"];
      donnees.__ecran = Object.fromEntries(champs.filter(() => r() < 0.35).map((c) => [c, 0]));
    }
    out.push({ nom: `généré ${k + 1}`, donnees });
  }
  return out;
}

function casLimites() {
  const L = (type, loyer, m2 = 30) => ({ type, m2, loyer, niveau: "RDC", comment: "" });
  const base = (inputs = {}, selects = {}, extra = {}) => ({ version: 4, inputs, selects, lots: [L("T2", 500), L("T3", 700)], ...extra });
  const zeros = { prixNegocie: 0, budgetTravaux: 0, honoraires: 0, enedis: 0, taxeFonciere: 0, assurance: 0, compta: 0, provisions: 0, apport1: 0, apport2: 0, taux1: 0, taux2: 0, duree1: 0, duree2: 0, coefEtat: 1, imprevusPct: 10, fraisNotaireManuel: null };
  return [
    { nom: "données absentes", donnees: undefined },
    { nom: "données vides", donnees: {} },
    { nom: "lots vides", donnees: base({}, {}, { lots: [] }) },
    { nom: "lots non renseignés (« Sélectionner »)", donnees: base({}, {}, { lots: [L("Sélectionner", 0), L("Sélectionner", 400)] }) },
    { nom: "prix 0 (remplacé à l'ouverture, conservé à l'écran)", donnees: { ...base({ prixNegocie: 0, prixAffiche: 0 }), __ecran: { prixNegocie: 0 } } },
    { nom: "tout à zéro à l'écran (après Réinitialiser)", donnees: { ...base({}, {}, { lots: [L("Sélectionner", 0)] }), __ecran: zeros } },
    { nom: "comptabilité 0 enregistrée (reste 0 à l'ouverture)", donnees: base({ prixNegocie: 200000, compta: 0 }) },
    { nom: "charges, apport, surface et TMI à 0 enregistrés", donnees: base({ prixNegocie: 150000, taxeFonciere: 0, assurance: 0, compta: 0, apport1: 0, apport2: 0, surface: 0 }, { tmi: "0" }) },
    { nom: "frais de notaire manuels", donnees: base({ prixNegocie: 200000, fraisNotaireManuel: 15400 }) },
    { nom: "frais de notaire manuels à 0", donnees: base({ prixNegocie: 200000, fraisNotaireManuel: 0 }) },
    { nom: "taux de notaire 3 % (neuf)", donnees: base({ prixNegocie: 180000, tauxNotaire: 0.03 }) },
    { nom: "taux d'emprunt 0", donnees: { ...base({ taux1: 0, taux2: 0 }), __ecran: { taux1: 0, taux2: 0 } } },
    { nom: "durée d'emprunt 0", donnees: { ...base({ duree1: 0, duree2: 0 }), __ecran: { duree1: 0, duree2: 0 } } },
    { nom: "apport supérieur au coût total", donnees: base({ prixNegocie: 50000, apport1: 120000, apport2: 90000 }) },
    { nom: "IS, bénéfice au-delà de 42 500 €", donnees: base({ prixNegocie: 400000, apport1: 400000, taux1: 4 }, { modeDetention: "IS" }, { lots: Array.from({ length: 12 }, () => L("T3", 1100)) }) },
    { nom: "IS, résultat négatif", donnees: base({ prixNegocie: 600000 }, { modeDetention: "IS" }) },
    { nom: "IR, TMI 45 %", donnees: base({ prixNegocie: 150000 }, { modeDetention: "IR", tmi: "0.45" }) },
    { nom: "IR, TMI 0 (remplacée par 30 % à l'ouverture)", donnees: { ...base({ prixNegocie: 150000 }, { modeDetention: "IR", tmi: "0" }), __ecran: { tmi: 0 } } },
    { nom: "LMNP, TMI 11 %", donnees: base({ prixNegocie: 150000, budgetTravaux: 60000 }, { modeDetention: "LMNP", tmi: "0.11" }) },
    { nom: "mode de détention inconnu", donnees: base({}, { modeDetention: "SCI" }) },
    { nom: "gestion active, tous types de lots", donnees: base({}, { gestionActive: true }, { lots: ["Studio", "T1", "T2", "T3", "T4", "T5", "T6", "Commerce", "Duplex", "Sélectionner"].map((t) => L(t, 450)) }) },
    { nom: "gestion inactive, mêmes lots", donnees: base({}, { gestionActive: false }, { lots: ["Studio", "T1", "T2", "T3", "T4", "T5", "T6", "Commerce"].map((t) => L(t, 450)) }) },
    { nom: "scénario 2 sélectionné", donnees: base({ apport2: 50000, taux2: 3.5, duree2: 25 }, { selectedScenario: 2 }) },
    { nom: "scénario « 2 » en texte", donnees: base({}, { selectedScenario: "2" }) },
    { nom: "imprévus 0 % (remplacé à l'ouverture)", donnees: { ...base({ imprevusPct: 0 }), __ecran: { imprevusPct: 0 } } },
    { nom: "imprévus 25 %, coefficient d'état 1,4", donnees: base({ imprevusPct: 25, coefEtat: 1.4 }) },
    { nom: "budget détaillé complet + divers", donnees: base({ surface: 312 }, {}, {
      budgetQty: { "elec-t2": 3, "clois-dist": 120.5, "sol-pq": 300, "men-fen": 14, "div-deb": 4 },
      budgetPrice: { "elec-t2": 9800, "sol-pq": 58.9 },
      customDivers: [{ label: "Ravalement", qty: 1, price: 18500 }, { label: "Sans quantité", price: 900 }, { label: "Vide" }],
    }) },
    { nom: "surface absente (237 par défaut pour le budget)", donnees: base({}, {}, { lots: [L("Studio", 400), L("T4", 950)] }) },
    { nom: "loyer manquant sur un lot", donnees: base({}, {}, { lots: [{ type: "T2", m2: 40, niveau: "RDC" }, L("T3", 700)] }) },
    { nom: "valeurs enregistrées en texte", donnees: base({ prixNegocie: "210000", budgetTravaux: "35000", taxeFonciere: "1200", taux1: "3.9", duree1: "20" }, { tmi: "0.41" }) },
    { nom: "coût total nul à l'écran", donnees: { ...base({}, {}, { lots: [L("T2", 500)] }), __ecran: { ...zeros, coefEtat: 1 } } },
    { nom: "provisions absentes vs nulles", donnees: base({ provisions: null }) },
  ];
}

// ═════════════════════════════════════════════════════════════════════════════
// MODE 2 — export réel des simulations des biens (fourni par Matthieu)
// ═════════════════════════════════════════════════════════════════════════════
function modeExport(chemin) {
  if (!chemin) { console.error("Indiquer le fichier : --export <fichier.json>"); process.exit(2); }
  let biens;
  try { biens = JSON.parse(readFileSync(chemin, "utf8")); }
  catch (e) { console.error(`Lecture impossible de ${chemin} : ${e.message}`); process.exit(2); }
  if (!Array.isArray(biens)) { console.error("L'export doit être un tableau de biens."); process.exit(2); }

  const donneesDe = (s) => (s && typeof s === "object" && s.donnees && typeof s.donnees === "object") ? s.donnees : s;
  const eur = (v) => (typeof v === "number" && Number.isFinite(v)) ? v.toFixed(2) + " €" : String(v);
  const pct = (v) => (typeof v === "number" && Number.isFinite(v)) ? (v * 100).toFixed(2) + " %" : String(v);
  const diff = (a, b) => (Object.is(a, b) ? 0 : (typeof a === "number" && typeof b === "number" ? b - a : NaN));

  const lignes = [];
  let enEcart = 0, nbSim = 0, ecartMax = 0;
  for (const bien of biens) {
    const sims = [];
    for (const s of (Array.isArray(bien.simulateurs) ? bien.simulateurs : [])) {
      sims.push({ libelle: s?.nom || s?.id || "(sans nom)", donnees: donneesDe(s) });
    }
    if (bien.simulateur_actif) sims.push({ libelle: "simulation active", donnees: donneesDe(bien.simulateur_actif), active: true });
    if (!sims.length) { lignes.push([bien.reference || bien.id, "(aucune simulation)", "", "", "", "", "", "", "", "", "", ""]); continue; }

    for (const s of sims) {
      nbSim++;
      const avant = referenceSimulation(s.donnees);
      const apres = moteur.calculerSimulation(s.donnees);
      const ecarts = ecartsSorties(avant, apres);
      if (ecarts.length) enEcart++;
      const e = [diff(avant.coutTotal, apres.coutTotal), diff(avant.rb, apres.rb), diff(avant.rn, apres.rn), diff(avant.cfm1, apres.cfm1), diff(avant.cfm2, apres.cfm2)];
      for (const x of e) if (Number.isFinite(x)) ecartMax = Math.max(ecartMax, Math.abs(x));
      lignes.push([
        bien.reference || bien.id, s.libelle,
        `${eur(avant.coutTotal)} → ${eur(apres.coutTotal)}`, eur(e[0]),
        `${pct(avant.rb)} → ${pct(apres.rb)}`, `${pct(avant.rn)} → ${pct(apres.rn)}`, pct(Math.max(Math.abs(e[1]), Math.abs(e[2]))),
        `${eur(avant.cfm1)} → ${eur(apres.cfm1)}`, eur(e[3]),
        `${eur(avant.cfm2)} → ${eur(apres.cfm2)}`, eur(e[4]),
        ecarts.length ? `ÉCART (${ecarts.join(" ; ")})` : "identique (toutes sorties)",
      ]);
    }
  }

  const entete = ["Bien", "Simulation", "Coût total avant → après", "Écart", "Rdt brut avant → après", "Rdt net avant → après", "Écart rdt", "Cash-flow S1 /mois avant → après", "Écart", "Cash-flow S2 /mois avant → après", "Écart", "Toutes les sorties"];
  console.log(`Export : ${chemin} — ${biens.length} bien(s), ${nbSim} simulation(s).`);
  console.log("« Avant » = ancien calcul du Simulateur (copie figée) ; « après » = calculOperation.mjs. Mêmes données d'entrée.\n");
  console.log("| " + entete.join(" | ") + " |");
  console.log("|" + entete.map(() => "---").join("|") + "|");
  for (const l of lignes) console.log("| " + l.join(" | ") + " |");

  // Pour information (non bloquant) : valeurs enregistrées sur la fiche du bien
  // comparées à l'ancien calcul du Simulateur sur la simulation active. Elles
  // datent du dernier enregistrement du Simulateur et peuvent avoir été
  // réécrites depuis par la fiche bien (coût total, voir tâche 4) : un écart
  // ici n'est PAS un écart du moteur.
  console.log("\nPour information (non bloquant) — chiffres enregistrés sur le bien / ancien calcul du Simulateur (simulation active) :");
  console.log("| Bien | cout_total enregistré | Simulateur | rendement_brut enregistré | Simulateur | cashflow_estime enregistré | Simulateur | Diffère ? |");
  console.log("|---|---|---|---|---|---|---|---|");
  let differentsBase = 0;
  for (const bien of biens) {
    if (!bien.simulateur_actif) continue;
    const r = referenceSimulation(donneesDe(bien.simulateur_actif));
    const rbPct = r.rb > 0 ? r.rb * 100 : 0;
    const proche = (enr, calc) => enr !== null && enr !== undefined && Math.abs(Number(enr) - calc) < 0.005;
    const ecartsBase = [
      !proche(bien.cout_total, r.coutTotal) && "coût total",
      !proche(bien.rendement_brut, rbPct) && "rendement brut",
      !proche(bien.cashflow_estime, r.cfSel) && "cash-flow",
    ].filter(Boolean);
    if (ecartsBase.length) differentsBase++;
    console.log(`| ${bien.reference || bien.id} | ${bien.cout_total ?? "—"} | ${r.coutTotal.toFixed(2)} | ${bien.rendement_brut ?? "—"} | ${rbPct.toFixed(2)} | ${bien.cashflow_estime ?? "—"} | ${Number(r.cfSel).toFixed(2)} | ${ecartsBase.length ? "oui : " + ecartsBase.join(", ") : "non"} |`);
  }
  console.log(`\n${differentsBase} bien(s) dont les chiffres enregistrés diffèrent du Simulateur (information, non bloquant).`);
  console.log(`Écart maximal ancien calcul / moteur sur les chiffres affichés : ${ecartMax}.`);

  if (enEcart) {
    console.error(`\n✗ ${enEcart} simulation(s) sur ${nbSim} avec un écart entre l'ancien calcul et le moteur.`);
    process.exit(1);
  }
  console.log(`\n✓ ${nbSim} simulation(s) sur ${biens.length} bien(s) : 0 € d'écart, toutes les sorties identiques.`);
}
