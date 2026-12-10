// src/Portail/ReponsePropositionEcran.jsx — AFFICHAGE du bloc « Votre réponse » d'une proposition d'investissement
// (tâche 10 du projet portail-client-invest) : trois boutons, puis une confirmation, puis l'état.
//
// Aucun appel à la base : l'écriture passe par `onRepondre` (fourni par MesPropositions.jsx, fonction de la base
// portail_repondre_proposition). L'état affiché vient de la base (etat_reponse), traduit par reponsePropositionVue.mjs.
// En lecture seule (aperçu admin) : l'état seulement, AUCUN bouton, aucun champ.
import React, { useState } from "react";
import { C } from "./portailCharte";
import { CHOIX_REPONSE, MOTIFS_PAS_POUR_MOI, TEXTE_MAX, TEXTES_REPONSE, etatReponseClient, controlerReponse, messageErreurReponse } from "./reponsePropositionVue";

export const CSS_REPONSE = `
  .pc-rep{margin-top:14px;padding:14px;border-radius:14px;background:${C.creme};border-left:4px solid ${C.or}}
  .pc-rep[data-reponse="sans_reponse"],.pc-rep[data-reponse="inconnu"]{border-left-color:${C.rouge}}
  .pc-rep[data-reponse="repondue"]{border-left-color:${C.vert}}
  .pc-rep-titre{margin:0;font-weight:700;font-size:17px;color:${C.marine};overflow-wrap:anywhere}
  .pc-rep-texte{margin:6px 0 0;font-size:15px;color:${C.texte};overflow-wrap:anywhere}
  .pc-rep-boutons{display:flex;flex-direction:column;gap:8px;margin-top:12px}
  .pc-rep-boutons .pc-btn{width:100%;min-height:48px}
  .pc-rep-message{margin:8px 0 0;padding:8px 10px;border-radius:10px;background:${C.carte};font-size:15px;white-space:pre-line;overflow-wrap:anywhere}
  .pc-rep-motifs{display:flex;flex-direction:column;gap:6px;margin:6px 0 12px;padding:0;border:0}
  .pc-rep-motif{display:flex;align-items:center;gap:10px;min-height:44px;padding:6px 10px;border:1px solid ${C.bord};border-radius:10px;background:${C.carte};cursor:pointer}
  .pc-rep-motif input{width:20px;height:20px;flex:none}
  .pc-rep textarea.pc-input{min-height:96px;resize:vertical}
  .pc-rep-pied{display:flex;flex-direction:column;gap:8px;margin-top:12px}
  .pc-rep-pied .pc-btn{width:100%;min-height:48px}
  @media (min-width:600px){.pc-rep-boutons{flex-direction:row}.pc-rep-boutons .pc-btn{width:auto;flex:1}.pc-rep-pied{flex-direction:row-reverse;justify-content:flex-start}.pc-rep-pied .pc-btn{width:auto}}
`;

/**
 * @param ligne        ligne brute de la vue portail_propositions (avec etat_reponse si la base est à jour)
 * @param lectureSeule aperçu admin : état seulement, aucun bouton
 * @param onRepondre   async ({ envoiId, reponse, motif, texte }) → { ok, erreur? } ; absent = aucun bouton
 * @param initial      état de départ (contrôle de rendu) : { etape: "choix" | "confirmation", reponse, motif, texte, erreur, envoye }
 */
export default function ReponseProposition({ ligne, lectureSeule = false, onRepondre, initial = null }) {
  const [etape, setEtape] = useState(initial?.etape || "choix");
  const [reponse, setReponse] = useState(initial?.reponse || null);
  const [motif, setMotif] = useState(initial?.motif || "");
  const [message, setMessage] = useState(initial?.texte || "");
  const [erreur, setErreur] = useState(initial?.erreur || "");
  const [occupe, setOccupe] = useState(false);
  const [envoye, setEnvoye] = useState(initial?.envoye || false);
  const e = etatReponseClient(ligne);
  const actif = !lectureSeule && typeof onRepondre === "function" && e.peutRepondre && !envoye;

  const choisir = (cle) => { setReponse(cle); setMotif(""); setErreur(""); setEtape("confirmation"); };
  const annuler = () => { setReponse(null); setMotif(""); setMessage(""); setErreur(""); setEtape("choix"); };
  const confirmer = async () => {
    const c = controlerReponse({ reponse, motif, texte: message });
    if (!c.ok) { setErreur(c.raison); return; }
    setOccupe(true); setErreur("");
    const r = await onRepondre({ envoiId: ligne.id, ...c.envoi }).catch((x) => ({ ok: false, erreur: x }));
    setOccupe(false);
    if (!r || !r.ok) { setErreur(messageErreurReponse(r?.erreur || { message: "" })); return; }
    setEnvoye(true);
  };
  const libelleChoix = (CHOIX_REPONSE.find((x) => x.cle === reponse) || {}).libelle;
  const libelleTexte = reponse === "question" ? TEXTES_REPONSE.texteQuestion : motif === "autre" ? TEXTES_REPONSE.texteAutre : TEXTES_REPONSE.textePrecision;

  return (
    <div className="pc-rep" data-reponse={envoye ? "repondue" : e.etat}>
      {envoye && <p className="pc-rep-texte" role="status" style={{ margin: "0 0 6px", fontWeight: 600 }}>{TEXTES_REPONSE.merci}</p>}
      {(!envoye || e.etat === "repondue") && <>
        <p className="pc-rep-titre">{e.titre}</p>
        {e.texte && <p className="pc-rep-texte">{e.texte}</p>}
        {e.message && <p className="pc-rep-message">« {e.message} »</p>}
      </>}
      {lectureSeule && e.peutRepondre && <p className="pc-meta" style={{ margin: "8px 0 0" }}>{TEXTES_REPONSE.apercu}</p>}
      {actif && etape === "choix" && (
        <div className="pc-rep-boutons" role="group" aria-label={TEXTES_REPONSE.question}>
          {CHOIX_REPONSE.map((c) => (
            <button key={c.cle} type="button" className={c.cle === "interesse" ? "pc-btn pc-btn-or" : "pc-btn"} onClick={() => choisir(c.cle)}>{c.libelle}</button>))}
        </div>)}
      {actif && etape === "confirmation" && (
        <div style={{ marginTop: 12 }} data-etape="confirmation">
          <p className="pc-rep-texte" style={{ fontWeight: 600 }}>Vous répondez : {libelleChoix}</p>
          {reponse === "pas_pour_moi" && (
            <fieldset className="pc-rep-motifs">
              <legend className="pc-libelle" style={{ marginTop: 8 }}>{TEXTES_REPONSE.motif}</legend>
              {MOTIFS_PAS_POUR_MOI.map((m) => (
                <label key={m.cle} className="pc-rep-motif">
                  <input type="radio" name={`motif-${ligne.id}`} value={m.cle} checked={motif === m.cle} onChange={() => setMotif(m.cle)} disabled={occupe} />
                  <span>{m.libelle}</span>
                </label>))}
            </fieldset>)}
          <label className="pc-libelle" htmlFor={`rep-texte-${ligne.id}`} style={{ marginTop: 8 }}>{libelleTexte}</label>
          <textarea id={`rep-texte-${ligne.id}`} className="pc-input" maxLength={TEXTE_MAX} value={message} disabled={occupe} onChange={(x) => setMessage(x.target.value)} />
          <p className="pc-meta" style={{ margin: "4px 0 0" }}>{TEXTES_REPONSE.aide}</p>
          <p className="pc-meta" style={{ margin: "4px 0 0" }}>{TEXTES_REPONSE.unique}</p>
          {erreur && <div role="alert" className="pc-erreur" style={{ marginTop: 8 }}>{erreur}</div>}
          <div className="pc-rep-pied">
            <button type="button" className="pc-btn pc-btn-or" disabled={occupe} onClick={confirmer}>{occupe ? TEXTES_REPONSE.envoi : TEXTES_REPONSE.confirmer}</button>
            <button type="button" className="pc-btn" disabled={occupe} onClick={annuler}>{TEXTES_REPONSE.annuler}</button>
          </div>
        </div>)}
    </div>
  );
}
