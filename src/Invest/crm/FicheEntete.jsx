// src/Invest/crm/FicheEntete.jsx — en-tête de la fiche client : NOM Prénom, statut, conseiller, puis le bandeau clés
// (équivalent des « highlights » Salesforce, projet simplification-crm, tâche 2) : téléphone et e-mail cliquables,
// budget, étape en cours de la mission principale (qui doit agir, « + N autre(s) mission(s) »), prochaine action et échéance
// (en rouge si en retard). Sans mission : « Pas encore de mission » — jamais l'ancienne étape de la fiche (tâche 4 du projet
// completion-avancement : une seule source pour « où en est le client », les étapes de mission).
// Gestes rapides : [＋ Nouvelle mission] [＋ Note] [Appeler] [E-mail] [•••]. Aucune donnée n'est écrite ni calculée ici :
// `bandeau` vient de bandeauClient (ficheOffres.mjs), qui relit l'en-tête, les missions et les actions déjà calculées.
import React, { useEffect, useRef, useState } from "react";
import { BandeauAccueil } from "../styleRenovation.jsx";
import { MARQUE } from "../../constants";
import { Pastille, eur, dateFr, ROUGE, ORANGE } from "./ui";

const CSS = `
  .fiche-cles{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:0;margin-top:8px;padding:10px 4px;border-radius:14px}
  .fiche-cle{min-width:0;padding:4px 14px;border-left:1px solid var(--fiche-cles-bord)}
  .fiche-cle:first-child{border-left:0}
  @media (max-width:1100px){.fiche-cles{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:10px}.fiche-cle:nth-child(3n+1){border-left:0}}
  @media (max-width:700px){.fiche-cles{grid-template-columns:1fr;row-gap:8px}.fiche-cle{border-left:0;padding:2px 12px}}
  /* Téléphone (invest-mobile, tâche 8) : lignes du menu des autres actions à 44 px, pour le doigt. */
  @media (max-width:767px){.fiche-menu-ligne{min-height:44px}}
`;

/** Un champ du bandeau : petit libellé au-dessus, valeur en gras ; une valeur absente est écrite, jamais un zéro. */
function Cle({ T, libelle, children, titre }) {
  return (
    <div className="fiche-cle" title={titre}>
      <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: 0.6, textTransform: "uppercase", color: T.textMuted }}>{libelle}</div>
      <div style={{ fontSize: 14, fontWeight: 800, color: T.text, marginTop: 2, overflowWrap: "anywhere" }}>{children}</div>
    </div>
  );
}
const Manque = ({ children }) => <span style={{ color: ORANGE, fontWeight: 700 }}>{children}</span>;

/** Bouton rapide vers une coordonnée : lien actif, ou bouton désactivé avec l'explication en infobulle. */
function Rapide({ lien, manque, libelle, style }) {
  if (lien) return <a className="inv-btn inv-btn-out inv-btn-sm" href={lien} style={{ ...style, textDecoration: "none" }}>{libelle}</a>;
  return <span title={manque} style={{ display: "inline-flex" }}><button className="inv-btn inv-btn-out inv-btn-sm" disabled aria-label={`${libelle} : ${manque}`} style={{ ...style, opacity: 0.5, cursor: "not-allowed" }}>{libelle}</button></span>;
}

export default function FicheEntete({ T, entete, bandeau, onNouvelleMission, onNote, actionsMenu }) {
  const [ouvert, setOuvert] = useState(false);
  const zone = useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const ferme = (e) => { if (zone.current && !zone.current.contains(e.target)) setOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", ferme); document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", ferme); document.removeEventListener("keydown", echap); };
  }, [ouvert]);
  const b = bandeau;
  const sous = (
    <span style={{ display: "flex", gap: "4px 14px", flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
      <Pastille couleur="#9db8ff">{b.statut}</Pastille>
      <span>Conseiller : <b>{b.conseiller || "non défini"}</b></span>
    </span>
  );
  const clair = { background: "rgba(255,255,255,0.10)", border: "1px solid rgba(247,241,229,0.30)", color: MARQUE.creme };
  const lien = { color: T.accent || MARQUE.bleu600, fontWeight: 800, textDecoration: "underline", textUnderlineOffset: 2 };
  const pa = b.prochaineAction;
  return (
    <div style={{ marginBottom: 14 }}>
      <style>{CSS}</style>
      <BandeauAccueil titre={entete.nom} sous={sous} actions={(
        <>
          <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={onNouvelleMission}>＋ Nouvelle mission</button>
          <button className="inv-btn inv-btn-out inv-btn-sm" style={clair} onClick={onNote}>＋ Note</button>
          <Rapide lien={b.telephone.lien} manque={b.telephone.manque} libelle="Appeler" style={clair} />
          <Rapide lien={b.email.lien} manque={b.email.manque} libelle="E-mail" style={clair} />
          <div ref={zone} style={{ position: "relative" }}>
            <button className="inv-btn inv-btn-out inv-btn-sm" style={clair} aria-haspopup="menu" aria-expanded={ouvert} aria-label="Autres actions" onClick={() => setOuvert((v) => !v)}>•••</button>
            {ouvert && (
              <div role="menu" style={{ position: "absolute", right: 0, top: "calc(100% + 4px)", zIndex: 20, minWidth: 220, background: T.surface || T.card, border: `1px solid ${T.border}`, borderRadius: 10, boxShadow: "0 8px 24px rgba(0,0,0,.18)", padding: 4 }}>
                {actionsMenu.map((a) => (
                  <button key={a.cle} className="fiche-menu-ligne" role="menuitem" disabled={a.indisponible} title={a.indisponible || undefined} onClick={() => { setOuvert(false); a.onClick?.(); }}
                    style={{ display: "block", width: "100%", textAlign: "left", border: 0, background: "none", padding: "8px 10px", borderRadius: 7, fontSize: 13, fontWeight: 700,
                      color: a.indisponible ? T.textMuted : T.text, cursor: a.indisponible ? "not-allowed" : "pointer" }}>
                    {a.libelle}{a.indisponible && <span style={{ display: "block", fontSize: 11, fontWeight: 500 }}>{a.indisponible}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )} />
      <div className="fiche-cles" data-bandeau-cles="oui"
        style={{ "--fiche-cles-bord": T.rowBorder || T.border, background: T.card || T.surface, border: `1px solid ${T.border}` }}>
        <Cle T={T} libelle="Téléphone">
          {b.telephone.lien ? <a href={b.telephone.lien} style={lien}>{b.telephone.valeur}</a> : b.telephone.valeur ? <span title={b.telephone.manque}>{b.telephone.valeur}</span> : <Manque>Non renseigné</Manque>}
        </Cle>
        <Cle T={T} libelle="E-mail">
          {b.email.lien ? <a href={b.email.lien} style={lien}>{b.email.valeur}</a> : b.email.valeur ? <span title={b.email.manque}>{b.email.valeur}</span> : <Manque>Non renseigné</Manque>}
        </Cle>
        <Cle T={T} libelle="Budget" titre={b.budget.source}>
          {b.budget.valeur != null ? eur(b.budget.valeur) : <Manque>Non renseigné</Manque>}
        </Cle>
        <Cle T={T} libelle="Étape en cours" titre={b.etape.mission ? `Mission : ${b.etape.mission}` : undefined}>
          {b.etape.etat === "ok" ? b.etape.libelle
            : <span style={{ color: b.etape.etat === "illisible" ? ROUGE : b.etape.etat === "inconnue" ? ORANGE : T.textMuted, fontWeight: 700 }}>{b.etape.libelle}</span>}
          {b.etape.mission && <span style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: T.textMuted }}>{b.etape.mission}</span>}
          {b.etape.etat !== "aucune" && b.etape.etat !== "illisible" && (
            <span data-qui-agit="oui" style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: b.etape.qui ? T.textMuted : ORANGE }}>Qui doit agir : {b.etape.qui || "non renseigné"}</span>
          )}
          {b.etape.autresLibelle && <span data-autres-missions="oui" style={{ display: "block", fontSize: 11.5, fontWeight: 700, color: T.textMuted }}>{b.etape.autresLibelle}</span>}
        </Cle>
        <Cle T={T} libelle="Prochaine action">
          {pa.etat === "ok" ? pa.libelle : <span style={{ color: pa.etat === "illisible" ? ROUGE : T.textMuted, fontWeight: 700 }}>{pa.libelle}</span>}
          {pa.etat === "ok" && (
            <span style={{ display: "block", fontSize: 11.5, fontWeight: pa.enRetard ? 800 : 600, color: pa.enRetard ? ROUGE : T.textMuted }}>
              {pa.echeance ? `Échéance ${dateFr(pa.echeance)}${pa.enRetard ? ` · ${pa.retardJours} j de retard` : ""}` : "Sans échéance"}
            </span>
          )}
        </Cle>
      </div>
    </div>
  );
}
