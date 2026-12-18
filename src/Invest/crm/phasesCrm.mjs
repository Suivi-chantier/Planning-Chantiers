// src/Invest/crm/phasesCrm.mjs — Les 4 phases et les 15 jalons du CRM Clients (projet crm-frise-4-phases, tâche 1).
//
// Module PUR : aucune dépendance Supabase, aucune horloge, aucun effet de bord. Les données du dossier arrivent en
// paramètre (`donnees`), ainsi que les jalons cochés à la main (`jalonsCoches` : lignes de invest_dossier_jalons, tâche 2 ;
// préparation d'un cochage : ./jalonsCoches.mjs). Façade front : ./phasesCrm.js. La frise n'est pas encore branchée (tâche 3).
//
// Référence : docs/projets/crm-frise-4-phases.md (phases, jalons et libellés validés par Matthieu le 17/12/2026).
//
// ── États d'un jalon ────────────────────────────────────────────────────────
//   fait           une donnée existante le prouve (ou le conseiller l'a coché) ; `source` et `date` disent laquelle ;
//   a_faire        une donnée existante dit qu'il n'est pas atteint (ex. étape correspondante « à venir ») ;
//   non_renseigne  aucune donnée fiable ne permet de le dire : il faudra le cocher à la main. JAMAIS lu « fait » ;
//   sans_objet     l'étape correspondante est « non applicable » : le jalon ne bloque pas la sortie de phase.
//
// ── Règles de lecture (une impossibilité reste visible) ─────────────────────
// - Jalon « fin d'étape » (Documents reçus, Analyse faite, Stratégie validée) : l'étape du parcours du même nom
//   terminée = fait ; non applicable = sans objet ; tout autre statut = à faire ; ligne absente = non renseigné.
// - Jalon « intermédiaire » (tous les autres) : preuves précises (onglets Acquisition / Financement, document, bien,
//   tâche modèle cochée et datée) ; l'étape qui le contient terminée = fait ; l'étape qui le
//   contient « à venir » = à faire ; étape en cours sans preuve = non renseigné (à cocher).
// - Tâches : seules les tâches modèles dont l'intitulé NOMME le jalon comptent, et seulement si elles sont « faite »
//   avec une date (completed_at). Une tâche cochée sans date vient de la reprise en masse : elle ne prouve rien (cas
//   réel : « Archiver l'acte » coché sur un dossier encore en Recherche).
// - Projet tombé : si la Recherche n'est plus terminée (retour à la recherche), les preuves d'un projet précédent
//   (tâches, offre du bien) ne comptent plus pour Offre acceptée, Compromis et la phase Achat.
//   Une acquisition abandonnée (`abandon_le`) ne compte jamais.
// - Compromis signé : rangé en phase Recherche, alors que l'étape du parcours qui le porte est « Acquisition »
//   (après Financement). Les étapes ne sont pas réécrites : seule la lecture change.
//
// ── Phase d'un dossier ──────────────────────────────────────────────────────
// Dossier clos / abandonné : hors frise (archive). Mission non signée : hors frise (avant la frise).
// Sinon : phase qui suit la dernière phase dont le jalon de sortie est atteint (fait ou sans objet). Une sortie
// « non renseignée » suivie d'une sortie atteinte est franchie (le jalon reste affiché « non renseigné ») ; une
// sortie « à faire » suivie d'une sortie atteinte = données contradictoires → « phase indéterminée ».
// La phase Suivi ne se quitte que par la clôture manuelle avec motif (statut du dossier), pas par un jalon.

import { ETAPES_PARCOURS, STATUTS_DOSSIER } from "../dossiers/parcours.mjs";
import { lireTravaux, lireTransmission, statutCondition, offreAcceptee, statutBien } from "../dossiers/offre2Vue.mjs";
import { CATEGORIE_ACTE } from "../dossiers/signatureNotaire.mjs";

export const ETATS_JALON = Object.freeze({
  fait: "Fait",
  a_faire: "À faire",
  non_renseigne: "Non renseigné",
  sans_objet: "Sans objet",
});
const ATTEINT = new Set(["fait", "sans_objet"]);

// ── Les 4 phases, les 15 jalons (libellés identiques au fichier projet) ────
// `etapes` : étapes du parcours (ETAPES_PARCOURS) rattachées à la phase — chaque clé dans exactement une phase.
// `sources` : d'où vient le jalon, en clair (documentation et compte rendu).
export const PHASES_CRM = Object.freeze([
  Object.freeze({
    cle: "mission_strategie", numero: 1, libelle: "Mission & stratégie",
    etapes: ["signature", "collecte", "documents", "analyse", "strategie"],
    jalons: Object.freeze([
      { cle: "mission_signee", libelle: "Mission signée", sources: ["Lettre de mission « signée » (date de signature)", "étape Signature terminée"] },
      { cle: "documents_recus", libelle: "Documents reçus", sources: ["étape Documents terminée"] },
      { cle: "analyse_faite", libelle: "Analyse faite", sources: ["étape Analyse terminée"] },
      { cle: "strategie_validee", libelle: "Stratégie validée", sources: ["étape Stratégie terminée"] },
    ]),
    sortie: Object.freeze({ type: "jalon", jalon: "strategie_validee", libelle: "Stratégie validée" }),
  }),
  Object.freeze({
    cle: "recherche", numero: 2, libelle: "Recherche",
    etapes: ["recherche", "opportunites"],
    jalons: Object.freeze([
      { cle: "visites", libelle: "Visites", sources: ["bien de la recherche « visité »", "étape Recherche terminée"] },
      { cle: "projet_presente", libelle: "Projet présenté", sources: ["bien montré au client (espace client)", "tâche « Envoyer le dossier de présentation » faite et datée", "étape Opportunités terminée"] },
      { cle: "offre_acceptee", libelle: "Offre acceptée", sources: ["onglet Acquisition : offre acceptée le", "bien retenu dont l'offre d'achat est « Acceptée »", "étape Acquisition terminée"] },
      { cle: "compromis_signe", libelle: "Compromis signé", sources: ["onglet Acquisition : compromis signé le", "tâche « Archiver le compromis dans le Drive » ou « Suivre la signature du compromis » faite et datée", "étape Acquisition terminée"] },
    ]),
    sortie: Object.freeze({ type: "jalon", jalon: "compromis_signe", libelle: "Compromis signé" }),
  }),
  Object.freeze({
    cle: "achat", numero: 3, libelle: "Achat",
    etapes: ["financement", "structuration", "acquisition"],
    jalons: Object.freeze([
      { cle: "dossier_bancaire", libelle: "Dossier bancaire", sources: ["onglet Financement : dossier « prêt » ou « transmis »", "tâche « Constituer le dossier bancaire » faite et datée", "étape Financement terminée"] },
      { cle: "offre_pret", libelle: "Offre de prêt", sources: ["onglet Financement : une banque en « offre reçue » ou « offre acceptée »", "étape Financement terminée"] },
      { cle: "conditions_levees", libelle: "Conditions levées", sources: ["onglet Acquisition : toutes les conditions suspensives levées (ou non applicables)", "onglet Acquisition : acte signé le", "étape Acquisition terminée"] },
      { cle: "acte_signe", libelle: "Acte signé", sources: ["document « Acte authentique » (geste Signature chez le notaire)", "onglet Acquisition : acte signé le", "étape Acquisition terminée"] },
    ]),
    sortie: Object.freeze({ type: "jalon", jalon: "acte_signe", libelle: "Acte signé" }),
  }),
  Object.freeze({
    cle: "suivi", numero: 4, libelle: "Suivi",
    etapes: ["suivi"],
    jalons: Object.freeze([
      { cle: "travaux", libelle: "Travaux", sources: ["onglet Acquisition : fin des travaux", "mode de travaux « Pas de travaux » (sans objet)"] },
      { cle: "mise_en_location", libelle: "Mise en location", sources: ["dossier transmis pour mise en location / gestion (date)"] },
      { cle: "bien_loue", libelle: "Bien loué", sources: ["onglet Acquisition : mise en location le (stade « En location »)"] },
    ]),
    sortie: Object.freeze({ type: "cloture_manuelle", jalon: null, libelle: "Clôture manuelle avec motif" }),
  }),
]);

export const JALONS_CRM = Object.freeze(PHASES_CRM.flatMap((p) => p.jalons.map((j) => Object.freeze({ ...j, phase: p.cle }))));

/** Phase qui porte une étape du parcours (clé de ETAPES_PARCOURS) ; null si inconnue. */
export function phaseDeLEtape(cleEtape) {
  return PHASES_CRM.find((p) => p.etapes.includes(cleEtape)) ?? null;
}

// Cas hors frise et phase indéterminée (objets explicites, jamais une phase par défaut).
export const HORS_FRISE = Object.freeze({
  archive: { cle: "archive", libelle: "Hors frise — dossier clos ou abandonné (archive)" },
  mission_non_signee: { cle: "mission_non_signee", libelle: "Hors frise — mission non signée" },
  mission_non_renseignee: { cle: "mission_non_renseignee", libelle: "Hors frise — signature de la mission non renseignée" },
});
export const PHASE_INDETERMINEE = Object.freeze({ cle: "indeterminee", libelle: "Phase indéterminée" });

// Intitulés exacts des tâches modèles qui nomment un jalon (invest_mission_actions.action_title).
export const TACHES_JALONS = Object.freeze({
  projet_presente: ["Envoyer le dossier de présentation"],
  compromis_signe: ["Archiver le compromis dans le Drive", "Suivre la signature du compromis"],
  dossier_bancaire: ["Constituer le dossier bancaire"],
});
// Ancienne étape client (invest_clients.etape, gardée dans invest_dossiers.reprise.client_etape) : NE PROUVE AUCUN
// JALON. Décision de Matthieu du 17/12/2026 (« NON, en effet, Loris et Léo et Léa le dossier n'a pas abouti, manque
// de financement ») : les positions 9 à 13 de la reprise du 30/09/2026 ne prouvent pas le compromis signé.
//
// Phase Suivi (décision de Matthieu du 17/12/2026 : « Il faut dissocier la signature notaire de la possible date de
// mise en location ») : Travaux, Mise en location et Bien loué ne sont JAMAIS déduits de l'acte signé, de l'acquisition
// terminée ni de l'étape Suivi terminée — seulement de leur propre donnée (fin des travaux, date de transmission saisie
// à la main dans « Transmission », date de mise en location de l'onglet Acquisition), sinon cochés à la main.

// ── Lecture des données ─────────────────────────────────────────────────────
const jour = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const liste = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
const plusRecente = (dates) => dates.filter(Boolean).sort().at(-1) ?? null;
const plusAncienne = (dates) => dates.filter(Boolean).sort()[0] ?? null;

const fait = (source, date = null) => ({ etat: "fait", source, date: date ?? null });
const aFaire = (source) => ({ etat: "a_faire", source, date: null });
const nonRenseigne = (source) => ({ etat: "non_renseigne", source, date: null });
const sansObjet = (source) => ({ etat: "sans_objet", source, date: null });

function contexte(donnees = {}) {
  const dossier = donnees.dossier ?? {};
  const etapes = liste(donnees.etapes).filter((e) => !e.operation_id && (!dossier.id || !e.dossier_id || e.dossier_id === dossier.id));
  const etape = (cle) => etapes.find((e) => e.etape === cle) ?? null;
  const acquisitions = liste(donnees.acquisitions).filter((a) => !jour(a.abandon_le));
  const recherche = etape("recherche");
  // Projet précédent effacé par un retour à la recherche : la Recherche n'est plus terminée.
  const projetCourantPossible = !!recherche && ["terminee", "non_applicable"].includes(recherche.statut);
  return { dossier, etape, acquisitions, projetCourantPossible, donnees };
}

const libelleEtape = (cle) => ETAPES_PARCOURS.find((e) => e.cle === cle)?.libelle ?? cle;

/** Jalon « fin d'étape » : l'étape du même nom fait foi. */
function finEtape(ctx, cle) {
  const e = ctx.etape(cle);
  const nom = `étape ${libelleEtape(cle)}`;
  if (!e) return nonRenseigne(`${nom} absente du dossier`);
  if (e.statut === "terminee") return fait(`${nom} terminée`, jour(e.date_fin));
  if (e.statut === "non_applicable") return sansObjet(`${nom} non applicable`);
  return aFaire(`${nom} ${e.statut === "a_venir" ? "à venir" : "pas terminée"}`);
}

/** Repli « intermédiaire » : l'étape qui contient le jalon (terminée = fait, à venir = à faire, sinon à cocher). */
function repliEtape(ctx, cle) {
  const e = ctx.etape(cle);
  const nom = `étape ${libelleEtape(cle)}`;
  if (!e) return nonRenseigne(`${nom} absente du dossier — à cocher`);
  if (e.statut === "terminee") return fait(`${nom} terminée`, jour(e.date_fin));
  if (e.statut === "a_venir") return aFaire(`${nom} à venir`);
  if (e.statut === "non_applicable") return sansObjet(`${nom} non applicable`);
  return nonRenseigne(`${nom} en cours, aucune donnée ne le dit — à cocher`);
}

function tacheDatee(ctx, cleJalon) {
  const titres = TACHES_JALONS[cleJalon] ?? [];
  const faites = liste(ctx.donnees.taches)
    .filter((t) => titres.includes(String(t.action_title ?? "").trim()) && t.status === "fait" && jour(t.completed_at));
  if (!faites.length) return null;
  const d = plusRecente(faites.map((t) => jour(t.completed_at)));
  return fait(`tâche « ${faites.find((t) => jour(t.completed_at) === d).action_title} » faite`, d);
}

function dateAcquisition(ctx, colonne) {
  return plusRecente(ctx.acquisitions.map((a) => jour(a[colonne])));
}

// ── Lecture de chaque jalon ─────────────────────────────────────────────────
const LECTEURS = {
  mission_signee(ctx) {
    const d = ctx.dossier;
    if (d.lettre_mission_statut === "signee") return fait("lettre de mission signée", jour(d.lettre_mission_signee_le));
    const sig = ctx.etape("signature");
    if (sig?.statut === "terminee") return fait("étape Signature terminée", jour(sig.date_fin));
    if (["a_emettre", "envoyee"].includes(d.lettre_mission_statut)) return aFaire(`lettre de mission « ${d.lettre_mission_statut === "envoyee" ? "envoyée" : "à émettre"} »`);
    return nonRenseigne("lettre de mission au statut inconnu et étape Signature non terminée");
  },
  documents_recus: (ctx) => finEtape(ctx, "documents"),
  analyse_faite: (ctx) => finEtape(ctx, "analyse"),
  strategie_validee: (ctx) => finEtape(ctx, "strategie"),

  visites(ctx) {
    const props = liste(ctx.donnees.propositions);
    // Bien « visité », ou bien dont la date de visite est notée (visite_le, fiche client tâche 5 : un bien visité puis
    // retenu ou refusé reste visité). Date retenue : la PREMIÈRE visite (décision de Matthieu) — visite_le, sinon la
    // date de proposition (biens notés « visité » avant que la date de visite existe).
    const visitees = props.filter((p) => statutBien(p.statut) === "visite" || jour(p.visite_le));
    if (visitees.length) return fait("bien de la recherche « visité »", plusAncienne(visitees.map((p) => jour(p.visite_le) || jour(p.date_proposition))));
    return repliEtape(ctx, "recherche");
  },
  projet_presente(ctx) {
    const montres = liste(ctx.donnees.propositions).filter((p) => p.montrer_client === true);
    if (montres.length) return fait("bien montré au client (espace client)", plusRecente(montres.map((p) => jour(p.date_proposition))));
    return tacheDatee(ctx, "projet_presente") ?? repliEtape(ctx, "opportunites");
  },
  offre_acceptee(ctx) {
    const d = dateAcquisition(ctx, "offre_acceptee_le");
    if (d) return fait("onglet Acquisition : offre acceptée", d);
    if (ctx.projetCourantPossible) {
      const retenues = liste(ctx.donnees.propositions).filter((p) => statutBien(p.statut) === "retenu");
      const acceptee = retenues.find((p) => offreAcceptee(p.bien?.visite_data?.offre_achat?.statut));
      if (acceptee) return fait("bien retenu, offre d'achat « Acceptée » (fiche du bien, sans date)");
    }
    return repliEtape(ctx, "acquisition");
  },
  compromis_signe(ctx) {
    const d = dateAcquisition(ctx, "compromis_signe_le");
    if (d) return fait("onglet Acquisition : compromis signé", d);
    if (ctx.projetCourantPossible) {
      const t = tacheDatee(ctx, "compromis_signe");
      if (t) return t;
    }
    return repliEtape(ctx, "acquisition");
  },

  dossier_bancaire(ctx) {
    const f = ctx.donnees.financement;
    if (f && ["pret", "transmis"].includes(f.dossier_statut)) return fait(`onglet Financement : dossier « ${f.dossier_statut === "pret" ? "prêt" : "transmis"} »`, jour(f.transmis_le));
    if (ctx.projetCourantPossible) { const t = tacheDatee(ctx, "dossier_bancaire"); if (t) return t; }
    return repliEtape(ctx, "financement");
  },
  offre_pret(ctx) {
    const banques = liste(ctx.donnees.banques);
    const offres = banques.filter((b) => ["offre_recue", "offre_acceptee"].includes(b.statut));
    if (offres.length) return fait("onglet Financement : offre de prêt reçue", plusRecente(offres.map((b) => jour(b.reponse_le))));
    const r = repliEtape(ctx, "financement");
    if (r.etat === "non_renseigne" && banques.length && banques.every((b) => ["refus", "abandon"].includes(b.statut))) {
      return aFaire("onglet Financement : toutes les banques ont refusé ou abandonné");
    }
    return r;
  },
  conditions_levees(ctx) {
    const acte = dateAcquisition(ctx, "acte_signe_le");
    if (acte) return fait("onglet Acquisition : acte signé (conditions levées)", acte);
    for (const a of ctx.acquisitions) {
      const conds = liste(a.conditions_suspensives).filter((c) => String(c.libelle ?? "").trim());
      if (jour(a.compromis_signe_le) && conds.length && conds.every((c) => ["levee", "na"].includes(statutCondition(c)))) {
        return fait("onglet Acquisition : conditions suspensives toutes levées", plusRecente(conds.map((c) => jour(c.levee_le))));
      }
    }
    return repliEtape(ctx, "acquisition");
  },
  acte_signe(ctx) {
    const actes = liste(ctx.donnees.pieces).filter((p) => p.categorie === CATEGORIE_ACTE && p.statut !== "sans_objet");
    if (actes.length) return fait("document « Acte authentique »", plusRecente(actes.map((p) => jour(p.recu_le))));
    const d = dateAcquisition(ctx, "acte_signe_le");
    if (d) return fait("onglet Acquisition : acte signé", d);
    return repliEtape(ctx, "acquisition");
  },

  travaux(ctx) {
    const acq = ctx.acquisitions.find((a) => jour(a.travaux_fin_le)) ?? ctx.acquisitions[0] ?? null;
    const t = lireTravaux({ acquisition: acq, suivi: ctx.dossier.suivi_offre2 ?? null });
    if (t.etat === "termine") return fait("onglet Acquisition : fin des travaux", t.fin);
    if (t.etat === "na") return sansObjet("pas de travaux");
    if (t.etat === "cours") return aFaire("travaux en cours");
    return repliSuivi(ctx, t.etat === "avenir" ? "travaux prévus, pas terminés" : null);
  },
  mise_en_location(ctx) {
    const tr = lireTransmission(ctx.dossier.suivi_offre2 ?? null);
    if (tr.date) return fait("dossier transmis pour mise en location / gestion", tr.date);
    return repliSuivi(ctx, null);
  },
  bien_loue(ctx) {
    const d = dateAcquisition(ctx, "mise_location_le");
    if (d) return fait("onglet Acquisition : mise en location (en location)", d);
    return repliSuivi(ctx, null);
  },
};

/** Jalons du Suivi : seule l'étape Suivi « à venir » dit « à faire » ; une étape terminée ne prouve ni travaux ni location. */
function repliSuivi(ctx, raisonAFaire) {
  const e = ctx.etape("suivi");
  if (raisonAFaire) return aFaire(raisonAFaire);
  if (e?.statut === "a_venir") return aFaire("étape Suivi à venir");
  return nonRenseigne("aucune donnée de suivi saisie — à cocher");
}

/**
 * Jalons cochés à la main (tâche 2) : lignes de public.invest_dossier_jalons
 * { jalon, etat: fait | sans_objet | annule, date_jalon, commentaire } (ancienne forme { jalon, coche_le } acceptée).
 * Une clé inconnue est ignorée ; une case décochée (etat « annule ») ne compte plus.
 */
function cochesParJalon(jalonsCoches) {
  const m = new Map();
  for (const c of liste(jalonsCoches)) {
    const cle = c.jalon ?? c.cle;
    if ((c.etat ?? "fait") === "annule") continue;
    if (JALONS_CRM.some((j) => j.cle === cle)) m.set(cle, c);
  }
  return m;
}
function lireCoche(coche) {
  if (coche.etat === "sans_objet") return sansObjet("marqué « sans objet » à la main");
  return fait("coché à la main", jour(coche.date_jalon ?? coche.coche_le));
}

/**
 * État de chacun des 15 jalons.
 * @param donnees  { dossier, etapes, taches, pieces, propositions (avec `bien`), acquisitions, financement, banques }
 * @param jalonsCoches lignes de invest_dossier_jalons (jalons cochés à la main)
 * @returns objet indexé par clé de jalon : { cle, libelle, phase, etat, etatLibelle, source, date, automatique }
 */
export function jalonsDuDossier(donnees = {}, jalonsCoches = []) {
  const ctx = contexte(donnees);
  const coches = cochesParJalon(jalonsCoches);
  const res = {};
  for (const j of JALONS_CRM) {
    const auto = LECTEURS[j.cle](ctx);
    const coche = coches.get(j.cle);
    // Un jalon déjà atteint par les données (fait ou sans objet) garde sa source : la case à la main ne s'y applique pas.
    const manuel = coche && !ATTEINT.has(auto.etat) ? coche : null;
    const lu = manuel ? { ...lireCoche(manuel), avantCoche: auto } : auto;
    res[j.cle] = { cle: j.cle, libelle: j.libelle, phase: j.phase, ...lu, etatLibelle: ETATS_JALON[lu.etat], automatique: auto,
      manuel: manuel ? { etat: manuel.etat ?? "fait", date: jour(manuel.date_jalon ?? manuel.coche_le), commentaire: manuel.commentaire ?? null } : null };
  }
  return res;
}

/**
 * Phase courante d'un dossier.
 * @returns {{ phase: object|null, horsFrise: object|null, indeterminee: boolean, raison: string, remarques: string[], jalons: object }}
 */
export function phaseDuDossier(donnees = {}, jalonsCoches = []) {
  const d = donnees.dossier ?? {};
  const jalons = jalonsDuDossier(donnees, jalonsCoches);
  const base = { phase: null, horsFrise: null, indeterminee: false, remarques: [], jalons };
  if (["clos", "abandonne"].includes(d.statut)) {
    return { ...base, horsFrise: HORS_FRISE.archive, raison: `dossier « ${STATUTS_DOSSIER[d.statut]} »${d.motif_cloture ? ` — ${d.motif_cloture}` : ""}` };
  }
  const m = jalons.mission_signee;
  if (m.etat === "a_faire") return { ...base, horsFrise: HORS_FRISE.mission_non_signee, raison: m.source };
  if (m.etat === "non_renseigne") return { ...base, horsFrise: HORS_FRISE.mission_non_renseignee, raison: m.source };

  const sorties = PHASES_CRM.filter((p) => p.sortie.type === "jalon").map((p) => ({ phase: p, jalon: jalons[p.sortie.jalon] }));
  let derniere = -1;
  sorties.forEach((s, i) => { if (ATTEINT.has(s.jalon.etat)) derniere = i; });
  const remarques = [];
  for (let i = 0; i < derniere; i += 1) {
    const s = sorties[i];
    if (s.jalon.etat === "a_faire") {
      return { ...base, indeterminee: true, phase: null,
        raison: `${PHASE_INDETERMINEE.libelle} : « ${s.jalon.libelle} » est à faire (${s.jalon.source}) alors que « ${sorties[derniere].jalon.libelle} » est fait (${sorties[derniere].jalon.source})` };
    }
    if (s.jalon.etat === "non_renseigne") remarques.push(`« ${s.jalon.libelle} » non renseigné, dépassé par « ${sorties[derniere].jalon.libelle} »`);
  }
  const phase = PHASES_CRM[derniere + 1];
  const raison = derniere < 0 ? `sortie « ${sorties[0].jalon.libelle} » pas atteinte` : `« ${sorties[derniere].jalon.libelle} » atteint`;
  return { ...base, phase, raison, remarques };
}

/**
 * Mini-jauge de la phase courante : jalons de la phase, nombre atteints, jalon en cours nommé
 * (premier jalon ni fait ni sans objet ; null si tous sont atteints).
 */
export function jaugePhase(donnees = {}, jalonsCoches = []) {
  const p = phaseDuDossier(donnees, jalonsCoches);
  if (!p.phase) return { ...p, jauge: null };
  const items = p.phase.jalons.map((j) => p.jalons[j.cle]);
  const enCours = items.find((j) => !ATTEINT.has(j.etat)) ?? null;
  return {
    ...p,
    jauge: {
      phase: p.phase.cle, libelle: p.phase.libelle, jalons: items,
      atteints: items.filter((j) => ATTEINT.has(j.etat)).length, total: items.length,
      jalonEnCours: enCours ? { cle: enCours.cle, libelle: enCours.libelle, etat: enCours.etat } : null,
      nonRenseignes: items.filter((j) => j.etat === "non_renseigne").map((j) => j.libelle),
    },
  };
}
