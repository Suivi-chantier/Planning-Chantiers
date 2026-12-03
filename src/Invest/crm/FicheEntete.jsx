// src/Invest/crm/FicheEntete.jsx — en-tête de la fiche client : NOM Prénom, statut, conseiller, téléphone, e-mail,
// et les trois gestes du quotidien [＋ Nouvelle mission] [＋ Note] [•••]. Aucune donnée n'est écrite ici.
import React, { useEffect, useRef, useState } from "react";
import { User } from "lucide-react";
import { BandeauAccueil } from "../styleRenovation.jsx";
import { MARQUE } from "../../constants";
import { Pastille } from "./ui";

export default function FicheEntete({ T, entete, onNouvelleMission, onNote, actionsMenu }) {
  const [ouvert, setOuvert] = useState(false);
  const zone = useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const ferme = (e) => { if (zone.current && !zone.current.contains(e.target)) setOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", ferme); document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", ferme); document.removeEventListener("keydown", echap); };
  }, [ouvert]);
  const creme = "rgba(247,241,229,0.82)";
  const lien = { color: creme, overflowWrap: "anywhere" };
  const sous = (
    <span style={{ display: "flex", gap: "4px 14px", flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
      <Pastille couleur="#9db8ff">{entete.statutRelation}</Pastille>
      <span>Conseiller : <b>{entete.conseiller || "non défini"}</b></span>
      {entete.telephone ? <a href={`tel:${entete.telephone}`} style={lien}>{entete.telephone}</a> : <span style={{ color: "#ffc069" }}>Téléphone non renseigné</span>}
      {entete.email ? <a href={`mailto:${entete.email}`} style={lien}>{entete.email}</a> : <span style={{ color: "#ffc069" }}>E-mail non renseigné</span>}
    </span>
  );
  const clair = { background: "rgba(255,255,255,0.10)", border: "1px solid rgba(247,241,229,0.30)", color: MARQUE.creme };
  return (
    <div style={{ marginBottom: 14 }}>
    <BandeauAccueil titre={entete.nom} sous={sous} icone={User} actions={(
      <>
        <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={onNouvelleMission}>＋ Nouvelle mission</button>
        <button className="inv-btn inv-btn-out inv-btn-sm" style={clair} onClick={onNote}>＋ Note</button>
        <div ref={zone} style={{ position: "relative" }}>
          <button className="inv-btn inv-btn-out inv-btn-sm" style={clair} aria-haspopup="menu" aria-expanded={ouvert} aria-label="Autres actions" onClick={() => setOuvert((v) => !v)}>•••</button>
          {ouvert && (
            <div role="menu" style={{ position: "absolute", right: 0, top: "calc(100% + 4px)", zIndex: 20, minWidth: 220, background: T.surface || T.card, border: `1px solid ${T.border}`, borderRadius: 10, boxShadow: "0 8px 24px rgba(0,0,0,.18)", padding: 4 }}>
              {actionsMenu.map((a) => (
                <button key={a.cle} role="menuitem" disabled={a.indisponible} title={a.indisponible || undefined} onClick={() => { setOuvert(false); a.onClick?.(); }}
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
    </div>
  );
}
