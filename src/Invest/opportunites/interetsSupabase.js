// src/Invest/opportunites/interetsSupabase.js — accès base des intérêts (tâche 14).
// Les règles sont dans interets.mjs et ../crm/rapprochement.mjs ; ici, uniquement
// les appels Supabase.
import { chercherCandidats } from "../crm/rapprochement.js";
import { ligneInteret, prospectDepuisSaisie, ligneHistorique, compterInteresses } from "./interets.js";

const msg = (e) => e?.message || "Erreur inconnue";
const TAILLE_PAGE = 1000;

// Lecture par pages (la limite par défaut de l'API est de 1000 lignes).
export async function lireTout(construire) {
  const lignes = [];
  for (let debut = 0; ; debut += TAILLE_PAGE) {
    const { data, error } = await construire().range(debut, debut + TAILLE_PAGE - 1);
    if (error) return { error };
    lignes.push(...(data || []));
    if (!data || data.length < TAILLE_PAGE) return { data: lignes };
  }
}

/**
 * Recherche des doublons AVANT toute création : lit les prospects non supprimés
 * ET les clients, compare côté application (téléphone et nom ne se comparent
 * pas en SQL). Renvoie les candidats classés (même e-mail > même téléphone >
 * même nom + prénom). Une lecture en échec est une erreur, jamais « aucun doublon ».
 */
export async function rechercherCandidats(supabase, saisie) {
  const [p, c] = await Promise.all([
    lireTout(() => supabase.from("invest_prospects").select("id,nom,prenom,email,telephone,statut,converted_client_id,is_deleted").eq("is_deleted", false).order("id")),
    lireTout(() => supabase.from("invest_clients").select("id,nom,prenom,email,telephone").order("id")),
  ]);
  if (p.error || c.error) return { ok: false, erreur: msg(p.error || c.error), candidats: [] };
  return { ok: true, candidats: chercherCandidats(saisie, { prospects: p.data, clients: c.data }) };
}

export async function chargerInteressesOpportunite(supabase, opportuniteId) {
  const { data, error } = await supabase.from("invest_opportunite_interets").select("*").eq("opportunite_id", opportuniteId).order("created_at", { ascending: false });
  if (error) return { ok: false, erreur: msg(error), interets: [], prospects: new Map(), clients: new Map() };
  const interets = data || [];
  const idsP = interets.map((i) => i.prospect_id).filter(Boolean);
  const idsC = interets.map((i) => i.client_id).filter(Boolean);
  const [p, c] = await Promise.all([
    idsP.length ? supabase.from("invest_prospects").select("id,nom,prenom,email,telephone").in("id", idsP) : { data: [] },
    idsC.length ? supabase.from("invest_clients").select("id,nom,prenom,email,telephone").in("id", idsC) : { data: [] },
  ]);
  return { ok: true, interets, prospects: new Map((p.data || []).map((x) => [x.id, x])), clients: new Map((c.data || []).map((x) => [x.id, x])) };
}

/** Compteur de la liste des opportunités : null si la lecture échoue (affiché « — »). */
export async function compterInteressesParOpportunite(supabase, idsOpportunites) {
  if (!idsOpportunites.length) return new Map();
  const { data, error } = await supabase.from("invest_opportunite_interets").select("opportunite_id").in("opportunite_id", idsOpportunites);
  if (error) return null;
  return compterInteresses(data || [], idsOpportunites);
}

async function ecrireHistorique(supabase, params) {
  const h = ligneHistorique(params);
  const { error } = await supabase.from(h.table).insert(h.ligne);
  return error ? msg(error) : null;
}

/**
 * Ajoute un intéressé. `choix` : { type: "prospect"|"client", id } pour
 * « C'est cette personne » ; null pour « Nouvelle personne » (crée un prospect).
 * L'historique CRM est écrit après l'intérêt ; s'il échoue, l'intérêt reste
 * enregistré et l'avertissement est renvoyé (jamais silencieux).
 */
export async function ajouterInteresse(supabase, { opportunite, saisie, choix, utilisateur, auteur, aujourdhui, source = "" }) {
  let personne = choix;
  let prospectCree = false;
  if (!personne) {
    const { data, error } = await supabase.from("invest_prospects")
      .insert(prospectDepuisSaisie(saisie, { responsable: utilisateur?.nom || auteur || "", auteur, source })).select("id").single();
    if (error) return { ok: false, erreur: `Création du prospect refusée : ${msg(error)}` };
    personne = { type: "prospect", id: data.id }; prospectCree = true;
  }
  const l = ligneInteret({ opportunite, personne, saisie, consultantId: utilisateur?.id, aujourdhui });
  if (!l.ok) return { ok: false, erreur: l.raison };
  const { data, error } = await supabase.from("invest_opportunite_interets").insert(l.ligne).select("*").single();
  if (error) {
    const doublon = /duplicate|unique|23505/i.test(error.message || error.code || "");
    return { ok: false, doublon, prospectCree, erreur: doublon ? "Cette personne est déjà enregistrée comme intéressée par cette opportunité." : `Enregistrement refusé : ${msg(error)}`
      + (prospectCree ? " Le prospect vient d'être créé : il reste dans le CRM." : "") };
  }
  const avert = await ecrireHistorique(supabase, { personne, evenement: "ajout", opportunite, interet: data, auteur, maintenant: new Date().toISOString() });
  return { ok: true, interet: data, personne, prospectCree, avertissement: avert ? `Intérêt enregistré, mais l'historique CRM n'a pas pu être écrit : ${avert}` : null };
}

/** Modifie le statut commercial et/ou la prochaine action ; une ligne d'historique par changement. */
export async function modifierInteret(supabase, { opportunite, interet, patch, auteur }) {
  const champs = {};
  const evenements = [];
  if (patch.statut_commercial !== undefined && patch.statut_commercial !== interet.statut_commercial) { champs.statut_commercial = patch.statut_commercial; evenements.push("statut"); }
  if ((patch.prochaine_action !== undefined && (patch.prochaine_action || "") !== (interet.prochaine_action || ""))
    || (patch.date_prochaine_action !== undefined && (patch.date_prochaine_action || null) !== (interet.date_prochaine_action || null))) {
    champs.prochaine_action = (patch.prochaine_action ?? interet.prochaine_action) || null;
    champs.date_prochaine_action = (patch.date_prochaine_action !== undefined ? patch.date_prochaine_action : interet.date_prochaine_action) || null;
    evenements.push("prochaine_action");
  }
  if (!evenements.length) return { ok: true, interet, avertissement: null };
  champs.updated_at = new Date().toISOString();
  const { data, error } = await supabase.from("invest_opportunite_interets").update(champs).eq("id", interet.id).select("*").single();
  if (error) return { ok: false, erreur: `Modification refusée : ${msg(error)}` };
  const personne = { type: interet.prospect_id ? "prospect" : "client", id: interet.prospect_id || interet.client_id };
  const avertissements = [];
  for (const evenement of evenements) {
    const a = await ecrireHistorique(supabase, { personne, evenement, opportunite, interet: data, avant: interet.statut_commercial, auteur, maintenant: new Date().toISOString() });
    if (a) avertissements.push(a);
  }
  return { ok: true, interet: data, avertissement: avertissements.length ? `Modification enregistrée, mais l'historique CRM n'a pas pu être écrit : ${avertissements[0]}` : null };
}
