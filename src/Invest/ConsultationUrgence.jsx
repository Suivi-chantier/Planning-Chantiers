// src/Invest/ConsultationUrgence.jsx — Consultation d'urgence d'une fiche, en
// lecture seule, depuis l'écran de blocage de la partie Invest (tâche 3b du
// projet docs/projets/crm-rigueur-commerciaux.md).
//
// Étapes : chercher une fiche (prospect ou client) → motif court obligatoire →
// la consultation est inscrite au journal (invest_consultations_urgence) →
// SEULEMENT si l'inscription a réussi, la fiche s'affiche en lecture seule.
// Aucune écriture possible sur la fiche depuis cet écran : on n'y lit que des
// champs, aucun bouton ne modifie quoi que ce soit.
// Les règles (recherche, motif, erreurs, champs affichés) sont dans le module
// pur consultationUrgence.mjs.
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import {
  TABLE_CONSULTATIONS, MOTIF_MAX, validerMotifConsultation, rechercherFiches,
  ligneJournalConsultation, resultatJournalConsultation, ficheEnLecture,
} from "./consultationUrgence.js";

const DA = "#ef4444";

function Fenetre({ titre, onFermer, children }) {
  return (
    <div className="inv-fenetre-fond" role="dialog" aria-modal="true"
      style={{ position: "fixed", inset: 0, zIndex: 10002, background: "rgba(2,6,23,.78)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }}>
      <div className="inv-card inv-fenetre" style={{ width: "min(560px, 96vw)", maxHeight: "92vh", overflowY: "auto", padding: 0 }}>
        <div className="inv-card-hd blue" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span style={{ fontWeight: 900 }}>{titre}</span>
          <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={onFermer} aria-label="Fermer">Fermer</button>
        </div>
        <div style={{ padding: 14 }}>{children}</div>
      </div>
    </div>
  );
}

export default function ConsultationUrgence({ profil, onFermer }) {
  const [listes, setListes] = useState({ etat: "en_cours", prospects: [], clients: [], erreur: "" });
  const [texte, setTexte] = useState("");
  const [fiche, setFiche] = useState(null);       // { type, id, nom } choisie
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [lecture, setLecture] = useState(null);   // { fiche, historique, erreurHistorique }

  const chargerListes = async () => {
    setListes({ etat: "en_cours", prospects: [], clients: [], erreur: "" });
    const [rp, rc] = await Promise.all([
      supabase.from("invest_prospects").select("id,nom,prenom,societe,telephone,email,is_deleted").eq("is_deleted", false),
      supabase.from("invest_clients").select("id,nom,prenom,telephone,email"),
    ]);
    if (rp.error && rc.error) {
      setListes({ etat: "erreur", prospects: [], clients: [], erreur: rp.error.message || rc.error.message || "erreur inconnue" });
      return;
    }
    setListes({
      etat: "ok",
      prospects: rp.data || [],
      clients: rc.data || [],
      erreur: rp.error ? `les prospects n'ont pas pu être chargés (${rp.error.message})` : rc.error ? `les clients n'ont pas pu être chargés (${rc.error.message})` : "",
    });
  };
  useEffect(() => { chargerListes(); }, []);

  const resultats = useMemo(
    () => rechercherFiches({ prospects: listes.prospects, clients: listes.clients, texte }),
    [listes.prospects, listes.clients, texte],
  );

  const ouvrir = async () => {
    const v = validerMotifConsultation(motif);
    if (!v.ok) { setErreur(v.erreur); return; }
    if (!fiche) { setErreur("Choisis d'abord la fiche à consulter."); return; }
    setEnvoi(true);
    setErreur("");
    // 1. Journal d'abord : sans inscription réussie, la fiche ne s'ouvre pas.
    const { error: errJournal } = await supabase.from(TABLE_CONSULTATIONS)
      .insert(ligneJournalConsultation({ fiche, motif: v.motif, auteurNom: profil?.nom }));
    const r = resultatJournalConsultation(errJournal);
    if (!r.ok) { setEnvoi(false); setErreur(r.message); return; }
    // 2. Lecture seule de la fiche.
    const table = fiche.type === "client" ? "invest_clients" : "invest_prospects";
    const { data, error: errFiche } = await supabase.from(table).select("*").eq("id", fiche.id).maybeSingle();
    if (errFiche || !data) {
      setEnvoi(false);
      setErreur(`Consultation notée, mais la fiche n'a pas pu être lue (${errFiche?.message || "fiche introuvable"}).`);
      return;
    }
    let historique = [];
    let erreurHistorique = "";
    if (fiche.type === "prospect") {
      const h = await supabase.from("invest_prospect_actions")
        .select("id,date_action,created_at,type_action,resume,resultat")
        .eq("prospect_id", fiche.id).order("created_at", { ascending: false }).limit(10);
      if (h.error) erreurHistorique = `historique non chargé (${h.error.message})`;
      else historique = h.data || [];
    }
    setEnvoi(false);
    setLecture({ fiche: ficheEnLecture(fiche.type, data), historique, erreurHistorique });
  };

  if (lecture) {
    const f = lecture.fiche;
    return (
      <Fenetre titre={`Consultation d'urgence — lecture seule`} onFermer={onFermer}>
        <div style={{ fontSize: 12, color: "#9CA3AF", marginBottom: 10 }}>
          Consultation notée et visible par la direction. Aucune modification n'est possible ici :
          termine ta mise à jour pour retrouver l'accès normal.
        </div>
        <div style={{ fontSize: 16, fontWeight: 900 }}>{f.titre}</div>
        <div style={{ fontSize: 12, color: "#9CA3AF", marginBottom: 10 }}>{f.type}</div>
        <div style={{ display: "grid", gap: 6 }}>
          {f.champs.length === 0 && <div style={{ fontSize: 13 }}>Aucune information renseignée sur cette fiche.</div>}
          {f.champs.map((c) => (
            <div key={c.label} style={{ display: "grid", gridTemplateColumns: "150px 1fr", gap: 8, fontSize: 13 }}>
              <span style={{ color: "#9CA3AF" }}>{c.label}</span>
              <span style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{c.valeur}</span>
            </div>
          ))}
        </div>
        {(lecture.historique.length > 0 || lecture.erreurHistorique) && (
          <div style={{ marginTop: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#9CA3AF", marginBottom: 5 }}>Derniers échanges</div>
            {lecture.erreurHistorique && <div style={{ fontSize: 12, color: DA, fontWeight: 800 }}>{lecture.erreurHistorique}</div>}
            {lecture.historique.map((h) => (
              <div key={h.id} style={{ fontSize: 12.5, marginBottom: 4 }}>
                <span style={{ color: "#9CA3AF" }}>{String(h.date_action || h.created_at || "").slice(0, 10)} · </span>
                {h.resume || h.type_action}{h.resultat ? ` — ${h.resultat}` : ""}
              </div>
            ))}
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
          <button className="inv-btn inv-btn-gold" type="button" onClick={onFermer}>Revenir à la mise à jour</button>
        </div>
      </Fenetre>
    );
  }

  return (
    <Fenetre titre="Consultation d'urgence" onFermer={onFermer}>
      <div style={{ fontSize: 12.5, marginBottom: 10 }}>
        Besoin urgent d'une information (un client au téléphone, un rendez-vous imminent) ? Tu peux ouvrir
        <b> une fiche en lecture seule</b>. Chaque consultation est notée (qui, quand, quelle fiche, motif) et
        visible par la direction.
      </div>
      {listes.etat === "en_cours" && <div style={{ fontSize: 13 }}>Chargement des fiches…</div>}
      {listes.etat === "erreur" && (
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ color: DA, fontWeight: 800, fontSize: 13 }}>Impossible de charger les fiches ({listes.erreur}).</div>
          <div><button className="inv-btn inv-btn-out" type="button" onClick={chargerListes}>Réessayer</button></div>
        </div>
      )}
      {listes.etat === "ok" && (
        <div style={{ display: "grid", gap: 10 }}>
          {listes.erreur && <div style={{ color: DA, fontWeight: 800, fontSize: 12 }}>Attention : {listes.erreur}.</div>}
          {!fiche ? (
            <div>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#9CA3AF", marginBottom: 5 }}>Fiche à consulter</div>
              <input className="inv-inp" value={texte} autoFocus onChange={(e) => setTexte(e.target.value)}
                placeholder="Nom, téléphone ou e-mail" style={{ height: 34, width: "100%" }} />
              <div style={{ display: "grid", gap: 4, marginTop: 6 }}>
                {texte.trim().length >= 2 && resultats.length === 0 && <div style={{ fontSize: 12, color: "#9CA3AF" }}>Aucune fiche trouvée.</div>}
                {resultats.map((r) => (
                  <button key={`${r.type}-${r.id}`} type="button" className="inv-btn inv-btn-out" style={{ justifyContent: "flex-start", textAlign: "left" }}
                    onClick={() => { setFiche(r); setErreur(""); }}>
                    <b>{r.nom}</b>&nbsp;<span style={{ color: "#9CA3AF", fontSize: 11 }}>· {r.type === "client" ? "client" : "prospect"}{r.detail ? ` · ${r.detail}` : ""}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13 }}>
              Fiche : <b>{fiche.nom}</b> <span style={{ color: "#9CA3AF" }}>({fiche.type === "client" ? "client" : "prospect"})</span>
              <button type="button" className="inv-btn inv-btn-out inv-btn-sm" disabled={envoi} onClick={() => { setFiche(null); setErreur(""); }}>Changer</button>
            </div>
          )}
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#9CA3AF", marginBottom: 5 }}>Motif (obligatoire)</div>
            <input className="inv-inp" value={motif} maxLength={MOTIF_MAX} onChange={(e) => { setMotif(e.target.value); setErreur(""); }}
              placeholder="Ex. : client au téléphone, demande l'adresse du bien" style={{ height: 34, width: "100%" }} />
          </div>
          {erreur && <div style={{ color: DA, fontWeight: 800, fontSize: 12 }}>{erreur}</div>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button className="inv-btn inv-btn-out" type="button" disabled={envoi} onClick={onFermer}>Annuler</button>
            <button className="inv-btn inv-btn-gold" type="button" disabled={envoi || !fiche} onClick={ouvrir}>
              {envoi ? "Enregistrement…" : "Noter la consultation et ouvrir la fiche"}
            </button>
          </div>
        </div>
      )}
    </Fenetre>
  );
}
