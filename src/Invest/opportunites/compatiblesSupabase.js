// src/Invest/opportunites/compatiblesSupabase.js — lectures de la recherche des
// investisseurs compatibles (tâche 16). Lecture seule : les règles sont dans
// compatibilite.mjs. Les prospects et les clients sont lus par pages de 1000 ;
// une lecture en échec est une erreur, jamais « aucun investisseur compatible ».
// L'adresse du bien n'est jamais lue ici.
import { lireTout } from "./interetsSupabase.js";
import { investisseursCompatibles, cibleOpportunite } from "./compatibilite.js";

const msg = (e) => e?.message || "Erreur inconnue";
const COLONNES_PROSPECT = "id,nom,prenom,email,telephone,statut,is_deleted,converted_client_id,budget_global,apport,capacite_emprunt,zone_recherche,strategie,type_bien";
const COLONNES_CLIENT = "id,nom,prenom,email,telephone,statut,budget,strategie_data";

/** `detail` : { opp, bien, versions } de DetailOpportunite ; renvoie la cible et les compatibles. */
export async function chercherCompatibles(supabase, { opportunite, version, bien }) {
  const [p, c, i] = await Promise.all([
    lireTout(() => supabase.from("invest_prospects").select(COLONNES_PROSPECT).eq("is_deleted", false).order("id")),
    lireTout(() => supabase.from("invest_clients").select(COLONNES_CLIENT).order("id")),
    supabase.from("invest_opportunite_interets").select("prospect_id,client_id").eq("opportunite_id", opportunite.id),
  ]);
  const err = p.error || c.error || i.error;
  if (err) return { ok: false, erreur: msg(err) };
  const cible = cibleOpportunite({ opportunite, version, bien });
  return { ok: true, cible, ...investisseursCompatibles({ cible, prospects: p.data, clients: c.data, interets: i.data || [] }) };
}
