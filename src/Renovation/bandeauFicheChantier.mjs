// src/Renovation/bandeauFicheChantier.mjs — cases du bandeau de la FICHE
// CHANTIER (projet refonte-page-operation-fiche-chantier, tâche 11 : « même
// présentation que la page Opération », demande de François du 05/12/2026).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Il
// ne calcule AUCUN chiffre : il range dans les cases du bandeau des valeurs
// DÉJÀ calculées par la fiche, avec leurs états :
//   - Vendu HT            : finances.prixVendu (calcFinances), comme la carte
//                           « Vendu HT » de l'onglet Financier ;
//   - Avancement          : `avancement` de la fiche (calcAvancement), celui du
//                           cercle « Avancement global » du Tableau de bord ;
//   - Production générée  : dernier point lisible de la courbe « Production
//                           générée » du diagramme de la fiche (serieProductionGeneree) ;
//   - Marge prévue → probable : les deux valeurs de la carte partagée de
//                           l'onglet Financier (budgetChantier.margePrev, la
//                           marge prévisionnelle DE LA FICHE, et
//                           finances.margeProbable), écart et santé de la
//                           carte (ecartMarges / santeEcartMarges) ;
//   - Facturé             : bandeauFacturation de l'onglet Facturation
//                           (Facturé, Reste à facturer, % du marché) ;
//   - QCD du chantier     : les 3 sommets Q / C / D tels que le BandeauQCD de
//                           la fiche les affiche (statut forcé à la main
//                           prioritaire, libellé de qcdAffichage).
// Une valeur absente n'est jamais un zéro : « … » pendant la lecture, puis
// « non renseigné », « non calculable », « illisible », « indisponible » ou
// « pas de relevé ». Mises en forme (montants, libellés QCD) passées en
// paramètre : ce module ne choisit aucun arrondi ni aucun texte de statut.
import { ecartMarges, santeEcartMarges } from "./phasageKpi.mjs";
import { ATTENTE, TONS_BANDEAU_OP, dernierPointProduction } from "./bandeauOperation.mjs";

export { ATTENTE, TONS_BANDEAU_OP as TONS_BANDEAU_FICHE, dernierPointProduction };

const T = TONS_BANDEAU_OP;
const s = (n) => (n > 1 ? "s" : "");
const estNombre = (v) => typeof v === "number" && Number.isFinite(v);

const TON_SANTE = { bon: T.OK, attention: T.ATTENTION, alerte: T.ALERTE, inconnu: T.INCONNU };
const TON_QCD = { vert: T.OK, orange: T.ATTENTION, rouge: T.ALERTE, gris: T.INCONNU };

export const AXES_QCD_FICHE = Object.freeze([
  Object.freeze({ id: "qualite", lettre: "Q", nom: "Qualité" }),
  Object.freeze({ id: "cout", lettre: "C", nom: "Coût" }),
  Object.freeze({ id: "delai", lettre: "D", nom: "Délai" }),
]);

/**
 * Les 3 sommets du QCD de la fiche, tels que le BandeauQCD les affiche :
 * statut effectif = statut forcé à la main s'il existe, sinon l'automatique ;
 * sans phasage (qcd null), sommets gris (placeholder du BandeauQCD).
 * @param {object|null} qcd        résultat de qcdDepuisFinance / computeQCD (null = pas de phasage)
 * @param {object}      overrides  lireOverridesQCD(meta) : { qualite?: {statut}, … }
 * @param {Function}    libelle    qcdStatutLabel(axeId, { statut, demarrage? })
 */
export function sommetsQCDFiche({ qcd = null, overrides = null, libelle = (_a, x) => x?.statut || "" } = {}) {
  return AXES_QCD_FICHE.map((a) => {
    const auto = qcd?.[a.id] || { statut: "gris", demarrage: false };
    const ov = overrides?.[a.id] || null;
    const statut = ov ? ov.statut : (auto.statut || "gris");
    return {
      id: a.id, lettre: a.lettre, nom: a.nom, statut, force: !!ov,
      libelle: ov ? libelle(a.id, { statut: ov.statut }) : libelle(a.id, auto),
    };
  });
}

/**
 * « Marge prévue » de la case du bandeau, choisie EXACTEMENT comme la fiche le
 * faisait en ligne (déplacé ici, projet avenants, tâche 5, pour servir aussi
 * aux avenants d'un chantier initial) :
 *   - chantier sous-traité : marge prévue du module (vendu − montant
 *     sous-traité), ou la raison s'il manque le montant ;
 *   - sinon : budgetChantier.margePrev de la fiche, renseignée si le prix
 *     vendu du budget est > 0.
 * @param {object|null} finances calcFinances(...) de la fiche
 * @param {object|null} budget   budgetPrevisionnelChantier(...) de la fiche
 * @returns {{ renseigne: boolean, valeur: number|null, raison?: string }}
 */
export function margePrevueBandeauFiche(finances = null, budget = null) {
  const st = finances?.fin?.sousTraitance || null;
  if (st) return { renseigne: finances.fin.margePrev.renseigne, valeur: finances.fin.brut.margePrevChantier, raison: st.raison };
  const rens = !!budget && budget.prixVendu > 0;
  return { renseigne: rens, valeur: rens ? budget.margePrev : null };
}

/**
 * Cases du bandeau de la fiche chantier.
 * @param {object}  p
 * @param {boolean} p.charge        phasages et pointages de la page chargés (!loading)
 * @param {boolean} p.aPhasage      un phasage est lié au chantier (selectedPhasage)
 * @param {object}  p.finances      calcFinances(...) de la fiche (null sans phasage)
 * @param {number}  p.avancement    avancement de la fiche (calcAvancement, en %)
 * @param {object}  p.margePrevue   { renseigne, valeur } — budgetChantier.margePrev, comme la carte
 * @param {Function} p.eur          mise en forme des montants des cartes (fmt de la fiche)
 * @param {object}  p.production    { pret, erreur, serie } — serie = serieProductionGeneree(relevés)
 * @param {object}  p.facturation   { pret, erreur, erreurProgbat, bandeau, eur } — bandeau = bandeauFacturation(...)
 * @param {object}  p.qcd           { qcd, overrides, libelle }
 * @returns {Array<{cle, libelle, valeur, tonValeur, sous, tonSous?, onglet, barre?, sommets?}>}
 */
export function tuilesBandeauFicheChantier({
  charge = false, aPhasage = false, finances = null, avancement = null, margePrevue = {},
  eur = String, production = {}, facturation = {}, qcd = {},
} = {}) {
  const tuiles = [];
  const f = finances || {};
  const lecture = (cle, libelle, onglet, sous = "lecture des chiffres…") =>
    ({ cle, libelle, valeur: ATTENTE, tonValeur: T.NEUTRE, sous, onglet });
  const SANS_PHASAGE = "aucun phasage lié à ce chantier";

  // ── Vendu HT (carte « Vendu HT » de l'onglet Financier) ──
  if (!charge) tuiles.push(lecture("vendu", "Vendu HT", "financier"));
  else if (!aPhasage) tuiles.push({ cle: "vendu", libelle: "Vendu HT", valeur: "non renseigné", tonValeur: T.INCONNU, sous: SANS_PHASAGE, onglet: "financier" });
  else if (estNombre(f.prixVendu) && f.prixVendu > 0) {
    tuiles.push({ cle: "vendu", libelle: "Vendu HT", valeur: eur(f.prixVendu), tonValeur: T.NEUTRE,
      sous: f.fin ? "somme des ouvrages" : "vendu au client", onglet: "financier" });
  } else {
    tuiles.push({ cle: "vendu", libelle: "Vendu HT", valeur: "non renseigné", tonValeur: T.INCONNU,
      sous: "prix de vente non renseigné dans le phasage", onglet: "financier" });
  }

  // ── Avancement (cercle « Avancement global » du Tableau de bord) ──
  if (!charge) tuiles.push(lecture("avancement", "Avancement", "tableau-de-bord"));
  else if (!aPhasage || !estNombre(avancement)) {
    tuiles.push({ cle: "avancement", libelle: "Avancement", valeur: "non calculable", tonValeur: T.INCONNU,
      sous: aPhasage ? "avancement illisible" : SANS_PHASAGE, onglet: "tableau-de-bord" });
  } else {
    tuiles.push({ cle: "avancement", libelle: "Avancement", valeur: `${avancement}%`, tonValeur: T.NEUTRE,
      sous: "avancement des tâches du phasage", onglet: "tableau-de-bord", barre: avancement });
  }

  // ── Production générée (dernier point de la courbe du diagramme) ──
  const p = production || {};
  let prod;
  if (p.erreur) prod = { valeur: "illisible", tonValeur: T.ALERTE, sous: "relevés journaliers illisibles" };
  else if (!p.pret) prod = { valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des relevés…" };
  else {
    const dernier = dernierPointProduction(p.serie);
    if (!dernier) prod = { valeur: "pas de relevé", tonValeur: T.INCONNU, sous: p.serie?.raison || "aucun relevé de production" };
    else {
      const apres = dernier.moisApres > 0
        ? ` · ${dernier.moisApres} mois suivant${s(dernier.moisApres)} sans relevé`
        : "";
      prod = { valeur: eur(dernier.point.cumul), tonValeur: T.NEUTRE, sous: `dernier relevé de ${dernier.point.label}${apres}` };
    }
  }
  tuiles.push({ cle: "production", libelle: "Production générée", ...prod, onglet: "financier" });

  // ── Marge prévue → probable (carte partagée de l'onglet Financier) ──
  if (!charge) tuiles.push(lecture("marges", "Marge prévue → probable", "financier"));
  else if (!(estNombre(f.prixVendu) && f.prixVendu > 0)) {
    tuiles.push({ cle: "marges", libelle: "Marge prévue → probable", valeur: "non calculable", tonValeur: T.INCONNU,
      sous: aPhasage ? "prix de vente non renseigné dans le phasage" : SANS_PHASAGE, onglet: "financier" });
  } else {
    const mp = margePrevue || {};
    const prevRens = !!mp.renseigne && estNombre(mp.valeur);
    const probRens = !!f.fin && estNombre(f.margeProbable);
    const ecart = ecartMarges({
      margePrev: prevRens ? mp.valeur : null, margePrevRenseigne: prevRens,
      margeProbable: probRens ? f.margeProbable : null, margeProbableRenseigne: probRens,
    });
    const sante = santeEcartMarges(ecart, probRens ? f.margeProbable : null);
    let sous;
    if (ecart != null) sous = `Écart ${ecart >= -0.5 ? "+" : "−"}${eur(Math.abs(ecart))} (probable − prévue)`;
    // mp.raison : chantier sous-traité sans montant (« montant sous-traité non renseigné »).
    else if (!prevRens && !probRens) sous = mp.raison ? `${mp.raison} : marges non calculables` : "les deux marges manquent : voir l'onglet Financier";
    else if (!prevRens) sous = mp.raison ? `marge prévue non calculable : ${mp.raison}` : "marge prévue non calculable : prix vendu non renseigné dans le phasage";
    else sous = "marge probable non calculable : ancien phasage, sans ouvrages";
    tuiles.push({
      cle: "marges", libelle: "Marge prévue → probable",
      valeur: !prevRens && !probRens ? "non calculable"
        : `${prevRens ? eur(mp.valeur) : "?"} → ${probRens ? eur(f.margeProbable) : "?"}`,
      tonValeur: probRens && f.margeProbable < 0 ? T.ALERTE : (!prevRens && !probRens ? T.INCONNU : T.NEUTRE),
      sous, tonSous: TON_SANTE[sante] || T.INCONNU, onglet: "financier",
    });
  }

  // ── Facturé / reste à facturer (bandeau de l'onglet Facturation) ──
  const fa = facturation || {};
  const eurF = fa.eur || eur;
  let fac;
  if (!charge) fac = { valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des chiffres…" };
  else if (!aPhasage) fac = { valeur: "indisponible", tonValeur: T.INCONNU, sous: `${SANS_PHASAGE} : pas d'échéancier` };
  else if (fa.erreur) fac = { valeur: "illisible", tonValeur: T.ALERTE, sous: "lecture des factures impossible : voir l'onglet Facturation" };
  else if (fa.erreurProgbat) fac = { valeur: "illisible", tonValeur: T.ALERTE, sous: "factures ProGBat illisibles : voir l'onglet Facturation" };
  else if (!fa.pret) fac = { valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des factures…" };
  else {
    const b = fa.bandeau || {};
    if (!estNombre(b.emis) || !estNombre(b.resteAFacturer)) {
      fac = { valeur: "non calculable", tonValeur: T.INCONNU, sous: "facturation incomplète : voir l'onglet Facturation" };
    } else {
      const pct = estNombre(b.pctEmis) ? ` · ${b.pctEmis} % du marché` : "";
      fac = { valeur: eurF(b.emis), tonValeur: T.NEUTRE, sous: `reste à facturer ${eurF(b.resteAFacturer)}${pct}` };
    }
  }
  tuiles.push({ cle: "facturation", libelle: "Facturé", ...fac, onglet: "facturation" });

  // ── QCD du chantier : les 3 sommets du BandeauQCD ──
  const q = qcd || {};
  if (!charge) {
    tuiles.push({ ...lecture("qcd", "QCD du chantier", "tableau-de-bord", "lecture du phasage…") });
  } else {
    const sommets = sommetsQCDFiche({ qcd: q.qcd, overrides: q.overrides, libelle: q.libelle });
    const forces = sommets.filter((x) => x.force).map((x) => x.nom);
    const sous = !aPhasage
      ? "aucun phasage lié : QCD non calculé"
      : forces.length
        ? `forcé à la main : ${forces.join(", ")}`
        : "cliquer pour le détail de chaque sommet";
    tuiles.push({
      cle: "qcd", libelle: "QCD du chantier",
      valeur: sommets.map((x) => `${x.lettre} ${x.libelle}`).join(" · "),
      tonValeur: T.NEUTRE, sous, onglet: "tableau-de-bord",
      sommets: sommets.map((x) => ({ ...x, ton: TON_QCD[x.statut] || T.INCONNU })),
    });
  }

  return tuiles;
}
