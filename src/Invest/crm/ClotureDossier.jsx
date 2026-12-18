// src/Invest/crm/ClotureDossier.jsx — « Clôturer le dossier » / « Rouvrir le dossier » (projet crm-frise-4-phases,
// tâche 4). Affiché sur la fiche dossier (les deux fiches), dans le panneau « Faire le point » d'une carte de la frise et
// dans la vue « Archives » du CRM (réouverture).
//
// - Dossier en cours (décalé compris) : bouton « Clôturer le dossier » → motif obligatoire → récapitulatif → confirmation.
//   Une seule écriture (invest_dossiers : statut, motif_cloture, date_cloture), préparée par clotureDossier.mjs (pur),
//   gardée par le statut lu (si le dossier a changé entre-temps : rien n'est écrit, le message le dit). Même chemin
//   d'écriture que « Terminer la mission » (MissionTransmission.jsx) : update de invest_dossiers, puis select("id").
// - Dossier clos / abandonné : bandeau « Dossier clos · motif · date » et « Rouvrir le dossier » (motif obligatoire) :
//   statut d'avant la clôture lu dans le journal du dossier (sinon « Actif »), puis motif noté dans le fil d'activité.
// Rien n'est supprimé. Échec = message clair.
import React, { useState } from "react";
import { supabase } from "../../supabase";
import {
  MOTIFS_CLOTURE, LIBELLE_GESTE_CLOTURER, LIBELLE_GESTE_ROUVRIR, STATUTS_CLOTURABLES, estArchive,
  preparerCloture, preparerReouverture, statutAvantCloture, messageEchecCloture, dateFr,
} from "./clotureDossier";

const ROUGE = "#be123c";
const REFUS = "modification refusée : droits insuffisants, ou le dossier a changé entre-temps (rechargez l'écran)";

export default function ClotureDossier({ T, dossier, profil = null, aujourdhui, onEnregistre, style = null, bandeau = true, modeInitial = null, onFermer = null }) {
  // modeInitial : la fiche client ouvre directement le formulaire depuis le menu « ••• » de l'en-tête ; onFermer la prévient.
  const [mode, setMode] = useState(modeInitial);    // null | "cloturer" | "rouvrir"
  const [saisie, setSaisie] = useState({ motif: "", precision: "" });
  const [prep, setPrep] = useState(null);
  const [erreurs, setErreurs] = useState([]);
  const [envoi, setEnvoi] = useState(false);

  if (!dossier?.id) return null;
  const archive = estArchive(dossier);
  if (!archive && !STATUTS_CLOTURABLES.includes(dossier.statut)) return null;
  const maj = (k, v) => { setSaisie((s) => ({ ...s, [k]: v })); setPrep(null); };
  const fermer = () => { setMode(null); setPrep(null); setErreurs([]); onFermer?.(); };
  const ouvrir = (m) => { setMode(m); setPrep(null); setErreurs([]); setSaisie({ motif: "", precision: "" }); };

  const preparer = async () => {
    if (mode === "cloturer") {
      const r = preparerCloture(dossier, { cle: saisie.motif, precision: saisie.precision }, aujourdhui);
      setErreurs(r.erreurs); setPrep(r.erreurs.length ? null : r);
      return;
    }
    // Réouverture : statut d'avant la clôture, lu dans le journal du dossier (écrit par la base).
    setEnvoi(true);
    const { data, error } = await supabase.from("invest_dossier_evenements").select("dossier_id,type,avant,apres,survenu_le,ordre")
      .eq("dossier_id", dossier.id).eq("type", "dossier_statut_change");
    setEnvoi(false);
    const r = preparerReouverture(dossier, saisie.precision, error ? null : statutAvantCloture(data || [], dossier.id));
    setErreurs(r.erreurs); setPrep(r.erreurs.length ? null : r);
  };

  const confirmer = async () => {
    if (!prep) return;
    setEnvoi(true); setErreurs([]);
    const geste = mode === "rouvrir" ? "reouverture" : "cloture";
    // Garde : le statut doit être celui lu à l'ouverture (sinon 0 ligne → refus dit, rien n'est écrit).
    const { data, error } = await supabase.from("invest_dossiers").update(prep.patch).eq("id", dossier.id).eq("statut", dossier.statut).select("id");
    if (error || !data?.length) { setEnvoi(false); setErreurs([messageEchecCloture(geste, error ? error.message : REFUS)]); setPrep(null); return; }
    let phrase = `${prep.recap.phrase}.`;
    if (geste === "reouverture") {
      const n = await supabase.from("invest_notes").insert({ client_id: dossier.client_id, auteur: profil?.nom || "", type: prep.note.type, contenu: prep.note.contenu });
      if (n.error) phrase += ` Attention : le motif de réouverture n'a pas pu être noté dans l'activité du client (${n.error.message}) ; le dossier est bien rouvert.`;
    }
    setEnvoi(false);
    fermer();
    onEnregistre?.(phrase);
  };

  const etiquette = (txt) => <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 800 }}>{txt}</div>;
  const cadre = { border: `1px solid ${T.border}`, background: T.input || T.card, borderRadius: 12, padding: "10px 12px", minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 7, overflowWrap: "anywhere" };
  const choix = MOTIFS_CLOTURE.find((m) => m.cle === saisie.motif);

  return (
    <div data-cloture-dossier={archive ? "archive" : "en_cours"} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 8, minWidth: 0, ...style }}>
      {archive ? (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, borderRadius: 10, padding: "6px 10px",
          background: "#f1f5f9", border: "1px solid #cbd5e1", color: "#334155", minWidth: 0 }}>
          {bandeau && <b data-cloture-libelle={dossier.statut}>Dossier {dossier.statut === "clos" ? "clos" : "abandonné"} · {dossier.date_cloture ? `le ${dateFr(dossier.date_cloture)}` : "date de clôture non renseignée"}</b>}
          {bandeau && <span style={{ color: T.textMuted }}>Motif : {dossier.motif_cloture || "non renseigné"}</span>}
          {!mode && <button type="button" className="inv-btn inv-btn-sm" data-geste-rouvrir="oui" style={{ marginLeft: "auto" }} onClick={() => ouvrir("rouvrir")}
            title="Le dossier revient dans la frise, au statut qu'il avait avant la clôture">{LIBELLE_GESTE_ROUVRIR}</button>}
        </div>
      ) : (
        !mode && <div><button type="button" className="inv-btn inv-btn-sm" data-geste-cloturer="oui" onClick={() => ouvrir("cloturer")}
          title="Fin du suivi, client qui renonce, projet abandonné : le dossier quitte la frise et part dans l'archive (rien n'est supprimé)">{LIBELLE_GESTE_CLOTURER}</button></div>
      )}

      {mode === "cloturer" && (
        <div data-cloture-formulaire="oui" style={cadre}>
          <div style={{ fontSize: 10, color: T.textMuted, fontWeight: 900, textTransform: "uppercase", letterSpacing: .8 }}>{LIBELLE_GESTE_CLOTURER}</div>
          {etiquette("Motif *")}
          <div role="radiogroup" aria-label="Motif de la clôture" style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12.5 }}>
            {MOTIFS_CLOTURE.map((m) => (
              <label key={m.cle} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                <input type="radio" name={`cloture-motif-${dossier.id}`} checked={saisie.motif === m.cle} onChange={() => maj("motif", m.cle)} disabled={envoi} />{m.libelle}
              </label>
            ))}
          </div>
          {etiquette(saisie.motif === "autre" ? "Précision *" : "Précision (facultative)")}
          <textarea className="inv-textarea" rows={2} maxLength={400} value={saisie.precision} onChange={(ev) => maj("precision", ev.target.value)} disabled={envoi}
            aria-label="Précision du motif" style={{ width: "100%", boxSizing: "border-box", minWidth: 0 }} />
          {choix && <div style={{ fontSize: 12, color: T.textMuted }}>Le dossier passera « {choix.statut === "clos" ? "Clos" : "Abandonné"} ».</div>}
        </div>
      )}
      {mode === "rouvrir" && (
        <div data-reouverture-formulaire="oui" style={cadre}>
          <div style={{ fontSize: 10, color: T.textMuted, fontWeight: 900, textTransform: "uppercase", letterSpacing: .8 }}>{LIBELLE_GESTE_ROUVRIR}</div>
          {etiquette("Motif de la réouverture *")}
          <textarea className="inv-textarea" rows={2} maxLength={400} value={saisie.precision} onChange={(ev) => maj("precision", ev.target.value)} disabled={envoi}
            aria-label="Motif de la réouverture" style={{ width: "100%", boxSizing: "border-box", minWidth: 0 }} />
        </div>
      )}

      {mode && erreurs.length > 0 && <div role="alert" style={{ fontSize: 12, color: ROUGE }}>{erreurs.join(" ")}</div>}

      {mode && (prep ? (
        <div data-cloture-recap="oui" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 4, fontSize: 12.5, border: "1px solid #cbd5e1", background: "#f8fafc", borderRadius: 8, padding: 8, color: "#1e293b" }}>
          <div style={{ fontWeight: 900 }}>À confirmer : {prep.recap.phrase}.</div>
          {mode === "cloturer" ? (
            <>
              <div>Statut du dossier : → « {prep.recap.statutLibelle} » · motif : {prep.recap.motif} · date de clôture : {dateFr(prep.recap.dateCloture)}.</div>
              <div>Le dossier quitte la frise et part dans la vue « Archives » du CRM. Rien n'est supprimé : étapes, tâches, documents (dont l'acte) et jalons restent consultables. Il peut être rouvert.</div>
            </>
          ) : (
            <>
              <div>Statut du dossier : « {dossier.statut === "clos" ? "Clos" : "Abandonné"} » → « {prep.recap.statutLibelle} »{prep.recap.deduit ? " (statut d'avant la clôture, lu dans le journal du dossier)" : " (statut d'avant la clôture introuvable dans le journal : « Actif » par défaut)"}. La date de clôture est retirée ; le dernier motif de clôture reste noté.</div>
              <div>Le motif de la réouverture est noté dans l'activité du client.</div>
            </>
          )}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
            <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" data-cloture-confirmer="oui" onClick={confirmer} disabled={envoi}>{envoi ? "Enregistrement…" : "Confirmer"}</button>
            <button type="button" className="inv-btn inv-btn-sm" onClick={() => setPrep(null)} disabled={envoi}>Modifier</button>
            <button type="button" className="inv-btn inv-btn-sm" onClick={fermer} disabled={envoi}>Annuler</button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" onClick={preparer} disabled={envoi}>{envoi ? "Lecture…" : "Voir le récapitulatif"}</button>
          <button type="button" className="inv-btn inv-btn-sm" onClick={fermer} disabled={envoi}>Annuler</button>
        </div>
      ))}
      {!mode && erreurs.length > 0 && <div role="alert" style={{ fontSize: 12, color: ROUGE }}>{erreurs.join(" ")}</div>}
    </div>
  );
}
