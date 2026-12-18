// src/Invest/crm/jalonsEcriture.js — LE geste « cocher / décocher un jalon » (projet crm-frise-4-phases, tâche 2 ;
// sorti de JalonsDossier.jsx par le projet fiche-client-salesforce, tâche 2, pour être partagé).
//
// Utilisé par le bloc « Jalons » de la fiche dossier (JalonsDossier.jsx) et par le bouton « Cocher « <jalon en cours> » »
// de l'en-tête de la fiche client (FicheEntete.jsx) : même préparation (preparerJalon, jalonsCoches.mjs), même écriture.
// Écriture : public.invest_dossier_jalons seulement (insert / update ; décocher = état « annule », rien n'est supprimé).
// La phase n'est jamais écrite : elle est recalculée à la relecture.
import { supabase } from "../../supabase";
import { preparerJalon } from "./jalonsCoches";

/**
 * @param cochage  { id, statut, jalons (jalons lus par vueJalons, par clé), lignes (jalons cochés à la main) }
 * @returns {Promise<{ erreur: string|null, ligne: object|null }>}  erreur dite en clair ; rien n'est écrit si la
 *   préparation refuse (jalon déjà prouvé, date future, dossier clos…).
 */
export async function enregistrerJalon({ cochage, cle, etat, date = null, commentaire = null, monId = "", aujourdhui }) {
  const prep = preparerJalon(cochage, cle, etat, date, aujourdhui,
    { commentaire, parId: monId || null, maintenant: new Date().toISOString() });
  if (prep.erreurs.length) return { erreur: prep.erreurs.join(" "), ligne: null };
  const req = prep.operation === "insert"
    ? supabase.from("invest_dossier_jalons").insert(prep.ligne).select("*")
    : supabase.from("invest_dossier_jalons").update(prep.ligne).eq("id", prep.existante.id).select("*");
  const { data, error } = await req;
  if (error) return { erreur: `Enregistrement impossible : ${error.message}`, ligne: null };
  if (!data?.length) return { erreur: "Enregistrement refusé (droits insuffisants).", ligne: null };
  return { erreur: null, ligne: data[0] };
}
