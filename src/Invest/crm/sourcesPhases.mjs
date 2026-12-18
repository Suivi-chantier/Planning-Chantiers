// src/Invest/crm/sourcesPhases.mjs — Données des jalons, regroupées par dossier (projet crm-frise-4-phases, tâche 3).
//
// Module PUR : aucune dépendance Supabase, aucune horloge, aucun effet de bord. Façade front : ./sourcesPhases.js.
// La lecture en base est faite par ./phasesChargement.js (lectures GROUPÉES : une requête par table pour tous les
// dossiers affichés, jamais une requête par dossier). Ce module répartit ensuite les lignes lues par dossier, sous la
// forme attendue par jalonsDuDossier / phaseDuDossier (phasesCrm.mjs). Le bloc « Jalons » de la fiche dossier
// (JalonsDossier.jsx, un dossier) et la frise (CrmFriseCartes.jsx, tous les dossiers en cours) passent tous deux
// par ce chargement et ce regroupement : même lecture, même phase.

import { TACHES_JALONS } from "./phasesCrm.mjs";
import { CATEGORIE_ACTE } from "../dossiers/signatureNotaire.mjs";

/** Colonnes lues, une table à la fois (une requête groupée chacune). */
export const SOURCES_PHASES = Object.freeze([
  { cle: "dossiers", table: "invest_dossiers", nom: "missions", colonnes: "id,client_id,statut,motif_cloture,lettre_mission_statut,lettre_mission_signee_le,reprise,suivi_offre2", par: "id" },
  { cle: "taches", table: "invest_mission_actions", nom: "tâches", colonnes: "dossier_id,action_title,status,completed_at", par: "dossier_id" },
  { cle: "pieces", table: "invest_dossier_pieces", nom: "documents", colonnes: "dossier_id,categorie,statut,recu_le,chemin,nom_fichier", par: "dossier_id" },
  { cle: "propositions", table: "invest_propositions", nom: "biens proposés", colonnes: "client_id,statut,date_proposition,visite_le,montrer_client,bien:invest_biens(visite_data)", par: "client_id" },
  { cle: "acquisitions", table: "invest_dossier_acquisitions", nom: "acquisition", colonnes: "*", par: "dossier_id" },
  // Financement et banques : colonnes élargies (projet fiche-client-salesforce, tâche 3) — le bloc « Financement » de la
  // fiche client s'affiche à partir de CES lignes, celles-là mêmes qui cochent « Dossier bancaire » et « Offre de prêt ».
  { cle: "financements", table: "invest_dossier_financements", nom: "financement", colonnes: "dossier_id,dossier_statut,transmis_le,courtier,updated_by,updated_at", par: "dossier_id" },
  { cle: "banques", table: "invest_dossier_banques", nom: "banques", colonnes: "id,dossier_id,banque,statut,montant_demande,montant_accorde,taux_pct,demande_le,reponse_le,validite_offre_le,retenue,created_at", par: "dossier_id" },
  { cle: "jalons", table: "invest_dossier_jalons", nom: "jalons cochés", colonnes: "*", par: "dossier_id" },
]);

/** Seules les tâches modèles qui nomment un jalon servent : la lecture se limite à ces intitulés. */
export const TITRES_TACHES_JALONS = Object.freeze([...new Set(Object.values(TACHES_JALONS).flat())]);
/** Seul le document « Acte authentique » sert (jalon « Acte signé ») ; chemin et nom_fichier servent au lien vers l'acte de la vue « Archives » (tâche 4). */
export const CATEGORIE_PIECES_JALONS = CATEGORIE_ACTE;

const liste = (v) => (Array.isArray(v) ? v : []);
const grouper = (lignes, cle) => {
  const m = new Map();
  for (const l of liste(lignes)) { const k = l?.[cle]; if (k == null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(l); }
  return m;
};

/**
 * Répartit les lignes lues par dossier.
 * @param dossiers  missions affichées (au moins { id, client_id, statut }) : les colonnes lues par SOURCES_PHASES s'y ajoutent
 * @param etapes    étapes de dossier déjà chargées par l'écran (invest_dossier_etapes, operation_id nul)
 * @param sources   { dossiers, taches, pieces, propositions, acquisitions, financements, banques, jalons } (lignes lues)
 * @returns Map dossierId → { donnees (forme de jalonsDuDossier), lignes (jalons cochés) }
 */
export function donneesPhasesParDossier({ dossiers = [], etapes = [], sources = {} } = {}) {
  const complements = new Map(liste(sources.dossiers).map((d) => [d.id, d]));
  const etapesPar = grouper(liste(etapes).filter((e) => !e.operation_id), "dossier_id");
  const tachesPar = grouper(sources.taches, "dossier_id");
  const piecesPar = grouper(sources.pieces, "dossier_id");
  const propsPar = grouper(sources.propositions, "client_id");
  const acqPar = grouper(sources.acquisitions, "dossier_id");
  const finPar = grouper(sources.financements, "dossier_id");
  const banquesPar = grouper(sources.banques, "dossier_id");
  const jalonsPar = grouper(sources.jalons, "dossier_id");
  const res = new Map();
  for (const d of liste(dossiers)) {
    if (!d?.id) continue;
    const dossier = { ...d, ...(complements.get(d.id) || {}) };
    res.set(d.id, {
      donnees: {
        dossier,
        etapes: etapesPar.get(d.id) || [],
        taches: tachesPar.get(d.id) || [],
        pieces: piecesPar.get(d.id) || [],
        propositions: propsPar.get(dossier.client_id) || [],
        acquisitions: acqPar.get(d.id) || [],
        financement: (finPar.get(d.id) || [])[0] ?? null,
        banques: banquesPar.get(d.id) || [],
      },
      lignes: jalonsPar.get(d.id) || [],
    });
  }
  return res;
}
