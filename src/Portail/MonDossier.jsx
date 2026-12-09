// src/Portail/MonDossier.jsx — CHARGEMENT de « Mes informations » (espace client).
//
// Le client n'écrit PAS dans le dossier : sa saisie est enregistrée en brouillon, puis envoyée à son conseiller,
// qui la vérifie avant de l'intégrer (migration 20261002180000). Ce module passe uniquement par
// portail_enregistrer_reponse / portail_reponses / portail_donnees_dossier / portail_maj_telephone.
// L'affichage est dans MonDossierEcran.jsx (aucun appel à la base), réutilisable en lecture seule.
// Il n'importe aucun module du bureau (le client ne reçoit pas le code de l'application collaborateurs).
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";

/** Données de « Mes informations » et actions d'écriture du client, pour MonDossierEcran. */
export function useMonDossier() {
  const [infos, setInfos] = useState({ etat: "chargement" });    // { etat: chargement | pret | erreur, reponses, connu }

  const charger = useCallback(async () => {
    const [r, d] = await Promise.all([
      supabase.from("portail_reponses").select("section,statut,donnees,soumis_le,traite_le,note_traitement,modifie_le"),
      supabase.rpc("portail_donnees_dossier"),
    ]);
    if (r.error || d.error) { setInfos({ etat: "erreur" }); return; }
    setInfos({ etat: "pret", reponses: Object.fromEntries((r.data || []).map((x) => [x.section, x])), connu: d.data || {} });
  }, []);
  useEffect(() => { charger(); }, [charger]);

  const actions = useMemo(() => ({
    enregistrerReponse: (section, donnees, soumettre) =>
      supabase.rpc("portail_enregistrer_reponse", { p_section: section, p_donnees: donnees, p_soumettre: soumettre }),
    majTelephone: (telephone) => supabase.rpc("portail_maj_telephone", { p_telephone: telephone }),
    rechargerInfos: charger,
  }), [charger]);

  return { infos, actions };
}
