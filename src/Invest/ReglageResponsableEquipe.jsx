// src/Invest/ReglageResponsableEquipe.jsx — chargement du réglage « Responsable d'équipe »
// (Réglages Invest → Utilisateurs ; tâche 11a du projet portail-client-invest).
// Trois fonctions de la base, aucune lecture ni écriture directe de table :
//   invest_responsable_equipe_lire()      — collaborateurs Invest actifs ;
//   invest_responsable_equipe_candidats() — seulement si la base dit « peut_modifier » ;
//   invest_designer_responsable_equipe()  — seule écriture, refusée par la base hors admin / direction.
// L'affichage est dans ResponsableEquipeEcran.jsx (aucun accès à la base).
import React, { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";
import ResponsableEquipeEcran from "./ResponsableEquipeEcran";
import { FONCTIONS_RESPONSABLE as F, etatResponsable, etatCandidats, resultatDesignation, unSeulEnvoi } from "./responsableEquipe.js";

export default function ReglageResponsableEquipe({ T }) {
  const [reponse, setReponse] = useState(null);
  const [candidats, setCandidats] = useState(null);
  const [choix, setChoix] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState(null);
  const garde = useRef(null);
  if (!garde.current) garde.current = unSeulEnvoi();

  const charger = useCallback(async () => {
    setReponse(null);
    const r = await supabase.rpc(F.lire);
    setReponse({ data: r.data, error: r.error });
    if (!r.error && r.data?.peut_modifier === true) {
      const c = await supabase.rpc(F.candidats);
      setCandidats(etatCandidats({ data: c.data, error: c.error }));
    } else {
      setCandidats(null);
    }
  }, []);
  useEffect(() => { charger(); }, [charger]);

  const etat = etatResponsable(reponse);
  const nomChoisi = candidats?.options?.find((o) => o.id === choix)?.nom || "";

  const confirmer = () => garde.current(async () => {
    setOccupe(true);
    const r = await supabase.rpc(F.designer, { p_utilisateur_id: choix });
    const res = resultatDesignation({ data: r.data, error: r.error }, nomChoisi);
    setOccupe(false);
    setConfirmation(false);
    setMessage(res);
    if (res.ok) { setChoix(""); await charger(); }
  });

  return (
    <ResponsableEquipeEcran T={T} etat={etat} candidats={candidats} choix={choix}
      onChoix={(v) => { setChoix(v); setMessage(null); }}
      confirmation={confirmation} onDemander={() => setConfirmation(true)} onConfirmer={confirmer}
      onAnnuler={() => setConfirmation(false)} occupe={occupe} message={message} onReessayer={charger} />
  );
}
