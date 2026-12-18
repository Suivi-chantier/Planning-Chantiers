// src/Invest/crm/DecalageDossier.jsx — « Décaler le dossier » / « Reprendre le dossier » (projet crm-frise-4-phases,
// tâche 3b). Affiché sur la fiche dossier (les deux fiches) et dans le panneau « Faire le point » d'une carte de la frise.
//
// - Dossier décalé : bandeau gris « Décalé · reprise le JJ/MM/AAAA » (ou « date de reprise non renseignée »), le
//   rappel rouge « Reprise prévue dépassée depuis X j » à partir de la date, le motif (interne), et les gestes
//   « Reprendre le dossier » et « Changer la date ».
// - Dossier en cours non décalé : bouton « Décaler le dossier ».
// Formulaire → récapitulatif → confirmation explicite. Une seule écriture (invest_dossiers), préparée par
// decalageDossier.mjs (pur), gardée par le statut lu : si le dossier a changé entre-temps, rien n'est écrit et le
// message le dit. Échec = message clair, rien d'autre n'est modifié. Aucun calcul ici : etatDecalage est la seule source.
import React, { useState } from "react";
import { supabase } from "../../supabase";
import {
  MOTIFS_DECALAGE, LIBELLE_GESTE_DECALER, LIBELLE_GESTE_REPRENDRE, STATUTS_DECALABLES,
  preparerDecalage, preparerReprise, etatDecalage, messageEchecDecalage, dateFr,
} from "./decalageDossier";

const ROUGE = "#be123c";
const REFUS = "modification refusée : droits insuffisants, ou le dossier a changé entre-temps (rechargez l'écran)";
const lendemain = (iso) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

export default function DecalageDossier({ T, dossier, monId = "", aujourdhui, onEnregistre, style = null, modeInitial = null, onFermer = null }) {
  // modeInitial : la fiche client ouvre directement le formulaire depuis son bouton « Décaler » (en-tête) ; onFermer la prévient.
  const [mode, setMode] = useState(modeInitial);   // null | "decaler" | "reprendre"
  const [saisie, setSaisie] = useState({ motif: "", precision: "", date: "" });
  const [prep, setPrep] = useState(null);           // { patch, recap } avant confirmation
  const [erreurs, setErreurs] = useState([]);
  const [envoi, setEnvoi] = useState(false);

  if (!dossier?.id || !STATUTS_DECALABLES.includes(dossier.statut)) return null;
  const e = etatDecalage(dossier, aujourdhui);
  const maj = (k, v) => { setSaisie((s) => ({ ...s, [k]: v })); setPrep(null); };
  const fermer = () => { setMode(null); setPrep(null); setErreurs([]); onFermer?.(); };
  const ouvrir = (m) => { setMode(m); setPrep(null); setErreurs([]); if (m === "decaler") setSaisie({ motif: "", precision: "", date: "" }); };

  const preparer = () => {
    const opts = { monId, maintenantIso: new Date().toISOString() };
    const r = mode === "reprendre"
      ? preparerReprise(dossier, aujourdhui, opts)
      : preparerDecalage(dossier, { cle: saisie.motif, precision: saisie.precision }, saisie.date, aujourdhui, opts);
    setErreurs(r.erreurs); setPrep(r.erreurs.length ? null : r);
  };

  const confirmer = async () => {
    if (!prep) return;
    setEnvoi(true); setErreurs([]);
    // Garde : le statut doit être celui lu à l'ouverture (sinon 0 ligne → refus dit, rien n'est écrit).
    const { data, error } = await supabase.from("invest_dossiers").update(prep.patch).eq("id", dossier.id).eq("statut", dossier.statut).select("id");
    setEnvoi(false);
    const geste = mode === "reprendre" ? "reprise" : "decalage";
    if (error || !data?.length) { setErreurs([messageEchecDecalage(geste, error ? error.message : REFUS)]); setPrep(null); return; }
    const phrase = `${prep.recap.phrase}.`;
    fermer();
    onEnregistre?.(phrase);
  };

  const etiquette = (txt) => <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 800 }}>{txt}</div>;
  const cadre = { border: `1px solid ${T.border}`, background: T.input || T.card, borderRadius: 12, padding: "10px 12px", minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 7, overflowWrap: "anywhere" };

  return (
    <div data-decalage-dossier={e.decale ? (e.rappel ? "rappel" : "decale") : "non"} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 8, minWidth: 0, ...style }}>
      {e.decale ? (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, borderRadius: 10, padding: "6px 10px",
          background: "#f1f5f9", border: `1px solid ${e.rappel ? "#fecdd3" : "#cbd5e1"}`, color: "#334155", minWidth: 0 }}>
          <b data-decalage-libelle={e.dateReprise || "non_renseignee"} style={{ color: e.ton === "orange" ? "#b45309" : "#334155" }}>{e.libelle}</b>
          {e.rappel && <b data-decalage-rappel={e.depasseDeJours} style={{ color: ROUGE }}>{e.rappelLibelle}</b>}
          <span style={{ color: T.textMuted }}>Motif : {e.motif || "non renseigné"}</span>
          <span style={{ display: "inline-flex", gap: 6, marginLeft: "auto", flexWrap: "wrap" }}>
            <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" data-geste-reprendre="oui" disabled={envoi} onClick={() => ouvrir("reprendre")}>{LIBELLE_GESTE_REPRENDRE}</button>
            <button type="button" className="inv-btn inv-btn-sm" data-geste-changer-date="oui" disabled={envoi} onClick={() => ouvrir("decaler")}>Changer la date</button>
          </span>
        </div>
      ) : (
        !mode && <div><button type="button" className="inv-btn inv-btn-sm" data-geste-decaler="oui" onClick={() => ouvrir("decaler")}
          title="Le client retravaille son dossier (financement…) : la carte reste dans sa phase, grisée, jusqu'à la date de reprise">{LIBELLE_GESTE_DECALER}</button></div>
      )}

      {mode === "decaler" && (
        <div data-decalage-formulaire="oui" style={cadre}>
          <div style={{ fontSize: 10, color: T.textMuted, fontWeight: 900, textTransform: "uppercase", letterSpacing: .8 }}>{e.decale ? "Changer la date de reprise" : LIBELLE_GESTE_DECALER}</div>
          {etiquette("Motif *")}
          <div role="radiogroup" aria-label="Motif du décalage" style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12.5 }}>
            {MOTIFS_DECALAGE.map((m) => (
              <label key={m.cle} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                <input type="radio" name={`decalage-motif-${dossier.id}`} checked={saisie.motif === m.cle} onChange={() => maj("motif", m.cle)} disabled={envoi} />{m.libelle}
              </label>
            ))}
          </div>
          {etiquette(saisie.motif === "autre" ? "Précision *" : "Précision (facultative)")}
          <textarea className="inv-textarea" rows={2} maxLength={400} value={saisie.precision} onChange={(ev) => maj("precision", ev.target.value)} disabled={envoi}
            aria-label="Précision du motif" style={{ width: "100%", boxSizing: "border-box", minWidth: 0 }} />
          {etiquette("Reprise prévue le *")}
          <input className="inv-inp" type="date" min={aujourdhui ? lendemain(aujourdhui) : undefined} value={saisie.date} onChange={(ev) => maj("date", ev.target.value)} disabled={envoi} aria-label="Date de reprise prévue" />
        </div>
      )}

      {mode && erreurs.length > 0 && <div role="alert" style={{ fontSize: 12, color: ROUGE }}>{erreurs.join(" ")}</div>}

      {mode && (prep ? (
        <div data-decalage-recap="oui" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 4, fontSize: 12.5, border: "1px solid #cbd5e1", background: "#f8fafc", borderRadius: 8, padding: 8, color: "#1e293b" }}>
          <div style={{ fontWeight: 900 }}>À confirmer : {prep.recap.phrase}.</div>
          {mode === "decaler" ? (
            <>
              <div>Statut du dossier : {dossier.statut === "suspendu" ? "reste « Suspendu »" : "→ « Suspendu »"}. Les étapes, tâches et jalons ne changent pas.</div>
              <div>Frise : la carte reste dans sa phase, grisée, en fin de colonne, hors « à traiter » jusqu'au {dateFr(prep.recap.dateReprise)}. À cette date, un rappel rouge s'affiche ; le dossier reste décalé jusqu'au clic « {LIBELLE_GESTE_REPRENDRE} ».</div>
              <div>Portail client (si le dossier y est montré) : « accompagnement en pause », jamais le motif.</div>
            </>
          ) : (
            <div>Statut du dossier : Suspendu → « {prep.recap.statut === "ouvert" ? "Ouvert" : "Actif"} ». La date et le motif du décalage restent notés sur le dossier.</div>
          )}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
            <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" data-decalage-confirmer="oui" onClick={confirmer} disabled={envoi}>{envoi ? "Enregistrement…" : "Confirmer"}</button>
            <button type="button" className="inv-btn inv-btn-sm" onClick={() => setPrep(null)} disabled={envoi}>Modifier</button>
            <button type="button" className="inv-btn inv-btn-sm" onClick={fermer} disabled={envoi}>Annuler</button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" onClick={preparer} disabled={envoi}>Voir le récapitulatif</button>
          <button type="button" className="inv-btn inv-btn-sm" onClick={fermer} disabled={envoi}>Annuler</button>
        </div>
      ))}
      {!mode && erreurs.length > 0 && <div role="alert" style={{ fontSize: 12, color: ROUGE }}>{erreurs.join(" ")}</div>}
    </div>
  );
}
