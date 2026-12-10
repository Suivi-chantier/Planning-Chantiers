// src/Invest/crm/SansReponseClient.jsx — fiche client, bloc « Propositions sans réponse » (tâche 11b du projet
// portail-client-invest) : chargement et appels ; l'affichage est dans SansReponseEcran.jsx.
//   - lecture : la vue bureau invest_opportunite_envois_suivi (état calculé par la base, relance créée,
//     responsable prévenu) et la fonction invest_confier_client_contexte (responsable désigné ou non,
//     peut_confier, conseiller actuel, conseillers proposables, historique) ;
//   - écriture : UNE seule fonction de la base, invest_confier_client_conseiller, après confirmation ;
//     un double clic n'envoie qu'une demande. Aucune table écrite en direct.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../supabase";
import SansReponseEcran from "./SansReponseEcran.jsx";
import { FONCTIONS_SANS_REPONSE as F, COLONNES_SUIVI_SANS_REPONSE, etatSansReponse, resultatConfier, unSeulEnvoi } from "./sansReponseVue.js";

export default function SansReponseClient({ T, clientId, rev = 0, onChange }) {
  const [lecture, setLecture] = useState({ envois: null, contexte: null });
  const [ouvert, setOuvert] = useState(false);
  const [choix, setChoix] = useState("");
  const [motif, setMotif] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState(null);
  const garde = useRef(unSeulEnvoi());

  const charger = useCallback(() => {
    let actif = true;
    setLecture({ envois: null, contexte: null });
    const erreur = (error) => ({ data: null, error: error || { message: "lecture impossible" } });
    Promise.all([
      Promise.resolve(supabase.from("invest_opportunite_envois_suivi").select(COLONNES_SUIVI_SANS_REPONSE).eq("client_id", clientId)).then((r) => r, erreur),
      Promise.resolve(supabase.rpc(F.contexte, { p_client_id: clientId })).then((r) => r, erreur),
    ]).then(([envois, contexte]) => { if (actif) setLecture({ envois, contexte }); });
    return () => { actif = false; };
  }, [clientId]);

  useEffect(() => charger(), [charger, rev]);

  const etat = etatSansReponse(lecture.envois, lecture.contexte);
  const nomChoisi = etat.options?.find((o) => o.id === choix)?.nom || "";

  const confirmer = () => garde.current(async () => {
    setOccupe(true);
    setMessage(null);
    let r;
    try {
      r = await supabase.rpc(F.confier, { p_client_id: clientId, p_nouveau_conseiller_id: choix, p_motif: motif.trim() || null });
    } catch (e) {
      r = { data: null, error: { message: e?.message || "erreur réseau" } };
    }
    const res = resultatConfier(r, nomChoisi);
    setMessage(res);
    setOccupe(false);
    if (res.ok) {
      setOuvert(false); setChoix(""); setMotif("");
      if (onChange) onChange(); else charger();   // la fiche recharge tout (conseiller affiché en en-tête compris)
    }
  });

  return (
    <SansReponseEcran T={T} etat={etat} ouvert={ouvert} choix={choix} onChoix={setChoix} motif={motif} onMotif={setMotif}
      onOuvrir={() => { setOuvert(true); setMessage(null); }} onConfirmer={confirmer}
      onAnnuler={() => { setOuvert(false); setChoix(""); setMotif(""); }} occupe={occupe} message={message} onReessayer={charger} />
  );
}
