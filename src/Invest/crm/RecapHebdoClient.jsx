// src/Invest/crm/RecapHebdoClient.jsx — fiche client : dernier récapitulatif hebdomadaire envoyé (ou non) au client
// (tâche 14 du projet portail-client-invest). Lecture SEULE du journal invest_portail_recaps (lecture réservée aux
// collaborateurs Invest ayant la page CRM ou Structuration ; aucune écriture possible depuis l'application : seule
// la fonction Edge portail-recap-hebdo écrit). L'affichage est dans RecapHebdoEcran.jsx, l'état calculé par
// etatRecapBureau() : une erreur de lecture ne s'affiche jamais comme « aucun récapitulatif ».
import React, { useEffect, useState } from "react";
import { supabase } from "../../supabase";
import RecapHebdoEcran from "./RecapHebdoEcran.jsx";
import { SectionBloc, Carte } from "./ui";
import { etatRecapBureau } from "../../Portail/portailRecapHebdo.js";

const COLONNES = "semaine,statut,motif,sujet,destinataire,cree_le,maj_le,envoye_le";

export default function RecapHebdoClient({ T, clientId, accesPortail = null, rev = 0 }) {
  const [lecture, setLecture] = useState(undefined);
  useEffect(() => {
    let actif = true;
    setLecture(undefined);
    Promise.resolve(supabase.from("invest_portail_recaps").select(COLONNES).eq("client_id", clientId)
      .order("semaine", { ascending: false }).limit(1))
      .then((r) => r, (e) => ({ data: null, error: { message: e?.message || "lecture impossible" } }))
      .then((r) => { if (actif) setLecture(r); });
    return () => { actif = false; };
  }, [clientId, rev]);
  const etat = etatRecapBureau(lecture, accesPortail);
  return <SectionBloc T={T} titre={etat.titre}><Carte T={T}><RecapHebdoEcran T={T} etat={etat} /></Carte></SectionBloc>;
}
