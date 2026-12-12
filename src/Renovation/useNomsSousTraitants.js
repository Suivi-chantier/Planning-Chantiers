// useNomsSousTraitants — noms des sous-traitants pour les barres
// « Sous-traitant <nom> » du planning (projet « Chantiers sous-traités »,
// tâche 7). Lecture seule, par le même circuit que la fiche chantier
// (chargerFournisseursSousTraitance, tâche 2). Aucune lecture tant qu'aucun
// chantier n'est sous-traité : le planning des chantiers internes ne change pas.
//
// Renvoie { nomsParId, erreur } : nomsParId vaut null tant que la liste n'est
// pas lue (libellé « nom en cours de lecture »), {} si la lecture a échoué
// (libellé « Sous-traitant introuvable » + erreur affichée par l'écran).
import { useEffect, useState } from "react";
import { estSousTraite } from "./sousTraitance";
import { indexNomsSousTraitants } from "./planningSousTraitant";
import { chargerFournisseursSousTraitance } from "./sousTraitantsDonnees";

export function useNomsSousTraitants(chantiers) {
  const besoin = (Array.isArray(chantiers) ? chantiers : []).some(estSousTraite);
  const [etat, setEtat] = useState({ nomsParId: null, erreur: null });
  useEffect(() => {
    if (!besoin) return undefined;
    let annule = false;
    chargerFournisseursSousTraitance().then(({ fournisseurs, erreur }) => {
      if (!annule) setEtat({ nomsParId: indexNomsSousTraitants(fournisseurs), erreur });
    });
    return () => { annule = true; };
  }, [besoin]);
  return etat;
}
