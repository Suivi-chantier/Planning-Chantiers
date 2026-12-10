// src/Invest/ResponsableEquipeEcran.jsx — affichage du réglage « Responsable d'équipe »
// (Réglages Invest → Utilisateurs ; tâche 11a du projet portail-client-invest).
// AUCUN accès à la base ici : les données arrivent en props (chargement dans ReglageResponsableEquipe.jsx).
// États distincts : chargement, erreur de lecture, base pas encore à jour, non désigné, désigné,
// désigné mais plus actif. Le sélecteur n'apparaît que si la base dit « peut_modifier » (admin ou
// direction) ; sinon, lecture seule.
import React from "react";
import { TEXTES_RESPONSABLE as TX, choixValide } from "./responsableEquipe.js";

export default function ResponsableEquipeEcran({ T, etat, candidats, choix, onChoix, confirmation, onDemander, onConfirmer, onAnnuler, occupe, message, onReessayer }) {
  const cadre = { marginBottom: 20, padding: "16px 18px", background: T.card, border: `1px solid ${T.border}`, borderRadius: 12 };
  const sous = { fontSize: 12, color: T.textSub, lineHeight: 1.5 };
  const rouge = "#e05c5c";
  const e = etat.etat;
  const actuelId = etat.responsable?.id || null;
  const options = candidats?.options || [];
  const nomChoisi = options.find((o) => o.id === choix)?.nom || "";
  const peutEnvoyer = choixValide({ choix, actuelId, options, occupe });

  return (
    <section style={cadre} data-responsable={e} aria-labelledby="titre-responsable-equipe">
      <div id="titre-responsable-equipe" style={{ fontWeight: 700, fontSize: 16, color: T.text, marginBottom: 4 }}>{TX.titre}</div>
      <div style={{ ...sous, marginBottom: 14 }}>{TX.explication}</div>

      {e === "chargement" && <div style={sous}>{TX.chargement}</div>}

      {e === "erreur" && (
        <div role="alert" style={{ color: rouge, fontSize: 13 }}>
          {etat.message}
          {onReessayer && <button type="button" className="inv-btn inv-btn-out inv-btn-sm" style={{ marginLeft: 8 }} onClick={onReessayer}>Réessayer</button>}
        </div>
      )}

      {e === "base_ancienne" && <div role="status" style={{ color: T.textSub, fontSize: 13, fontStyle: "italic" }}>{etat.message}</div>}

      {(e === "non_designe" || e === "designe" || e === "designe_inactif") && (
        <>
          {e === "non_designe" && <div style={{ fontSize: 14, color: T.text, marginBottom: 10 }}>{etat.message}</div>}
          {e !== "non_designe" && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: e === "designe_inactif" ? rouge : T.text }}>{etat.responsable.nom}</div>
              <div style={sous}>Désigné{etat.responsable.le ? ` le ${etat.responsable.le}` : ""} par {etat.responsable.par}</div>
              {e === "designe_inactif" && <div role="alert" style={{ color: rouge, fontSize: 13, marginTop: 4 }}>{etat.message}</div>}
            </div>
          )}

          {!etat.peutModifier && <div style={{ ...sous, fontStyle: "italic" }}>{TX.lectureSeule}</div>}

          {etat.peutModifier && (
            <div style={{ marginTop: 6 }}>
              {(!candidats || candidats.etat === "erreur") && <div role="alert" style={{ color: rouge, fontSize: 13 }}>{candidats ? TX.candidatsErreur : TX.chargement}</div>}
              {candidats?.etat === "vide" && <div style={sous}>{TX.candidatsVide}</div>}
              {candidats?.etat === "ok" && !confirmation && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <label htmlFor="choix-responsable-equipe" style={{ ...sous, fontWeight: 700 }}>{e === "non_designe" ? "Désigner" : "Changer pour"}</label>
                  <select id="choix-responsable-equipe" value={choix || ""} disabled={occupe} onChange={(ev) => onChoix(ev.target.value)}
                    style={{ minWidth: 220, background: T.input, border: `1.5px solid ${T.border}`, borderRadius: 6, padding: "8px 12px", color: T.text, fontSize: 13 }}>
                    <option value="">{TX.choisir}</option>
                    {options.map((o) => <option key={o.id} value={o.id}>{o.nom}{o.id === actuelId ? " (actuel)" : ""}</option>)}
                  </select>
                  <button type="button" className="inv-btn inv-btn-accent inv-btn-sm" disabled={!peutEnvoyer} onClick={onDemander}>{TX.bouton}</button>
                </div>
              )}
              {candidats?.etat === "ok" && confirmation && (
                <div role="dialog" aria-label={TX.confirmer(nomChoisi)} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={{ fontSize: 14, color: T.text, fontWeight: 600 }}>{TX.confirmer(nomChoisi)}</span>
                  <button type="button" className="inv-btn inv-btn-accent inv-btn-sm" disabled={occupe} onClick={onConfirmer}>{occupe ? TX.envoi : TX.confirmerOui}</button>
                  <button type="button" className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe} onClick={onAnnuler}>{TX.annuler}</button>
                </div>
              )}
            </div>
          )}

          {message && <div role={message.ok ? "status" : "alert"} style={{ marginTop: 10, fontSize: 13, color: message.ok ? "#2e9e5b" : rouge }}>{message.texte}</div>}

          {etat.historique.length > 0 && (
            <details style={{ marginTop: 12 }}>
              <summary style={{ ...sous, cursor: "pointer", fontWeight: 700 }}>{TX.historique}</summary>
              <ul style={{ margin: "8px 0 0", paddingLeft: 18, ...sous }}>
                {etat.historique.map((h, i) => (
                  <li key={i}>{h.le} — {h.ancien ? `${h.ancien} → ` : ""}{h.nouveau} (par {h.par})</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
