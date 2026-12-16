// src/Invest/crm/friseCartes.mjs — Vue « Frise & cartes » du CRM Clients (projet crm-frise-cartes, tâche 1).
//
// Module PUR : données et date du jour en paramètres, aucun accès Supabase, aucune horloge.
// Façade front : ./friseCartes.js.
//
// SOURCE OBLIGATOIRE : les lignes de `lignesAvancement` (avancementVue.mjs), les mêmes que la vue Avancement.
// L'étape, le retard, le blocage, qui doit agir (`ouEnEstOn`), la prochaine action, le budget et les alertes en
// viennent tels quels : ce module ne fait que REGROUPER (grandes étapes), RANGER (urgence) et COMPTER.
// Un dossier « bloqué » sur une carte l'est aussi dans l'Avancement (même signal `signaux.bloquee`).
//
// ── Regroupement des 11 étapes du parcours en 7 grandes étapes ──────────────
// Choisi à partir de ETAPES_PARCOURS (parcours.mjs) et des jalons Offre 2 / Offre 3 (offres.mjs), dans l'ordre
// RÉEL du parcours (Recherche, n° 6, vient avant Opportunités, n° 7) :
//   1 Collecte         signature, collecte, documents   (jalons Offre 3 « Collecte », Offre 2 « Projet » / « Documents »)
//   2 Stratégie        analyse, strategie                (jalons Offre 3 « Analyse » + « Stratégie » ; audit patrimonial)
//   3 Recherche        recherche
//   4 Opportunités     opportunites
//   5 Financement      financement
//   6 Acquisition      structuration, acquisition        (jalon « Acquisition » des deux offres, hors suivi)
//   7 Après signature  suivi
// Chaque clé d'étape tombe dans exactement un groupe (vérifié par scripts/verif-crm-frise-cartes.mjs). Le jalon
// « Rapport & restitution » et le « Cadrage » de l'Offre 3 ne sont pas des étapes : un dossier dans cet entre-deux
// n'a pas d'étape active et apparaît dans le groupe « Étape non renseignée » (jamais perdu, jamais « dans les temps »).
// Un dossier dont l'étape courante est absente ou inconnue va dans ce même groupe, affiché dès qu'il compte un dossier.

import { ETAPES_PARCOURS } from "../dossiers/parcours.mjs";
import { lignesAvancement } from "./avancementVue.mjs";
import { ouEnEstOn } from "./crmPresentation.mjs";
import { TEXTE_SANS_NUMERO } from "./crmTelephone.mjs";
// Tâche 2 : le lien « Appeler » vient de lienTelephone, le même service que le bandeau de la fiche client (« Fiche → »).
import { lienTelephone } from "./ficheOffres.mjs";

/** Les lignes attendues sont celles de lignesAvancement (même source que l'Avancement). */
export { lignesAvancement };

export const GRANDES_ETAPES = Object.freeze([
  { cle: "collecte", numero: 1, libelle: "Collecte", etapes: ["signature", "collecte", "documents"] },
  { cle: "strategie", numero: 2, libelle: "Stratégie", etapes: ["analyse", "strategie"] },
  { cle: "recherche", numero: 3, libelle: "Recherche", etapes: ["recherche"] },
  { cle: "opportunites", numero: 4, libelle: "Opportunités", etapes: ["opportunites"] },
  { cle: "financement", numero: 5, libelle: "Financement", etapes: ["financement"] },
  { cle: "acquisition", numero: 6, libelle: "Acquisition", etapes: ["structuration", "acquisition"] },
  { cle: "apres_signature", numero: 7, libelle: "Après signature", etapes: ["suivi"] },
]);
export const GROUPE_NON_RENSEIGNE = Object.freeze({ cle: "non_renseignee", numero: null, libelle: "Étape non renseignée", etapes: [] });

/** Grande étape d'une clé d'étape du parcours ; null si la clé est absente ou inconnue. */
export function grandeEtapeDe(cleEtape) {
  return GRANDES_ETAPES.find((g) => g.etapes.includes(cleEtape)) ?? null;
}

// ── Urgence ─────────────────────────────────────────────────────────────────
// Rang 0 = la plus urgente. « À traiter » = tout sauf « dans les temps ».
export const URGENCES = Object.freeze({
  bloque:          { cle: "bloque",          rang: 0, ton: "rouge",  libelle: "Bloqué" },
  retard:          { cle: "retard",          rang: 1, ton: "rouge",  libelle: "En retard" },
  sans_date:       { cle: "sans_date",       rang: 2, ton: "orange", libelle: "Sans date ou sans action" },
  a_clore:         { cle: "a_clore",         rang: 3, ton: "gris",   libelle: "Sans étape en cours" },
  dans_les_temps:  { cle: "dans_les_temps",  rang: 4, ton: "neutre", libelle: "Dans les temps" },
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
    || String(a.client).localeCompare(String(b.client), "fr")
    || String(a.reference ?? "").localeCompare(String(b.reference ?? ""));
}

// ── Mini-frise d'un dossier ─────────────────────────────────────────────────
const FINIES = new Set(["terminee", "non_applicable"]);
/**
 * Un trait par grande étape : « en_cours » (le groupe de l'étape courante), « passee » (toutes ses étapes
 * renseignées sont terminées ou non applicables, au moins une terminée), sinon « a_venir ».
 */
export function miniFrise(ligne, groupeCourant) {
  const parCle = new Map((ligne?.cellules || []).map((c) => [c.etape, c]));
  return GRANDES_ETAPES.map((g) => {
    if (groupeCourant && g.cle === groupeCourant.cle) return { cle: g.cle, libelle: g.libelle, etat: "en_cours" };
    const presentes = g.etapes.map((k) => parCle.get(k)).filter((c) => c && c.statut);
    const passee = presentes.length > 0 && presentes.every((c) => FINIES.has(c.statut)) && presentes.some((c) => c.statut === "terminee");
    return { cle: g.cle, libelle: g.libelle, etat: passee ? "passee" : "a_venir" };
  });
}

/**
 * Frise et cartes.
 * @param lignes     sortie de lignesAvancement (déjà filtrée par la barre d'outils : conseiller, Mes dossiers, recherche…)
 * @param clients    clients chargés par le CRM (numéro de téléphone seulement)
 * @param aujourdhui date ISO du jour
 * @returns {{ frise: object[], cartes: object[], total: number, aTraiter: number, exclus: number }}
 *   Les dossiers clos ou abandonnés ne sont pas des cartes (`exclus` les compte) ; la somme des groupes = cartes.
 */
export function friseCartes({ lignes = [], clients = [], aujourdhui } = {}) {
  const clientParId = new Map(clients.map((c) => [c.id, c]));
  const enCours = lignes.filter((l) => l?.enCours);
  const cartes = enCours.map((l) => {
    const groupe = grandeEtapeDe(l.etapeActuelle?.cle) ?? GROUPE_NON_RENSEIGNE;
    const oe = ouEnEstOn(l, aujourdhui);
    const urgence = urgenceCarte(l, aujourdhui);
    const telephoneBrut = String(clientParId.get(l.clientId)?.telephone ?? "").trim() || null;
    const appel = lienTelephone(telephoneBrut);
    const budget = l.besoin?.budget ?? null;
    return {
      dossierId: l.dossierId, clientId: l.clientId, client: l.client, reference: l.reference ?? null, conseiller: l.conseiller ?? null,
      budget, budgetLibelle: budget === null ? "budget non renseigné" : null,
      groupe: groupe.cle,
      // Clé de l'étape en cours (= ligne.etapeActuelle, comme l'Avancement) ; null si aucune ou inconnue du parcours.
      etapeCle: groupe !== GROUPE_NON_RENSEIGNE ? l.etapeActuelle.cle : null,
      etape: groupe !== GROUPE_NON_RENSEIGNE ? oe.etape : "Étape non renseignée",
      quiDoitAgir: l.etapeActuelle ? (oe.main || "non renseigné") : null,
      action: oe.action,
      actionLibelle: oe.action ? `→ ${oe.action}` : "Aucune prochaine action — à écrire",
      echeance: oe.echeance,
      urgence,
      aTraiter: urgence.cle !== "dans_les_temps",
      blocages: l.blocages || [],
      miniFrise: miniFrise(l, groupe === GROUPE_NON_RENSEIGNE ? null : groupe),
      appel, telephoneBrut, telephoneLibelle: appel ? null : TEXTE_SANS_NUMERO,
    };
  }).sort(comparerCartes);

  const compter = (cle) => {
    const siennes = cartes.filter((c) => c.groupe === cle);
    return { nombre: siennes.length, aTraiter: siennes.filter((c) => c.aTraiter).length, traits: siennes.map((c) => ({ dossierId: c.dossierId, ton: c.urgence.ton })) };
  };
  const frise = [
    { cle: "tous", numero: null, libelle: "Tous", nombre: cartes.length, aTraiter: cartes.filter((c) => c.aTraiter).length, traits: cartes.map((c) => ({ dossierId: c.dossierId, ton: c.urgence.ton })) },
    ...GRANDES_ETAPES.map((g) => ({ cle: g.cle, numero: g.numero, libelle: g.libelle, ...compter(g.cle) })),
  ];
  const nonRenseigne = compter(GROUPE_NON_RENSEIGNE.cle);
  if (nonRenseigne.nombre > 0) frise.push({ cle: GROUPE_NON_RENSEIGNE.cle, numero: null, libelle: GROUPE_NON_RENSEIGNE.libelle, ...nonRenseigne });

  return { frise, cartes, total: cartes.length, aTraiter: frise[0].aTraiter, exclus: lignes.length - enCours.length };
}

/** Cartes d'une tuile de la frise (« tous » ou clé de groupe). */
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

/** Toutes les clés du parcours, pour contrôle : chacune doit avoir exactement un groupe. */
export const CLES_PARCOURS = Object.freeze(ETAPES_PARCOURS.map((e) => e.cle));
