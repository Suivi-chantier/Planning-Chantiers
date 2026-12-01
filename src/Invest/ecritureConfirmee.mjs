// Une écriture n'est « réussie » qu'après confirmation — module pur.
//
// Supabase ne lève pas d'exception : il renvoie { data, error }. Et une mise à jour
// refusée par les droits (RLS) ou visant une ligne disparue renvoie error = null
// avec zéro ligne modifiée. Les deux cas doivent être vus comme un ÉCHEC, sinon
// l'écran affiche un succès qui n'a pas eu lieu.
//
// Usage : verifierEcriture(await supabase.from(t).update(p).eq("id", id).select("id"), "Prospect X")

export function messageEchecEcriture(res, libelle) {
  const { data, error } = res || {};
  if (error) return `${libelle} non enregistré : ${error.message || "erreur inconnue"}`;
  if (!Array.isArray(data) || data.length === 0) {
    return `${libelle} non enregistré : aucune ligne modifiée (droits insuffisants ou fiche introuvable)`;
  }
  return null;
}

export function verifierEcriture(res, libelle) {
  const message = messageEchecEcriture(res, libelle);
  if (message) throw new Error(message);
  return res.data;
}
