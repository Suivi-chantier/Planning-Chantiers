// src/Invest/crm/profilEcriture.js — écritures de l'onglet « Profil » de la fiche client (projet fiche-client-salesforce,
// tâche 7). AUCUNE règle ici : la préparation est dans ficheProfilVue.mjs (pure). Une seule table : invest_clients.
// Chaque écriture relit la ligne FRAÎCHE juste avant (strategie_data est un seul objet partagé avec la liste de pièces,
// le Dossier investisseur, le point d'étape : seule la clé modifiée change). Jamais de suppression, jamais d'effacement.
// Trace : profil_sources[champ] = { source: "conseiller", le, par_id } (invest_clients n'a pas de journal).
import { supabase } from "../../supabase";
import { preparerChampProfil, preparerValidation } from "./ficheProfilVue";

const refus = "Modification refusée (droits insuffisants ou fiche introuvable).";
const resultat = ({ data, error }) => (error ? `Enregistrement impossible : ${error.message}` : data?.length ? null : refus);

/** Un champ du profil (budget, apport, capacité d'emprunt, objectifs). @returns erreur ou null */
export async function enregistrerChampProfil({ clientId, cle, saisie, auteurId }) {
  const r = await supabase.from("invest_clients").select("id,budget,strategie_data,profil_sources").eq("id", clientId).single();
  if (r.error) return `Lecture impossible de la fiche : ${r.error.message}. Rien n'a été enregistré.`;
  const p = preparerChampProfil({ client: r.data, cle, saisie, auteurId, maintenant: new Date().toISOString() });
  if (p.erreur) return p.erreur;
  return resultat(await supabase.from("invest_clients").update(p.patch).eq("id", clientId).select("id"));
}

/** Validation du profil par le conseiller (« Profil validé le … par … »). @returns erreur ou null */
export async function validerProfil({ clientId, profil, auteurId }) {
  const p = preparerValidation({ profil, auteurId, maintenant: new Date().toISOString() });
  if (p.erreur) return p.erreur;
  return resultat(await supabase.from("invest_clients").update(p.patch).eq("id", clientId).select("id"));
}
