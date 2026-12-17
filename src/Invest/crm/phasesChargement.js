// src/Invest/crm/phasesChargement.js — UNE lecture des données des jalons pour plusieurs dossiers à la fois
// (projet crm-frise-4-phases, tâche 3).
//
// Utilisée par la frise du CRM (CrmFriseCartes.jsx : tous les dossiers en cours affichés) et par le bloc « Jalons »
// de la fiche dossier (JalonsDossier.jsx : un dossier). Lectures GROUPÉES : une requête par table (SOURCES_PHASES,
// sourcesPhases.mjs), filtrée sur la liste des dossiers (ou des clients pour les biens proposés), quel que soit le
// nombre de dossiers — 8 requêtes en tout, jamais une par dossier. Aucune écriture.
// Une table illisible est nommée dans `erreurs` : l'écran le dit et ne calcule aucune phase (pas de phase inventée).
import { supabase } from "../../supabase";
import { SOURCES_PHASES, TITRES_TACHES_JALONS, CATEGORIE_PIECES_JALONS } from "./sourcesPhases.mjs";

/** Lecture Supabase → { data, error } même si la promesse échoue. */
const lire = (requete) => Promise.resolve(requete).then((r) => r, (e) => ({ data: null, error: { message: e?.message || "lecture impossible" } }));

/**
 * @param dossiers  [{ id, client_id }] — les dossiers dont on veut la phase
 * @returns {{ erreurs: string[], sources: object, requetes: number }}
 */
export async function chargerSourcesPhases(dossiers = []) {
  const ids = [...new Set(dossiers.map((d) => d?.id).filter(Boolean))];
  const clients = [...new Set(dossiers.map((d) => d?.client_id).filter(Boolean))];
  const vide = Object.fromEntries(SOURCES_PHASES.map((s) => [s.cle, []]));
  if (!ids.length) return { erreurs: [], sources: vide, requetes: 0 };
  const reponses = await Promise.all(SOURCES_PHASES.map((s) => {
    let q = supabase.from(s.table).select(s.colonnes).in(s.par, s.par === "client_id" ? clients : ids);
    if (s.cle === "taches") q = q.in("action_title", TITRES_TACHES_JALONS);
    if (s.cle === "pieces") q = q.eq("categorie", CATEGORIE_PIECES_JALONS);
    return lire(q.limit(10000));
  }));
  const erreurs = reponses.map((r, i) => (r.error ? `${SOURCES_PHASES[i].nom} : ${r.error.message}` : null)).filter(Boolean);
  const sources = Object.fromEntries(SOURCES_PHASES.map((s, i) => [s.cle, reponses[i].data || []]));
  return { erreurs, sources, requetes: SOURCES_PHASES.length };
}
