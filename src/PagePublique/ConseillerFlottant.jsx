// src/PagePublique/ConseillerFlottant.jsx — carte du conseiller qui suit la
// navigation sur la page publique d'une opportunité (`/o/:jeton`, tâche 3m
// réseaux, validée par Matthieu le 10/12/2026).
//
// Téléphone : barre fixe en bas (photo, nom, Appeler / WhatsApp / Rendez-vous),
// posée juste au-dessus de la barre « Recevoir le dossier complet ».
// Ordinateur : bulle ronde en bas à droite ; au clic, carte complète (nom,
// téléphone lisible, e-mail, WhatsApp, rendez-vous, raccourci « Je suis
// intéressé ») avec un bouton de fermeture ; Échap ferme et rend la main à la bulle.
// Carte du conseiller non publiée : logo Profero et coordonnées générales.
//
// Toutes les décisions (quelles coordonnées, quels boutons, quand afficher) sont
// dans le module pur `conseillerFlottant.mjs` ; ce composant ne lit que
// `rep.coordonnees`, déjà filtré par la liste blanche du serveur.
import React, { useEffect, useRef, useState } from "react";
import { contactFlottant, modeAffichage, flottantVisible, libelleBulle } from "../Invest/opportunites/supports/conseillerFlottant.js";
import { LOGO_SYMBOLE_DEFAUT } from "../Invest/logoGroupe.js";

const C = { marine: "#071426", bleu: "#133477", or: "#d6a84c", orFonce: "#b8872c", doux: "#667085", bord: "rgba(15,23,42,.12)" };

const CSS = `
  @keyframes ppcf-entree{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
  .ppcf-espace{height:84px}
  @media (min-width:700px){.ppcf-espace{display:none}}
  .ppcf-barre{position:fixed;left:0;right:0;z-index:6;background:${C.marine};color:#fff;border-top:2px solid ${C.or};padding:8px 10px;display:flex;align-items:center;gap:10px;animation:ppcf-entree .25s ease-out;box-shadow:0 -6px 18px rgba(7,20,38,.18)}
  .ppcf-ph{flex:none;width:46px;height:46px;border-radius:50%;object-fit:cover;border:2px solid ${C.or};display:block;background:#fff}
  .ppcf-in{display:flex;align-items:center;justify-content:center;background:${C.bleu};color:${C.or};font:700 19px 'Barlow Condensed',Arial,sans-serif}
  .ppcf-logo{object-fit:contain;padding:6px}
  .ppcf-qui{flex:1;min-width:0}
  .ppcf-nom{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;font:700 17px/1.05 'Barlow Condensed',Arial,sans-serif;overflow:hidden;overflow-wrap:anywhere}
  .ppcf-role{display:block;font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;color:${C.or};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
  .ppcf-barre .ppcf-role{text-transform:none;letter-spacing:0;font-size:11.5px}
  .ppcf-actions{flex:none;display:flex;gap:6px}
  .ppcf-act{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:54px;min-height:48px;padding:5px 5px;border-radius:10px;background:rgba(255,255,255,.1);color:#fff;text-decoration:none;font:600 11px 'Inter',system-ui,sans-serif;border:1px solid rgba(255,255,255,.18)}
  .ppcf-act svg{width:18px;height:18px}
  .ppcf-act-or{background:${C.or};color:${C.marine};border-color:${C.or}}
  .ppcf-bulle{position:fixed;right:24px;z-index:6;width:68px;height:68px;border-radius:50%;padding:0;border:3px solid ${C.or};background:#fff;cursor:pointer;box-shadow:0 8px 24px rgba(7,20,38,.28);animation:ppcf-entree .25s ease-out;overflow:hidden}
  .ppcf-bulle img,.ppcf-bulle span{width:100%;height:100%;border-radius:50%;display:flex;object-fit:cover}
  .ppcf-bulle .ppcf-logo{object-fit:contain;padding:9px}
  .ppcf-bulle span{align-items:center;justify-content:center;background:${C.marine};color:${C.or};font:700 24px 'Barlow Condensed',Arial,sans-serif}
  .ppcf-bulle:focus-visible,.ppcf-fermer:focus-visible,.ppcf-act:focus-visible,.ppcf-lien:focus-visible{outline:3px solid ${C.bleu};outline-offset:2px}
  .ppcf-carte{position:fixed;right:24px;z-index:7;width:330px;max-width:calc(100vw - 48px);background:#fff;color:#111827;border-radius:16px;border-top:4px solid ${C.or};box-shadow:0 14px 40px rgba(7,20,38,.3);padding:16px;animation:ppcf-entree .2s ease-out}
  .ppcf-tete{display:flex;align-items:center;gap:12px;padding-right:30px}
  .ppcf-carte .ppcf-ph{width:64px;height:64px}
  .ppcf-carte .ppcf-nom{display:block;color:${C.marine};font-size:22px}
  .ppcf-carte .ppcf-role{color:${C.orFonce};white-space:normal}
  .ppcf-fermer{position:absolute;top:10px;right:10px;width:32px;height:32px;border-radius:50%;border:1px solid ${C.bord};background:#fff;color:${C.marine};font:600 18px/1 'Inter',system-ui,sans-serif;cursor:pointer}
  .ppcf-coord{margin:14px 0 0;padding:0;list-style:none;font-size:14px;line-height:1.5}
  .ppcf-coord li{display:flex;gap:8px;padding:4px 0;border-top:1px solid ${C.bord}}
  .ppcf-coord li:first-child{border-top:0}
  .ppcf-coord span{color:${C.doux};min-width:74px}
  .ppcf-lien{color:${C.bleu};word-break:break-word}
  .ppcf-boutons{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
  .ppcf-btn{flex:1 1 130px;text-align:center;text-decoration:none;cursor:pointer;font:700 14px 'Inter',system-ui,sans-serif;border-radius:12px;padding:11px 10px;border:1px solid ${C.marine};background:#fff;color:${C.marine}}
  .ppcf-btn-or{background:linear-gradient(135deg,#fff0c8,${C.or});border-color:${C.or}}
`;

const ICONES = {
  appeler: <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.6a1 1 0 0 1-.25 1z" fill="currentColor" />,
  whatsapp: <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 2a8 8 0 1 1-4.1 14.9l-.3-.2-2.9.8.8-2.8-.2-.3A8 8 0 0 1 12 4zm-3 4.2c-.2 0-.5 0-.7.3-.3.3-.9.9-.9 2.2s.9 2.5 1 2.7c.2.2 1.8 2.8 4.4 3.8 2.2.9 2.6.7 3.1.6.5 0 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3l-1.7-.8c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4z" fill="currentColor" />,
  rdv: <path d="M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2zM5 9h14v11H5zm2 2v2h2v-2zm4 0v2h2v-2zm4 0v2h2v-2z" fill="currentColor" />,
  email: <path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 3.2V18h16V7.2l-8 5-8-5zM5.2 6 12 10.3 18.8 6z" fill="currentColor" />,
};
const Icone = ({ cle }) => <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{ICONES[cle]}</svg>;
const attrsLien = (b) => (b.externe ? { target: "_blank", rel: "noopener noreferrer" } : {});

function Portrait({ contact, className = "ppcf-ph" }) {
  if (contact.logo) return <img className={`${className} ppcf-logo`} src={LOGO_SYMBOLE_DEFAUT} alt="Profero" />;
  if (contact.photo) return <img className={className} src={contact.photo} alt={`Photo de ${contact.nom}`} />;
  return <span className={`${className} ppcf-in`} aria-hidden="true">{contact.initiales}</span>;
}

/**
 * Visibilité d'un élément de la page (IntersectionObserver), false s'il n'existe pas.
 * `margeBas` négative : l'élément ne compte qu'une fois sorti du bas de l'écran (là où
 * se trouvent les barres fixes).
 */
function useVisible(selecteur, margeBas = "0px") {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = selecteur ? document.querySelector(selecteur) : null;
    if (!el || typeof IntersectionObserver === "undefined") { setVisible(false); return undefined; }
    const obs = new IntersectionObserver((entrees) => setVisible(entrees.some((e) => e.isIntersecting)), { threshold: 0.05, rootMargin: `0px 0px ${margeBas} 0px` });
    obs.observe(el);
    return () => obs.disconnect();
  }, [selecteur, margeBas]);
  return visible;
}

/**
 * @param {object} p
 * @param {object} p.coordonnees        `rep.coordonnees` (liste blanche serveur)
 * @param {boolean} p.formulaireOuvert  le formulaire « Je suis intéressé » est ouvert
 * @param {string} [p.selecteurInteret] encart du formulaire (raccourci « Je suis intéressé », et masquage quand il est à l'écran)
 */
export default function ConseillerFlottant({ coordonnees, formulaireOuvert = false, selecteurInteret = "" }) {
  const contact = contactFlottant(coordonnees);
  const [ecran, setEcran] = useState(() => ({ largeur: window.innerWidth, hauteur: window.innerHeight, defilement: window.scrollY, barre: 0 }));
  const [ouverte, setOuverte] = useState(false);
  const bulleRef = useRef(null);
  const fermerRef = useRef(null);
  // Encart du formulaire : dès qu'il pointe à l'écran (jamais recouvert).
  const encartInteretVisible = useVisible(selecteurInteret);
  // Bloc « Votre conseiller » : seulement quand il est vraiment lisible (au-dessus du quart bas de l'écran).
  const carteContactVisible = useVisible('[data-contact="conseiller"]', "-25%");

  useEffect(() => {
    let image = 0;
    const lire = () => {
      image = 0;
      const barre = document.querySelector(".pp-barre");
      setEcran({ largeur: window.innerWidth, hauteur: window.innerHeight, defilement: window.scrollY, barre: barre ? barre.offsetHeight : 0 });
    };
    const planifier = () => { if (!image) image = window.requestAnimationFrame(lire); };
    lire();
    window.addEventListener("scroll", planifier, { passive: true });
    window.addEventListener("resize", planifier);
    return () => { window.removeEventListener("scroll", planifier); window.removeEventListener("resize", planifier); if (image) window.cancelAnimationFrame(image); };
  }, []);

  const mode = modeAffichage(ecran.largeur);
  const visible = flottantVisible({ defilement: ecran.defilement, hauteurEcran: ecran.hauteur, formulaireOuvert, encartInteretVisible, carteContactVisible, mode: contact.mode });
  const carteOuverte = ouverte && visible && mode === "bulle";

  // Carte refermée dès qu'elle n'a plus lieu d'être (formulaire ouvert, passage en mode téléphone…).
  useEffect(() => { if (!visible || mode !== "bulle") setOuverte(false); }, [visible, mode]);
  // Ouverture : la main va au bouton de fermeture ; Échap ferme et rend la main à la bulle.
  useEffect(() => {
    if (!carteOuverte) return undefined;
    fermerRef.current?.focus();
    const touche = (e) => { if (e.key === "Escape") { setOuverte(false); bulleRef.current?.focus(); } };
    document.addEventListener("keydown", touche);
    return () => document.removeEventListener("keydown", touche);
  }, [carteOuverte]);

  if (contact.mode === "aucun") return null;
  const bas = ecran.barre; // posé au-dessus de la barre « Recevoir le dossier complet »
  const versInteret = () => {
    setOuverte(false);
    document.querySelector(selecteurInteret)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <>
      <style>{CSS}</style>
      {/* Espace en bas de page (téléphone) : la barre ne recouvre jamais le pied de page. */}
      <div className="ppcf-espace" aria-hidden="true" />
      {visible && mode === "barre" && (
        <div className="ppcf-barre" style={{ bottom: bas }} data-flottant="barre" data-contact-flottant={contact.mode} role="region" aria-label={contact.mode === "conseiller" ? "Votre conseiller" : "Nous contacter"}>
          <Portrait contact={contact} />
          <div className="ppcf-qui"><b className="ppcf-nom">{contact.nom}</b><span className="ppcf-role">{contact.roleCourt}</span></div>
          <div className="ppcf-actions">
            {contact.boutons.map((b) => (
              <a key={b.cle} className={`ppcf-act${b.cle === "rdv" ? " ppcf-act-or" : ""}`} href={b.href} {...attrsLien(b)} aria-label={b.cle === "appeler" && contact.telephone ? `Appeler le ${contact.telephone.lisible}` : undefined}>
                <Icone cle={b.cle} />{b.libelle}
              </a>
            ))}
          </div>
        </div>
      )}
      {visible && mode === "bulle" && (
        <>
          <button ref={bulleRef} type="button" className="ppcf-bulle" style={{ bottom: bas + 20 }} data-flottant="bulle" data-contact-flottant={contact.mode}
            aria-expanded={carteOuverte} aria-controls="ppcf-carte" aria-label={libelleBulle(contact, carteOuverte)}
            onClick={() => setOuverte((o) => !o)}>
            <Portrait contact={contact} className="" />
          </button>
          {carteOuverte && (
            <div id="ppcf-carte" className="ppcf-carte" style={{ bottom: bas + 100 }} role="dialog" aria-label={contact.mode === "conseiller" ? `Votre conseiller : ${contact.nom}` : "Nous contacter"}>
              <button ref={fermerRef} type="button" className="ppcf-fermer" aria-label="Fermer" onClick={() => { setOuverte(false); bulleRef.current?.focus(); }}>×</button>
              <div className="ppcf-tete">
                <Portrait contact={contact} />
                <div><b className="ppcf-nom">{contact.nom}</b><span className="ppcf-role">{contact.role}</span></div>
              </div>
              <ul className="ppcf-coord">
                {contact.telephone && <li><span>Téléphone</span>{contact.telephone.lien ? <a className="ppcf-lien" href={contact.telephone.lien}>{contact.telephone.lisible}</a> : <b>{contact.telephone.lisible}</b>}</li>}
                {contact.email && <li><span>E-mail</span><a className="ppcf-lien" href={contact.email.lien}>{contact.email.texte}</a></li>}
              </ul>
              <div className="ppcf-boutons">
                {contact.boutons.filter((b) => b.cle === "whatsapp" || b.cle === "rdv").map((b) => (
                  <a key={b.cle} className={`ppcf-btn${b.cle === "rdv" ? " ppcf-btn-or" : ""}`} href={b.href} {...attrsLien(b)}>{b.cle === "rdv" ? "Prendre rendez-vous" : "WhatsApp"}</a>
                ))}
                {selecteurInteret && <button type="button" className="ppcf-btn" onClick={versInteret}>Je suis intéressé</button>}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
