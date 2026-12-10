// src/Invest/crm/MessagesClientEcran.jsx — affichage du fil de messages dans la fiche client du bureau (tâche 12 du
// projet portail-client-invest). AUCUN accès à la base ici : tout arrive en props (chargement et appels dans
// MessagesClient.jsx). Le fil est mis en forme par filBureau() (src/Portail/messagesVue.mjs).
//
// États distincts : chargement, erreur de lecture (rouge, jamais « aucun message »), base pas encore à jour
// (orange), aucun message, fil. `bandeau` : alerte « messages non lus » (tâche 13, AlerteMessagesEcran), placée sous
// l'engagement. La zone de réponse n'existe que si `onRepondre` est fourni et que le fil est lisible.
import React from "react";
import { SectionBloc, Carte, Discret, ROUGE, ORANGE, VERT } from "./ui";
import { TEXTES_MESSAGES_BUREAU as TX, MESSAGE_MAX } from "../../Portail/messagesVue.js";

export default function MessagesClientEcran({ T, fil, bandeau = null, saisie = "", onSaisie, onRepondre, onMarquerLus, occupe = false, retour = null, onReessayer }) {
  const e = fil?.etat || "chargement";
  const sous = { fontSize: 12.5, color: T.textMuted, lineHeight: 1.5 };
  const peutRepondre = typeof onRepondre === "function" && (e === "pret" || e === "vide");
  return (
    <SectionBloc T={T} titre={TX.titre}><Carte T={T}>
      <div data-messages-bureau={e}>
        <div style={{ ...sous, marginBottom: 8 }}>{TX.engagement}</div>
        {bandeau}
        {e === "chargement" && <Discret T={T}>{fil?.texte || TX.chargement}</Discret>}
        {e === "erreur" && (
          <div role="alert" style={{ color: ROUGE, fontSize: 12.5 }}>
            {fil.texte}
            {onReessayer && <button type="button" className="inv-btn inv-btn-out inv-btn-sm" style={{ marginLeft: 8 }} onClick={onReessayer}>Réessayer</button>}
          </div>)}
        {e === "indisponible" && <Discret T={T} style={{ color: ORANGE }}><span role="status">{fil.texte}</span></Discret>}
        {e === "vide" && <Discret T={T}>{fil.texte}</Discret>}
        {e === "pret" && (
          <>
            {fil.aLire > 0 && (
              <div data-messages-a-lire={fil.aLire} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
                <b style={{ color: ORANGE, fontSize: 13 }}>{TX.aLire(fil.aLire)}</b>
                {typeof onMarquerLus === "function" && <button type="button" className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe} onClick={onMarquerLus}>{TX.marquerLus}</button>}
              </div>)}
            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 420, overflowY: "auto", marginBottom: 10 }}>
              {fil.messages.map((m) => (
                <div key={m.id} data-message-de={m.deClient ? "client" : "profero"} data-a-lire={m.aLire ? "oui" : "non"}
                  style={{ alignSelf: m.deClient ? "flex-start" : "flex-end", maxWidth: "85%", borderRadius: 10, padding: "8px 12px",
                    background: m.deClient ? (T.surfaceAlt || T.bg || "transparent") : "transparent",
                    border: `1px solid ${m.aLire ? ORANGE : T.border}` }}>
                  <div style={{ ...sous, display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <b style={{ color: T.text }}>{m.auteur}</b>
                    {m.date && <span>{m.date}</span>}
                    {m.aLire && <b style={{ color: ORANGE }}>à lire</b>}
                    {!m.deClient && <span style={{ color: m.luParClient ? VERT : T.textMuted }}>{m.luParClient ? TX.luClient : TX.nonLuClient}</span>}
                  </div>
                  <div style={{ whiteSpace: "pre-line", overflowWrap: "anywhere", color: T.text, fontSize: 13.5, marginTop: 2 }}>{m.texte}</div>
                </div>))}
            </div>
          </>)}
        {peutRepondre && (
          <form onSubmit={(ev) => { ev.preventDefault(); onRepondre(); }} noValidate>
            <label htmlFor="msg-bureau-texte" style={{ ...sous, display: "block", fontWeight: 700, color: T.text }}>{TX.libelle}</label>
            <textarea id="msg-bureau-texte" className="inv-input" rows={3} maxLength={MESSAGE_MAX} value={saisie} disabled={occupe}
              onChange={(x) => onSaisie && onSaisie(x.target.value)} style={{ width: "100%", resize: "vertical", marginTop: 4 }} />
            <div style={{ ...sous, marginTop: 2 }}>{TX.aide} {saisie.length} / {MESSAGE_MAX}</div>
            {retour && (
              <div role={retour.ok ? "status" : "alert"} style={{ color: retour.ok ? VERT : ROUGE, fontSize: 12.5, marginTop: 6 }}>{retour.texte}</div>)}
            <button type="submit" className="inv-btn inv-btn-blue inv-btn-sm" style={{ marginTop: 8 }} disabled={occupe}>{occupe ? TX.envoi : TX.envoyer}</button>
          </form>)}
      </div>
    </Carte></SectionBloc>
  );
}
