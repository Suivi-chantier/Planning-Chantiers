// src/Invest/opportunites/OpportunitesDuBien.jsx — carte « Opportunités » de la
// fiche d'un bien (tâche 7) : liste des opportunités liées au bien, avec un
// lien vers la page Opportunités. Lecture seule.
import React, { useEffect, useState } from "react";
import { supabase } from "../../supabase";
import DetailOpportunite from "./DetailOpportunite";
import { libelleStatut, libelleStrategie } from "./listeOpportunites.js";

export default function OpportunitesDuBien({ bienId, T, rafraichir = 0, onOuvrirPage, profil, onOuvrirSimulateur = null }) {
  const [liste, setListe] = useState(null);
  const [erreur, setErreur] = useState("");
  const [ouverte, setOuverte] = useState(null);
  const [maj, setMaj] = useState(0);

  useEffect(() => {
    let vivant = true;
    (async () => {
      const { data, error } = await supabase.from("invest_opportunites")
        .select("id,reference,titre,strategie,statut,updated_at").eq("bien_id", bienId).order("created_at", { ascending: false });
      if (!vivant) return;
      if (error) { setErreur(error.message || "Lecture impossible"); setListe([]); return; }
      setErreur(""); setListe(data || []);
    })();
    return () => { vivant = false; };
  }, [bienId, rafraichir, maj]);

  return (
    <div className="inv-card">
      <div className="inv-card-hd"><span>Opportunités investisseurs{liste ? ` (${liste.length})` : ""}</span></div>
      <div className="inv-card-bd">
        {liste === null && <div style={{ fontSize: 13, color: T.textMuted }}>Chargement…</div>}
        {erreur && <div style={{ fontSize: 13, color: "#dc2626" }}>Lecture impossible : {erreur}</div>}
        {liste && !erreur && liste.length === 0 && <div style={{ fontSize: 13, color: T.textMuted, fontStyle: "italic" }}>Aucune opportunité pour ce bien.</div>}
        {(liste || []).map((o) => (
          <div key={o.id} style={{ padding: "9px 0", borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => setOuverte(o.id)}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700, fontSize: 13, color: T.text }}>{o.reference}{o.titre ? ` · ${o.titre}` : ""}</span>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: T.textSub }}>{libelleStatut(o.statut)}</span>
            </div>
            <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 3 }}>{libelleStrategie(o.strategie)}</div>
          </div>
        ))}
        {onOuvrirPage && (
          <button className="inv-btn inv-btn-out inv-btn-sm" style={{ marginTop: 10, width: "100%", justifyContent: "center" }} onClick={onOuvrirPage}>
            Ouvrir la page Opportunités
          </button>
        )}
      </div>
      {ouverte && <DetailOpportunite id={ouverte} profil={profil} T={T} onClose={() => setOuverte(null)} onChange={() => setMaj((n) => n + 1)}
        onOuvrirSimulateur={onOuvrirSimulateur ? (_bienId, simId) => onOuvrirSimulateur(simId) : null} />}
    </div>
  );
}
