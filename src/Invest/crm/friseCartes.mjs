// src/Invest/crm/friseCartes.mjs — Vue « Frise & cartes » du CRM Clients.
// Projet crm-frise-cartes (tâches 1 à 3) ; regroupement en 4 phases depuis le projet crm-frise-4-phases, tâche 3.
//
// Module PUR : données et date du jour en paramètres, aucun accès Supabase, aucune horloge.
// Façade front : ./friseCartes.js.
//
// DEUX SOURCES, aucun recalcul parallèle :
// - les lignes de `lignesAvancement` (avancementVue.mjs), les mêmes que la vue Avancement : le retard, le blocage,
//   qui agit (`ouEnEstOn`), la prochaine action et son échéance, le conseiller, le budget et les alertes en viennent
//   tels quels. Un dossier « bloqué » sur une carte l'est aussi dans l'Avancement (même signal `signaux.bloquee`) ;
// - la phase et la mini-jauge viennent de `jaugePhase` (phasesCrm.mjs), calculées sur les données lues par
//   phasesChargement.js et réparties par sourcesPhases.mjs — les mêmes que le bloc « Jalons » de la fiche dossier.
// Ce module ne fait que REGROUPER (4 phases), RANGER (urgence) et COMPTER.
//
// ── Colonnes ────────────────────────────────────────────────────────────────
// 4 colonnes, dans l'ordre : Mission & stratégie · Recherche · Achat · Suivi (PHASES_CRM). Cas explicites, affichés
// seulement s'ils comptent un dossier, jamais perdus :
//   « Phase indéterminée »  données contradictoires (phaseDuDossier.indeterminee) ;
//   « Hors frise »          mission non signée ou signature non renseignée (phaseDuDossier.horsFrise) ;
//   « Phase non lisible »   une source des jalons n'a pas pu être lue (aucune phase inventée).
// Les dossiers clos ou abandonnés ne sont pas des cartes (archive : tâche 4) ; `exclus` les compte.

import { PHASES_CRM, jaugePhase, phaseDeLEtape } from "./phasesCrm.mjs";
import { pointsJauge } from "./jalonsCoches.mjs";
import { lignesAvancement } from "./avancementVue.mjs";
import { ouEnEstOn } from "./crmPresentation.mjs";
import { TEXTE_SANS_NUMERO } from "./crmTelephone.mjs";
// Tâche 2 : le lien « Appeler » vient de lienTelephone, le même service que le bandeau de la fiche client (« Fiche → »).
import { lienTelephone } from "./ficheOffres.mjs";

/** Les lignes attendues sont celles de lignesAvancement (même source que l'Avancement). */
export { lignesAvancement };

/** Les 4 colonnes de la frise, dans l'ordre des phases. */
export const COLONNES_PHASES = Object.freeze(PHASES_CRM.map((p) => Object.freeze({ cle: p.cle, numero: p.numero, libelle: p.libelle })));
/** Cas explicites, hors des 4 colonnes : affichés seulement s'ils comptent un dossier. */
export const CAS_EXPLICITES = Object.freeze([
  Object.freeze({ cle: "indeterminee", numero: null, libelle: "Phase indéterminée" }),
  Object.freeze({ cle: "hors_frise", numero: null, libelle: "Hors frise" }),
  Object.freeze({ cle: "illisible", numero: null, libelle: "Phase non lisible" }),
]);
/** Libellés d'état d'un jalon sur la carte ; « non renseigné » reste visible, jamais lu « fait ». */
export const ETAT_JALON_CARTE = Object.freeze({ fait: "fait", a_faire: "à faire", non_renseigne: "non renseigné", sans_objet: "sans objet" });

// ── Urgence ─────────────────────────────────────────────────────────────────
// Rang 0 = la plus urgente. « À traiter » = tout sauf « dans les temps » et « décalé » (avant sa date de reprise).
export const URGENCES = Object.freeze({
  bloque:          { cle: "bloque",          rang: 0, ton: "rouge",  libelle: "Bloqué" },
  retard:          { cle: "retard",          rang: 1, ton: "rouge",  libelle: "En retard" },
  sans_date:       { cle: "sans_date",       rang: 2, ton: "orange", libelle: "Sans date ou sans action" },
  a_clore:         { cle: "a_clore",         rang: 3, ton: "gris",   libelle: "Sans étape en cours" },
  dans_les_temps:  { cle: "dans_les_temps",  rang: 4, ton: "neutre", libelle: "Dans les temps" },
  // Tâche 3b : dossier décalé (statut « suspendu »). Avant la date de reprise : grisé, en FIN de colonne, hors
  // « à traiter ». À partir de la date : rappel rouge, compté dans « à traiter » et remonté avec les retards (sinon
  // personne ne le voit), mais toujours décalé (grisé) tant que le conseiller n'a pas cliqué « Reprendre ».
  decale_rappel:   { cle: "decale_rappel",   rang: 1, ton: "rouge",  libelle: "Reprise prévue atteinte" },
  decale:          { cle: "decale",          rang: 5, ton: "gris",   libelle: "Décalé" },
});

const joursEntre = (de, a) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);

/**
 * Jours de retard : ceux de la ligne (missionPilotee → lignesAvancement.retardJours) ; à défaut, depuis l'échéance
 * et `aujourdhui`. null si le dossier n'est pas en retard ou si rien ne permet de compter (jamais 0 inventé).
 */
export function joursDeRetard(ligne, aujourdhui) {
  if (!ligne?.signaux?.enRetard) return null;
  if (Number.isFinite(ligne.retardJours) && ligne.retardJours > 0) return ligne.retardJours;
  const e = ligne.echeance ? String(ligne.echeance).slice(0, 10) : null;
  if (e && aujourdhui) { const n = joursEntre(e, aujourdhui); if (n > 0) return n; }
  return null;
}

/** Tout est-il fini ? (toutes les étapes renseignées terminées ou non applicables) — pour « à clore ? ». */
const toutTermine = (l) => l.applicables > 0 && l.terminees === l.applicables;

/** Urgence d'un dossier en cours, à partir des seuls signaux de la ligne d'Avancement. */
export function urgenceCarte(ligne, aujourdhui) {
  const s = ligne?.signaux || {};
  // Décalé : l'état vient de etatDecalage (decalageDossier.mjs, via lignesAvancement), seule source.
  const dec = ligne?.decalage;
  if (dec?.decale) {
    if (dec.rappel) return { ...URGENCES.decale_rappel, jours: dec.depasseDeJours, badge: { libelle: dec.rappelLibelle, style: "plein", ton: "rouge" } };
    return { ...URGENCES.decale, badge: { libelle: "décalé", style: "pale", ton: "gris" } };
  }
  if (s.bloquee) return { ...URGENCES.bloque, badge: { libelle: "bloqué", style: "plein", ton: "rouge" } };
  if (s.enRetard) {
    const j = joursDeRetard(ligne, aujourdhui);
    return { ...URGENCES.retard, jours: j, badge: { libelle: j ? `en retard ${j} j` : "en retard", style: "pale", ton: "rouge" } };
  }
  if (!ligne?.etapeActuelle) {
    return { ...URGENCES.a_clore, badge: { libelle: toutTermine(ligne) ? "à clore ?" : "sans étape en cours", style: "pale", ton: "gris" } };
  }
  if (s.sansAction) return { ...URGENCES.sans_date, badge: { libelle: "sans action", style: "pale", ton: "orange" } };
  if (!ligne.echeance) return { ...URGENCES.sans_date, badge: { libelle: "sans date", style: "pale", ton: "orange" } };
  return { ...URGENCES.dans_les_temps, badge: null };
}

/** Ordre des cartes : urgence, puis retard le plus ancien, puis client, puis référence. */
export function comparerCartes(a, b) {
  return a.urgence.rang - b.urgence.rang
    || (b.urgence.jours ?? 0) - (a.urgence.jours ?? 0)
    // Décalés avant la date : la reprise la plus proche d'abord ; sans date en dernier.
    || String(a.decalage?.dateReprise ?? "9999").localeCompare(String(b.decalage?.dateReprise ?? "9999"))
    || String(a.client).localeCompare(String(b.client), "fr")
    || String(a.reference ?? "").localeCompare(String(b.reference ?? ""));
}

/**
 * Phase d'un dossier pour la frise : colonne (clé de phase ou cas explicite), mini-jauge et raison.
 * @param lu { donnees, lignes } de donneesPhasesParDossier, ou absent
 * @param illisible true si une source des jalons n'a pas pu être lue
 */
export function phaseCarte(lu, illisible = false) {
  if (illisible || !lu?.donnees) {
    return { colonne: "illisible", phase: null, jauge: null, points: null, jalonEnCours: null, raison: illisible ? "données des jalons illisibles" : "données des jalons absentes pour ce dossier" };
  }
  const j = jaugePhase(lu.donnees, lu.lignes || []);
  if (j.horsFrise) return { colonne: j.horsFrise.cle === "archive" ? "archive" : "hors_frise", phase: null, jauge: null, points: null, jalonEnCours: null, raison: `${j.horsFrise.libelle} (${j.raison})` };
  if (j.indeterminee || !j.phase) return { colonne: "indeterminee", phase: null, jauge: null, points: null, jalonEnCours: null, raison: j.raison };
  const enCours = j.jauge.jalonEnCours;
  return {
    colonne: j.phase.cle,
    phase: { cle: j.phase.cle, numero: j.phase.numero, libelle: j.phase.libelle },
    jauge: { atteints: j.jauge.atteints, total: j.jauge.total, jalons: j.jauge.jalons.map((x) => ({ cle: x.cle, libelle: x.libelle, etat: x.etat })) },
    points: pointsJauge(j.jauge.atteints, j.jauge.total),
    jalonEnCours: enCours ? { cle: enCours.cle, libelle: enCours.libelle, etat: enCours.etat, etatLibelle: ETAT_JALON_CARTE[enCours.etat] } : null,
    raison: j.raison,
    remarques: j.remarques ?? [],
  };
}

/**
 * Frise et cartes.
 * @param lignes     sortie de lignesAvancement (déjà filtrée par la barre d'outils : conseiller, Mes dossiers, recherche…)
 * @param clients    clients chargés par le CRM (numéro de téléphone seulement)
 * @param aujourdhui date ISO du jour
 * @param phases     { erreurs: string[], parDossier: Map dossierId → { donnees, lignes } } (sourcesPhases.mjs)
 * @returns {{ colonnes: object[], cas: object[], cartes: object[], total: number, aTraiter: number, exclus: number, erreursPhases: string[] }}
 *   Somme des colonnes et des cas = nombre de cartes. Les dossiers clos ou abandonnés ne sont pas des cartes.
 */
export function friseCartes({ lignes = [], clients = [], aujourdhui, phases = null } = {}) {
  const clientParId = new Map(clients.map((c) => [c.id, c]));
  const erreursPhases = phases?.erreurs ?? ["données des jalons non lues"];
  const illisible = erreursPhases.length > 0;
  const parDossier = phases?.parDossier instanceof Map ? phases.parDossier : new Map(Object.entries(phases?.parDossier ?? {}));
  const enCours = lignes.filter((l) => l?.enCours);
  const cartes = enCours.map((l) => {
    const oe = ouEnEstOn(l, aujourdhui);
    const urgence = urgenceCarte(l, aujourdhui);
    const telephoneBrut = String(clientParId.get(l.clientId)?.telephone ?? "").trim() || null;
    const appel = lienTelephone(telephoneBrut);
    const budget = l.besoin?.budget ?? null;
    const ph = phaseCarte(parDossier.get(l.dossierId), illisible);
    // Étape inconnue du parcours : aucune étape ouverte ni nommée (jamais une étape inventée).
    const etapeConnue = l.etapeActuelle?.cle && phaseDeLEtape(l.etapeActuelle.cle) ? l.etapeActuelle.cle : null;
    return {
      dossierId: l.dossierId, clientId: l.clientId, client: l.client, reference: l.reference ?? null,
      conseiller: l.conseiller ?? null, conseillerLibelle: l.conseiller ?? "conseiller non renseigné",
      budget, budgetLibelle: budget === null ? "budget non renseigné" : null,
      // Colonne de la frise : phase calculée par phaseDuDossier, ou cas explicite (jamais une phase par défaut).
      groupe: ph.colonne === "archive" ? "indeterminee" : ph.colonne,
      phase: ph.phase, jauge: ph.jauge, jaugePoints: ph.points, jalonEnCours: ph.jalonEnCours, raisonPhase: ph.raison, remarquesPhase: ph.remarques ?? [],
      // Étape en cours (= ligne.etapeActuelle, comme l'Avancement) : ouvre « Faire le point » ; null si aucune.
      etapeCle: etapeConnue,
      etape: etapeConnue ? oe.etape : "Étape non renseignée",
      quiDoitAgir: l.etapeActuelle ? (oe.main || "non renseigné") : null,
      action: oe.action,
      actionLibelle: oe.action ? `→ ${oe.action}` : "Aucune prochaine action — à écrire",
      echeance: oe.echeance,
      urgence,
      aTraiter: urgence.cle !== "dans_les_temps" && urgence.cle !== "decale",
      // Tâche 3b : carte grisée + « Décalé · reprise le JJ/MM/AAAA » (ou « date de reprise non renseignée »).
      decale: !!l.decalage?.decale,
      decalage: l.decalage?.decale ? { libelle: l.decalage.libelle, dateReprise: l.decalage.dateReprise, rappel: l.decalage.rappel, rappelLibelle: l.decalage.rappelLibelle, ton: l.decalage.ton } : null,
      blocages: l.blocages || [],
      appel, telephoneBrut, telephoneLibelle: appel ? null : TEXTE_SANS_NUMERO,
    };
  }).sort(comparerCartes);

  const compter = (def) => {
    const siennes = cartes.filter((c) => c.groupe === def.cle);
    return { ...def, nombre: siennes.length, aTraiter: siennes.filter((c) => c.aTraiter).length, cartes: siennes, traits: siennes.map((c) => ({ dossierId: c.dossierId, ton: c.urgence.ton })) };
  };
  const colonnes = COLONNES_PHASES.map(compter);
  const cas = CAS_EXPLICITES.map(compter).filter((c) => c.nombre > 0);
  return { colonnes, cas, cartes, total: cartes.length, aTraiter: cartes.filter((c) => c.aTraiter).length, exclus: lignes.length - enCours.length, erreursPhases };
}

/** Cartes d'une colonne ou d'un cas (« tous » = toutes). */
export function cartesDuGroupe(cartes = [], cle = "tous") {
  return !cle || cle === "tous" ? cartes : cartes.filter((c) => c.groupe === cle);
}

// ── « Faire le point » depuis la carte (tâche 2) ───────────────────────────
/**
 * Geste passé à PanneauEtape (`gesteInitial`) pour ouvrir « Faire le point » d'emblée. « Prochaine action » existe dans
 * tous les statuts et ouvre le formulaire avec le statut ACTUEL de l'étape (aucun changement de statut présélectionné,
 * cf. ouvertureDepuisGeste dans dossiers/transitions.mjs) ; seul le champ « prochaine action » est mis en avant.
 */
export const GESTE_FAIRE_LE_POINT = "prochaine_action";

/**
 * Ce que le panneau latéral ouvre pour une carte : le dossier, son étape en cours (jamais une étape inventée : null
 * quand le dossier n'en a pas — le chemin dit alors « choisissez une étape ») et le geste qui ouvre « Faire le point ».
 * `n` (compteur de l'appelant) rejoue l'ouverture à chaque clic. Une seule carte ouverte à la fois : c'est un objet,
 * pas une liste.
 */
export function ouvrirFaireLePoint(carte, n = 1) {
  if (!carte?.dossierId) return null;
  const etape = carte.etapeCle ?? null;
  return {
    dossierId: carte.dossierId, clientId: carte.clientId ?? null, client: carte.client ?? null, reference: carte.reference ?? null,
    enCours: true, // une carte = un dossier en cours (les dossiers clos ne sont jamais des cartes)
    etape,
    gesteInitial: etape ? { etape, geste: GESTE_FAIRE_LE_POINT, n } : null,
  };
}

/** Infobulle de « Pas de numéro » : le texte brut quand il existe mais n'est pas composable, sinon « non renseigné ». */
export function infobulleSansNumero(carte) {
  return carte?.telephoneBrut ? `Numéro inutilisable : « ${carte.telephoneBrut} »` : "Téléphone non renseigné";
}
