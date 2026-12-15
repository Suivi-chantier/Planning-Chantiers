// src/Portail/AccueilEcran.jsx — AFFICHAGE de la première connexion guidée (lancement 4f, U2).
//
// Composant d'affichage : aucun accès à la base, aucun stockage, aucun e-mail. Les écrans sont
// calculés par accueilVue.mjs à partir des données déjà chargées (client, carte du conseiller,
// messagerie) et de l'appareil (lu par l'écran qui l'ouvre). C'est l'écran qui l'ouvre qui décide
// de l'afficher et qui le mémorise (PortailClient.jsx) ; l'aperçu « Voir comme le client »
// (ApercuClient.jsx) l'ouvre seulement à la demande, sans rien écrire.
//
// Accessibilité : fenêtre modale (role="dialog", aria-modal), focus placé sur le titre de chaque page
// et piégé dans la fenêtre (Tab / Maj+Tab bouclent), Échap ferme, le focus revient où il était.
// Passable à tout moment : « Passer » en haut, « Commencer » à la fin, Échap.
// Le contact du conseiller suit les règles de la carte « Votre conseiller » : un lien n'existe que
// s'il est valable (jamais un bouton mort).
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { ecransAccueil, TEXTES_ACCUEIL as T } from "./accueilVue";
import { TEXTES_CONSEILLER } from "./conseillerVue";
import { Portrait } from "./CarteConseillerEcran";
import { C } from "./portailCharte";

const TITRES = "'Barlow Condensed','Barlow',system-ui,sans-serif";

/** Styles de l'accueil (ajoutés à CSS_ESPACE dans PortailEcran.jsx). Téléphone d'abord. */
export const CSS_ACCUEIL = `
  .pc-acc-voile{position:fixed;inset:0;z-index:60;background:rgba(7,20,38,.88);display:flex;align-items:center;justify-content:center;padding:12px}
  .pc-acc{width:100%;max-width:520px;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);display:flex;flex-direction:column;background:${C.carte};color:${C.texte};border-radius:20px;border-top:4px solid ${C.or};box-shadow:0 20px 48px rgba(0,0,0,.45);overflow:hidden;font-size:16px;line-height:1.5}
  .pc-acc-haut{flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px 0 20px}
  .pc-acc-etiquette{font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${C.orFonce}}
  .pc-acc-passer{font:inherit;font-size:16px;font-weight:600;min-height:44px;min-width:44px;padding:0 12px;border:0;border-radius:10px;background:transparent;color:${C.marine};text-decoration:underline;text-underline-offset:3px;cursor:pointer}
  .pc-acc-corps{flex:1 1 auto;overflow-y:auto;padding:6px 20px 8px;-webkit-overflow-scrolling:touch}
  .pc-acc-points-page{list-style:none;margin:0 0 12px;padding:0;display:flex;gap:6px}
  .pc-acc-points-page li{width:28px;height:6px;border-radius:3px;background:rgba(7,20,38,.14)}
  .pc-acc-points-page li[data-actif="oui"]{background:${C.or}}
  .pc-acc-titre{margin:0;font-family:${TITRES};font-size:28px;font-weight:700;line-height:1.1;color:${C.marine};overflow-wrap:anywhere}
  .pc-acc-titre:focus{outline:none}
  .pc-acc-intro{margin:10px 0 0;color:${C.texte}}
  .pc-acc-cons{margin-top:14px;padding:14px;border-radius:16px;background:${C.creme}}
  .pc-acc-cons .pc-cons-actions{margin-top:12px;gap:8px}
  .pc-acc-cons .pc-cons-actions .pc-btn{flex:1 1 110px}
  .pc-acc-cons .pc-cons-actions .pc-btn-or{flex:1 1 100%}
  .pc-acc-note{margin:12px 0 0;color:${C.doux};font-size:15px}
  .pc-acc-liste{list-style:none;margin:14px 0 0;padding:0;display:flex;flex-direction:column;gap:10px}
  .pc-acc-point{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border-radius:14px;background:${C.creme}}
  .pc-acc-num{flex:none;width:34px;height:34px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:${C.marine};color:${C.or};font-weight:700;font-size:16px}
  .pc-acc-point-titre{font-weight:700;font-size:17px;color:${C.marine}}
  .pc-acc-point-texte{margin:2px 0 0;font-size:15px;color:${C.texte}}
  .pc-acc-engagement{display:inline-block;margin-top:8px;font-size:14px;font-weight:700;color:${C.marine};background:${C.carte};border:1px solid ${C.or};border-radius:999px;padding:3px 12px}
  .pc-acc-geste{margin-top:16px;padding:14px 16px;border-radius:14px;border:1px solid ${C.bord};border-left:4px solid ${C.or}}
  .pc-acc-geste-titre{margin:0 0 6px;font-weight:700;font-size:17px;color:${C.marine}}
  .pc-acc-geste ol{margin:0;padding-left:22px}
  .pc-acc-geste li{margin:6px 0;padding-left:2px}
  .pc-acc-bas{flex:none;display:flex;gap:10px;padding:12px 20px 18px;border-top:1px solid ${C.bord}}
  .pc-acc-bas .pc-btn{flex:1 1 0;min-height:50px}
  .pc-acc-passer:focus-visible{outline:3px solid ${C.or};outline-offset:2px}
  .pc-pied-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
  .pc-pied-revoir{font:inherit;font-size:15px;min-height:44px;padding:0 6px;border:0;background:transparent;color:${C.surFondDoux};text-decoration:underline;text-underline-offset:3px;cursor:pointer}
  .pc-pied-revoir:hover{color:${C.or}}
  .pc-pied-revoir:focus-visible{outline:3px solid ${C.or};outline-offset:2px;border-radius:4px}
  @media (min-width:600px){.pc-acc-voile{padding:24px}.pc-acc-corps{padding:8px 28px 10px}.pc-acc-haut{padding:12px 16px 0 28px}.pc-acc-bas{padding:14px 28px 22px}.pc-acc-titre{font-size:34px}}
`;

const FOCALISABLES = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Écran 1 : le conseiller (photo, nom, contact), mêmes règles que la carte « Votre conseiller ». */
function EcranConseiller({ e }) {
  const c = e.carte;
  return (
    <>
      <p className="pc-acc-intro">{e.intro}</p>
      {c.etat === "erreur" && <div role="alert" className="pc-erreur" style={{ marginTop: 14 }}>{c.texte}</div>}
      {(c.etat === "chargement" || c.etat === "aucun") && <p className="pc-acc-note">{c.texte}</p>}
      {c.etat === "pret" && (
        <div className="pc-acc-cons" data-conseiller="pret">
          <div className="pc-cons">
            <Portrait photo={c.photo} nom={c.nom} initiales={c.initiales} />
            <div style={{ minWidth: 0 }}>
              <div className="pc-cons-nom">{c.nom}</div>
              <div className="pc-cons-role">{TEXTES_CONSEILLER.role}</div>
              {c.telephone && <div className="pc-cons-tel">{c.telephone.texte}</div>}
            </div>
          </div>
          {(c.telephone || c.whatsapp || c.rdv) && (
            <div className="pc-cons-actions">
              {c.rdv && <a className="pc-btn pc-btn-or" href={c.rdv} target="_blank" rel="noopener noreferrer">{TEXTES_CONSEILLER.prendreRdv}</a>}
              {c.telephone && <a className="pc-btn" href={c.telephone.href}>{TEXTES_CONSEILLER.appeler}</a>}
              {c.whatsapp && <a className="pc-btn" href={c.whatsapp} target="_blank" rel="noopener noreferrer">{TEXTES_CONSEILLER.whatsapp}</a>}
            </div>
          )}
          {c.messages.map((m) => <p key={m} className="pc-acc-note">{m}</p>)}
        </div>
      )}
      {e.pied && <p className="pc-acc-note">{e.pied}</p>}
    </>
  );
}

/** Écran 2 : les 3 choses à savoir. */
function EcranPoints({ e }) {
  return (
    <ol className="pc-acc-liste">
      {e.points.map((p, i) => (
        <li key={p.cle} className="pc-acc-point">
          <span className="pc-acc-num" aria-hidden="true">{i + 1}</span>
          <div style={{ minWidth: 0 }}>
            <div className="pc-acc-point-titre">{p.titre}</div>
            <p className="pc-acc-point-texte">{p.texte}</p>
            {p.engagement && <span className="pc-acc-engagement">{p.engagement}</span>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Écran 3 : ajouter l'espace à l'écran d'accueil (retiré quand l'espace est ouvert depuis l'icône). */
function EcranRaccourci({ e }) {
  return (
    <>
      <p className="pc-acc-intro">{e.intro}</p>
      {e.gestes.map((g) => (
        <div key={g.titre} className="pc-acc-geste">
          <p className="pc-acc-geste-titre">{g.titre}</p>
          <ol>{g.etapes.map((t) => <li key={t}>{t}</li>)}</ol>
        </div>
      ))}
      {e.note && <p className="pc-acc-note">{e.note}</p>}
      <p className="pc-acc-note">{e.pied}</p>
    </>
  );
}

const CONTENU = { conseiller: EcranConseiller, points: EcranPoints, ecran: EcranRaccourci };

/**
 * Fenêtre d'accueil.
 * @param espace      espace déjà chargé ({ client, conseiller, messages }) — rien n'est relu
 * @param appareil    appareilDuNavigateur() ; pleinEcran : estPleinEcran()
 * @param onFermer    appelé par « Passer », « Commencer » ou Échap (aucune écriture ici)
 */
export default function AccueilEcran({ espace, appareil, pleinEcran = false, onFermer }) {
  const ecrans = ecransAccueil({ client: espace?.client, conseiller: espace?.conseiller, messages: espace?.messages, appareil, pleinEcran });
  const [n, setN] = useState(0);
  const page = Math.min(n, ecrans.length - 1);
  const e = ecrans[page];
  const derniere = page === ecrans.length - 1;
  const fenetre = useRef(null);
  const titre = useRef(null);
  const id = useId();
  const idTitre = `${id}-titre`;

  // Focus : sur le titre à l'ouverture et à chaque page ; rendu à l'élément d'origine à la fermeture.
  useEffect(() => {
    const avant = typeof document !== "undefined" ? document.activeElement : null;
    const defilement = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = defilement;
      if (avant && typeof avant.focus === "function" && document.contains(avant) && avant !== document.body) avant.focus();
      else document.querySelector(".pc-titre")?.focus?.();
    };
  }, []);
  useEffect(() => { titre.current?.focus(); }, [page]);

  const clavier = useCallback((ev) => {
    if (ev.key === "Escape") { ev.preventDefault(); onFermer?.(); return; }
    if (ev.key !== "Tab" || !fenetre.current) return;
    const liste = [...fenetre.current.querySelectorAll(FOCALISABLES)].filter((x) => x.offsetParent !== null || x === document.activeElement);
    if (!liste.length) { ev.preventDefault(); return; }
    const premier = liste[0], dernier = liste[liste.length - 1];
    const ici = document.activeElement;
    if (ev.shiftKey && (ici === premier || ici === titre.current || !fenetre.current.contains(ici))) { ev.preventDefault(); dernier.focus(); }
    else if (!ev.shiftKey && (ici === dernier || !fenetre.current.contains(ici))) { ev.preventDefault(); premier.focus(); }
  }, [onFermer]);

  const Contenu = CONTENU[e.cle];
  return (
    <div className="pc-acc-voile">
      <div ref={fenetre} className="pc-acc" role="dialog" aria-modal="true" aria-labelledby={idTitre} data-page={e.cle} onKeyDown={clavier}>
        <div className="pc-acc-haut">
          <span className="pc-acc-etiquette">{T.etiquette} · {T.page(page + 1, ecrans.length)}</span>
          {!derniere && <button type="button" className="pc-acc-passer" onClick={onFermer}>{T.passer}</button>}
        </div>
        <div className="pc-acc-corps">
          {ecrans.length > 1 && (
            <ol className="pc-acc-points-page" aria-hidden="true">
              {ecrans.map((x, i) => <li key={x.cle} data-actif={i === page ? "oui" : "non"} />)}
            </ol>
          )}
          <h2 id={idTitre} ref={titre} tabIndex={-1} className="pc-acc-titre">
            {e.titre}<span className="pc-sr"> — {T.pageLue(page + 1, ecrans.length)}</span>
          </h2>
          <Contenu e={e} />
        </div>
        <div className="pc-acc-bas">
          {page > 0 && <button type="button" className="pc-btn" onClick={() => setN(page - 1)}>{T.precedent}</button>}
          {derniere
            ? <button type="button" className="pc-btn pc-btn-or" onClick={onFermer}>{T.commencer}</button>
            : <button type="button" className="pc-btn pc-btn-or" onClick={() => setN(page + 1)}>{T.suivant}</button>}
        </div>
      </div>
    </div>
  );
}
