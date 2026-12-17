// src/SousTraitant/ContratSousTraitant.jsx — espace sous-traitant : carte « Votre contrat de
// sous-traitance » (affichage ; projet « Espace sous-traitant, suite », tâche 4).
//
// Aucun appel direct à la base ici : tout passe par `actions` (contratSousTraitantDonnees.js,
// branché dans EspaceSousTraitant.jsx). Règles et messages : contratSousTraitantVue.mjs.
// Habillage : classes « st-* » de CadreSousTraitant.jsx (style Rénovation), aucune couleur ici.
import React, { useCallback, useEffect, useState } from "react";
import { messageContrat } from "./contratSousTraitantVue.mjs";

export default function ContratSousTraitant({ chantierId, actions }) {
  const [contrat, setContrat] = useState(null);       // null = chargement
  const [ouverture, setOuverture] = useState(false);
  const [retour, setRetour] = useState(null);          // { indisponible, message }

  const charger = useCallback(async () => {
    setContrat(await actions.lireContrat(chantierId));
  }, [actions, chantierId]);
  useEffect(() => { charger(); }, [charger]);

  const ouvrir = async () => {
    setRetour(null);
    // Fenêtre ouverte tout de suite (sinon le téléphone la bloque après l'attente), remplie ensuite.
    const fenetre = window.open("", "_blank");
    setOuverture(true);
    const r = await actions.adresseContrat(chantierId);
    setOuverture(false);
    if (r.ok) {
      if (fenetre) { fenetre.opener = null; fenetre.location.href = r.url; } else window.location.assign(r.url);
      return;
    }
    if (fenetre) fenetre.close();
    setRetour(r);
  };

  return (
    <div className="st-carte" data-contrat-sous-traitant>
      <h2 className="st-h2">Votre contrat de sous-traitance</h2>
      {contrat == null && <div className="st-info" role="status">Vérification du contrat…</div>}
      {contrat?.etat === "ok" && (
        <>
          <p className="st-meta" style={{ marginBottom: 10 }}>
            {contrat.nom}{contrat.date ? ` · déposé le ${contrat.date}` : ""}
          </p>
          <button type="button" className="st-btn st-btn-or" style={{ width: "100%" }} disabled={ouverture} onClick={ouvrir}>
            {ouverture ? "Ouverture du contrat…" : "Ouvrir le contrat"}
          </button>
        </>
      )}
      {contrat && contrat.etat !== "ok" && (
        contrat.etat === "erreur"
          ? (
            <>
              <div className="st-erreur" role="alert">{messageContrat(contrat.etat)}</div>
              <button type="button" className="st-btn st-btn-ligne" style={{ width: "100%", marginTop: 10 }} onClick={charger}>Réessayer</button>
            </>
          )
          : <div className="st-info" role="status">{messageContrat(contrat.etat)}</div>
      )}
      {retour && (
        <div style={{ marginTop: 10 }}>
          {retour.indisponible
            ? <div className="st-info" role="status">{retour.message}</div>
            : <div className="st-erreur" role="alert">{retour.message}</div>}
        </div>
      )}
    </div>
  );
}
