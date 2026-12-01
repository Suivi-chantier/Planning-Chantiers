// src/Invest/opportunites/carteCrmSupabase.js — accès base de la carte
// « Opportunités » des fiches prospect et client et du rattachement à la
// conversion (tâche 15). Les règles sont dans carteCrm.mjs et interets.mjs ;
// ici, uniquement les appels Supabase. Aucune table, aucune policy nouvelle :
// on lit et écrit invest_opportunite_interets (tâche 14).
import { ligneCarte, opportunitesProposables, planRattachement, texteRattachement, texteDoublon, SAISIE_PROPOSITION } from "./carteCrm.js";
import { ajouterInteresse } from "./interetsSupabase.js";

const msg = (e) => e?.message || "Erreur inconnue";
const colonne = (personne) => (personne.type === "client" ? "client_id" : "prospect_id");
const COLONNES_OPP = "id,reference,strategie,statut,bien_id,version_courante_id";

async function lireOpportunites(supabase, ids) {
  if (!ids.length) return { ok: true, opps: new Map(), biens: new Map() };
  const o = await supabase.from("invest_opportunites").select(COLONNES_OPP).in("id", ids);
  if (o.error) return { ok: false, erreur: msg(o.error) };
  const idsBiens = [...new Set((o.data || []).map((x) => x.bien_id).filter(Boolean))];
  // Ville seulement : l'adresse du bien n'est jamais lue ici.
  const b = idsBiens.length ? await supabase.from("invest_biens").select("id,ville").in("id", idsBiens) : { data: [] };
  if (b.error) return { ok: false, erreur: msg(b.error) };
  return { ok: true, opps: new Map((o.data || []).map((x) => [x.id, x])), biens: new Map((b.data || []).map((x) => [x.id, x])) };
}

/** Intérêts d'une personne ({ type: "prospect"|"client", id }) avec référence, ville, stratégie. */
export async function chargerCarte(supabase, personne) {
  const { data, error } = await supabase.from("invest_opportunite_interets").select("*").eq(colonne(personne), personne.id).order("created_at", { ascending: false });
  if (error) return { ok: false, erreur: msg(error), lignes: [], interets: [] };
  const interets = data || [];
  const l = await lireOpportunites(supabase, [...new Set(interets.map((i) => i.opportunite_id))]);
  if (!l.ok) return { ok: false, erreur: l.erreur, lignes: [], interets };
  return { ok: true, interets, lignes: interets.map((i) => { const o = l.opps.get(i.opportunite_id); return ligneCarte(i, o, o ? l.biens.get(o.bien_id) : null); }) };
}

/** Opportunités en commercialisation non encore proposées à cette personne. */
export async function chargerProposables(supabase, interets) {
  const { data, error } = await supabase.from("invest_opportunites").select(COLONNES_OPP).eq("statut", "en_commercialisation");
  if (error) return { ok: false, erreur: msg(error), proposables: [] };
  const l = await lireOpportunites(supabase, (data || []).map((o) => o.id));
  if (!l.ok) return { ok: false, erreur: l.erreur, proposables: [] };
  return { ok: true, proposables: opportunitesProposables(data || [], interets).map((o) => ({ ...o, ville: l.biens.get(o.bien_id)?.ville || null })) };
}

/**
 * « Proposer une opportunité » : crée l'intérêt (canal « autre ») et écrit
 * l'historique CRM, par la même fonction que la section « Investisseurs
 * intéressés » de l'opportunité (tâche 14).
 */
export function proposerOpportunite(supabase, { opportunite, personne, utilisateur, auteur, aujourdhui }) {
  return ajouterInteresse(supabase, { opportunite, saisie: { ...SAISIE_PROPOSITION }, choix: { type: personne.type, id: personne.id }, utilisateur, auteur, aujourdhui });
}

/**
 * À la conversion : les intérêts du prospect passent au client (une seule mise à
 * jour par ligne : prospect_id → null ET client_id → client, donc la contrainte
 * « un seul des deux » tient à chaque instant). Un doublon (le client a déjà un
 * intérêt pour la même opportunité) : on garde celui du client ; celui du prospect
 * n'est retiré qu'après avoir été consigné dans l'historique du client, et reste
 * en place si cette note ne peut pas être écrite. Rien n'est silencieux.
 */
export async function rattacherInteretsAuClient(supabase, { prospectId, clientId, auteur }) {
  const [p, c] = await Promise.all([
    supabase.from("invest_opportunite_interets").select("*").eq("prospect_id", prospectId),
    supabase.from("invest_opportunite_interets").select("*").eq("client_id", clientId),
  ]);
  if (p.error || c.error) return { ok: false, deplaces: 0, doublons: 0, avertissements: [`Intérêts non rattachés au client (lecture impossible : ${msg(p.error || c.error)}).`] };
  const plan = planRattachement({ interetsProspect: p.data || [], interetsClient: c.data || [] });
  if (!plan.aDeplacer.length && !plan.doublons.length) return { ok: true, deplaces: 0, doublons: 0, avertissements: [] };

  const concernes = [...new Set([...plan.aDeplacer, ...plan.doublons.map((d) => d.retire)].map((i) => i.opportunite_id))];
  const l = await lireOpportunites(supabase, concernes);
  const refs = new Map(l.ok ? [...l.opps.values()].map((o) => [o.id, o.reference]) : []);
  const avertissements = [];
  const note = async (contenu) => {
    const { error } = await supabase.from("invest_notes").insert({ client_id: clientId, auteur: auteur || "", type: "commentaire", contenu });
    return error ? msg(error) : null;
  };

  const deplaces = [];
  for (const i of plan.aDeplacer) {
    const { error } = await supabase.from("invest_opportunite_interets").update({ client_id: clientId, prospect_id: null, updated_at: new Date().toISOString() }).eq("id", i.id).select("id").single();
    if (error) avertissements.push(`Un intérêt n'a pas pu être rattaché au client (${msg(error)}) : il reste sur la fiche prospect.`);
    else deplaces.push(i);
  }
  if (deplaces.length) {
    const e = await note(texteRattachement(deplaces, refs));
    if (e) avertissements.push(`Intérêts rattachés, mais l'historique du client n'a pas pu être écrit : ${e}`);
  }

  let doublons = 0;
  for (const d of plan.doublons) {
    const e = await note(texteDoublon(d, refs));
    if (e) { avertissements.push(`Un doublon d'intérêt n'a pas pu être consigné dans l'historique du client (${e}) : il reste sur la fiche prospect, rien n'est supprimé.`); continue; }
    const r = await supabase.from("invest_opportunite_interets").delete().eq("id", d.retire.id);
    if (r.error) avertissements.push(`Un doublon d'intérêt n'a pas pu être retiré du prospect (${msg(r.error)}).`);
    else doublons += 1;
  }
  return { ok: true, deplaces: deplaces.length, doublons, avertissements };
}
