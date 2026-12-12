// ─────────────────────────────────────────────────────────────────────────────
// avenantsChiffres — chiffres « avenants compris » d'un chantier initial
// (projet « Avenants rattachés à leur chantier initial », tâche 5,
// docs/projets/avenants-en-branche.md).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
//
// AUCUN NOUVEAU CALCUL DE CHIFFRE : ce module ADDITIONNE les valeurs que la
// fiche de chaque chantier affiche déjà dans son bandeau (calcFinances,
// budgetPrevisionnelChantier, calcAvancement de PageChantiers.jsx ; bandeau de
// facturation de la fiche ou facturationLogement de facturationOperation.mjs).
// Seule opération nouvelle : la moyenne de l'avancement pondérée par le vendu,
// demandée par le projet, faite sur ces mêmes valeurs.
//
// Règles :
//   - un chantier hors exploitation (à l'étude, perdu) ou archivé n'est pas
//     vendu : il est HORS TOTAL et listé comme tel (règle unique
//     estChantierActif, terminés compris, comme les totaux de l'opération) ;
//   - si un chantier pris dans le total n'a pas sa valeur (pas de phasage,
//     prix non renseigné, facturation illisible…), le total est INCOMPLET et
//     nomme ce chantier : jamais une somme partielle présentée comme complète ;
//   - pendant la lecture : « attente », jamais 0.
// ─────────────────────────────────────────────────────────────────────────────
import { avenantsDe, estAvenant } from "./avenants.mjs";
import { estChantierActif, estChantierArchive, statutDuChantier } from "./chantierActif.mjs";

const txt = (v) => (v == null ? "" : String(v).trim());
const estNombre = (v) => typeof v === "number" && Number.isFinite(v);
const somme2 = (vals) => Math.round(vals.reduce((s, v) => s + v, 0) * 100) / 100;
const plur = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Indicateurs additionnés, dans l'ordre d'affichage. */
export const INDICATEURS_AVENANTS_COMPRIS = Object.freeze(["vendu", "facture", "resteAFacturer", "margePrevue", "margeProbable", "avancement"]);

/** Pourquoi un chantier est hors total (null : il est pris). */
export function raisonHorsTotal(ch) {
  if (!ch || typeof ch !== "object") return "chantier introuvable";
  if (estChantierArchive(ch)) return "archivé";
  if (estChantierActif(ch, { inclureTermines: true })) return null;
  const s = statutDuChantier(ch);
  if (s === "a_l_etude") return "à l'étude, pas encore vendu";
  if (s === "perdu") return "perdu";
  return "hors exploitation";
}

/**
 * Chantiers additionnés pour un chantier initial : lui-même puis ses avenants
 * (archivés compris, mis hors total).
 *   null si le chantier est un avenant ou n'a aucun avenant (pas de bloc).
 *   [{ id, nom, numero, chantier, horsTotal }] — numero null pour l'initial.
 */
export function membresAvenantsCompris(initial, tous) {
  if (!initial || !txt(initial.id) || estAvenant(initial)) return null;
  const avs = avenantsDe(tous, initial.id);
  if (!avs.length) return null;
  const m = (c, numero) => ({ id: c.id, nom: txt(c.nom) || txt(c.id), numero, chantier: c, horsTotal: raisonHorsTotal(c) });
  return [m(initial, null), ...avs.map((a, i) => m(a, i + 1))];
}

const ATTENTE = Object.freeze({ valeur: null, attente: true, raison: null });
const val = (v) => ({ valeur: v, attente: false, raison: null });
const manque = (raison) => ({ valeur: null, attente: false, raison });

/**
 * Valeurs d'UN chantier, lues dans ce que sa fiche affiche (mêmes conditions
 * que les cases du bandeau, bandeauFicheChantier.mjs) :
 * @param {boolean} p.charge      phasages et pointages de la page chargés
 * @param {boolean} p.aPhasage    un phasage est lié au chantier
 * @param {object}  p.finances    calcFinances(...) de ce chantier
 * @param {number}  p.avancement  calcAvancement(phasage) de ce chantier
 * @param {object}  p.margePrevue margePrevueBandeauFiche(finances, budget)
 * @param {object}  p.facturation { pret, erreur, bandeau } — bandeau = bandeauFacturation de la fiche
 * → { vendu, facture, resteAFacturer, margePrevue, margeProbable, avancement }
 *   chacun { valeur, attente, raison }
 */
export function valeursMembreFiche({ charge = false, aPhasage = false, finances = null, avancement = null, margePrevue = null, facturation = {} } = {}) {
  const f = finances || {};
  const SANS = "aucun phasage lié";
  const venduOk = estNombre(f.prixVendu) && f.prixVendu > 0;
  let vendu, av, mPrev, mProb;
  if (!charge) { vendu = av = mPrev = mProb = ATTENTE; }
  else if (!aPhasage) { vendu = av = mPrev = mProb = manque(SANS); }
  else {
    vendu = venduOk ? val(f.prixVendu) : manque("prix de vente non renseigné dans le phasage");
    av = estNombre(avancement) ? val(avancement) : manque("avancement illisible");
    const mp = margePrevue || {};
    mPrev = !venduOk ? manque("prix de vente non renseigné dans le phasage")
      : mp.renseigne && estNombre(mp.valeur) ? val(mp.valeur)
      : manque(mp.raison ? `marge prévue non calculable : ${mp.raison}` : "marge prévue non calculable");
    mProb = !venduOk ? manque("prix de vente non renseigné dans le phasage")
      : f.fin && estNombre(f.margeProbable) ? val(f.margeProbable)
      : manque("marge probable non calculable : ancien phasage, sans ouvrages");
  }
  const fa = facturation || {};
  let fac, reste;
  if (!charge) { fac = reste = ATTENTE; }
  else if (!aPhasage) { fac = reste = manque(`${SANS} : pas d'échéancier`); }
  else if (fa.erreur) { fac = reste = manque(`facturation illisible : ${fa.erreur}`); }
  else if (!fa.pret) { fac = reste = ATTENTE; }
  else {
    const b = fa.bandeau || {};
    if (estNombre(b.emis) && estNombre(b.resteAFacturer)) { fac = val(b.emis); reste = val(b.resteAFacturer); }
    else { fac = reste = manque("facturation incomplète"); }
  }
  return { vendu, facture: fac, resteAFacturer: reste, margePrevue: mPrev, margeProbable: mProb, avancement: av };
}

/** Une valeur additionnée : { etat: "complet"|"incomplet"|"attente"|"vide", total, manquants }. */
function additionner(pris, cle) {
  if (!pris.length) return { etat: "vide", total: null, manquants: [] };
  const manquants = pris.filter((m) => !m.valeurs?.[cle]?.attente && !estNombre(m.valeurs?.[cle]?.valeur))
    .map((m) => ({ id: m.id, nom: m.nom, raison: m.valeurs?.[cle]?.raison || "valeur absente" }));
  if (pris.some((m) => m.valeurs?.[cle]?.attente)) return { etat: "attente", total: null, manquants };
  if (manquants.length) return { etat: "incomplet", total: null, manquants };
  return { etat: "complet", total: somme2(pris.map((m) => m.valeurs[cle].valeur)), manquants: [] };
}

/**
 * Chiffres « avenants compris » d'un chantier initial.
 * @param {Array} membres sortie de membresAvenantsCompris, chacun complété de
 *                        `valeurs` (valeursMembreFiche)
 * → { pris, horsTotal, nbAvenants, nbAvenantsPris, explication,
 *     vendu, facture, resteAFacturer, margePrevue, margeProbable, avancement }
 *   avancement = moyenne des avancements pondérée par le vendu (arrondie à
 *   l'unité, comme l'avancement de la fiche).
 */
export function agregerAvenantsCompris(membres) {
  const l = Array.isArray(membres) ? membres.filter(Boolean) : [];
  const initial = l.find((m) => m.numero == null) || null;
  const avenants = l.filter((m) => m.numero != null);
  const pris = l.filter((m) => !m.horsTotal);
  const horsTotal = l.filter((m) => m.horsTotal).map((m) => ({ id: m.id, nom: m.nom, raison: m.horsTotal }));
  const nbAvenantsPris = avenants.filter((m) => !m.horsTotal).length;
  const nomInitial = initial?.nom || "ce chantier";

  let explication;
  if (!pris.length) explication = `Aucun chantier à additionner : ${nomInitial} et ses avenants sont hors total.`;
  else if (initial && !initial.horsTotal) {
    explication = nbAvenantsPris === 0 ? `${nomInitial} seul (aucun avenant pris dans le total)`
      : nbAvenantsPris === 1 ? `Somme de ${nomInitial} et de son avenant`
      : `Somme de ${nomInitial} et de ses ${plur(nbAvenantsPris, "avenant")}`;
  } else {
    explication = nbAvenantsPris === 1 ? `Avenant de ${nomInitial} seul (${nomInitial} hors total)`
      : `Somme des ${plur(nbAvenantsPris, "avenant")} de ${nomInitial} (${nomInitial} hors total)`;
  }
  if (pris.length && horsTotal.length) {
    explication += ` — hors total : ${horsTotal.map((h) => `${h.nom} (${h.raison})`).join(", ")}`;
  }

  const res = {
    pris, horsTotal, nbAvenants: avenants.length, nbAvenantsPris, explication,
    vendu: additionner(pris, "vendu"),
    facture: additionner(pris, "facture"),
    resteAFacturer: additionner(pris, "resteAFacturer"),
    margePrevue: additionner(pris, "margePrevue"),
    margeProbable: additionner(pris, "margeProbable"),
  };

  // Avancement pondéré par le vendu : il faut l'avancement ET le vendu de chacun.
  if (!pris.length) res.avancement = { etat: "vide", total: null, manquants: [] };
  else {
    const attente = pris.some((m) => m.valeurs?.avancement?.attente || m.valeurs?.vendu?.attente);
    const manquants = [];
    pris.forEach((m) => {
      const a = m.valeurs?.avancement, v = m.valeurs?.vendu;
      if (!a?.attente && !estNombre(a?.valeur)) manquants.push({ id: m.id, nom: m.nom, raison: a?.raison || "avancement absent" });
      else if (!v?.attente && !estNombre(v?.valeur)) manquants.push({ id: m.id, nom: m.nom, raison: `vendu absent pour pondérer (${v?.raison || "valeur absente"})` });
    });
    if (attente) res.avancement = { etat: "attente", total: null, manquants };
    else if (manquants.length) res.avancement = { etat: "incomplet", total: null, manquants };
    else {
      const poids = pris.reduce((s, m) => s + m.valeurs.vendu.valeur, 0);
      res.avancement = poids > 0
        ? { etat: "complet", total: Math.round(pris.reduce((s, m) => s + m.valeurs.avancement.valeur * m.valeurs.vendu.valeur, 0) / poids), manquants: [] }
        : { etat: "incomplet", total: null, manquants: [] };
    }
  }
  return res;
}

/**
 * Texte d'une valeur additionnée, pour l'écran : le montant, « … », ou
 * « incomplet — manque : X (raison) ». `eur` : mise en forme de la fiche.
 */
export function texteAvenantsCompris(ind, eur = String) {
  if (!ind || ind.etat === "attente") return { valeur: "…", detail: "lecture des chiffres…" };
  if (ind.etat === "vide") return { valeur: "non calculable", detail: "aucun chantier pris dans le total" };
  if (ind.etat === "incomplet") {
    return {
      valeur: "incomplet",
      detail: ind.manquants.length
        ? `manque : ${ind.manquants.map((m) => `${m.nom} (${m.raison})`).join(", ")}`
        : "vendu total nul : avancement non pondérable",
    };
  }
  return { valeur: eur(ind.total), detail: null };
}
