// src/Invest/crm/RelanceClient.jsx — « ＋ Relance » sur la fiche client, téléphone seulement (projet invest-mobile,
// tâche 4c). Une action + une date, rangées dans les actions datées existantes du CRM (invest_mission_actions, mêmes
// colonnes que « ＋ Action » de la mission : preparerRelanceClient, crmTelephone.mjs). La relance apparaît donc dans
// « Actions & planning » du CRM et dans l'accueil « ma journée », sans table ni colonne nouvelle.
// Sans mission en cours, rien n'est enregistré et la raison est affichée d'emblée (règle existante : une action
// appartient à une mission).
import React, { useState } from "react";
import { supabase } from "../../supabase";
import { preparerRelanceClient, ajouterJoursIso, RACCOURCIS_RELANCE, ACTION_RELANCE_PAR_DEFAUT, TEXTE_RELANCE_SANS_MISSION } from "./crmTelephone.mjs";
import { dateFr, ROUGE, VERT } from "./ui";

const CHAMP = { width: "100%", minWidth: 0, minHeight: 46, fontSize: 16, textAlign: "left", boxSizing: "border-box" };

export default function RelanceClient({ T, client, profil, dossier, etape, illisible, aujourdhui, onCree }) {
  const [ouvert, setOuvert] = useState(false);
  const [form, setForm] = useState({ action: ACTION_RELANCE_PAR_DEFAUT, date: ajouterJoursIso(aujourdhui, 2) });
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [fait, setFait] = useState("");
  const enregistrer = async () => {
    setErreur("");
    const r = preparerRelanceClient({ clientId: client.id, dossierId: dossier?.id, etape, action: form.action, date: form.date, jour: aujourdhui, profil });
    if (!r.ok) { setErreur(r.erreur); return; }
    setEnvoi(true);
    const { error } = await supabase.from("invest_mission_actions").insert(r.ligne);
    setEnvoi(false);
    if (error) { setErreur(`Relance non enregistrée : ${error.message}`); return; }
    setFait(`Relance enregistrée pour le ${dateFr(form.date)} : « ${r.ligne.action_title} ». Elle apparaît dans « Actions & planning » et dans ton accueil le jour venu.`);
    setOuvert(false); setForm({ action: ACTION_RELANCE_PAR_DEFAUT, date: ajouterJoursIso(aujourdhui, 2) });
    onCree?.();
  };
  return (
    <div data-relance-client="oui" style={{ margin: "0 0 12px" }}>
      {!ouvert && <button type="button" className="inv-btn inv-btn-out" style={{ minHeight: 44, width: "100%", justifyContent: "center" }} onClick={() => { setOuvert(true); setFait(""); }}>＋ Relance datée</button>}
      {fait && <div role="status" style={{ marginTop: 8, fontSize: 13.5, fontWeight: 700, color: VERT, overflowWrap: "anywhere" }}>{fait}</div>}
      {ouvert && (
        <div style={{ display: "grid", gap: 10, padding: 12, border: `1px solid ${T.border}`, borderRadius: 12, background: T.card || T.surface }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: T.text }}>Relance datée</div>
          {illisible ? <div role="alert" data-relance-message="illisible" style={{ fontSize: 13.5, fontWeight: 700, color: ROUGE }}>Les missions de ce client n'ont pas pu être lues : la relance ne peut pas être rangée pour le moment. Réessaie plus tard.</div>
            : !dossier ? <div role="alert" data-relance-message="sans-mission" style={{ fontSize: 13.5, fontWeight: 700, color: ROUGE }}>{TEXTE_RELANCE_SANS_MISSION}</div>
            : (
              <>
                <div style={{ fontSize: 12.5, color: T.textMuted }}>Rangée dans la mission {dossier.reference}, à ton nom.</div>
                <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 800, color: T.textMuted }}>Action
                  <input className="inv-inp" style={CHAMP} value={form.action} onChange={(e) => setForm((f) => ({ ...f, action: e.target.value }))} />
                </label>
                <div role="group" aria-label="Date de la relance" style={{ display: "flex", gap: 6 }}>
                  {RACCOURCIS_RELANCE.map((r) => {
                    const d = ajouterJoursIso(aujourdhui, r.jours);
                    return <button key={r.libelle} type="button" className={`inv-btn inv-btn-sm ${form.date === d ? "inv-btn-gold" : "inv-btn-out"}`} aria-pressed={form.date === d}
                      style={{ minHeight: 44, flex: "1 1 0", justifyContent: "center", padding: "0 4px" }} onClick={() => setForm((f) => ({ ...f, date: d }))}>{r.libelle}</button>;
                  })}
                </div>
                <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 800, color: T.textMuted }}>Le
                  <input className="inv-inp" type="date" style={CHAMP} min={aujourdhui} value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
                </label>
                <button type="button" className="inv-btn inv-btn-gold" style={{ minHeight: 46, justifyContent: "center" }} disabled={envoi} onClick={enregistrer}>{envoi ? "Enregistrement…" : "Enregistrer la relance"}</button>
              </>
            )}
          {erreur && <div role="alert" style={{ fontSize: 13.5, fontWeight: 800, color: ROUGE, overflowWrap: "anywhere" }}>{erreur}</div>}
          <button type="button" className="inv-btn inv-btn-sm" style={{ minHeight: 44, justifyContent: "center" }} onClick={() => { setOuvert(false); setErreur(""); }}>Annuler</button>
        </div>
      )}
    </div>
  );
}
