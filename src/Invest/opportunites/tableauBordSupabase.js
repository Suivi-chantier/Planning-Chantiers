// src/Invest/opportunites/tableauBordSupabase.js — lectures du tableau de bord (tâches 19 et 20).
// Les lignes des opportunités viennent de la même lecture que la liste (listeSupabase.js) ;
// ici, le registre et les intérêts, lus en entier (par pages). Une lecture en échec donne
// null (jamais un tableau vide) : l'écran affiche « — ».
import { supabase as supabaseApp } from "../../supabase";
import { lireTout } from "./interetsSupabase.js";
import { chargerLignesOpportunites } from "./listeSupabase.js";

/** Colonnes des demandes utiles au tableau de bord (jamais nom, e-mail, téléphone ni message). */
export const COLONNES_DEMANDES = "id,opportunite_id,canal,statut,created_at,interet_id";

export async function chargerSourcesTableauBord(supabase = supabaseApp) {
  const [o, i, s, d, q] = await Promise.all([
    chargerLignesOpportunites(supabase),
    lireTout(() => supabase.from("invest_opportunite_interets").select("*").order("created_at")),
    lireTout(() => supabase.from("invest_opportunite_supports").select("*").order("genere_le")),
    lireTout(() => supabase.from("invest_opportunite_diffusions").select("*").order("diffuse_le")),
    // Tâche 9 réseaux : demandes de la page publique, sans les coordonnées (inutiles aux comptes).
    lireTout(() => supabase.from("invest_opportunite_demandes").select(COLONNES_DEMANDES).order("created_at")),
  ]);
  const erreurs = [];
  if (o.erreur) erreurs.push(`opportunités : ${o.erreur}`);
  if (i.error) erreurs.push(`intérêts : ${i.error.message || "lecture impossible"}`);
  if (s.error) erreurs.push(`supports : ${s.error.message || "lecture impossible"}`);
  if (d.error) erreurs.push(`diffusions : ${d.error.message || "lecture impossible"}`);
  if (q.error) erreurs.push(`demandes : ${q.error.message || "lecture impossible"}`);
  return {
    lignes: o.lignes, versionsLues: o.versionsLues, consultants: o.consultants,
    interets: i.error ? null : i.data, supports: s.error ? null : s.data, diffusions: d.error ? null : d.data,
    demandes: q.error ? null : q.data,
    erreurs,
  };
}
