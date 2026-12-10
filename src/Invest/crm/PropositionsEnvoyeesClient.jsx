// src/Invest/crm/PropositionsEnvoyeesClient.jsx — fiche client, bloc « Propositions envoyées » (tâche 10 du projet
// portail-client-invest) : les propositions d'investissement envoyées dans l'espace du client et SA réponse
// (Intéressé, question, pas pour lui avec le motif, son message, la date ; « En attente (répondre avant le …) » ;
// « Sans réponse »). Même vue (invest_opportunite_envois_suivi) et même composant d'affichage (LigneReponseClient)
// que la fiche opportunité : même état, même explication, aucun recalcul. Lecture seule.
// Chargement / erreur / base pas à jour / aucun envoi : quatre états distincts (une impossibilité reste visible).
import React, { useEffect, useState } from "react";
import { supabase } from "../../supabase";
import { chargerEnvoisClient } from "../opportunites/envoiClientSupabase.js";
import LigneReponseClient from "../opportunites/LigneReponseClient.jsx";
import { SectionBloc, Carte, Discret, ROUGE, ORANGE, dateFr } from "./ui";

export const TEXTES_PROPOSITIONS_CLIENT = Object.freeze({
  titre: "Propositions envoyées",
  chargement: "Lecture des propositions envoyées…",
  erreur: "Propositions envoyées : lecture impossible pour le moment. Rechargez la fiche ou réessayez plus tard.",
  indisponible: "Réponses aux propositions : pas encore disponibles (base pas encore à jour pour la tâche 10).",
  vide: "Aucune proposition d'investissement envoyée dans l'espace de ce client.",
  sansTitre: "Proposition d'investissement",
});

/** Affichage seul (sans base) : utilisé par le bloc et par le contrôle de rendu. */
export function PropositionsEnvoyeesVue({ T, lecture }) {
  const t = TEXTES_PROPOSITIONS_CLIENT;
  let corps;
  if (!lecture || lecture.etat === "chargement") corps = <Discret T={T}>{t.chargement}</Discret>;
  else if (lecture.etat === "erreur") corps = <Discret T={T} style={{ color: ROUGE }}>{t.erreur}</Discret>;
  else if (lecture.etat === "indisponible") corps = <Discret T={T} style={{ color: ORANGE }}>{t.indisponible}</Discret>;
  else if (!lecture.envois.length) corps = <Discret T={T}>{t.vide}</Discret>;
  else corps = lecture.envois.map((e) => (
    <div key={e.id} data-proposition-envoyee={e.id} style={{ padding: "8px 0", borderBottom: `1px solid ${T.border}`, fontSize: 12.5 }}>
      <b style={{ color: T.text }}>{e.titre || t.sansTitre}</b>
      <span style={{ color: T.textMuted }}> — envoyée le {dateFr(e.envoye_le)}{e.statut === "retiree" ? `, retirée le ${dateFr(e.retiree_le)}` : ""}</span>
      <LigneReponseClient T={T} envoi={e} />
    </div>));
  return <SectionBloc T={T} titre={t.titre}><Carte T={T}><div data-propositions-envoyees={lecture?.etat || "chargement"}>{corps}</div></Carte></SectionBloc>;
}

export default function PropositionsEnvoyeesClient({ T, clientId, rev = 0 }) {
  const [lecture, setLecture] = useState({ etat: "chargement" });
  useEffect(() => {
    let actif = true;
    setLecture({ etat: "chargement" });
    chargerEnvoisClient(supabase, clientId).then((r) => { if (actif) setLecture(r); }, () => { if (actif) setLecture({ etat: "erreur" }); });
    return () => { actif = false; };
  }, [clientId, rev]);
  return <PropositionsEnvoyeesVue T={T} lecture={lecture} />;
}
