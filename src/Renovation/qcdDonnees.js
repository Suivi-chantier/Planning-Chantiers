// ─────────────────────────────────────────────────────────────────────────────
// qcdDonnees — lecture des contrôles de fin de groupe et des réserves qui
// alimentent le sommet QUALITÉ du QCD (calculQualite, qcd.mjs).
// Une seule définition des colonnes lues, pour la fiche chantier (un chantier)
// et pour la page Opération (tous ses logements) : même entrée → même voyant.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { lireToutParTranches } from "./lectureParTranches";

export const COLONNES_CONTROLES_QCD = "id, groupe_id, date_controle, nb_taches, nb_conformes";
export const COLONNES_RESERVES_QCD = "id, groupe_id, controle_id, statut, created_at, levee_le";

/**
 * Contrôles + réserves de plusieurs chantiers →
 * { parChantier: { [id]: { controles, reserves } }, erreur }.
 * Chaque chantier demandé a une entrée (listes vides s'il n'a rien).
 * Lecture échouée → erreur renseignée et listes vides (comme la fiche, où la
 * Qualité devient grise « non évalué ») : l'écran doit le dire.
 */
export async function chargerQualiteQCD(chantierIds) {
  const ids = [...new Set((chantierIds || []).filter(Boolean).map(String))];
  const parChantier = Object.fromEntries(ids.map((id) => [id, { controles: [], reserves: [] }]));
  if (!ids.length) return { parChantier, erreur: null };
  const [rc, rr] = await Promise.all([
    lireToutParTranches((a, b) => supabase.from("controles_groupe")
      .select(`chantier_id, ${COLONNES_CONTROLES_QCD}`).in("chantier_id", ids).order("id").range(a, b)),
    lireToutParTranches((a, b) => supabase.from("reserves")
      .select(`chantier_id, ${COLONNES_RESERVES_QCD}`).in("chantier_id", ids).order("id").range(a, b)),
  ]);
  const erreurs = [];
  if (rc.error) erreurs.push(`contrôles : ${rc.error.message || rc.error}`);
  else (rc.data || []).forEach(({ chantier_id, ...l }) => parChantier[chantier_id]?.controles.push(l));
  if (rr.error) erreurs.push(`réserves : ${rr.error.message || rr.error}`);
  else (rr.data || []).forEach(({ chantier_id, ...l }) => parChantier[chantier_id]?.reserves.push(l));
  return { parChantier, erreur: erreurs.length ? erreurs.join(" — ") : null };
}
