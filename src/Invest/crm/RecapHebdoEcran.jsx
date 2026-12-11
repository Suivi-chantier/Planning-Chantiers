// src/Invest/crm/RecapHebdoEcran.jsx — bloc « Récapitulatif hebdomadaire (e-mail au client) » de la fiche client
// (tâche 14 du projet portail-client-invest). AUCUN accès à la base ni à l'horloge : l'état est calculé par
// etatRecapBureau() (supabase/functions/_partage/portailRecapHebdo.mjs, façade src/Portail/portailRecapHebdo.js)
// et arrive en props ; chargement et cadre (SectionBloc / Carte de la fiche) dans RecapHebdoClient.jsx. Ce fichier
// n'importe que React (rendu seul possible : aperçus et contrôle) ; couleurs = celles de ./ui.jsx (vérifié).
//
// États distincts à l'écran : chargement, erreur de lecture (rouge, jamais « aucun récapitulatif »), base pas à
// jour (orange), pas d'accès portail, jamais calculé, envoyé (bleu), rien de nouveau = aucun e-mail (discret),
// prêt mais non envoyé — envoi réel pas encore autorisé (orange), erreur d'envoi (rouge), envoi interrompu (orange).
import React from "react";

export const ROUGE = "#dc2626", ORANGE = "#d97706", BLEU = "#3f6fd1";
const COULEURS = { erreur: ROUGE, attention: ORANGE, info: BLEU };

export default function RecapHebdoEcran({ T, etat }) {
  const e = etat || { etat: "chargement", ton: "neutre", titre: "Récapitulatif hebdomadaire (e-mail au client)", lignes: [] };
  const couleur = COULEURS[e.ton];
  return (
      <div data-recap-hebdo={e.etat} data-recap-ton={e.ton} role={e.ton === "erreur" ? "alert" : "status"}
        style={{ borderRadius: 8, padding: couleur ? "8px 12px" : 0, fontSize: 12.5, lineHeight: 1.5,
          border: couleur ? `1px solid ${couleur}` : "none", borderLeft: couleur ? `4px solid ${couleur}` : "none",
          background: couleur ? `${couleur}14` : "transparent", color: T.textMuted }}>
        {e.lignes.map((l, i) => <div key={i} style={{ color: i === 0 ? (couleur || T.text) : T.text, fontWeight: i === 0 && couleur ? 700 : 400 }}>{l}</div>)}
      </div>
  );
}
