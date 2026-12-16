// Profero Plan — niveaux d'une étude, lus par l'écran de l'étude (tâche 3 du
// projet design-profero-plan) : le sélecteur de niveau des onglets en a besoin
// même quand l'onglet « Niveaux » (BlocBatiments) n'est pas affiché.
// Lecture seule (donnees/etudesDonnees.js). Ordre : celui du tableau des
// niveaux (bâtiment par bâtiment, niveauxDuBatiment).
import { useEffect } from "react";
import { supabase } from "../../../supabase";
import { listerBatiments, listerNiveaux } from "../../donnees/etudesDonnees.js";
import { niveauxDuBatiment } from "../saisieNiveau.js";

// onCharges(niveaux, batiments) ; onErreur(message) : lecture impossible (affichée comme telle, jamais « aucun niveau »).
export function useNiveauxEtude(etudeId, rafraichir, onCharges, onErreur) {
  useEffect(() => {
    let actif = true;
    Promise.all([listerBatiments(supabase, etudeId), listerNiveaux(supabase, etudeId)]).then(([b, n]) => {
      if (!actif) return;
      if (b.erreur || n.erreur) { onErreur(b.erreur || n.erreur); return; }
      onCharges(b.batiments.flatMap((bat) => niveauxDuBatiment(n.niveaux, bat.id)), b.batiments);
    });
    return () => { actif = false; };
  }, [etudeId, rafraichir]); // eslint-disable-line react-hooks/exhaustive-deps
}
