// src/Portail/CarteConseillerEcran.jsx — AFFICHAGE de la carte « Votre conseiller » (espace client).
//
// Composant d'affichage pur : aucun accès à la base, aucune action reçue. Les données viennent de
// la vue portail_conseiller (chargée par PortailClient.jsx, ou par portail_apercu_client pour
// l'aperçu du bureau) et sont mises en forme par conseillerVue.mjs.
// Le même rendu sert au client et à l'aperçu « Voir comme le client » (lecture seule) : la carte
// ne contient que des liens (appel, WhatsApp, page de réservation Google Agenda), aucune écriture.
// Un lien n'est rendu que s'il est valable : jamais un bouton mort.
// Tâche 4l du lancement (organisation validée par Matthieu le 17/12/2026) : carte COMPACTE — photo, nom, rôle et
// numéro écrit en toutes lettres ; « Prendre rendez-vous » en bouton principal, puis Appeler, WhatsApp et Écrire
// (Écrire mène aux messages). Les mêmes boutons servent au bouton fixe « Contacter … » du téléphone (PortailEcran.jsx).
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
  .pc-racine .pc-cons-lib{margin:0 0 12px;font-family:inherit;font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${C.orTexte}}
  .pc-racine .pc-cons-compact .pc-cons-rond{width:56px;height:56px;font-size:20px}
  .pc-cons-rdv{display:flex;width:100%;margin-top:14px;min-height:50px}
  .pc-cons-petits{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:8px;margin-top:8px}
  .pc-cons-petits .pc-btn{min-height:44px;padding:8px 6px;font-size:15px}
`;

/** « Écrire » : descend jusqu'aux messages et place le curseur dans la zone de saisie (aucune écriture). */
function allerAuxMessages(ev) {
  const cible = typeof document !== "undefined" ? document.getElementById("pc-messages") : null;
  if (!cible) return;
  ev.preventDefault();
  cible.scrollIntoView({ behavior: "smooth", block: "start" });
  const zone = document.getElementById("pc-msg-texte");
  if (zone) setTimeout(() => zone.focus({ preventScroll: true }), 400);
}

/**
 * Boutons de contact, partagés par la carte et le bouton fixe : « Prendre rendez-vous » (principal), puis Appeler,
 * WhatsApp et Écrire. Un bouton n'existe que si son lien est valable ; « Écrire » seulement si `ecrire` (fil de
 * messages disponible, jamais dans l'aperçu en lecture seule). `onChoix` : appelé après un choix (ferme la feuille).
 */
export function BoutonsContact({ c, ecrire = false, onChoix }) {
  const fin = () => { if (onChoix) onChoix(); };
  const petits = !!(c.telephone || c.whatsapp || ecrire);
  return (
    <>
      {c.rdv && <a className="pc-btn pc-btn-or pc-cons-rdv" href={c.rdv} target="_blank" rel="noopener noreferrer" onClick={fin}>{T.prendreRdv}</a>}
      {petits && (
        <div className="pc-cons-petits">
          {c.telephone && <a className="pc-btn" href={c.telephone.href} onClick={fin}>{T.appeler}</a>}
          {c.whatsapp && <a className="pc-btn" href={c.whatsapp} target="_blank" rel="noopener noreferrer" onClick={fin}>{T.whatsapp}</a>}
          {ecrire && <a className="pc-btn" href="#pc-messages" onClick={(ev) => { fin(); allerAuxMessages(ev); }}>{T.ecrire}</a>}
        </div>)}
    </>
  );
}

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
 * Carte « Votre conseiller » (compacte).
 * @param section  etatSection() de la vue portail_conseiller ; undefined pendant le chargement.
 * @param ecrire   affiche « Écrire » (mène aux messages) : fil de messages disponible et client connecté.
 */
export default function CarteConseiller({ section, ecrire = false }) {
  const c = carteConseiller(section);
  return (
    <section className="pc-carte" id="pc-conseiller" data-conseiller={c.etat}>
      <h2 className="pc-cons-lib">{T.titre}</h2>
      {c.etat === "erreur" && <div role="alert" className="pc-erreur">{c.texte}</div>}
      {(c.etat === "chargement" || c.etat === "aucun") && <div className="pc-info">{c.texte}</div>}
      {c.etat === "pret" && (
        <>
          <div className="pc-cons pc-cons-compact">
            <Portrait photo={c.photo} nom={c.nom} initiales={c.initiales} />
            <div style={{ minWidth: 0 }}>
              <div className="pc-cons-nom">{c.nom}</div>
              <div className="pc-cons-role">{T.role}</div>
              {c.telephone && <div className="pc-cons-tel">{c.telephone.texte}</div>}
            </div>
          </div>
          <BoutonsContact c={c} ecrire={ecrire} />
          {c.rdv && <p className="pc-info pc-cons-note" style={{ fontSize: 14 }}>{T.rdv}</p>}
          {c.messages.map((m) => <p key={m} className="pc-info pc-cons-note">{m}</p>)}
        </>
      )}
    </section>
  );
}
