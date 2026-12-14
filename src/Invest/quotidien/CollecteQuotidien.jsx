// src/Invest/quotidien/CollecteQuotidien.jsx — panneau technique « État des sources (administrateurs) » de la page
// « Actualités immobilières » de l'espace Invest (tâche 15 du projet portail-client-invest ; depuis le 14/12/2026 il
// n'est plus un onglet des Réglages Invest, il est rendu par Actualites.jsx pour le seul rôle administrateur Invest).
// Lecture SEULE des tables invest_quotidien_* (aucune écriture possible depuis l'application : seul le job du
// dispatcher écrit). L'affichage est dans CollecteQuotidienEcran.jsx, l'état calculé par etatCollecteBureau() : une
// erreur de lecture ne s'affiche jamais comme « pas d'actualité ».
import React, { useEffect, useState } from "react";
import { supabase } from "../../supabase";
import CollecteQuotidienEcran from "./CollecteQuotidienEcran.jsx";
import { etatCollecteBureau, SOURCES_QUOTIDIEN } from "./quotidienCollecte.js";

const enLecture = (p) => Promise.resolve(p).then((r) => r, (e) => ({ data: null, error: { message: e?.message || "lecture impossible" } }));

export default function CollecteQuotidien({ T }) {
  const [lecture, setLecture] = useState(undefined);
  const [maintenant, setMaintenant] = useState(() => new Date().toISOString());
  const [rev, setRev] = useState(0);
  useEffect(() => {
    let actif = true;
    setLecture(undefined);
    Promise.all([
      enLecture(supabase.from("invest_quotidien_passages").select("id,edition,statut,declencheur,debut_le,fin_le").order("debut_le", { ascending: false }).limit(1)),
      enLecture(supabase.from("invest_quotidien_collectes").select("passage_id,source_id,statut,nb_lus,nb_retenus,nb_nouveaux,motif,details,cree_le").order("cree_le", { ascending: false }).limit(SOURCES_QUOTIDIEN.length * 10)),
      enLecture(supabase.from("invest_quotidien_elements").select("source_id,titre,lien,date_publication,periode,edition,cree_le").order("cree_le", { ascending: false }).limit(20)),
    ]).then(([passages, collectes, elements]) => { if (actif) { setMaintenant(new Date().toISOString()); setLecture({ passages, collectes, elements }); } });
    return () => { actif = false; };
  }, [rev]);
  const etat = etatCollecteBureau(lecture, maintenant);
  return (
    <div style={{ background: T.surface || T.card, borderRadius: 14, padding: "16px 18px", boxShadow: T.shadowSm }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: T.text }}>{etat.titre}</div>
        <button type="button" onClick={() => setRev((r) => r + 1)} disabled={lecture === undefined}
          style={{ padding: "6px 12px", borderRadius: 6, border: `1px solid ${T.border}`, background: "transparent", color: T.text, cursor: "pointer", fontSize: 12 }}>
          Actualiser
        </button>
      </div>
      <div style={{ fontSize: 12.5, color: T.textSub || T.textMuted, marginBottom: 12 }}>
        Chaque jour ouvré à 6 h 15 (heure de Paris), l'application lit les sources officielles, les indicateurs de l'INSEE et les titres de la presse immobilière (titres et liens seulement). Le lundi, elle reprend aussi ce qui a été publié pendant le week-end. Rien de ce qui est collecté n'est montré aux clients : ce sont les matériaux des brouillons, qui seront validés avant toute publication.
      </div>
      <CollecteQuotidienEcran T={T} etat={etat} />
    </div>
  );
}
