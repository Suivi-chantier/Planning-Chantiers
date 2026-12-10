// src/Invest/crm/AlerteMessagesEcran.jsx — bandeau « N message(s) non lu(s) du client » de la fiche client (tâche 13 du
// projet portail-client-invest). AUCUN accès à la base ni à l'horloge : tout est calculé par alerteMessages()
// (src/Invest/crm/alerteMessages.mjs) et arrive en props.
//
// États distincts à l'écran : chargement, erreur de lecture (rouge, jamais « aucun message »), base pas à jour (orange),
// aucun message non lu (discret), messages non lus — dans les temps (bleu), échéance proche (orange), engagement
// dépassé (rouge), personne prévenu ou notification en erreur (orange).
import React from "react";
import { ROUGE, ORANGE, BLEU } from "./ui";

const COULEURS = { erreur: ROUGE, depasse: ROUGE, proche: ORANGE, attention: ORANGE, info: BLEU };

export default function AlerteMessagesEcran({ T, alerte }) {
  const a = alerte || { etat: "chargement", ton: "neutre", titre: "", lignes: [] };
  const couleur = COULEURS[a.ton];
  const fort = a.etat === "non_lus" || (a.etat === "indisponible" && a.nonLus > 0);
  return (
    <div data-alerte-messages={a.etat} data-alerte-ton={a.ton} role={a.ton === "erreur" || a.ton === "depasse" ? "alert" : "status"}
      style={{ borderRadius: 8, padding: couleur ? "8px 12px" : "0 0 4px", marginBottom: 10, fontSize: 12.5, lineHeight: 1.5,
        border: couleur ? `1px solid ${couleur}` : "none", borderLeft: couleur ? `4px solid ${couleur}` : "none",
        background: couleur ? `${couleur}14` : "transparent", color: couleur && !fort ? couleur : T.textMuted }}>
      <div style={{ fontWeight: fort ? 700 : 400, fontSize: fort ? 13.5 : 12.5, color: fort ? (couleur || T.text) : undefined }}>{a.titre}</div>
      {a.lignes.map((l, i) => <div key={i} style={{ color: T.text }}>{l}</div>)}
    </div>
  );
}
