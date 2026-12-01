// src/Invest/opportunites/listeSupabase.js — lecture en base de la liste des opportunités
// (tâches 6 et 19). UNE seule lecture, utilisée par la liste ET par le tableau de bord :
// « même chiffre = même service ». Les règles sont dans listeOpportunites.mjs.
import { supabase as supabaseApp } from "../../supabase";
import { photoPrincipaleAffichee } from "./photosOpportunite.js";
import { urlsSignees } from "./photosSupabase.js";
import { compterInteressesParOpportunite } from "./interetsSupabase.js";
import { compterDemandesParOpportunite } from "./demandesSupabase.js";
import { ligneOpportunite } from "./listeOpportunites.js";

/**
 * Renvoie { erreur, lignes, consultants, versionsLues }. `lignes` = null si la lecture des
 * opportunités échoue. `versionsLues` = false si la lecture des versions a échoué (les
 * chiffres qui en dépendent sont alors à afficher « — »).
 */
export async function chargerLignesOpportunites(supabase = supabaseApp) {
  const { data: opps, error } = await supabase.from("invest_opportunites").select("*").order("updated_at", { ascending: false });
  if (error) return { erreur: error.message || "Lecture impossible", lignes: null, consultants: [], versionsLues: false };
  const liste = opps || [];
  const idsBiens = [...new Set(liste.map((o) => o.bien_id).filter(Boolean))];
  const idsVersions = [...new Set(liste.map((o) => o.version_courante_id).filter(Boolean))];
  const [biensR, versionsR, usersR] = await Promise.all([
    idsBiens.length ? supabase.from("invest_biens").select("id,ville,code_postal,photo:visite_data->>photo_principale_url").in("id", idsBiens) : { data: [] },
    idsVersions.length ? supabase.from("invest_opportunite_versions").select("id,donnees,validee_le,valide_jusquau").in("id", idsVersions) : { data: [] },
    supabase.from("utilisateurs").select("id,nom,email"),
  ]);
  const biens = new Map((biensR.data || []).map((b) => [b.id, b]));
  const versions = new Map((versionsR.data || []).map((v) => [v.id, v]));
  const users = new Map((usersR.data || []).map((u) => [u.id, u]));
  // Photo principale de la sélection : liens signés (bucket privé), en un seul appel.
  const urlsSelection = await urlsSignees(supabase, liste.map((o) => photoPrincipaleAffichee(o.selection, versions.get(o.version_courante_id))?.chemin).filter(Boolean));
  // Nombre d'intéressés (tâche 14) : null si la lecture échoue → affiché « — », jamais un faux zéro.
  const nbInteresses = await compterInteressesParOpportunite(supabase, liste.map((o) => o.id));
  // Demandes reçues par la page publique, à traiter (tâche 18) : null si la lecture échoue → « — ».
  const nbDemandes = await compterDemandesParOpportunite(supabase, liste.map((o) => o.id));
  const lignes = liste.map((o) => ligneOpportunite(o, {
    bien: biens.get(o.bien_id), version: versions.get(o.version_courante_id), consultant: users.get(o.consultant_id), nbInteresses: nbInteresses ? nbInteresses.get(o.id) ?? 0 : null,
    nbDemandes: nbDemandes ? nbDemandes.get(o.id) ?? 0 : null, urlsSelection,
  }));
  const consultants = [...new Set(liste.map((o) => o.consultant_id).filter(Boolean))].map((id) => ({ id, nom: users.get(id)?.nom || users.get(id)?.email || "Consultant" }));
  return { erreur: "", lignes, consultants, versionsLues: !versionsR.error };
}
