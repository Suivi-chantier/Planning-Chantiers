// src/Invest/opportunites/LigneReponseClient.jsx — réponse du client à une proposition envoyée, côté BUREAU (tâche 10 du
// projet portail-client-invest). Un seul composant pour la fiche opportunité (section « Envoyer au client ») et la fiche
// client (« Propositions envoyées ») : même état (calculé par la base, vue invest_opportunite_envois_suivi), même
// phrase (resumeReponseBureau, module partagé avec l'espace client). Aucun calcul de délai ici.
import React from "react";
import { resumeReponseBureau } from "../../Portail/reponsePropositionVue.js";

const COULEURS = { ok: "#16a34a", attente: "#d97706", alerte: "#dc2626", neutre: null };

export default function LigneReponseClient({ T, envoi }) {
  const r = resumeReponseBureau(envoi);
  const couleur = COULEURS[r.ton] || T?.textMuted;
  return (
    <span data-reponse-client={r.etat} style={{ display: "block", marginTop: 2 }}>
      <b style={{ color: couleur }}>Réponse : {r.libelle}</b>
      {r.detail && <span style={{ color: T?.textMuted }}> — {r.detail}</span>}
      {r.message && <span style={{ display: "block", fontStyle: "italic", color: T?.text, whiteSpace: "pre-line" }}>« {r.message} »</span>}
    </span>
  );
}
