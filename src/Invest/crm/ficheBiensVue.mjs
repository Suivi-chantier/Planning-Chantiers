// src/Invest/crm/ficheBiensVue.mjs — onglet « Biens » de la fiche client, maquette B (projet fiche-client-salesforce,
// tâche 5). Module PUR : aucun accès Supabase, aucune horloge (le jour arrive en paramètre), aucun effet de bord.
// Façade front : ./ficheBiensVue.js.
//
// Les biens proposés au client sont les propositions (invest_propositions), lues par la MÊME fonction que l'onglet
// « Recherche & biens » de la mission (lignesRecherche, offre2Vue.mjs) : même statut, mêmes chiffres du bien (prix,
// rendement lus dans le Stock de biens, jamais recalculés). Les statuts sont ceux de la recherche (STATUTS_BIEN_MISSION) :
// À analyser · Proposé · Visite prévue · Visité · Retenu · Refusé (« intéressé » est lu « Proposé », « offre en cours »
// est lu « Retenu », comme dans la mission et l'espace client).
//
// Règles :
//   - une donnée absente s'écrit « non renseigné » ; une lecture impossible s'écrit « lecture impossible » (jamais une
//     liste vide) ;
//   - aucune suppression : aucune préparation ne vide un champ (valeur vide refusée) ;
//   - « Visité » porte sa date (visite_le, aujourd'hui par défaut, jamais dans le futur) ; le jalon « Visites » se coche
//     par le module des phases (phasesCrm.mjs, lecteur « visites »), à partir de ces mêmes lignes : aucun calcul ici ;
//   - la raison d'un refus est le motif d'écart existant (motif_ecart / motif_ecart_precision, liste partagée avec
//     l'espace client, valeursMotif) ; un bien montré au client et refusé doit avoir un motif (règle de la base) ;
//   - la mission : une proposition est rattachée au CLIENT, pas à une mission. Un client à une seule mission : sa
//     référence ; plusieurs : « commun aux N missions du client » (on ne devine pas laquelle).
import { lignesRecherche, STATUTS_BIEN_MISSION, VALEUR_PROPOSITION } from "../dossiers/offre2Vue.mjs";
import { libelleMotif, valeursMotif, refusDemandeMotif } from "../dossiers/biensMontresVue.mjs";

export const NON_RENSEIGNE = "non renseigné";
export const LECTURE_IMPOSSIBLE = "lecture impossible";
export const AVIS_CLIENT_MAX = 1000;

/** Ordre des groupes de l'onglet (le fil de la recherche), puis les biens écartés. */
export const ORDRE_STATUTS_FICHE = Object.freeze(["a_analyser", "propose", "visite_prevue", "visite", "retenu", "refuse"]);
export { STATUTS_BIEN_MISSION };

const jourValide = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "").trim());
const jour = (v) => (v && /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? String(v).slice(0, 10) : null);
const dateFr = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);
const eur = (n) => `${Math.round(n).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ")} €`;
const pct = (n) => `${(Math.round(n * 100) / 100).toLocaleString("fr-FR")} %`;

/** Texte de la mission des biens (les propositions sont rattachées au client, pas à une mission). */
export function missionDesBiens(dossiers) {
  if (dossiers == null) return LECTURE_IMPOSSIBLE;
  const liste = Array.isArray(dossiers) ? dossiers.filter(Boolean) : [];
  if (!liste.length) return "aucune mission";
  if (liste.length === 1) return liste[0].reference || "mission sans référence";
  return `commun aux ${liste.length} missions du client`;
}

/**
 * Réponse du client dans son espace pour CE bien : envoi d'une proposition d'investissement (opportunité) portant sur
 * le même bien. lectureEnvois : { etat: "pret" | "erreur" | "indisponible" | "chargement", envois } ;
 * opportunites : [{ id, bien_id }] (null = illisibles).
 * → { etat: "envoi", envoi } | { etat: "aucun" } | { etat: "illisible" } | { etat: "indisponible" } | { etat: "chargement" }
 */
export function reponsePortailDuBien(bienId, { lectureEnvois = null, opportunites = [] } = {}) {
  if (!lectureEnvois || lectureEnvois.etat === "chargement") return { etat: "chargement" };
  if (lectureEnvois.etat === "indisponible") return { etat: "indisponible" };
  if (lectureEnvois.etat !== "pret") return { etat: "illisible" };
  const envois = Array.isArray(lectureEnvois.envois) ? lectureEnvois.envois : [];
  if (!envois.length) return { etat: "aucun" };
  if (opportunites == null) return { etat: "illisible" };
  const oppsDuBien = new Set((opportunites || []).filter((o) => o && bienId && String(o.bien_id) === String(bienId)).map((o) => String(o.id)));
  // Le plus récent d'abord (la vue est déjà triée par date d'envoi décroissante ; on ne s'y fie pas).
  const duBien = envois.filter((e) => e && oppsDuBien.has(String(e.opportunite_id)))
    .sort((a, b) => String(b.envoye_le || "").localeCompare(String(a.envoye_le || "")));
  return duBien.length ? { etat: "envoi", envoi: duBien[0] } : { etat: "aucun" };
}

/** Une ligne de l'onglet : tout ce qui s'affiche pour un bien, textes compris (« non renseigné » si absent). */
function ligneFiche(l, contexte) {
  const b = l.bien || {};
  const refuse = l.statut === "refuse";
  const motif = libelleMotif(l.motifEcart);
  return {
    ...l,
    titre: b.adresse || "Bien sans adresse",
    libelleStatut: STATUTS_BIEN_MISSION[l.statut],
    textes: {
      prix: b.prix != null ? eur(b.prix) : NON_RENSEIGNE,
      rentabilite: b.rendement != null ? `${pct(b.rendement)} brut` : NON_RENSEIGNE,
      cashflow: b.cashflow != null ? `${eur(b.cashflow)} / mois` : null,
      dateProposition: l.date ? dateFr(l.date) : NON_RENSEIGNE,
      dateVisite: l.visiteLe ? dateFr(l.visiteLe) : l.statut === "visite" ? "date non renseignée" : NON_RENSEIGNE,
      avisClient: l.avisClient || NON_RENSEIGNE,
      // La raison du refus n'a de sens que pour un bien refusé (null sinon : la ligne ne s'affiche pas).
      raisonRefus: refuse ? (motif ? `${motif}${l.motifPrecision ? ` — ${l.motifPrecision}` : ""}` : NON_RENSEIGNE) : null,
      commentaire: l.commentaire || NON_RENSEIGNE,
    },
    renseigne: { avisClient: !!l.avisClient, raisonRefus: !!motif, dateVisite: !!l.visiteLe, commentaire: !!l.commentaire, prix: b.prix != null, rentabilite: b.rendement != null, dateProposition: !!l.date },
    mission: contexte.mission,
    reponsePortail: reponsePortailDuBien(l.bienId, contexte),
  };
}

/**
 * Onglet « Biens » prêt à afficher.
 * @param propositions  lignes de invest_propositions du client (avec `bien`), ou null si la lecture a échoué
 * @param dossiers      missions du client (null = illisibles)
 * @param lectureEnvois { etat, envois } de chargerEnvoisClient ; opportunites [{ id, bien_id }] ou null
 * @returns { etat: "illisible" | "vide" | "pret", mission, total, compteurs, groupes: [{ statut, libelle, lignes }] }
 */
export function biensFiche({ propositions = [], dossiers = [], lectureEnvois = null, opportunites = [] } = {}) {
  const mission = missionDesBiens(dossiers);
  const compteursVides = Object.fromEntries(ORDRE_STATUTS_FICHE.map((s) => [s, 0]));
  if (propositions == null) return { etat: "illisible", mission, total: null, compteurs: null, groupes: [] };
  const lignes = lignesRecherche(Array.isArray(propositions) ? propositions : []).map((l) => ligneFiche(l, { mission, lectureEnvois, opportunites }));
  const compteurs = { ...compteursVides };
  for (const l of lignes) compteurs[l.statut] = (compteurs[l.statut] || 0) + 1;
  const groupes = ORDRE_STATUTS_FICHE.map((s) => ({ statut: s, libelle: STATUTS_BIEN_MISSION[s], lignes: lignes.filter((l) => l.statut === s) }))
    .filter((g) => g.lignes.length);
  return { etat: lignes.length ? "pret" : "vide", mission, total: lignes.length, compteurs, groupes };
}

/** Biens d'un statut (filtre de l'onglet) : "tous" ou une clé de ORDRE_STATUTS_FICHE. */
export function filtrerGroupes(vue, filtre = "tous") {
  if (!vue?.groupes) return [];
  return filtre === "tous" ? vue.groupes : vue.groupes.filter((g) => g.statut === filtre);
}

/**
 * Valeurs d'un changement de statut — la SEULE préparation, utilisée par la fiche client ET par l'onglet « Recherche &
 * biens » de la mission (MissionBiens.jsx). « Visité » porte sa date (visite_le) : saisie, sinon celle déjà notée,
 * sinon le jour ; jamais dans le futur (une visite à venir = « Visite prévue »). Quitter « Visité » garde la date
 * (rien n'est effacé ; le jalon Visites reste atteint).
 * @returns { erreur } | { valeurs }
 */
export function valeursStatutProposition({ ligne = null, statut, visiteLe = null, jour: aujourdhui = null } = {}) {
  if (!VALEUR_PROPOSITION[statut]) return { erreur: "Statut inconnu." };
  const valeurs = { statut: VALEUR_PROPOSITION[statut] };
  if (statut === "visite") {
    const saisie = String(visiteLe ?? "").trim();
    const date = saisie || ligne?.visiteLe || jour(aujourdhui);
    if (!date || !jourValide(date)) return { erreur: "Date de visite invalide (jj/mm/aaaa)." };
    if (aujourdhui && date > jour(aujourdhui)) return { erreur: "Date de visite dans le futur : choisissez « Visite prévue »." };
    valeurs.visite_le = date;
  }
  return { valeurs };
}

/**
 * Changement de statut depuis la fiche client.
 * @param ligne        ligne de biensFiche
 * @param retenuActuel ligne du bien déjà « retenu » (un seul bien principal, comme dans la mission), ou null
 * @param motif        { motif, precision } pour un refus (facultatif, sauf bien montré au client)
 * @returns { erreur } | { demandeMotif: true } | { valeurs, retenuPrecedentId }
 */
export function preparerStatutFiche({ ligne, statut, visiteLe = null, motif = null, retenuActuel = null, jour: aujourdhui = null } = {}) {
  if (!ligne?.propositionId) return { erreur: "Bien introuvable : rechargez la fiche." };
  if (statut === ligne.statut && statut !== "visite") return { erreur: "Le bien a déjà ce statut." };
  const r = valeursStatutProposition({ ligne, statut, visiteLe, jour: aujourdhui });
  if (r.erreur) return r;
  let valeurs = r.valeurs;
  if (statut === "refuse") {
    const choisi = motif && String(motif.motif ?? "").trim();
    if (!choisi && refusDemandeMotif(ligne) && !ligne.motifEcart) return { demandeMotif: true };
    if (choisi) {
      const m = valeursMotif(motif);
      if (m.erreur) return { erreur: m.erreur };
      valeurs = { ...valeurs, ...m.valeurs };
    }
  }
  const retenuPrecedentId = statut === "retenu" && retenuActuel && retenuActuel.propositionId !== ligne.propositionId ? retenuActuel.propositionId : null;
  return { valeurs, retenuPrecedentId };
}

/** Avis du client noté par le conseiller. Vide refusé (rien n'est effacé). → { erreur } | { valeurs } */
export function preparerAvisClient(saisie) {
  const t = String(saisie ?? "").trim();
  if (!t) return { erreur: "Avis vide : rien n'est effacé. Écrivez l'avis du client." };
  if (t.length > AVIS_CLIENT_MAX) return { erreur: `Avis trop long (${AVIS_CLIENT_MAX} caractères au plus).` };
  return { valeurs: { avis_client: t } };
}

/** Raison du refus d'un bien refusé : motif de la liste partagée + précision (lue par le client si le bien lui est montré). */
export function preparerRaisonRefus(ligne, { motif, precision } = {}) {
  if (!ligne?.propositionId) return { erreur: "Bien introuvable : rechargez la fiche." };
  if (ligne.statut !== "refuse") return { erreur: "La raison du refus se note sur un bien refusé." };
  return valeursMotif({ motif, precision });
}
