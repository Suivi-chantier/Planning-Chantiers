// src/Invest/opportunites/CommercialiserBien.jsx — bouton « Commercialiser ce
// bien » de la fiche bien (tâche 12b). Sans opportunité en cours : ouvre
// l'écran de création existant. Une seule : l'ouvre. Plusieurs : propose la
// liste. Les décisions sont dans commercialiserBien.mjs.
import React, { useState } from "react";
import { supabase } from "../../supabase";
import CreerOpportunite from "./CreerOpportunite";
import DetailOpportunite from "./DetailOpportunite";
import { actionCommercialiser, LIBELLE_COMMERCIALISER } from "./commercialiserBien.js";
import { libelleStatut, libelleStrategie } from "./listeOpportunites.js";

export default function CommercialiserBien({ bien, profil, T, onOuvrirSimulateur = null, onChange = null, icone = null, style = null }) {
  const [creation, setCreation] = useState(false);
  const [ouverte, setOuverte] = useState(null);
  const [choix, setChoix] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");

  const cliquer = async () => {
    setOccupe(true); setErreur("");
    const { data, error } = await supabase.from("invest_opportunites")
      .select("id,reference,titre,strategie,statut").eq("bien_id", bien.id).neq("statut", "archivee").order("created_at", { ascending: false });
    setOccupe(false);
    if (error) { setErreur(`Lecture impossible : ${error.message || "erreur"}`); return; }
    const a = actionCommercialiser(data || []);
    if (a.action === "creer") setCreation(true);
    else if (a.action === "ouvrir") setOuverte(a.id);
    else setChoix(a.choix);
  };

  return (
    <>
      <button className="inv-btn inv-btn-gold inv-btn-sm" disabled={occupe} onClick={cliquer} style={style || undefined}>{icone} {LIBELLE_COMMERCIALISER}</button>
      {erreur && <div style={{ fontSize: 12, color: "#dc2626" }}>{erreur}</div>}
      {choix && (
        <div className="inv-fenetre-fond" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 300 }}
          onClick={(e) => { if (e.target === e.currentTarget) setChoix(null); }}>
          <div className="inv-fenetre" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14, padding: "20px 22px", width: "90%", maxWidth: 460 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: T.text, marginBottom: 4 }}>Ce bien a plusieurs opportunités</div>
            <div style={{ fontSize: 13, color: T.textMuted, marginBottom: 10 }}>Choisissez celle à ouvrir.</div>
            {choix.map((o) => (
              <div key={o.id} style={{ padding: "9px 0", borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => { setChoix(null); setOuverte(o.id); }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: 13, color: T.text }}>{o.reference}{o.titre ? ` · ${o.titre}` : ""}</span>
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: T.textSub }}>{libelleStatut(o.statut)}</span>
                </div>
                <div style={{ fontSize: 11.5, color: T.textMuted }}>{libelleStrategie(o.strategie)}</div>
              </div>
            ))}
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button className="inv-btn inv-btn-out inv-btn-sm" onClick={() => { setChoix(null); setCreation(true); }}>Créer une autre opportunité</button>
              <button className="inv-btn inv-btn-out inv-btn-sm" onClick={() => setChoix(null)}>Fermer</button>
            </div>
          </div>
        </div>
      )}
      {creation && <CreerOpportunite bien={bien} profil={profil} T={T} onOuvrirSimulateur={onOuvrirSimulateur} onClose={() => setCreation(false)}
        onCree={(r) => { setCreation(false); onChange?.(); if (r?.id) setOuverte(r.id); }} />}
      {ouverte && <DetailOpportunite id={ouverte} profil={profil} T={T} onClose={() => setOuverte(null)} onChange={() => onChange?.()}
        onOuvrirSimulateur={onOuvrirSimulateur ? (_b, simId) => onOuvrirSimulateur(simId) : null} />}
    </>
  );
}
