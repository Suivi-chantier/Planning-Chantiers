// src/Renovation/bandeauOperation.mjs — cases du bandeau de la page d'UNE
// opération (projet refonte-page-operation-fiche-chantier, tâche 10 :
// « même présentation que Banque et Validation fin de journée », demande de
// François du 05/12/2026).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Il
// ne calcule AUCUN chiffre : il range dans les cases du bandeau des valeurs
// DÉJÀ calculées par la page et ses onglets, avec leurs états :
//   - Vendu HT            : agg.vendu (agregerOperation), comme la carte « Vendu HT » ;
//   - Avancement          : agg.avancement, même condition « calculable » que
//                           le Tableau de bord (au moins un logement chiffré) ;
//   - Production générée  : dernier point lisible de la courbe « Production
//                           générée » du diagramme (consoliderProductionGeneree) ;
//   - Marge prévue → probable : agg.margePrev / agg.margeProbable et l'écart
//                           de la carte partagée (ecartMarges / santeEcartMarges) ;
//   - Facturé             : total de l'onglet Facturation (agregerFacturationOperation) ;
//   - QCD                 : voyant global de l'opération (agregerQCDOperation),
//                           libellé fourni par l'écran QCD (même texte).
// Une valeur absente n'est jamais un zéro : « … » pendant la lecture, puis
// « illisible », « incomplet », « non calculable » ou « pas de relevé ».
// Les montants sont mis en forme par les fonctions passées en paramètre (les
// mêmes que celles des onglets) : ce module ne choisit aucun arrondi.
import { ecartMarges, santeEcartMarges } from "./phasageKpi.mjs";
import { RAISON_MONTANT_SOUS_TRAITE_ABSENT } from "../chantierFinance.mjs";
import { texteLogementsChiffres } from "./avenants.mjs";

export const TONS_BANDEAU_OP = Object.freeze({
  NEUTRE: "neutre", OK: "ok", ATTENTION: "attention", ALERTE: "alerte", INCONNU: "inconnu",
});

export const ATTENTE = "…";

const s = (n) => (n > 1 ? "s" : "");
const T = TONS_BANDEAU_OP;

/** Dernier point lisible (cumul connu) d'une courbe de production consolidée. */
export function dernierPointProduction(serie) {
  const pts = Array.isArray(serie?.points) ? serie.points : [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    if (pts[i] && pts[i].cumul != null) return { point: pts[i], moisApres: pts.length - 1 - i };
  }
  return null;
}

const TON_SANTE = { bon: T.OK, attention: T.ATTENTION, alerte: T.ALERTE, inconnu: T.INCONNU };
const TON_QCD = { vert: T.OK, orange: T.ATTENTION, rouge: T.ALERTE, gris: T.INCONNU };
const MOT_QCD = { rouge: "Rouge", orange: "Orange" };

/**
 * Sous-titre « logements chiffrés » : le même que la carte Vendu HT de
 * l'onglet Financier. Projet avenants (tâche 3) : avenants comptés à part
 * (compteurs d'agregerOperation) ; un agrégat sans ces compteurs garde
 * l'ancien texte.
 */
export function sousLogementsChiffres(a = {}) {
  if (typeof a.nbLogements !== "number") return `${a.nbAvecPhasage}/${a.nbChantiers} logements chiffrés`;
  return texteLogementsChiffres(a);
}

/**
 * Cases du bandeau.
 * @param {object} p
 * @param {boolean} p.charge          chiffres de la page chargés (etat.charge)
 * @param {object}  p.agg             agregerOperation(...) de l'opération ouverte
 * @param {Function} p.eur            mise en forme des montants des cartes (chantierFinance.eur)
 * @param {object}  p.production      { attendu, pret, erreur, serie } — serie = consoliderProductionGeneree(...)
 * @param {object}  p.facturation     { autorise, resultat, erreur, eur } — resultat = agregerFacturationOperation(...)
 *                                    (null = lecture en cours), eur = mise en forme de l'onglet Facturation
 * @param {object}  p.qcd             { agregat, libelle, erreur } — agregat = agregerQCDOperation(...) (null = lecture)
 * @returns {Array<{cle, libelle, valeur, tonValeur, sous, tonSous, onglet, barre?, statutQcd?}>}
 */
export function tuilesBandeauOperation({ charge = false, agg = null, eur = String, production = {}, facturation = {}, qcd = {} } = {}) {
  const tuiles = [];
  const a = agg || {};
  const chiffre = charge && !!agg;

  // ── Vendu HT ──
  tuiles.push(!chiffre
    ? { cle: "vendu", libelle: "Vendu HT", valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des chiffres…", onglet: "financier" }
    : a.vendu > 0
      ? { cle: "vendu", libelle: "Vendu HT", valeur: eur(a.vendu), tonValeur: T.NEUTRE,
        sous: sousLogementsChiffres(a), onglet: "financier" }
      : { cle: "vendu", libelle: "Vendu HT", valeur: "non renseigné", tonValeur: T.INCONNU,
        sous: "aucun logement chiffré (phasage avec prix de vente)", onglet: "financier" });

  // ── Avancement (même règle que le Tableau de bord) ──
  const avancementCalculable = chiffre && a.nbAvecPhasage > 0 && a.vendu > 0;
  tuiles.push(!chiffre
    ? { cle: "avancement", libelle: "Avancement", valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des chiffres…", onglet: "tableau-de-bord" }
    : avancementCalculable
      ? { cle: "avancement", libelle: "Avancement", valeur: `${a.avancement}%`, tonValeur: T.NEUTRE,
        sous: "pondéré par le vendu HT de chaque logement", onglet: "tableau-de-bord", barre: a.avancement }
      : { cle: "avancement", libelle: "Avancement", valeur: "non calculable", tonValeur: T.INCONNU,
        sous: "aucun logement chiffré (phasage avec prix de vente)", onglet: "tableau-de-bord" });

  // ── Production générée (dernier point de la courbe du diagramme) ──
  const p = production || {};
  let prod;
  if (!chiffre) prod = { valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des chiffres…" };
  else if (!p.attendu) prod = { valeur: "pas de relevé", tonValeur: T.INCONNU, sous: "aucun logement chiffré : pas de relevé de production" };
  else if (!p.pret && !p.erreur) prod = { valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des relevés…" };
  else if (p.erreur) prod = { valeur: "illisible", tonValeur: T.ALERTE, sous: "relevés journaliers illisibles" };
  else {
    const dernier = dernierPointProduction(p.serie);
    if (!dernier) {
      prod = { valeur: "pas de relevé", tonValeur: T.INCONNU, sous: p.serie?.raison || "aucun relevé de production" };
    } else {
      const apres = dernier.moisApres > 0
        ? ` · ${dernier.moisApres} mois suivant${s(dernier.moisApres)} incomplet${s(dernier.moisApres)}`
        : "";
      prod = { valeur: eur(dernier.point.cumul), tonValeur: T.NEUTRE, sous: `dernier relevé de ${dernier.point.label}${apres}` };
    }
  }
  tuiles.push({ cle: "production", libelle: "Production générée", ...prod, onglet: "financier" });

  // ── Marge prévue → probable (carte partagée KpiMargePrevueProbable) ──
  if (!chiffre) {
    tuiles.push({ cle: "marges", libelle: "Marge prévue → probable", valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des chiffres…", onglet: "financier" });
  } else if (a.vendu > 0) {
    const ecart = ecartMarges({ margePrev: a.margePrev, margeProbable: a.margeProbable });
    const sante = santeEcartMarges(ecart, a.margeProbable);
    tuiles.push({
      cle: "marges", libelle: "Marge prévue → probable",
      // Chantier sous-traité sans montant : la raison, jamais 0 €.
      valeur: `${a.margePrev == null ? RAISON_MONTANT_SOUS_TRAITE_ABSENT : eur(a.margePrev)} → ${a.margeProbable == null ? RAISON_MONTANT_SOUS_TRAITE_ABSENT : eur(a.margeProbable)}`,
      tonValeur: a.margeProbable < 0 ? T.ALERTE : T.NEUTRE,
      sous: ecart == null
        ? "Écart non calculable (une des deux marges manque)"
        : `Écart ${ecart >= -0.5 ? "+" : "−"}${eur(Math.abs(ecart))} (probable − prévue)`,
      tonSous: TON_SANTE[sante] || T.INCONNU,
      onglet: "financier",
    });
  } else {
    tuiles.push({ cle: "marges", libelle: "Marge prévue → probable", valeur: "non calculable", tonValeur: T.INCONNU,
      sous: "vendu HT non renseigné", onglet: "financier" });
  }

  // ── Facturé / reste à facturer (total de l'onglet Facturation) ──
  const f = facturation || {};
  if (f.autorise) {
    const eurF = f.eur || eur;
    const r = f.resultat;
    let fac;
    if (f.erreur) fac = { valeur: "illisible", tonValeur: T.ALERTE, sous: "lecture des factures impossible : voir l'onglet Facturation" };
    else if (!r) fac = { valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des factures…" };
    else if (r.aucunLogement) fac = { valeur: "aucun logement", tonValeur: T.INCONNU, sous: "aucun logement en exploitation : pas de facturation à suivre" };
    else if (!r.total) {
      const noms = (r.incomplet || []).map((l) => l.nom).join(", ");
      fac = { valeur: "incomplet", tonValeur: T.ATTENTION, sous: `pas de facturation lisible pour ${noms || "un logement"}` };
    } else {
      const n = r.total.aEmettre || 0;
      fac = {
        valeur: eurF(r.total.emis), tonValeur: T.NEUTRE,
        sous: `reste à facturer ${eurF(r.total.resteAFacturer)}${n > 0 ? ` · ${n} échéance${s(n)} à émettre` : ""}`,
        tonSous: n > 0 ? T.ATTENTION : undefined,
      };
    }
    tuiles.push({ cle: "facturation", libelle: "Facturé", ...fac, onglet: "facturation" });
  }

  // ── Voyant QCD global (le plus mauvais des logements) ──
  const q = qcd || {};
  const ag = q.agregat;
  let tq;
  if (!ag) tq = { valeur: ATTENTE, tonValeur: T.NEUTRE, sous: "lecture des contrôles et réserves…" };
  else if (ag.etat === "aucun") tq = { valeur: "aucun logement en cours", tonValeur: T.INCONNU, sous: "pas de voyant QCD pour cette opération" };
  else {
    const g = ag.global || {};
    const noms = (l) => (l || []).map((x) => x.nom).join(", ");
    const nbPris = (ag.pris || []).length;
    let sous;
    if (g.statut === "vert") sous = nbPris > 1 ? `les ${nbPris} chantiers sont au vert` : "le chantier est au vert";
    else if (MOT_QCD[g.statut]) sous = `${MOT_QCD[g.statut]} : ${noms(g.determinants)}`;
    else sous = `indéterminé : ${noms(g.incomplets) || "aucun logement évalué"}`;
    if (q.erreur) sous = `contrôles ou réserves illisibles · ${sous}`;
    tq = { valeur: q.libelle || "Indéterminé", tonValeur: TON_QCD[g.statut] || T.INCONNU, sous, statutQcd: g.statut || "gris" };
  }
  tuiles.push({ cle: "qcd", libelle: "QCD de l'opération", ...tq, onglet: "tableau-de-bord" });

  return tuiles;
}
