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
import { A_CONFIRMER, NON_DISPONIBLE, libelleStrategie, libelleStatut } from "./listeOpportunites.mjs";
import { CANAUX_INTERET, LIBELLES_CANAUX_INTERET } from "./interets.mjs";
// Tâche 9 réseaux : provenance des demandes « Je suis intéressé » (même règle que « Demandes reçues »).
import { canalValide, CANAUX_DEMANDE, DATE_SUIVI_PROVENANCE, TEXTE_SUIVI_PROVENANCE } from "./canalLien.mjs";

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

/** Date d'une demande reçue (page publique) : sa création. */
export const dateDemande = (d) => d?.created_at || null;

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
  "commercialisables", "nouvelles", "supports", "diffusions", "demandes", "interesses", "qualifies", "rendezVous", "reservations",
  "nouveauxClients", "tauxConversion", "caPotentiel", "caReel",
]);

/**
 * Tous les indicateurs du tableau de bord.
 * `lignes` : lignes de la liste (ligneOpportunite) ; `interets`, `supports`, `diffusions` :
 * lignes lues en base. Chacun vaut null quand sa lecture a échoué ; `versionsLues` = false
 * quand la lecture des versions a échoué (les chiffres qui en dépendent deviennent « — »).
 */
export function calculerTableauBord({ lignes = null, interets = null, supports = null, diffusions = null, demandes = null, versionsLues = true, periode = PERIODE_PAR_DEFAUT, aujourdhui = null } = {}) {
  const cle = PERIODES[periode] ? periode : PERIODE_PAR_DEFAUT;
  const debut = debutPeriode(cle, aujourdhui);
  const opps = lu(lignes) ? lignes : null;
  const intsTous = lu(interets) ? interets : null;
  const ints = intsTous ? intsTous.filter((i) => dansPeriode(dateInteret(i), debut)) : null;
  const sups = lu(supports) ? supports.filter((s) => dansPeriode(s.genere_le, debut)) : null;
  const diffs = lu(diffusions) ? diffusions.filter((d) => dansPeriode(d.diffuse_le, debut)) : null;
  const dems = lu(demandes) ? demandes.filter((d) => dansPeriode(dateDemande(d), debut)) : null;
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
  const ignorees = dems ? dems.filter((d) => d.statut === "ignoree").length : 0;
  ind.demandes = IND("demandes", "Demandes reçues", "nombre", dems ? dems.length : null, {
    detail: dems && ignorees > 0 ? `dont ${ignorees} ignorée${ignorees > 1 ? "s" : ""}` : null,
    explication: "Formulaires « Je suis intéressé » reçus par la page publique pendant la période, y compris ceux ignorés.",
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

// ═════════════════════════════════════════════════════════════════════════════
// Analyses (tâche 20) : par consultant, opportunité, stratégie, canal de diffusion
// et période. Mêmes sources, même période et MÊMES fonctions de comptage que les
// indicateurs ci-dessus (compterEtape, compteurs, sommeHonoraires) : la somme d'une
// colonne sur toutes les lignes d'une analyse retrouve l'indicateur du tableau de bord.
//
// Une cellule vaut un nombre, ou null avec sa raison dans `raisons[colonne]` :
//   "lecture"          la source n'a pas pu être lue                → « — »
//   "non_disponible"   la donnée n'existe pas pour cette analyse    → « non disponible »
//   "a_confirmer"      honoraires non confirmés                     → « à confirmer »
//   "sans_interesse"   taux sans aucun intéressé                    → « — »
// Jamais un 0 à la place.
// ═════════════════════════════════════════════════════════════════════════════

export const TEXTE_NON_DISPONIBLE = "non disponible";

export const DIMENSIONS = Object.freeze({
  consultant: "Consultant",
  opportunite: "Opportunité",
  strategie: "Stratégie",
  canal: "Réseau / canal",
  periode: "Période (par mois)",
});

const C = (cle, libelle, type = "nombre") => ({ cle, libelle, type });
const COL = {
  nouvelles: C("nouvelles", "Nouvelles opportunités"), statut: C("statut", "Statut", "texte"),
  supports: C("supports", "Supports générés"), diffusions: C("diffusions", "Diffusions"),
  interesses: C("interesses", "Intéressés"), interesLies: C("interesLies", "dont liés à une diffusion"),
  qualifies: C("qualifies", "Qualifiés"), rendezVous: C("rendezVous", "Rendez-vous"),
  reservations: C("reservations", "Réservations"), convertis: C("convertis", "Convertis"),
  tauxConversion: C("tauxConversion", "Taux de conversion", "pourcent"),
  interesParDiffusion: C("interesParDiffusion", "Intéressés par diffusion", "decimal"),
  demandes: C("demandes", "Demandes reçues"),
  tauxDemandes: C("tauxDemandes", "Demandes par diffusion", "decimal"),
  caPotentiel: C("caPotentiel", "CA potentiel", "euros"), caReel: C("caReel", "CA réel", "euros"),
};
const ENTONNOIR = [COL.interesses, COL.qualifies, COL.rendezVous, COL.reservations, COL.convertis, COL.tauxConversion];
export const COLONNES_ANALYSE = Object.freeze({
  consultant: [COL.nouvelles, COL.supports, COL.diffusions, ...ENTONNOIR, COL.caPotentiel, COL.caReel],
  opportunite: [COL.statut, COL.supports, COL.diffusions, ...ENTONNOIR, COL.caPotentiel, COL.caReel],
  strategie: [COL.nouvelles, COL.supports, COL.diffusions, ...ENTONNOIR, COL.caPotentiel, COL.caReel],
  canal: [COL.diffusions, COL.demandes, COL.tauxDemandes, COL.interesses, COL.interesLies, COL.interesParDiffusion, COL.qualifies, COL.rendezVous, COL.reservations, COL.convertis, COL.tauxConversion],
  periode: [COL.nouvelles, COL.supports, COL.diffusions, ...ENTONNOIR],
});

const moisDe = (d) => { const j = jour(d); return j ? j.slice(0, 7) : null; };
const LIBELLES_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/**
 * Analyse par réseau (tâche 9 réseaux) : ordre d'affichage fixe — réseaux, page / lien
 * direct, puis canaux hors réseaux. Toute clé inconnue va en fin.
 */
export const ORDRE_CANAUX_ANALYSE = Object.freeze(["linkedin", "facebook", "instagram", "whatsapp", "email", "page", "groupe", "salon", "autre"]);
const LIBELLE_PAGE_DIRECT = "Page / direct";
const rangCanal = (k) => { const r = ORDRE_CANAUX_ANALYSE.indexOf(k); return r === -1 ? ORDRE_CANAUX_ANALYSE.length : r; };

export const libelleMois = (m) => (/^\d{4}-\d{2}$/.test(m || "") ? `${LIBELLES_MOIS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` : NON_DISPONIBLE);

/**
 * Une analyse. Même signature que calculerTableauBord, plus `dimension`.
 * Renvoie { dimension, libelle, periode, colonnes, lignes, notes } ; chaque ligne :
 * { cle, libelle, <colonne>: nombre|texte|null, raisons: { <colonne>: raison } }.
 */
export function analyser({ dimension = "consultant", lignes = null, interets = null, supports = null, diffusions = null, demandes = null, versionsLues = true, periode = PERIODE_PAR_DEFAUT, aujourdhui = null } = {}) {
  const dim = DIMENSIONS[dimension] ? dimension : "consultant";
  const cle = PERIODES[periode] ? periode : PERIODE_PAR_DEFAUT;
  const debut = debutPeriode(cle, aujourdhui);
  const opps = lu(lignes) ? lignes : null;
  const ints = lu(interets) ? interets.filter((i) => dansPeriode(dateInteret(i), debut)) : null;
  const sups = lu(supports) ? supports.filter((s) => dansPeriode(s.genere_le, debut)) : null;
  const diffs = lu(diffusions) ? diffusions.filter((d) => dansPeriode(d.diffuse_le, debut)) : null;
  const dems = lu(demandes) ? demandes.filter((d) => dansPeriode(dateDemande(d), debut)) : null;
  const oppParId = opps ? new Map(opps.map((l) => [l.id, l])) : null;
  const colonnes = COLONNES_ANALYSE[dim];
  const notes = [];

  // Clé de regroupement d'un événement (null = impossible à rattacher).
  const parOpp = (f) => (e) => { const l = oppParId?.get(e.opportunite_id); return l ? f(l) : (oppParId ? "_orphelin" : null); };
  let cleInteret = null, cleSupport = null, cleDiffusion = null, cleOpportunite = null, cleDemande = null;
  const fonc = { consultant: (l) => l.consultantId || "_aucun", opportunite: (l) => l.id, strategie: (l) => l.strategie || "_inconnue" }[dim];
  if (fonc) { cleInteret = cleSupport = cleDiffusion = parOpp(fonc); cleOpportunite = fonc; }
  // Demande : même règle que « Demandes reçues » (canalLien.mjs) — absent ou inconnu → « page ».
  if (dim === "canal") { cleInteret = (i) => i.canal || "_inconnu"; cleDiffusion = (d) => d.canal || "_inconnu"; cleDemande = (d) => canalValide(d.canal); }
  if (dim === "periode") { cleInteret = (i) => moisDe(dateInteret(i)); cleSupport = (s) => moisDe(s.genere_le); cleDiffusion = (d) => moisDe(d.diffuse_le); cleOpportunite = (l) => moisDe(l.creeLe); }

  const groupes = new Map();
  const g = (k) => { if (!groupes.has(k)) groupes.set(k, { opps: [], ints: [], sups: [], diffs: [], dems: [] }); return groupes.get(k); };
  const verser = (liste, clef, champ) => { if (!liste || !clef) return; for (const e of liste) { const k = clef(e); if (k !== null && k !== undefined) g(k)[champ].push(e); } };
  if (opps && cleOpportunite) {
    for (const l of opps) {
      const k = cleOpportunite(l);
      if (k !== null && (dim !== "periode" || dansPeriode(l.creeLe, debut))) g(k).opps.push(l);
    }
  }
  verser(ints, cleInteret, "ints"); verser(sups, cleSupport, "sups"); verser(diffs, cleDiffusion, "diffs"); verser(dems, cleDemande, "dems");
  if (dim === "canal") for (const c of CANAUX_INTERET) g(c); // tous les canaux connus, même sans activité (vrai zéro)

  const libelleGroupe = (k, grp) => {
    if (k === "_orphelin") return "Opportunité non lue";
    if (dim === "consultant") return k === "_aucun" ? "Consultant non attribué" : (grp.opps[0]?.consultant || "Consultant");
    if (dim === "opportunite") { const l = grp.opps[0]; return l ? [l.reference, l.ville].filter(Boolean).join(" · ") : NON_DISPONIBLE; }
    if (dim === "strategie") return k === "_inconnue" ? "Stratégie non renseignée" : libelleStrategie(k);
    if (dim === "canal") return k === "_inconnu" ? "Canal non renseigné" : k === "page" ? LIBELLE_PAGE_DIRECT : (LIBELLES_CANAUX_INTERET[k] || k);
    return libelleMois(k);
  };

  const lignesAnalyse = [...groupes.entries()].map(([k, grp]) => {
    const raisons = {};
    const v = {};
    const nd = (col, raison) => { v[col] = null; raisons[col] = raison; };
    const nb = (col, source, calc) => { if (source === null) nd(col, "lecture"); else v[col] = calc(); };
    const a = (col) => colonnes.some((c) => c.cle === col);
    // « Nouvelles opportunités » : créées pendant la période.
    if (a("nouvelles")) nb("nouvelles", opps, () => grp.opps.filter((l) => dansPeriode(l.creeLe, debut)).length);
    if (a("supports")) nb("supports", sups, () => compteurs(grp.sups, []).supportsGeneres);
    if (a("diffusions")) {
      if (dim === "canal" && k === "page") nd("diffusions", "non_disponible"); // la page individuelle n'est pas un canal de diffusion
      else nb("diffusions", diffs, () => compteurs([], grp.diffs).diffusionsReelles);
    }
    const t = grp.ints;
    nb("interesses", ints, () => t.length);
    nb("qualifies", ints, () => compterEtape(t, "qualifies"));
    nb("rendezVous", ints, () => compterEtape(t, "rendezVous"));
    nb("reservations", ints, () => compterEtape(t, "reservations"));
    nb("convertis", ints, () => compterEtape(t, "convertis"));
    if (ints === null) nd("tauxConversion", "lecture");
    else if (t.length === 0) nd("tauxConversion", "sans_interesse");
    else v.tauxConversion = (compterEtape(t, "convertis") / t.length) * 100;
    if (dim === "canal") {
      nb("interesLies", ints, () => t.filter((i) => i.diffusion_id).length);
      if (k === "page") nd("interesParDiffusion", "non_disponible");
      else if (ints === null || diffs === null) nd("interesParDiffusion", "lecture");
      else if (grp.diffs.length === 0) nd("interesParDiffusion", "non_disponible");
      else v.interesParDiffusion = t.length / grp.diffs.length;
      // Demandes reçues : seuls les canaux qui ont un lien dédié (et la page) peuvent en recevoir ;
      // groupe, salon, autre → « non disponible » (une demande venue de là arrive en « Page / direct »).
      if (!CANAUX_DEMANDE.includes(k)) nd("demandes", "non_disponible");
      else nb("demandes", dems, () => grp.dems.length);
      // Demandes par diffusion : seulement avec des diffusions déclarées (> 0), jamais un taux inventé.
      if (v.demandes === null || v.demandes === undefined) nd("tauxDemandes", raisons.demandes === "lecture" ? "lecture" : "non_disponible");
      else if (v.diffusions === null || v.diffusions === undefined) nd("tauxDemandes", raisons.diffusions === "lecture" ? "lecture" : "sans_diffusion");
      else if (v.diffusions === 0) nd("tauxDemandes", "sans_diffusion");
      else v.tauxDemandes = v.demandes / v.diffusions;
      v.rang = rangCanal(k);
    }
    if (dim === "opportunite") {
      const l = grp.opps[0];
      if (l) v.statut = libelleStatut(l.statut); else nd("statut", "non_disponible");
    }
    for (const [col, statuts] of [["caPotentiel", STATUTS_CA_POTENTIEL], ["caReel", [STATUT_CA_REEL]]]) {
      if (!a(col)) continue;
      if (!opps || !versionsLues) { nd(col, "lecture"); continue; }
      const s = sommeHonoraires(grp.opps.filter((l) => statuts.includes(l.statut)));
      if (s.valeur === null) nd(col, "a_confirmer"); else v[col] = s.valeur;
    }
    return { cle: k, libelle: libelleGroupe(k, grp), ...v, raisons };
  });

  // Ordre initial : mois du plus récent au plus ancien ; sinon libellé alphabétique (l'écran retrie).
  if (dim === "periode") lignesAnalyse.sort((x, y) => String(y.cle).localeCompare(String(x.cle)));
  else if (dim === "canal") lignesAnalyse.sort((x, y) => x.rang - y.rang || x.libelle.localeCompare(y.libelle, "fr"));
  else lignesAnalyse.sort((x, y) => x.libelle.localeCompare(y.libelle, "fr"));

  if (dim === "canal") {
    notes.push("Le canal d'un intéressé est celui noté à sa saisie ; « dont liés à une diffusion » compte ceux rattachés à une diffusion précise. Sans diffusion pour un canal, « Intéressés par diffusion » est non disponible.");
    notes.push("Les supports, les nouvelles opportunités et le chiffre d'affaires n'ont pas de canal et ne figurent pas ici.");
    notes.push("« Demandes reçues » : formulaires de la page publique, rangés selon le lien utilisé (lien par réseau) ; le lien simple compte en « Page / direct ». Groupe, salon et autre n'ont pas de lien dédié. « Demandes par diffusion » n'est calculé que s'il y a au moins une diffusion déclarée sur le canal. « Convertis » : intéressés au statut « Converti », comme « Nouveaux clients ».");
    // État vide ≠ état inconnu : avant le suivi, une demande « page » ne dit pas d'où elle vient.
    if (debut === null || debut < DATE_SUIVI_PROVENANCE) {
      const anciennes = dems ? dems.filter((d) => { const j = jour(dateDemande(d)); return j !== null && j < DATE_SUIVI_PROVENANCE; }).length : 0;
      notes.push(`${TEXTE_SUIVI_PROVENANCE} : les demandes plus anciennes${anciennes > 0 ? ` (${anciennes} sur la période)` : ""}, et les intéressés créés à partir d'elles, sont comptés en « Page / direct » sans que l'on sache de quel réseau ils venaient.`);
    }
  }
  if (dim === "periode") notes.push("Le chiffre d'affaires n'est pas ventilé par mois : aucune date de conversion n'est enregistrée sur l'opportunité.");
  if (dim === "consultant") notes.push("Les intéressés, supports et diffusions sont rattachés au consultant de l'opportunité.");
  return { dimension: dim, libelle: DIMENSIONS[dim], periode: cle, libellePeriode: PERIODES[cle].libelle, colonnes, lignes: lignesAnalyse, notes };
}

/** Texte d'une cellule : nombre formaté, « — », « à confirmer » ou « non disponible ». */
export function texteCellule(ligne, colonne) {
  const val = ligne?.[colonne.cle];
  if (val === null || val === undefined) {
    const r = ligne?.raisons?.[colonne.cle];
    if (r === "non_disponible") return TEXTE_NON_DISPONIBLE;
    if (r === "a_confirmer") return A_CONFIRMER;
    return NON_DISPONIBLE;
  }
  if (colonne.type === "texte") return String(val);
  if (colonne.type === "euros") return nbsp(`${nf0.format(val)} €`);
  if (colonne.type === "pourcent") return nbsp(`${nf1.format(val)} %`);
  if (colonne.type === "decimal") return nbsp(nf1.format(val));
  return nbsp(nf0.format(val));
}

/**
 * Données des barres simples pour une colonne numérique : part = valeur ÷ maximum
 * (0 à 1), ou null quand la valeur est absente (pas de barre : on écrit la raison).
 */
export function donneesBarres(lignes, colonne) {
  const vals = lignes.map((l) => (typeof l[colonne.cle] === "number" ? l[colonne.cle] : null));
  const max = Math.max(0, ...vals.filter((x) => x !== null));
  return lignes.map((l, i) => ({
    cle: l.cle, libelle: l.libelle, valeur: vals[i], texte: texteCellule(l, colonne),
    part: vals[i] === null ? null : (max > 0 ? vals[i] / max : 0),
  }));
}

/** Colonnes numériques proposées pour les barres. */
export const colonnesBarres = (colonnes) => colonnes.filter((c) => c.type !== "texte");
