// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — assistant IA : le seul point d'appel du modèle.
// Tout passe par la route existante /api/ai (authentification, rôles, quotas
// par utilisateur et coupe-circuit de l'application, journal ia_jobs) avec la
// tâche « division_assistant ». Aucune clé ici : elle n'existe que côté serveur.
// → { ok, resultat: { texte, appels }, meta, code, message }.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../../supabase";

// Codes d'erreur normalisés de /api/ai, traduits pour l'utilisateur.
const MESSAGES = {
  non_authentifie: "Votre session a expiré. Reconnectez-vous pour utiliser l'assistant.",
  quota_depasse: null, // le serveur dit quel plafond est atteint : on garde son texte
  tache_inconnue: "L'assistant n'est pas encore déployé sur ce serveur.",
  sortie_invalide: "Le modèle n'a pas su répondre dans le format attendu. Reformulez la question.",
  modele_indisponible: "L'assistant est momentanément indisponible. Le reste de la page reste utilisable.",
};

export async function appelerModele(entree, contexte) {
  try {
    const { data } = await supabase.auth.getSession();
    const jeton = data?.session?.access_token;
    if (!jeton) return { ok: false, code: "non_authentifie", message: MESSAGES.non_authentifie };
    const r = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jeton}` },
      body: JSON.stringify({ tache: "division_assistant", entree, contexte }),
    });
    const corps = await r.json().catch(() => null);
    if (!r.ok || !corps || corps.ok !== true) {
      const code = corps?.erreur?.code || "erreur_interne";
      return { ok: false, code, message: MESSAGES[code] || corps?.erreur?.message || `Erreur ${r.status}` };
    }
    return { ok: true, resultat: corps.resultat, meta: corps.meta || null };
  } catch (e) {
    return { ok: false, code: "reseau", message: `Appel impossible : ${e?.message || e}` };
  }
}
