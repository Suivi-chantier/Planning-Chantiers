// src/Portail/MessagesEcran.jsx — AFFICHAGE de la carte « Messages » de l'espace client (tâche 12 du projet
// portail-client-invest) : le fil avec le conseiller, l'engagement « Réponse sous 72 h ouvrées », la zone de saisie.
//
// Composant d'affichage pur : aucun accès à la base. Le fil vient de la vue portail_messages (chargée par
// PortailClient.jsx, ou par portail_apercu_client pour l'aperçu du bureau), mis en forme par messagesVue.mjs.
// L'envoi passe par `onEnvoyer` (MesMessages.jsx → fonction de la base portail_envoyer_message).
// En lecture seule (aperçu admin) : le fil seulement, aucune zone de saisie, aucun bouton.
// Double clic : un seul appel (unSeulEnvoi), bouton désactivé pendant l'envoi.
// Chargement, erreur, aucun message et « base pas encore à jour » sont quatre états distincts.
import React, { useRef, useState } from "react";
import { C } from "./portailCharte";
import { filMessages, controlerMessage, messageErreurEnvoi, unSeulEnvoi, longueurMessage, MESSAGE_MAX, TEXTES_MESSAGES as T } from "./messagesVue";
// Lancement 4h : pastille « Nouveau » (même texte et même style que les autres rubriques : classe pc-nouveau).
import { TEXTE_NOUVEAU } from "./nouveautesVue";

/** Styles de la carte (ajoutés à CSS_ESPACE dans PortailEcran.jsx). */
export const CSS_MESSAGES = `
  .pc-msg-tete{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;margin:0 0 12px}
  .pc-msg-tete .pc-h2{margin:0}
  .pc-msg-engagement{display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:700;color:${C.marine};background:${C.creme};border:1px solid ${C.or};border-radius:999px;padding:5px 12px;white-space:nowrap}
  .pc-msg-intro{margin:0 0 12px;color:${C.doux};font-size:15px}
  .pc-msg-fil{list-style:none;margin:0 0 14px;padding:0;display:flex;flex-direction:column;gap:10px;max-height:60vh;overflow-y:auto}
  .pc-msg{max-width:88%;border-radius:14px;padding:10px 14px;min-width:0}
  .pc-msg[data-de="client"]{align-self:flex-end;background:${C.creme};border:1px solid ${C.bord}}
  .pc-msg[data-de="profero"]{align-self:flex-start;background:${C.carte};border:1px solid ${C.bord};border-left:4px solid ${C.or}}
  .pc-msg-auteur{font-size:14px;font-weight:700;color:${C.marine};display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center}
  .pc-msg-date{font-size:13px;font-weight:500;color:${C.doux}}
  .pc-msg-nouveau{font-size:13px;font-weight:700;color:${C.marine};background:${C.or};border-radius:999px;padding:1px 8px}
  .pc-msg-texte{margin:4px 0 0;font-size:16px;color:${C.texte};white-space:pre-line;overflow-wrap:anywhere}
  .pc-msg-saisie textarea.pc-input{min-height:110px;resize:vertical}
  .pc-msg-pied{display:flex;flex-direction:column;gap:8px;margin-top:8px}
  .pc-msg-pied .pc-btn{width:100%;min-height:48px}
  .pc-msg-compteur{font-size:13px;color:${C.doux};text-align:right}
  .pc-msg-ok{margin:8px 0 0;color:${C.vert};font-size:15px;font-weight:600}
  @media (min-width:600px){.pc-msg{max-width:75%}.pc-msg-pied{flex-direction:row;align-items:center;justify-content:space-between}.pc-msg-pied .pc-btn{width:auto;padding-left:24px;padding-right:24px}}
`;

/**
 * Carte « Messages ».
 * @param section       section du fil (sectionMessages / etatSection, ou { etat: "indisponible" }) ; undefined = chargement
 * @param lectureSeule  aperçu admin : fil seulement, aucune saisie
 * @param onEnvoyer     async (texte) → { ok, erreur? } ; absent = aucune saisie
 * @param initial       état de départ (contrôle de rendu) : { texte, erreur, occupe, envoye }
 * @param nouveau       lancement 4h : un message du conseiller est arrivé depuis la visite précédente (pastille du titre)
 * @param nouveaux      identifiants de ces messages (jamais ceux du client)
 */
export default function CarteMessages({ section, lectureSeule = false, onEnvoyer, initial = null, nouveau = false, nouveaux = [] }) {
  const [saisie, setSaisie] = useState(initial?.texte || "");
  const [erreur, setErreur] = useState(initial?.erreur || "");
  const [occupe, setOccupe] = useState(initial?.occupe || false);
  const [envoye, setEnvoye] = useState(initial?.envoye || false);
  const garde = useRef(null);
  if (!garde.current) garde.current = unSeulEnvoi();
  const fil = filMessages(section);
  const peutEcrire = !lectureSeule && typeof onEnvoyer === "function" && (fil.etat === "pret" || fil.etat === "vide");

  const envoyer = (ev) => {
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
    return garde.current(async () => {
      const c = controlerMessage(saisie);
      if (!c.ok) { setErreur(c.raison); setEnvoye(false); return; }
      setOccupe(true); setErreur(""); setEnvoye(false);
      const r = await Promise.resolve().then(() => onEnvoyer(c.texte)).catch((x) => ({ ok: false, erreur: x }));
      setOccupe(false);
      if (!r || !r.ok) { setErreur(messageErreurEnvoi(r?.erreur)); return; }
      setSaisie(""); setEnvoye(true);
    });
  };

  return (
    <section className="pc-carte" id="pc-messages" data-messages={fil.etat}>
      <div className="pc-msg-tete">
        <h2 className="pc-h2">{T.titre}{nouveau && <span className="pc-nouveau" data-nouveau=""><span className="pc-sr">, </span>{TEXTE_NOUVEAU}</span>}</h2>
        <span className="pc-msg-engagement">{T.engagement}</span>
      </div>
      {fil.etat === "erreur" && <div role="alert" className="pc-erreur">{fil.texte}</div>}
      {(fil.etat === "chargement" || fil.etat === "indisponible") && <div className="pc-info">{fil.texte}</div>}
      {fil.etat === "vide" && <p className="pc-msg-intro">{fil.texte}</p>}
      {fil.etat === "pret" && (
        <>
          <p className="pc-msg-intro">{T.intro}</p>
          <ol className="pc-msg-fil" aria-label="Vos échanges avec votre conseiller">
            {fil.messages.map((m) => (
              <li key={m.id} className="pc-msg" data-de={m.deClient ? "client" : "profero"}>
                <div className="pc-msg-auteur">
                  <span>{m.auteur}</span>
                  {m.date && <span className="pc-msg-date">{m.date}</span>}
                  {/* « Nouveau » : message du conseiller pas encore lu (base), ou arrivé depuis la visite précédente (4h). */}
                  {(m.nouveau || (!m.deClient && nouveaux.includes(String(m.id)))) && <span className="pc-msg-nouveau"><span className="pc-sr">, </span>{T.nouveau}</span>}
                </div>
                <p className="pc-msg-texte">{m.texte}</p>
              </li>))}
          </ol>
        </>)}
      {lectureSeule && (fil.etat === "pret" || fil.etat === "vide") && <p className="pc-meta" style={{ margin: "4px 0 0" }}>{T.apercu}</p>}
      {peutEcrire && (
        <form className="pc-msg-saisie" onSubmit={envoyer} noValidate>
          <label className="pc-libelle" htmlFor="pc-msg-texte">{T.libelle}</label>
          <textarea id="pc-msg-texte" className="pc-input" maxLength={MESSAGE_MAX} value={saisie} disabled={occupe}
            onChange={(x) => { setSaisie(x.target.value); setEnvoye(false); }} />
          <p className="pc-meta" style={{ margin: "4px 0 0" }}>{T.aide}</p>
          {erreur && <div role="alert" className="pc-erreur" style={{ marginTop: 8 }}>{erreur}</div>}
          <div className="pc-msg-pied">
            <span className="pc-msg-compteur">{longueurMessage(saisie)} / {MESSAGE_MAX}</span>
            <button type="submit" className="pc-btn pc-btn-or" disabled={occupe}>{occupe ? T.envoi : T.envoyer}</button>
          </div>
          {envoye && <p className="pc-msg-ok" role="status">{T.envoye}</p>}
        </form>)}
    </section>
  );
}
