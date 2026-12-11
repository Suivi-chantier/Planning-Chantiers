// src/Invest/opportunites/demandesSupabase.js — accès base des demandes reçues par
// la page publique (tâche 18), côté application collaborateurs. Les règles sont
// dans demandePublique.mjs ; la recherche de doublons est celle de la tâche 14
// (interetsSupabase.rechercherCandidats). Rien n'entre dans le CRM sans le geste
// « Rapprocher » : c'est ici qu'il est exécuté.
import { ajouterInteresse } from "./interetsSupabase.js";
import { saisieDepuisDemande, miseAJourTraitement, compterDemandesNouvelles, SOURCE_PROSPECT } from "./demandePublique.js";

const msg = (e) => e?.message || "Erreur inconnue";
const TABLE = "invest_opportunite_demandes";

export async function chargerDemandes(supabase, opportuniteId) {
  const { data, error } = await supabase.from(TABLE).select("*").eq("opportunite_id", opportuniteId).order("created_at", { ascending: false });
  if (error) return { ok: false, erreur: msg(error), demandes: [] };
  return { ok: true, demandes: data || [] };
}

/** Compteur de la liste (demandes « nouvelle ») : null si la lecture échoue (affiché « — »). */
export async function compterDemandesParOpportunite(supabase, idsOpportunites) {
  if (!idsOpportunites.length) return new Map();
  const { data, error } = await supabase.from(TABLE).select("opportunite_id,statut").eq("statut", "nouvelle").in("opportunite_id", idsOpportunites);
  if (error) return null;
  return compterDemandesNouvelles(data || [], idsOpportunites);
}

async function marquer(supabase, demande, params) {
  const m = miseAJourTraitement(params);
  if (!m.ok) return { ok: false, erreur: m.raison };
  const { data, error } = await supabase.from(TABLE).update(m.champs).eq("id", demande.id).eq("statut", "nouvelle").select("id");
  if (error) return { ok: false, erreur: msg(error) };
  if (!data || data.length === 0) return { ok: false, erreur: "Cette demande a déjà été traitée." };
  return { ok: true };
}

/** « Ignorer » : spam. Rien n'est créé dans le CRM. */
export async function ignorerDemande(supabase, { demande, utilisateur }) {
  const r = await marquer(supabase, demande, { statut: "ignoree", utilisateurId: utilisateur?.id, maintenant: new Date().toISOString() });
  return r.ok ? { ok: true } : { ok: false, erreur: `Demande non ignorée : ${r.erreur}` };
}

/**
 * « Rapprocher » : `choix` = { type, id } pour « C'est cette personne », null pour
 * « Nouvelle personne » (crée un prospect, source « Page opportunité »). Crée
 * l'intérêt (canal de la demande : réseau du lien, sinon « page ») avec son historique CRM, puis lie `interet_id` et
 * passe la demande en « rapprochée ». Si la personne est déjà intéressée par
 * cette opportunité, l'intérêt existant est relié : aucun doublon.
 */
export async function rapprocherDemande(supabase, { opportunite, demande, choix, utilisateur, auteur }) {
  const saisie = saisieDepuisDemande(demande);
  const jour = String(demande.created_at || new Date().toISOString()).slice(0, 10);
  const r = await ajouterInteresse(supabase, { opportunite, saisie, choix, utilisateur, auteur, aujourdhui: jour, source: SOURCE_PROSPECT });
  let interet = r.ok ? r.interet : null;
  let avertissement = r.ok ? r.avertissement : null;
  if (!r.ok) {
    if (!(r.doublon && choix)) return { ok: false, erreur: r.erreur };
    const col = choix.type === "client" ? "client_id" : "prospect_id";
    const { data, error } = await supabase.from("invest_opportunite_interets").select("*").eq("opportunite_id", opportunite.id).eq(col, choix.id).maybeSingle();
    if (error || !data) return { ok: false, erreur: `Cette personne est déjà intéressée par cette opportunité, mais son intérêt n'a pas pu être relu : ${msg(error)}` };
    interet = data;
  }
  const m = await marquer(supabase, demande, { statut: "rapprochee", interetId: interet.id, utilisateurId: utilisateur?.id, maintenant: new Date().toISOString() });
  if (!m.ok) return { ok: true, interet, prospectCree: !!r.prospectCree, avertissement: `Intérêt enregistré, mais la demande n'a pas pu être marquée « rapprochée » : ${m.erreur}` };
  return { ok: true, interet, prospectCree: !!r.prospectCree, dejaInteresse: !r.ok, avertissement };
}
