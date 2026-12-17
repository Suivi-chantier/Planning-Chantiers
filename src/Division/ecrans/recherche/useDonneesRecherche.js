// Profero Plan — données de l'écran de recherche « Bien ou opération » (tâche 3
// des premiers retours) : les études non archivées (nombre d'études par carte,
// « Études récentes ») et les liens opération → bien. Les biens et les
// opérations ne sont PAS relus ici : la page les a déjà (listerBiensPourPlan,
// chargerOperations de la coquille).
// Études illisibles → etudes = null : les cartes disent « études non lues »,
// jamais « aucune étude ».
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../../supabase";
import { listerEtudesActives } from "../../donnees/etudesDonnees.js";
import { liensBiensOperations } from "../../visite/lectureVisiteBien.js";

export function useDonneesRecherche() {
  const [etat, setEtat] = useState({ charge: false, etudes: [], erreurEtudes: null, liens: [], erreurLiens: null });
  const recharger = useCallback(async () => {
    const [e, l] = await Promise.all([listerEtudesActives(supabase), liensBiensOperations(supabase)]);
    setEtat({ charge: true, etudes: e.erreur ? null : e.etudes, erreurEtudes: e.erreur || null, liens: l.erreur ? [] : l.liens, erreurLiens: l.erreur || null });
  }, []);
  useEffect(() => { recharger(); }, [recharger]);
  return { ...etat, recharger };
}
