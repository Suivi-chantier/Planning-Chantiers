// src/Portail/ActualitesEcran.jsx — AFFICHAGE de la rubrique « Actualités immobilières » de l'espace client
// (tâche 17 du projet portail-client-invest).
//
// Composant d'affichage pur : aucun accès à la base. La section vient de sectionActualites() (actualitesVue.mjs),
// calculée par la partie chargement (PortailClient.jsx pour le client, ApercuClient.jsx pour l'aperçu admin).
// État « masque » (interrupteur fermé, ou rien de confirmé côté client) : RIEN n'est rendu, pas de carte vide.
// Aucun bouton, aucune saisie : identique en lecture seule. Chaque article porte la mention obligatoire.
// Tâche 4l du lancement (organisation validée par Matthieu le 17/12/2026) : actualités COURTES — les 3 articles
// les plus récents en titres dépliables, le reste derrière « Voir toutes les actualités ». Le chapô, le texte
// complet, l'éclairage investisseur, les sources et la mention sont dans « Lire l'article » (élément details :
// aucune écriture, aucun bouton, identique dans l'aperçu) ; la mention est rappelée une fois sous la liste.
import React from "react";
import { C, POLICE_TITRES } from "./portailCharte";
import { TEXTES_ACTUALITES as T, apercuActualites } from "./actualitesVue";
// Lancement 4h : pastille « Nouveau » sur un article publié depuis la visite précédente (classe pc-nouveau).
import { TEXTE_NOUVEAU } from "./nouveautesVue";

const Nouveau = () => <span className="pc-nouveau" data-nouveau=""><span className="pc-sr">, </span>{TEXTE_NOUVEAU}</span>;

/** Styles de la rubrique (ajoutés à CSS_ESPACE dans PortailEcran.jsx). */
export const CSS_ACTUALITES = `
  .pc-actu-bandeau{margin:0 0 12px;padding:10px 14px;border-radius:12px;background:${C.creme};border-left:4px solid ${C.or};font-size:15px;font-weight:600;color:${C.marine}}
  .pc-actu-liste{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
  .pc-racine .pc-actu{border:0;border-top:1px solid ${C.bord};border-radius:0;padding:12px 0 2px;min-width:0}
  .pc-racine .pc-actu:first-child{border-top:0;padding-top:0}
  .pc-actu-meta{margin:0 0 4px;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${C.orFonce}}
  .pc-actu-titre{margin:0;font-family:${POLICE_TITRES};font-weight:700;font-size:21px;line-height:1.15;color:${C.marine};overflow-wrap:anywhere}
  .pc-actu-chapo{margin:6px 0 0;font-weight:600;color:${C.texte};overflow-wrap:anywhere}
  .pc-actu details summary{cursor:pointer;color:${C.orFonce};font-weight:600;font-size:15px;padding:10px 0;min-height:44px}
  .pc-actu details[open]>summary{margin-bottom:4px}
  .pc-actu-mention-liste{margin:12px 0 0;font-size:13px;font-weight:600;color:${C.doux}}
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

/**
 * Un article en version courte (tâche 4l) : catégorie, date et titre ; le chapô, le texte, l'éclairage investisseur,
 * les sources et la mention obligatoire se déplient sous « Lire l'article » (élément details : aucune écriture).
 */
function Article({ a, nouveau = false }) {
  return (
    <li className="pc-actu" data-actualite={a.id}>
      <p className="pc-actu-meta">{[a.rubrique, a.edition && `Édition du ${a.edition}`].filter(Boolean).join(" · ")}</p>
      <h3 className="pc-actu-titre">{a.titre}{nouveau && <Nouveau />}</h3>
      <details>
        <summary>{T.lireSuite}</summary>
        {a.chapo && <p className="pc-actu-texte" style={{ fontWeight: 600 }}>{a.chapo}</p>}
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
        <p className="pc-actu-mention">{a.mention}</p>
      </details>
    </li>
  );
}

/**
 * Les 3 articles les plus récents (titres dépliables) ; les suivants derrière « Voir toutes les actualités ».
 * La mention obligatoire est dans chaque article déplié et rappelée UNE fois sous la liste (mentions identiques
 * regroupées) : elle reste lisible sans rien déplier.
 */
function ListeArticles({ articles, nouveaux = [] }) {
  const { premiers, suite } = apercuActualites(articles);
  const mentions = [...new Set(articles.map((a) => a.mention).filter(Boolean))];
  return (
    <>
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
      {mentions.map((m) => <p key={m} className="pc-actu-mention-liste">{m}</p>)}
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
      {section.etat === "pret" && <p className="pc-info" style={{ margin: "0 0 12px" }}>{T.intro}</p>}
      {section.bandeau && <p className="pc-actu-bandeau" role="status">{section.bandeau}</p>}
      {section.etat === "erreur" && <div role="alert" className="pc-erreur">{section.texte}</div>}
      {(section.etat === "chargement" || section.etat === "indisponible" || section.etat === "vide") && <div className="pc-info">{section.texte}</div>}
      {section.etat === "pret" && <ListeArticles articles={section.articles} nouveaux={nouveaux} />}
    </section>
  );
}
