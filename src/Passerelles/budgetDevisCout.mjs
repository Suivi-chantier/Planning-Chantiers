// ─────────────────────────────────────────────────────────────────────────────
// budgetDevisCout — « Budget Invest, devis et coût réel » (projet Passerelles
// Invest ↔ Rénovation, lot 4 : docs/project/PASSERELLES-INVEST-RENOVATION-COMPTE-RENDU.md).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : budgetDevisCout.js.
//
// AUCUN CALCUL FINANCIER NOUVEAU. Chaque chiffre vient d'une fonction existante :
//   - budget Invest transmis : operations.invest_budget_transmis (figé au lot 2,
//     Q2), en TTC (champ « Budget travaux TTC » du Simulateur / de la visite) ;
//     « HT estimé » = TTC ÷ COEF_TVA_TRAVAUX, le coefficient du Simulateur
//     (calcul/calculOperation.mjs), décision de François du 10/12/2026 ;
//   - devis signés : total « devis signés » du lot 3 (assemblerTravaux →
//     agregerFacturationOperation), avec le nombre de logements non signés (Q8) ;
//   - coût réel : agregerOperation (operationExportModele.mjs) sur la finance
//     par logement de la page Opérations (financeOperations.mjs →
//     computeChantierFinance), puis moReel + mat + fg : EXACTEMENT l'expression
//     du « coût total » de la page Opération (PageOperations.jsx). Seul ce
//     total sort d'ici : jamais la main-d'œuvre, les matériaux, les frais
//     généraux séparés, ni une marge (Q5) ;
//   - « tous les chantiers terminés » : etatTravaux du lot 3 (règle du statut
//     « Terminée » de la page Opérations) ;
//   - devis de l'opération (chiffrage) : total vente HT du chiffrage ouvert
//     (totauxDevis) + vendu HT des AUTRES chantiers (champ `vendu` de
//     agregerOperation, le « Vendu HT » de la page Opération).
// Les écarts (orange, %) se calculent en HT : budget HT estimé face au devis
// HT / au coût réel HT. Budget absent : « budget non renseigné », pas d'écart.
// ─────────────────────────────────────────────────────────────────────────────
import { COEF_TVA_TRAVAUX } from "../Invest/calcul/calculOperation.mjs";
import { agregerOperation } from "../Renovation/operationExportModele.mjs";
import { etatTravaux } from "../Invest/travauxRenovation.mjs";
import { estChantierArchive, estChantierTermine } from "../Renovation/chantierActif.mjs";

const arr = (v) => (Array.isArray(v) ? v : []);
const nombre = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const eurDefaut = (n) => `${Math.round(parseFloat(n) || 0).toLocaleString("fr-FR")} €`;

/** Taux de TVA affiché, tiré du coefficient du Simulateur (1,10 → 10). */
export const TVA_SIMULATEUR_PCT = Math.round((COEF_TVA_TRAVAUX - 1) * 1000) / 10;

export const LIBELLES_LOT4 = Object.freeze({
  budget: "Budget Invest transmis",
  devisSignes: "Devis signés",
  coutReel: "Coût réel",
  ecart: "Écart",
  budgetAbsent: "budget non renseigné",
  attenteFin: "disponible à la fin des travaux",
  mentionHT: `HT estimé, TVA ${String(TVA_SIMULATEUR_PCT).replace(".", ",")} % du Simulateur`,
  budgetExplication: "Budget travaux du bien au moment de la transmission (figé), saisi en TTC dans le Simulateur ou la visite.",
  devisExplication: "Total des devis signés de l'opération (étape « Devis signé » validée), en HT : le même total que la carte « Travaux Profero Rénovation ».",
  coutExplication: "Coût total réel de l'opération, en HT : le même chiffre que la page Opération de la Rénovation, calculé une fois tous les chantiers terminés.",
});

/** % d'écart affiché (« +12,3 % »). */
export const texteEcart = (pct) => (pct == null ? "" : `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`);

// ─── Budget Invest : TTC et HT estimé ───────────────────────────────────────
/**
 * @param {number|string|null} ttc  budget TTC (invest_budget_transmis)
 * → { renseigne, ttc, ht, texteTTC, texteHT, mention, texte }
 */
export function budgetInvestHTTTC(ttc, eur = eurDefaut) {
  const t = nombre(ttc);
  if (t == null) return { renseigne: false, ttc: null, ht: null, texteTTC: LIBELLES_LOT4.budgetAbsent, texteHT: "", mention: "", texte: LIBELLES_LOT4.budgetAbsent };
  const ht = t / COEF_TVA_TRAVAUX;
  return {
    renseigne: true, ttc: t, ht,
    texteTTC: `${eur(t)} TTC`, texteHT: `${eur(ht)} HT estimé`, mention: LIBELLES_LOT4.mentionHT,
    texte: `${eur(t)} TTC (${eur(ht)} HT estimé)`,
  };
}

/**
 * Écart d'un montant HT face au budget HT estimé. null = non calculable
 * (budget absent ou nul, montant absent) : on n'affiche alors aucun écart.
 * → null | { pct, depasse, texte }
 */
export function ecartAuBudget(budgetHT, montantHT) {
  const b = nombre(budgetHT); const m = nombre(montantHT);
  if (b == null || b <= 0 || m == null) return null;
  const pct = ((m - b) / b) * 100;
  return { pct, depasse: m > b, texte: texteEcart(pct) };
}

// ─── Coût réel de l'opération ───────────────────────────────────────────────
/** Tous les chantiers non archivés sont-ils terminés (au moins un, perdus exclus) ? Règle du lot 3. */
export const tousTermines = (chantiers = []) => etatTravaux({ chantiers: arr(chantiers) }).termines;

/**
 * Coût réel TOTAL d'une opération.
 * @param {object} p
 * @param {object[]} p.chantiers      chantiers de l'opération
 * @param {object|null} p.finParChantier  { chantierId: { finance } } (forme de la
 *        page Opérations) ; null = lecture en cours
 * @param {string|null} p.erreur      lecture échouée
 * → { disponible, montant|null, texte, detail }
 *   montant = agg.moReel + agg.mat + agg.fg (page Opération), JAMAIS décomposé.
 */
export function coutReelOperation({ chantiers = [], finParChantier = null, erreur = null, eur = eurDefaut } = {}) {
  const liste = arr(chantiers);
  if (!tousTermines(liste)) return { disponible: false, montant: null, texte: LIBELLES_LOT4.attenteFin, detail: "tous les chantiers de l'opération ne sont pas terminés" };
  if (erreur) return { disponible: false, montant: null, texte: `coût réel illisible : ${erreur}`, detail: "" };
  if (finParChantier == null) return { disponible: false, montant: null, texte: "…", detail: "" };
  const agg = agregerOperation(liste, finParChantier, []);
  if (agg.nbAvecPhasage === 0) return { disponible: false, montant: null, texte: "non calculable", detail: "aucun logement chiffré (phasage) dans cette opération" };
  const montant = agg.moReel + agg.mat + agg.fg;
  const termines = liste.filter((c) => c && !estChantierArchive(c) && estChantierTermine(c));
  const sansPhasage = termines.filter((c) => !finParChantier[c.id]).map((c) => c.nom || c.id);
  return {
    disponible: true, montant, texte: `${eur(montant)} HT`,
    detail: sansPhasage.length ? `${sansPhasage.length} logement${sansPhasage.length > 1 ? "s" : ""} sans phasage chiffré, non compté${sansPhasage.length > 1 ? "s" : ""} : ${sansPhasage.join(", ")}` : "",
  };
}

// ─── Tableau à trois colonnes (fiche du bien, fiche Opération, Finance Invest) ─
/**
 * @param {object} p
 * @param {number|null} p.budgetTransmis   operations.invest_budget_transmis (TTC)
 * @param {object|null} p.totaux           vue.totaux du lot 3 (assemblerTravaux) ; null = en lecture
 * @param {object} p.cout                  sortie de coutReelOperation
 * → { budget, devis: { montant, texte, detail }, cout, ecartDevis, ecartCout }
 */
export function tableauBudgetDevisCout({ budgetTransmis = null, totaux = null, cout = null, eur = eurDefaut } = {}) {
  const budget = budgetInvestHTTTC(budgetTransmis, eur);
  let devis;
  if (!totaux || !totaux.pret) devis = { montant: null, texte: "…", detail: "" };
  else devis = { montant: nombre(totaux.devis?.montant), texte: totaux.devis?.montant == null ? totaux.devis?.texte || "—" : `${totaux.devis.texte} HT`, detail: totaux.devis?.detail || "" };
  const c = cout || { disponible: false, montant: null, texte: "…", detail: "" };
  return {
    budget,
    devis,
    cout: c,
    ecartDevis: budget.renseigne ? ecartAuBudget(budget.ht, devis.montant) : null,
    ecartCout: budget.renseigne && c.disponible ? ecartAuBudget(budget.ht, c.montant) : null,
  };
}

// ─── Encart au chiffrage ────────────────────────────────────────────────────
/**
 * « Budget Invest de l'opération : X — devis de l'opération : Y ».
 * @param {object} p
 * @param {number|null} p.budgetTransmis  TTC
 * @param {number} p.venteHTChiffrage     totauxDevis(...).venteHT du chiffrage ouvert
 * @param {object[]} p.autresChantiers    chantiers de l'opération SAUF celui du chiffrage
 * @param {object|null} p.finAutres       { chantierId: { finance } } de ces chantiers ; null = lecture en cours
 * @param {string|null} p.erreur
 * → { budget, devis: { montant|null, texte, detail }, orange, ecart }
 */
export function encartBudgetChiffrage({ budgetTransmis = null, venteHTChiffrage = 0, autresChantiers = [], finAutres = null, erreur = null, eur = eurDefaut } = {}) {
  const budget = budgetInvestHTTTC(budgetTransmis, eur);
  const autres = arr(autresChantiers);
  const vente = nombre(venteHTChiffrage) ?? 0;
  let devis;
  if (autres.length && erreur) devis = { montant: null, texte: `devis des autres chantiers illisibles : ${erreur}`, detail: "" };
  else if (autres.length && finAutres == null) devis = { montant: null, texte: "…", detail: "" };
  else {
    const agg = agregerOperation(autres, finAutres || {}, []);
    const nonComptes = autres.filter((c) => !(finAutres || {})[c.id]).map((c) => c.nom || c.id);
    const montant = vente + agg.vendu;
    devis = {
      montant, texte: `${eur(montant)} HT`,
      detail: [
        `ce chiffrage : ${eur(vente)} HT`,
        autres.length ? `${agg.nbAvecPhasage} autre${agg.nbAvecPhasage > 1 ? "s" : ""} chantier${agg.nbAvecPhasage > 1 ? "s" : ""} (vendu HT du phasage) : ${eur(agg.vendu)} HT` : "aucun autre chantier dans l'opération",
        nonComptes.length ? `non compté${nonComptes.length > 1 ? "s" : ""} (à l'étude, perdu ou sans phasage chiffré) : ${nonComptes.join(", ")}` : "",
      ].filter(Boolean).join(" · "),
    };
  }
  const ecart = budget.renseigne ? ecartAuBudget(budget.ht, devis.montant) : null;
  return { budget, devis, orange: !!ecart?.depasse, ecart };
}
