// todosDonnees.js — lecture / écriture des to-do partagées (page Notes & To-do).
//
// Les to-do vivent dans UN tableau JSON : planning_config, clé « bloc_todos ».
// Toute écriture partielle (cocher une case, ajouter une to-do depuis une
// autre page) RELIT la liste en base juste avant de la réécrire, pour ne pas
// écraser ce qu'un collègue vient d'enregistrer : c'est l'écriture de la bulle
// « Mes tâches » (BulleTodo), déplacée ici pour être partagée avec la page
// Opération (projet refonte-page-operation-fiche-chantier, tâche 3).
// Aucune nouvelle table, aucun nouveau droit : mêmes lignes, mêmes policies.
import { supabase } from "../supabase";

export const KEY_TODOS = "bloc_todos";

// Lecture : { todos, erreur }. Une erreur de lecture est RENDUE (jamais
// confondue avec une liste vide).
export async function chargerTodos() {
  try {
    const { data, error } = await supabase
      .from("planning_config").select("value").eq("key", KEY_TODOS).maybeSingle();
    if (error) return { todos: null, erreur: error.message || String(error) };
    return { todos: Array.isArray(data?.value) ? data.value : [], erreur: null };
  } catch (e) {
    return { todos: null, erreur: e?.message || String(e) };
  }
}

// Écriture : relit la liste, applique `transformer(liste) → nouvelle liste`,
// puis la réécrit. `repli` : liste à utiliser si la valeur en base n'est pas
// un tableau (BulleTodo garde son comportement historique). Sans repli, une
// lecture en échec annule l'écriture. Retour : { todos, erreur }.
export async function modifierTodos(transformer, { repli = null } = {}) {
  try {
    const { data, error } = await supabase
      .from("planning_config").select("value").eq("key", KEY_TODOS).maybeSingle();
    let base;
    if (Array.isArray(data?.value)) base = data.value;
    else if (repli) base = repli;
    else if (error) return { todos: null, erreur: error.message || String(error) };
    else base = [];
    const updated = transformer(base);
    const { error: errEcr } = await supabase.from("planning_config").upsert(
      { key: KEY_TODOS, value: updated, updated_at: new Date().toISOString() },
      { onConflict: "key" });
    if (errEcr) return { todos: null, erreur: errEcr.message || String(errEcr) };
    return { todos: updated, erreur: null };
  } catch (e) {
    return { todos: null, erreur: e?.message || String(e) };
  }
}
