// src/Invest/crm/avancementClient.mjs — « Où en est ce client » : une seule réponse, celle des étapes de mission
// (projet completion-avancement, tâche 4).
//
// Module PUR : données en paramètre, aucun accès Supabase, aucune horloge. Façade front : ./avancementClient.js.
//
// AUCUN recalcul : l'étape, la prochaine action, l'échéance et « qui doit agir » sont lues sur les cartes de mission déjà
// construites par construireMissions (ficheOffres.mjs → crmV2Vue.mjs → pilotage.mjs / etapeCourante de parcours.mjs).
// La mission mise en avant est la première de construireMissions (Offre 2 d'abord, puis la plus urgente) ; les autres
// sont comptées (« + 1 autre mission »).
//
// Les anciens champs de la fiche client (invest_clients.etape, etape_num, avancement, prochaine_action,
// date_prochaine_action, strategie_data.crm_next_stage_*) ne sont JAMAIS présentés comme l'avancement :
//   · client avec mission : ils ne se saisissent plus, « Faire le point » de l'étape les remplace ;
//   · client sans mission : « Pas encore de mission » ; la prochaine action reste saisissable comme RELANCE COMMERCIALE
//     (suivi des prospects : Prospection, tableau de bord, rappels s'en servent) ;
//   · l'ancien texte, s'il est montré, porte le libellé LIBELLE_ANCIENNE_NOTE, en gris.

export const LIBELLE_SANS_MISSION = "Pas encore de mission";
export const LIBELLE_ANCIENNE_NOTE = "Ancienne note d'avancement (avant les missions)";
export const LIBELLE_RELANCE = "Relance commerciale";
export const LIBELLE_FAIRE_LE_POINT = "Faire le point";
/** Anciens champs d'avancement de invest_clients que les écrans d'avancement n'écrivent plus pour un client avec mission. */
export const ANCIENS_CHAMPS_AVANCEMENT = Object.freeze(["etape", "etape_num", "avancement", "prochaine_action", "date_prochaine_action"]);

const plein = (v) => v !== null && v !== undefined && String(v).trim() !== "";
const jour = (v) => (plein(v) ? String(v).slice(0, 10) : null);

/** « + 1 autre mission », « + 2 autres missions » ; null s'il n'y en a pas. */
export function autresMissionsLibelle(n) {
  const k = Number(n) || 0;
  if (k <= 0) return null;
  return `+ ${k} autre${k > 1 ? "s" : ""} mission${k > 1 ? "s" : ""}`;
}

/** Vraie mission (dossier Invest avec ses étapes) — l'étude patrimoniale seule n'a pas d'étapes à « faire le point ». */
export const estMissionAvecEtapes = (m) => !!(m && m.dossierId);

/**
 * Avancement d'un client, lu dans ses missions en cours.
 * @param missions cartes de construireMissions(...).enCours (dans leur ordre : la 1re est la mission mise en avant)
 * @param illisible lecture des missions impossible
 * @returns { etat: "mission" | "sans_mission" | "illisible", libelle, mission, etape, prochaineAction, echeance, qui,
 *            dossierId, autres, autresLibelle, etapeInconnue }
 */
export function avancementClient({ missions = [], illisible = false } = {}) {
  const vide = { mission: null, etape: null, prochaineAction: null, echeance: null, qui: null, dossierId: null, autres: 0, autresLibelle: null, etapeInconnue: false };
  if (illisible) return { ...vide, etat: "illisible", libelle: "Missions illisibles" };
  const liste = Array.isArray(missions) ? missions.filter(Boolean) : [];
  const p = liste[0] || null;
  if (!p) return { ...vide, etat: "sans_mission", libelle: LIBELLE_SANS_MISSION };
  const autres = liste.length - 1;
  return {
    etat: "mission",
    libelle: p.etape || "Étape non renseignée",
    etapeInconnue: !p.etape,
    mission: p.intitule || p.offreLibelle || null,
    etape: p.etape || null,
    prochaineAction: plein(p.prochaineAction) ? String(p.prochaineAction) : null,
    echeance: jour(p.echeance),
    qui: plein(p.balle) ? String(p.balle) : null,
    dossierId: p.dossierId || null,
    autres,
    autresLibelle: autresMissionsLibelle(autres),
  };
}

/**
 * Saisie dans « Modifier le client » : que proposer pour la prochaine action ?
 *   · client avec au moins une mission (dossier Invest en cours) → « faire_le_point » : aucun champ de saisie, un renvoi vers
 *     « Faire le point » de l'étape de la mission mise en avant ;
 *   · missions illisibles (null) → « illisible » : aucune saisie ;
 *   · sinon → « relance_commerciale » : les champs existants, libellés « Relance commerciale ».
 */
export function saisieAvancementClient({ missions = [] } = {}) {
  // Missions illisibles : on ne sait pas si le client a une mission → aucune saisie (l'impossibilité reste visible).
  if (missions === null) return { mode: "illisible", dossierId: null, mission: null, autresLibelle: null, libelle: "Missions illisibles" };
  const vraies = (Array.isArray(missions) ? missions : []).filter(estMissionAvecEtapes);
  if (vraies.length) {
    return { mode: "faire_le_point", dossierId: vraies[0].dossierId, mission: vraies[0].intitule || vraies[0].reference || null,
      autresLibelle: autresMissionsLibelle(vraies.length - 1), libelle: LIBELLE_FAIRE_LE_POINT };
  }
  return { mode: "relance_commerciale", dossierId: null, mission: null, autresLibelle: null, libelle: LIBELLE_RELANCE };
}

/**
 * Champs du formulaire client à écrire. Hors mode « relance_commerciale » (mission en cours, ou missions illisibles), les anciens champs d'avancement sont RETIRÉS de
 * l'enregistrement (la base garde leurs valeurs telles quelles : rien n'est vidé, rien n'est écrit).
 */
export function champsClientAEcrire(payload = {}, saisie = { mode: "relance_commerciale" }) {
  if (saisie?.mode === "relance_commerciale") return { ...payload };
  const sortie = { ...payload };
  for (const k of ANCIENS_CHAMPS_AVANCEMENT) delete sortie[k];
  return sortie;
}

/**
 * Ancienne note d'avancement (avant les missions), pour un affichage en gris : null si tout est vide.
 * Lit les anciens champs tels quels, sans jamais les présenter comme l'avancement.
 */
export function ancienneNote(client = {}) {
  const s = client?.strategie_data && typeof client.strategie_data === "object" ? client.strategie_data : {};
  const morceaux = [
    plein(client?.etape) ? String(client.etape).trim() : null,
    plein(client?.prochaine_action) ? `action « ${String(client.prochaine_action).trim()} »${jour(client?.date_prochaine_action) ? ` pour le ${jour(client.date_prochaine_action)}` : ""}` : null,
    !plein(client?.prochaine_action) && jour(client?.date_prochaine_action) ? `date ${jour(client.date_prochaine_action)}` : null,
    plein(s.crm_next_stage_label) ? `point prévu « ${String(s.crm_next_stage_label).trim()} »${jour(s.crm_next_stage_date) ? ` pour le ${jour(s.crm_next_stage_date)}` : ""}` : null,
  ].filter(Boolean);
  return morceaux.length ? { libelle: LIBELLE_ANCIENNE_NOTE, texte: morceaux.join(" · ") } : null;
}
