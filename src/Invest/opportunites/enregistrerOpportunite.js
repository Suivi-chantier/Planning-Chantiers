// src/Invest/opportunites/enregistrerOpportunite.js — écriture en base d'une
// nouvelle opportunité (tâche 7). Les lignes sont préparées par le module pur
// `sourceOpportunite.mjs` (preparerEnregistrement) ; ici, uniquement les appels.
//
// Ordre : opportunité → version brouillon n°1 → pointeur de version courante →
// événement « creation ». Si une étape échoue après la création de
// l'opportunité, elle est supprimée (les versions et événements partent avec)
// pour ne laisser aucune opportunité à moitié créée.
export async function enregistrerOpportunite(supabase, preparation) {
  const { data: opp, error: e1 } = await supabase.from("invest_opportunites").insert(preparation.opportunite).select("id,reference").single();
  if (e1 || !opp) return { ok: false, erreur: e1?.message || "Création impossible" };

  const annuler = async (erreur) => { await supabase.from("invest_opportunites").delete().eq("id", opp.id); return { ok: false, erreur }; };

  const { data: ver, error: e2 } = await supabase.from("invest_opportunite_versions").insert(preparation.version(opp.id)).select("id").single();
  if (e2 || !ver) return annuler(e2?.message || "Version impossible à créer");

  const { error: e3 } = await supabase.from("invest_opportunites").update({ version_courante_id: ver.id }).eq("id", opp.id);
  if (e3) return annuler(e3.message);

  const { error: e4 } = await supabase.from("invest_opportunite_evenements").insert(preparation.evenement(opp.id));
  if (e4) return annuler(e4.message);

  return { ok: true, id: opp.id, reference: opp.reference, versionId: ver.id };
}
