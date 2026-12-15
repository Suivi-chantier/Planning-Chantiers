// src/Portail/CarteConseillerEcran.jsx — AFFICHAGE de la carte « Votre conseiller » (espace client).
//
// Composant d'affichage pur : aucun accès à la base, aucune action reçue. Les données viennent de
// la vue portail_conseiller (chargée par PortailClient.jsx, ou par portail_apercu_client pour
// l'aperçu du bureau) et sont mises en forme par conseillerVue.mjs.
// Le même rendu sert au client et à l'aperçu « Voir comme le client » (lecture seule) : la carte
// ne contient que des liens (appel, WhatsApp, page de réservation Google Agenda), aucune écriture.
// Un lien n'est rendu que s'il est valable : jamais un bouton mort.
import React, { useState } from "react";
import { carteConseiller, TEXTES_CONSEILLER as T } from "./conseillerVue";
import { C } from "./portailCharte";

/** Styles de la carte (ajoutés à CSS_ESPACE dans PortailEcran.jsx). */
export const CSS_CONSEILLER = `
  .pc-cons{display:flex;align-items:center;gap:16px;min-width:0}
  .pc-cons-rond{flex:none;width:72px;height:72px;border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center;background:${C.marine};color:${C.or};border:2px solid ${C.or};font-weight:700;font-size:26px;letter-spacing:.04em}
  .pc-cons-rond img{width:100%;height:100%;object-fit:cover;display:block}
  .pc-cons-nom{font-weight:700;font-size:19px;color:${C.marine};overflow-wrap:anywhere}
  .pc-cons-role{color:${C.doux};font-size:15px}
  .pc-cons-tel{color:${C.texte};font-size:15px;margin-top:2px;overflow-wrap:anywhere}
  .pc-cons-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}
  .pc-cons-actions .pc-btn{flex:1 1 200px}
  .pc-cons-note{margin:12px 0 0}
`;

/** Photo, ou initiales dans un rond si la photo manque ou ne s'affiche pas. Réutilisé par l'accueil (AccueilEcran.jsx). */
export function Portrait({ photo, nom, initiales }) {
  const [casse, setCasse] = useState(false);
  return (
    <div className="pc-cons-rond" data-portrait={photo && !casse ? "photo" : "initiales"} aria-hidden={photo && !casse ? undefined : "true"}>
      {photo && !casse ? <img src={photo} alt={`Photo de ${nom}`} onError={() => setCasse(true)} /> : initiales}
    </div>
  );
}

/**
 * Carte « Votre conseiller ».
 * @param section  etatSection() de la vue portail_conseiller ; undefined pendant le chargement.
 */
export default function CarteConseiller({ section }) {
  const c = carteConseiller(section);
  return (
    <section className="pc-carte" id="pc-conseiller" data-conseiller={c.etat}>
      <h2 className="pc-h2">{T.titre}</h2>
      {c.etat === "erreur" && <div role="alert" className="pc-erreur">{c.texte}</div>}
      {(c.etat === "chargement" || c.etat === "aucun") && <div className="pc-info">{c.texte}</div>}
      {c.etat === "pret" && (
        <>
          <div className="pc-cons">
            <Portrait photo={c.photo} nom={c.nom} initiales={c.initiales} />
            <div style={{ minWidth: 0 }}>
              <div className="pc-cons-nom">{c.nom}</div>
              <div className="pc-cons-role">{T.role}</div>
              {c.telephone && <div className="pc-cons-tel">{c.telephone.texte}</div>}
            </div>
          </div>
          {(c.telephone || c.whatsapp || c.rdv) && (
            <div className="pc-cons-actions">
              {c.rdv && <a className="pc-btn pc-btn-or" href={c.rdv} target="_blank" rel="noopener noreferrer">{T.prendreRdv}</a>}
              {c.telephone && <a className="pc-btn" href={c.telephone.href}>{T.appeler}</a>}
              {c.whatsapp && <a className="pc-btn" href={c.whatsapp} target="_blank" rel="noopener noreferrer">{T.whatsapp}</a>}
            </div>
          )}
          {c.rdv && <p className="pc-info pc-cons-note">{T.rdv}</p>}
          {c.messages.map((m) => <p key={m} className="pc-info pc-cons-note">{m}</p>)}
        </>
      )}
    </section>
  );
}
