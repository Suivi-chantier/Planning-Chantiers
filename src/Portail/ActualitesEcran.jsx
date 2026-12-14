// src/Portail/ActualitesEcran.jsx — AFFICHAGE de la rubrique « Actualités immobilières » de l'espace client
// (tâche 17 du projet portail-client-invest).
//
// Composant d'affichage pur : aucun accès à la base. La section vient de sectionActualites() (actualitesVue.mjs),
// calculée par la partie chargement (PortailClient.jsx pour le client, ApercuClient.jsx pour l'aperçu admin).
// État « masque » (interrupteur fermé, ou rien de confirmé côté client) : RIEN n'est rendu, pas de carte vide.
// Aucun bouton, aucune saisie : identique en lecture seule. Chaque article porte la mention obligatoire.
import React from "react";
import { C } from "./portailCharte";
import { TEXTES_ACTUALITES as T } from "./actualitesVue";

/** Styles de la rubrique (ajoutés à CSS_ESPACE dans PortailEcran.jsx). */
export const CSS_ACTUALITES = `
  .pc-actu-bandeau{margin:0 0 12px;padding:10px 14px;border-radius:12px;background:${C.creme};border-left:4px solid ${C.or};font-size:15px;font-weight:600;color:${C.marine}}
  .pc-actu-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
  .pc-actu{border:1px solid ${C.bord};border-radius:14px;padding:12px 14px;min-width:0}
  .pc-actu-meta{margin:0 0 4px;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${C.orFonce}}
  .pc-actu-titre{margin:0;font-family:'Barlow Condensed','Barlow',system-ui,sans-serif;font-weight:700;font-size:21px;line-height:1.15;color:${C.marine};overflow-wrap:anywhere}
  .pc-actu-chapo{margin:6px 0 0;font-weight:600;color:${C.texte};overflow-wrap:anywhere}
  .pc-actu details summary{cursor:pointer;color:${C.orFonce};font-weight:600;font-size:15px;padding:10px 0;min-height:44px}
  .pc-actu-texte{margin:0 0 10px;overflow-wrap:anywhere}
  .pc-actu-impact{margin:6px 0 0;padding:10px 14px;border-radius:12px;background:${C.creme}}
  .pc-actu-impact-lib{margin:0 0 4px;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${C.orFonce}}
  .pc-actu-sources{margin:10px 0 0;font-size:14px;color:${C.doux}}
  .pc-actu-sources ul{margin:4px 0 0;padding-left:20px}
  .pc-actu-sources li{margin:2px 0;overflow-wrap:anywhere}
  .pc-actu-sources a{color:${C.bleu700};font-weight:600}
  .pc-actu-mention{margin:10px 0 0;padding-top:8px;border-top:1px solid ${C.bord};font-size:13px;font-weight:600;color:${C.doux}}
`;

function Article({ a }) {
  return (
    <li className="pc-actu" data-actualite={a.id}>
      <p className="pc-actu-meta">{[a.rubrique, a.edition && `Édition du ${a.edition}`].filter(Boolean).join(" · ")}</p>
      <h3 className="pc-actu-titre">{a.titre}</h3>
      {a.chapo && <p className="pc-actu-chapo">{a.chapo}</p>}
      {(a.corps.length > 0 || a.impact) && (
        <details>
          <summary>{T.lireSuite}</summary>
          {a.corps.map((p, i) => <p key={i} className="pc-actu-texte">{p}</p>)}
          {a.impact && (
            <div className="pc-actu-impact">
              <p className="pc-actu-impact-lib">{T.impact}</p>
              <div style={{ overflowWrap: "anywhere" }}>{a.impact}</div>
            </div>)}
        </details>)}
      {a.sources.length > 0 && (
        <div className="pc-actu-sources">
          {T.sources} :
          <ul>
            {a.sources.map((s, i) => (
              <li key={i}>
                {s.lien ? <a href={s.lien} target="_blank" rel="noopener noreferrer">{s.nom}</a> : <span>{s.nom}</span>} — {s.date}
              </li>))}
          </ul>
        </div>)}
      <p className="pc-actu-mention">{a.mention}</p>
    </li>
  );
}

/**
 * Rubrique « Actualités immobilières ».
 * @param section  résultat de sectionActualites() ; absent ou « masque » = rien n'est rendu
 */
export default function CarteActualites({ section }) {
  if (!section || section.etat === "masque") return null;
  return (
    <section className="pc-carte" id="pc-actualites" data-actualites={section.etat}>
      <h2 className="pc-h2">{T.titre}</h2>
      {section.bandeau && <p className="pc-actu-bandeau" role="status">{section.bandeau}</p>}
      {section.etat === "erreur" && <div role="alert" className="pc-erreur">{section.texte}</div>}
      {(section.etat === "chargement" || section.etat === "indisponible" || section.etat === "vide") && <div className="pc-info">{section.texte}</div>}
      {section.etat === "pret" && (
        <>
          <p className="pc-info" style={{ margin: "0 0 12px" }}>{T.intro}</p>
          <ul className="pc-actu-liste" aria-label={T.titre}>
            {section.articles.map((a) => <Article key={a.id} a={a} />)}
          </ul>
        </>
      )}
    </section>
  );
}
