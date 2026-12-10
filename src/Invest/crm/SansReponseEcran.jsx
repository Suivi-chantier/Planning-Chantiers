// src/Invest/crm/SansReponseEcran.jsx — affichage du bloc « Propositions sans réponse » de la fiche client
// (tâche 11b du projet portail-client-invest). AUCUN accès à la base ici : tout arrive en props (chargement et
// appels dans SansReponseClient.jsx).
//
// États distincts : chargement et « rien » (aucune proposition sans réponse, aucun changement de conseiller) ne
// montrent rien ; erreur de lecture et base pas encore à jour s'affichent chacun avec leur propre message ;
// « aucun responsable désigné » est un bandeau visible, jamais confondu avec « tout va bien ».
// Le bouton « Confier à un autre conseiller » n'apparaît que si la base dit « peut_confier » (le responsable
// d'équipe désigné) ; il ouvre une boîte de confirmation (choix du conseiller, motif facultatif, Confirmer).
import React from "react";
import { SectionBloc, Carte, Discret, ROUGE, ORANGE, VERT } from "./ui";
import { TEXTES_SANS_REPONSE as TX, MOTIF_MAX, choixConseillerValide, problemeMotif } from "./sansReponseVue.js";

export default function SansReponseEcran({ T, etat, ouvert, choix, onChoix, motif, onMotif, onOuvrir, onConfirmer, onAnnuler, occupe, message, onReessayer }) {
  const e = etat?.etat || "chargement";
  if (e === "chargement" || e === "rien") return null;

  if (e === "erreur") {
    return (
      <SectionBloc T={T} titre={TX.titre}><Carte T={T}>
        <div data-sans-reponse="erreur" role="alert" style={{ color: ROUGE, fontSize: 12.5 }}>
          {etat.message}
          {onReessayer && <button type="button" className="inv-btn inv-btn-out inv-btn-sm" style={{ marginLeft: 8 }} onClick={onReessayer}>Réessayer</button>}
        </div>
      </Carte></SectionBloc>
    );
  }
  if (e === "base_ancienne") {
    return (
      <SectionBloc T={T} titre={TX.titre}><Carte T={T}>
        <Discret T={T} style={{ color: ORANGE }}><span data-sans-reponse="base_ancienne" role="status">{etat.message}</span></Discret>
      </Carte></SectionBloc>
    );
  }

  const nomChoisi = etat.options.find((o) => o.id === choix)?.nom || "";
  const probleme = problemeMotif(motif);
  const peutEnvoyer = choixConseillerValide({ choix, options: etat.options, occupe, motif });
  const sous = { fontSize: 12.5, color: T.textMuted, lineHeight: 1.5 };

  return (
    <SectionBloc T={T} titre={etat.lignes.length ? TX.titre : TX.titreHistorique}><Carte T={T}>
      <div data-sans-reponse="suivi">
        {etat.bandeau && (
          <div data-bandeau-responsable={etat.responsable ? "inactif" : "aucun"} role="alert"
            style={{ background: "#fdf2f2", border: `1px solid ${ROUGE}`, color: ROUGE, borderRadius: 8, padding: "8px 12px", fontSize: 12.5, marginBottom: 10 }}>
            {etat.bandeau}
          </div>
        )}

        {etat.lignes.map((l) => (
          <div key={l.id} data-envoi-sans-reponse={l.id} style={{ padding: "8px 0", borderBottom: `1px solid ${T.border}`, fontSize: 12.5 }}>
            <b style={{ color: T.text }}>{l.titre}</b>
            <span style={{ color: T.textMuted }}> — envoyée le {l.envoyeLe}</span>
            <span style={{ display: "block", color: ROUGE, fontWeight: 700 }}>Réponse : sans réponse (délai dépassé le {l.delaiLe})</span>
            <span data-relance={l.relanceFaite ? "creee" : "a_venir"} style={{ display: "block", color: l.relanceFaite ? VERT : ORANGE }}>{l.relance}</span>
            <span data-responsable-prevenu={l.responsablePrevenu ? "oui" : "non"} style={{ display: "block", color: l.responsablePrevenu ? VERT : ORANGE }}>{l.responsable}</span>
          </div>
        ))}

        {etat.lignes.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <div style={sous}>
              <b style={{ color: T.text }}>{TX.conseillerActuel} : </b>
              {etat.conseiller ? `${etat.conseiller.nom}${etat.conseiller.actif ? "" : " (n'est plus actif)"}` : TX.aucunConseiller}
            </div>
            {!etat.aMission && <div style={{ ...sous, color: ORANGE }}>{TX.sansMission}</div>}
            {!etat.peutConfier && etat.aMission && <div style={{ ...sous, fontStyle: "italic" }}>{TX.reserve}</div>}

            {etat.peutConfier && !ouvert && (
              <button type="button" className="inv-btn inv-btn-accent inv-btn-sm" style={{ marginTop: 8 }} disabled={occupe} onClick={onOuvrir}>{TX.bouton}</button>
            )}

            {etat.peutConfier && ouvert && (
              <div role="dialog" aria-label={TX.bouton} data-confirmation-confier="ouverte"
                style={{ marginTop: 10, padding: "12px 14px", border: `1.5px solid ${T.border}`, borderRadius: 10, background: T.card }}>
                {etat.options.length === 0 && <div style={sous}>{TX.candidatsVide}</div>}
                {etat.options.length > 0 && (
                  <>
                    <label htmlFor="choix-conseiller-confier" style={{ ...sous, fontWeight: 700, display: "block", marginBottom: 4 }}>{TX.bouton}</label>
                    <select id="choix-conseiller-confier" value={choix || ""} disabled={occupe} onChange={(ev) => onChoix(ev.target.value)}
                      style={{ minWidth: 240, background: T.input || T.card, border: `1.5px solid ${T.border}`, borderRadius: 6, padding: "8px 12px", color: T.text, fontSize: 13 }}>
                      <option value="">{TX.choisir}</option>
                      {etat.options.map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}
                    </select>
                    <label htmlFor="motif-confier" style={{ ...sous, fontWeight: 700, display: "block", margin: "10px 0 4px" }}>{TX.motif}</label>
                    <textarea id="motif-confier" value={motif || ""} disabled={occupe} maxLength={MOTIF_MAX + 50} rows={2} onChange={(ev) => onMotif(ev.target.value)}
                      style={{ width: "100%", boxSizing: "border-box", background: T.input || T.card, border: `1.5px solid ${probleme ? ROUGE : T.border}`, borderRadius: 6, padding: "8px 12px", color: T.text, fontSize: 13 }} />
                    <div style={{ ...sous, color: probleme ? ROUGE : T.textMuted }}>{probleme || TX.motifAide}</div>
                    <div style={{ fontSize: 13.5, color: T.text, fontWeight: 600, marginTop: 10 }}>{TX.confirmer(nomChoisi)}</div>
                    <div style={sous}>{TX.consequence}</div>
                  </>
                )}
                <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                  {etat.options.length > 0 && (
                    <button type="button" className="inv-btn inv-btn-accent inv-btn-sm" disabled={!peutEnvoyer} onClick={onConfirmer}>{occupe ? TX.envoi : TX.confirmerOui}</button>
                  )}
                  <button type="button" className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe} onClick={onAnnuler}>{TX.annuler}</button>
                </div>
              </div>
            )}
          </div>
        )}

        {message && <div role={message.ok ? "status" : "alert"} style={{ marginTop: 10, fontSize: 12.5, color: message.ok ? VERT : ROUGE }}>{message.texte}</div>}

        {etat.historique.length > 0 && (
          <div data-historique-conseiller style={{ marginTop: 12 }}>
            <div style={{ ...sous, fontWeight: 700, color: T.text }}>{TX.titreHistorique}</div>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18, ...sous }}>
              {etat.historique.map((h, i) => (
                <li key={i}>
                  {h.le} — {h.ancien} → {h.nouveau} (décision de {h.par}){h.motif ? ` — motif : « ${h.motif} »` : ""}
                  {h.taches > 0 ? ` — ${h.taches} tâche${h.taches > 1 ? "s" : ""} confiée${h.taches > 1 ? "s" : ""}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Carte></SectionBloc>
  );
}
