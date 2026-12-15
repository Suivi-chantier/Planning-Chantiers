// src/Portail/ActualitesEcran.jsx — AFFICHAGE de la rubrique « Actualités immobilières » de l'espace client
// (tâche 17 du projet portail-client-invest).
//
// Composant d'affichage pur : aucun accès à la base. La section vient de sectionActualites() (actualitesVue.mjs),
// calculée par la partie chargement (PortailClient.jsx pour le client, ApercuClient.jsx pour l'aperçu admin).
// État « masque » (interrupteur fermé, ou rien de confirmé côté client) : RIEN n'est rendu, pas de carte vide.
// Aucun bouton, aucune saisie : identique en lecture seule. Chaque article porte la mention obligatoire.
// Tâche 4b du lancement (U5) : la rubrique est remontée dans la page ; elle montre d'emblée les 3 articles les
// plus récents avec un résumé court (sans couper un mot), le reste se déplie (« Voir toutes les actualités »).
// Le texte complet, l'éclairage investisseur et les sources sont dans « Lire l'article » (élément details :
// aucune écriture, aucun bouton, identique dans l'aperçu).
import React from "react";
import { C } from "./portailCharte";
import { TEXTES_ACTUALITES as T, apercuActualites } from "./actualitesVue";
// Lancement 4h : pastille « Nouveau » sur un article publié depuis la visite précédente (classe pc-nouveau).
import { TEXTE_NOUVEAU } from "./nouveautesVue";

const Nouveau = () => <span className="pc-nouveau" data-nouveau=""><span className="pc-sr">, </span>{TEXTE_NOUVEAU}</span>;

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
  .pc-actu-tout{margin-top:12px}
  .pc-actu-tout>summary{list-style:none;width:100%}
  .pc-actu-tout>summary::-webkit-details-marker{display:none}
  .pc-actu-tout[open]>summary{margin-bottom:12px}
  .pc-actu-tout .pc-actu-replier{display:none}
  .pc-actu-tout[open] .pc-actu-replier{display:inline}
  .pc-actu-tout[open] .pc-actu-ouvrir{display:none}
`;

function Article({ a, nouveau = false }) {
  const resume = a.resume ?? a.chapo;
  return (
    <li className="pc-actu" data-actualite={a.id}>
      <p className="pc-actu-meta">{[a.rubrique, a.edition && `Édition du ${a.edition}`].filter(Boolean).join(" · ")}</p>
      <h3 className="pc-actu-titre">{a.titre}{nouveau && <Nouveau />}</h3>
      {resume && <p className="pc-actu-chapo">{resume}</p>}
      {(a.resumeCoupe || a.corps.length > 0 || a.impact || a.sources.length > 0) && (
        <details>
          <summary>{T.lireSuite}</summary>
          {a.resumeCoupe && <p className="pc-actu-texte" style={{ fontWeight: 600 }}>{a.chapo}</p>}
          {a.corps.map((p, i) => <p key={i} className="pc-actu-texte">{p}</p>)}
          {a.impact && (
            <div className="pc-actu-impact">
              <p className="pc-actu-impact-lib">{T.impact}</p>
              <div style={{ overflowWrap: "anywhere" }}>{a.impact}</div>
            </div>)}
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
        </details>)}
      <p className="pc-actu-mention">{a.mention}</p>
    </li>
  );
}

/** Les articles les plus récents d'abord ; les suivants derrière « Voir toutes les actualités » (déplié sans écriture). */
function ListeArticles({ articles, nouveaux = [] }) {
  const { premiers, suite } = apercuActualites(articles);
  return (
    <>
      <p className="pc-info" style={{ margin: "0 0 12px" }}>{T.intro}</p>
      <ul className="pc-actu-liste" aria-label={T.titre}>
        {premiers.map((a) => <Article key={a.id} a={a} nouveau={nouveaux.includes(String(a.id))} />)}
      </ul>
      {suite.length > 0 && (
        <details className="pc-actu-tout" data-actualites-suite={suite.length}>
          <summary className="pc-btn"><span className="pc-actu-ouvrir">{T.voirTout}</span><span className="pc-actu-replier">{T.replierTout}</span></summary>
          <ul className="pc-actu-liste" aria-label={T.voirTout}>
            {suite.map((a) => <Article key={a.id} a={a} nouveau={nouveaux.includes(String(a.id))} />)}
          </ul>
        </details>)}
    </>
  );
}

/**
 * Rubrique « Actualités immobilières ».
 * @param section  résultat de sectionActualites() ; absent ou « masque » = rien n'est rendu
 * @param nouveau  lancement 4h : un article a été publié depuis la visite précédente (pastille du titre)
 * @param nouveaux identifiants de ces articles
 */
export default function CarteActualites({ section, nouveau = false, nouveaux = [] }) {
  if (!section || section.etat === "masque") return null;
  return (
    <section className="pc-carte" id="pc-actualites" data-actualites={section.etat}>
      <h2 className="pc-h2">{T.titre}{nouveau && <Nouveau />}</h2>
      {section.bandeau && <p className="pc-actu-bandeau" role="status">{section.bandeau}</p>}
      {section.etat === "erreur" && <div role="alert" className="pc-erreur">{section.texte}</div>}
      {(section.etat === "chargement" || section.etat === "indisponible" || section.etat === "vide") && <div className="pc-info">{section.texte}</div>}
      {section.etat === "pret" && <ListeArticles articles={section.articles} nouveaux={nouveaux} />}
    </section>
  );
}
