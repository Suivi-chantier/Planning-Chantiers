// src/Invest/opportunites/tableauBordOpportunites.mjs — tableau de bord commercial
// des opportunités investisseurs (tâche 19).
//
// Module PUR : aucun accès Supabase, aucune horloge (la date du jour arrive en
// paramètre), aucun effet de bord. Façade front : `tableauBordOpportunites.js`.
//
// « Même chiffre = même service » : tout est calculé à partir des MÊMES lignes que
// la liste des opportunités (`ligneOpportunite`, listeOpportunites.mjs), des mêmes
// intérêts que la section « Investisseurs intéressés » (interets.mjs) et des mêmes
// compteurs que la section « Diffusions » (`compteurs`, registre.mjs). Aucun
// recalcul parallèle.
//
// Règle d'or : une lecture en échec (source = null) donne « — », JAMAIS un 0.
// Un montant dont les données de version manquent donne « à confirmer ».

import { compteurs } from "./registre.mjs";
import { A_CONFIRMER, NON_DISPONIBLE } from "./listeOpportunites.mjs";

export { A_CONFIRMER, NON_DISPONIBLE };

// ─── Période ─────────────────────────────────────────────────────────────────
export const PERIODES = Object.freeze({
  "30j": { libelle: "30 derniers jours", jours: 30 },
  "90j": { libelle: "90 derniers jours", jours: 90 },
  annee: { libelle: "Année en cours" },
  tout: { libelle: "Depuis le début" },
});
export const PERIODE_PAR_DEFAUT = "90j";

const jour = (d) => (typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : null);

/** Premier jour inclus de la période (AAAA-MM-JJ), ou null pour « tout ». */
export function debutPeriode(periode, aujourdhui) {
  const auj = jour(aujourdhui);
  if (!auj || !PERIODES[periode] || periode === "tout") return null;
  if (periode === "annee") return `${auj.slice(0, 4)}-01-01`;
  const [a, m, j] = auj.split("-").map(Number);
  const t = Date.UTC(a, m - 1, j) - PERIODES[periode].jours * 86400000;
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** Une date est dans la période ; « tout » accepte tout ; une date absente ne passe pas une période bornée. */
export function dansPeriode(date, debut) {
  if (debut === null || debut === undefined) return true;
  const d = jour(date);
  return d !== null && d >= debut;
}

// ─── Statuts commerciaux des intérêts ────────────────────────────────────────
// Entonnoir cumulatif : « atteint au moins cette étape ». Un intérêt « perdu » est
// compté parmi les intéressés mais dans aucune étape (on ne sait pas jusqu'où il
// était allé : l'application garde le statut actuel, pas l'historique des statuts).
const ETAPES = Object.freeze({
  qualifies: ["qualifie", "rendez_vous", "dossier_envoye", "reserve", "converti"],
  rendezVous: ["rendez_vous", "dossier_envoye", "reserve", "converti"],
  reservations: ["reserve", "converti"],
  convertis: ["converti"],
});
export const ETAPES_ENTONNOIR = ETAPES;

export const dateInteret = (i) => i?.date_interet || i?.created_at || null;

export const STATUTS_CA_POTENTIEL = Object.freeze(["en_commercialisation", "reservee"]);
export const STATUT_CA_REEL = "convertie";

const lu = (x) => Array.isArray(x);

/** Nombre d'intérêts de la liste qui ont atteint l'étape. */
const compterEtape = (interets, etape) => interets.filter((i) => ETAPES[etape].includes(i.statut_commercial)).length;

/** Une version est valable aujourd'hui : validée (version courante validée) et non expirée. */
export function versionValable(ligne, aujourdhui) {
  if (!ligne?.versionValidee) return false;
  const fin = jour(ligne.valideJusquau);
  const auj = jour(aujourdhui);
  return !(fin && auj && fin < auj);
}

/**
 * Somme des honoraires des opportunités données. Renvoie
 * { valeur, nbAConfirmer, nb, raison } :
 *  - aucune opportunité concernée : 0 (vrai zéro) ;
 *  - au moins une, aucune avec honoraires connus : valeur null, raison "a_confirmer" ;
 *  - sinon : somme des honoraires connus, `nbAConfirmer` = celles sans honoraires.
 */
export function sommeHonoraires(lignes) {
  const nb = lignes.length;
  if (nb === 0) return { valeur: 0, nb: 0, nbAConfirmer: 0, raison: null };
  const connus = lignes.filter((l) => typeof l.honoraires === "number" && Number.isFinite(l.honoraires));
  if (connus.length === 0) return { valeur: null, nb, nbAConfirmer: nb, raison: "a_confirmer" };
  return { valeur: connus.reduce((s, l) => s + l.honoraires, 0), nb, nbAConfirmer: nb - connus.length, raison: null };
}

// ─── Indicateurs ─────────────────────────────────────────────────────────────
const IND = (cle, libelle, unite, valeur, { detail = null, raison = null, explication = "" } = {}) =>
  ({ cle, libelle, unite, valeur, raison: valeur === null ? raison || "lecture" : null, detail, explication });

export const ORDRE_INDICATEURS = Object.freeze([
  "commercialisables", "nouvelles", "supports", "diffusions", "interesses", "qualifies", "rendezVous", "reservations",
  "nouveauxClients", "tauxConversion", "caPotentiel", "caReel",
]);

/**
 * Tous les indicateurs du tableau de bord.
 * `lignes` : lignes de la liste (ligneOpportunite) ; `interets`, `supports`, `diffusions` :
 * lignes lues en base. Chacun vaut null quand sa lecture a échoué ; `versionsLues` = false
 * quand la lecture des versions a échoué (les chiffres qui en dépendent deviennent « — »).
 */
export function calculerTableauBord({ lignes = null, interets = null, supports = null, diffusions = null, versionsLues = true, periode = PERIODE_PAR_DEFAUT, aujourdhui = null } = {}) {
  const cle = PERIODES[periode] ? periode : PERIODE_PAR_DEFAUT;
  const debut = debutPeriode(cle, aujourdhui);
  const opps = lu(lignes) ? lignes : null;
  const intsTous = lu(interets) ? interets : null;
  const ints = intsTous ? intsTous.filter((i) => dansPeriode(dateInteret(i), debut)) : null;
  const sups = lu(supports) ? supports.filter((s) => dansPeriode(s.genere_le, debut)) : null;
  const diffs = lu(diffusions) ? diffusions.filter((d) => dansPeriode(d.diffuse_le, debut)) : null;
  const etat = "État actuel, quelle que soit la période.";

  const commercialisables = opps && versionsLues ? opps.filter((l) => l.statut === "en_commercialisation" && versionValable(l, aujourdhui)) : null;
  const ind = {};

  ind.commercialisables = IND("commercialisables", "Opportunités commercialisables", "nombre", commercialisables ? commercialisables.length : null, {
    explication: `${etat} Opportunités en commercialisation dont la version validée est encore valable.`,
  });
  const nouvelles = opps ? opps.filter((l) => dansPeriode(l.creeLe, debut)) : null;
  ind.nouvelles = IND("nouvelles", "Nouvelles opportunités", "nombre", nouvelles ? nouvelles.length : null, {
    explication: "Opportunités créées pendant la période.",
  });
  const cs = sups ? compteurs(sups, []) : null;
  ind.supports = IND("supports", "Supports générés", "nombre", cs ? cs.supportsGeneres : null, {
    detail: cs ? `${cs.supportsDiffusables} diffusable${cs.supportsDiffusables > 1 ? "s" : ""} · ${cs.supportsGeneres - cs.supportsDiffusables} brouillon${cs.supportsGeneres - cs.supportsDiffusables > 1 ? "s" : ""}` : null,
    explication: "Lignes du registre des supports (générer n'est pas diffuser). Un brouillon n'est jamais diffusable.",
  });
  const cd = diffs ? compteurs([], diffs) : null;
  ind.diffusions = IND("diffusions", "Diffusions réelles", "nombre", cd ? cd.diffusionsReelles : null, {
    explication: "Diffusions déclarées par « J'ai diffusé ».",
  });
  ind.interesses = IND("interesses", "Prospects générés", "nombre", ints ? ints.length : null, {
    explication: "Intérêts créés pendant la période (une personne par opportunité).",
  });
  const etape = (cle2, lib, expl) => IND(cle2, lib, "nombre", ints ? compterEtape(ints, cle2) : null, { explication: expl });
  ind.qualifies = etape("qualifies", "Qualifiés", "Intérêts de la période arrivés au moins au statut « Qualifié » (statut actuel).");
  ind.rendezVous = etape("rendezVous", "Rendez-vous", "Intérêts de la période arrivés au moins au statut « Rendez-vous » (statut actuel).");
  ind.reservations = etape("reservations", "Réservations", "Intérêts de la période arrivés au moins au statut « Réservé » (statut actuel).");
  ind.nouveauxClients = IND("nouveauxClients", "Nouveaux clients", "nombre", ints ? compterEtape(ints, "convertis") : null, {
    explication: "Intérêts de la période au statut « Converti ».",
  });
  // Taux : sans aucun intéressé, il n'est pas calculable (« — »), pas 0 %.
  const taux = ints && ints.length > 0 ? (compterEtape(ints, "convertis") / ints.length) * 100 : null;
  ind.tauxConversion = IND("tauxConversion", "Taux de conversion", "pourcent", taux, {
    raison: ints && ints.length === 0 ? "sans_interesse" : "lecture",
    detail: ints && ints.length > 0 ? `${compterEtape(ints, "convertis")} converti${compterEtape(ints, "convertis") > 1 ? "s" : ""} sur ${ints.length} intéressé${ints.length > 1 ? "s" : ""}` : null,
    explication: "Convertis ÷ intéressés de la période. Non calculable quand il n'y a aucun intéressé.",
  });
  const montant = (cle2, lib, statuts, expl) => {
    if (!opps || !versionsLues) return IND(cle2, lib, "euros", null, { explication: expl });
    const s = sommeHonoraires(opps.filter((l) => statuts.includes(l.statut)));
    return IND(cle2, lib, "euros", s.valeur, {
      raison: "a_confirmer",
      detail: s.valeur === null ? `${s.nb} opportunité${s.nb > 1 ? "s" : ""}, honoraires à confirmer`
        : s.nbAConfirmer > 0 ? `dont ${s.nbAConfirmer} opportunité${s.nbAConfirmer > 1 ? "s" : ""} sans honoraires confirmés (non comptée${s.nbAConfirmer > 1 ? "s" : ""})`
        : `${s.nb} opportunité${s.nb > 1 ? "s" : ""}`,
      explication: expl,
    });
  };
  ind.caPotentiel = montant("caPotentiel", "Chiffre d'affaires potentiel", STATUTS_CA_POTENTIEL,
    `${etat} Somme des honoraires Profero Invest de la version validée des opportunités en commercialisation ou réservées. Une opportunité sans honoraires confirmés n'est pas comptée.`);
  ind.caReel = montant("caReel", "Chiffre d'affaires réellement généré", [STATUT_CA_REEL],
    `${etat} Somme des honoraires Profero Invest des opportunités converties.`);

  return { periode: cle, libellePeriode: PERIODES[cle].libelle, debut, indicateurs: ind, ordre: ORDRE_INDICATEURS };
}

// ─── Textes ──────────────────────────────────────────────────────────────────
const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nbsp = (s) => s.replace(/[\u00a0\u202f]/g, " ");

/** Texte d'un indicateur : valeur formatée, « à confirmer » ou « — ». Jamais un faux zéro. */
export function texteIndicateur(i) {
  if (!i) return NON_DISPONIBLE;
  if (i.valeur === null || i.valeur === undefined) return i.raison === "a_confirmer" ? A_CONFIRMER : NON_DISPONIBLE;
  if (i.unite === "euros") return nbsp(`${nf0.format(i.valeur)} €`);
  if (i.unite === "pourcent") return nbsp(`${nf1.format(i.valeur)} %`);
  return nbsp(nf0.format(i.valeur));
}
