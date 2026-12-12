// ─────────────────────────────────────────────────────────────────────────────
// Création depuis la page Opérations :
//   - « Nouvelle opération » (liste des opérations) : nom + adresse ;
//   - « Ajouter un chantier » (fiche d'une opération) : nom + statut de départ.
// Mêmes écritures que Réglages → Opérations / Chantiers : chantiersDonnees.js
// (seul endroit du front qui écrit public.operations / public.chantiers), et
// phasage vide créé avec le chantier, comme dans Réglages → Chantiers.
// Client et chargé d'affaires : onglet « Client et chargé d'affaires » de
// l'opération (inchangé).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { X, Plus } from "lucide-react";
import { supabase } from "../supabase";
import { FONT, RADIUS, COULEURS_PALETTE } from "../constants";
import { Icon } from "../ui";
import { creerOperation, sauverChantiers, chargerChantiers } from "./chantiersDonnees.js";
import { STATUTS_AFFICHAGE, STATUTS_CHOIX_MANUEL, STATUT_A_L_ETUDE } from "./statutsChantier.js";

const slug = (s) => String(s || "chantier").trim().toLowerCase().replace(/\s+/g, "-").slice(0, 40);

function Modale({ T, titre, sousTitre, onClose, children }) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 1900, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div role="dialog" aria-label={titre} onClick={(e) => e.stopPropagation()}
        style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.xl, width: "100%", maxWidth: 480, maxHeight: "92vh", overflowY: "auto", padding: 20, boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
          <div style={{ flex: 1, fontSize: FONT.lg.size, fontWeight: 800, color: T.text }}>{titre}</div>
          <button type="button" onClick={onClose} title="Fermer" style={{ background: "transparent", border: `1px solid ${T.border}`, borderRadius: 7, padding: 6, display: "inline-flex", cursor: "pointer", color: T.textSub }}>
            <Icon as={X} size={14}/>
          </button>
        </div>
        {sousTitre && <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, marginBottom: 14 }}>{sousTitre}</div>}
        {children}
      </div>
    </div>
  );
}

function styles(T) {
  return {
    lbl: { display: "block", fontSize: 11, fontWeight: 700, color: T.textSub, marginBottom: 5, textTransform: "uppercase", letterSpacing: .5 },
    inp: { width: "100%", padding: "9px 12px", background: T.card || "rgba(255,255,255,0.04)", border: `1px solid ${T.border}`, borderRadius: 7, color: T.text, fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" },
    btn: { background: "#FFC300", color: "#000", border: "none", borderRadius: 7, padding: "9px 18px", fontFamily: "inherit", fontSize: 12.5, fontWeight: 800, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 },
    btnSec: { background: "transparent", color: T.textSub, border: `1px solid ${T.border}`, borderRadius: 7, padding: "8px 14px", fontFamily: "inherit", fontSize: 12, cursor: "pointer" },
    erreur: { marginTop: 12, padding: "8px 12px", borderRadius: 7, background: "rgba(239,68,68,0.12)", color: "#ef4444", fontSize: 12.5, fontWeight: 600 },
  };
}

/** Fenêtre « Nouvelle opération ». onCree(operation) une fois enregistrée. */
export function ModaleNouvelleOperation({ T, nbOperations = 0, onClose, onCree }) {
  const s = styles(T);
  const [nom, setNom] = useState("");
  const [adresse, setAdresse] = useState("");
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState("");

  const valider = async () => {
    if (busy) return;
    if (!nom.trim()) { setErreur("Le nom de l'opération est obligatoire."); return; }
    setBusy(true); setErreur("");
    try {
      const r = await creerOperation({
        id: `op_${Date.now()}`, nom: nom.trim(), adresse: adresse.trim(),
        couleur: COULEURS_PALETTE[nbOperations % COULEURS_PALETTE.length],
      });
      if (!r.ok) throw new Error(`Création de l'opération impossible : ${r.erreur}`);
      onCree?.(r.operation);
    } catch (e) {
      setErreur(e?.message || String(e));
    }
    setBusy(false);
  };

  return (
    <Modale T={T} titre="Nouvelle opération" onClose={onClose}
      sousTitre="L'opération est créée vide : ajoutez-y ensuite ses chantiers. Le client et le chargé d'affaires se renseignent dans l'onglet « Client et chargé d'affaires » de l'opération.">
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <label style={s.lbl}>Nom de l'opération *</label>
          <input autoFocus style={s.inp} value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Ex : Immeuble rue Pasteur"
            onKeyDown={(e) => e.key === "Enter" && valider()}/>
        </div>
        <div>
          <label style={s.lbl}>Adresse</label>
          <input style={s.inp} value={adresse} onChange={(e) => setAdresse(e.target.value)} placeholder="36 rue Pasteur 49500 Segré"
            onKeyDown={(e) => e.key === "Enter" && valider()}/>
        </div>
      </div>
      {erreur && <div style={s.erreur}>{erreur}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
        <button type="button" style={s.btnSec} onClick={onClose}>Annuler</button>
        <button type="button" style={{ ...s.btn, opacity: busy ? 0.6 : 1 }} disabled={busy} onClick={valider}>
          <Icon as={Plus} size={14}/> {busy ? "Création…" : "Créer l'opération"}
        </button>
      </div>
    </Modale>
  );
}

/** Fenêtre « Ajouter un chantier » à une opération. onCree(chantierId) une fois enregistré. */
export function ModaleNouveauChantier({ T, operation, setChantiers, onClose, onCree }) {
  const s = styles(T);
  const [nom, setNom] = useState("");
  const [statut, setStatut] = useState(STATUT_A_L_ETUDE);
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState("");

  const valider = async () => {
    if (busy) return;
    const nomPropre = nom.trim().toUpperCase();
    if (!nomPropre) { setErreur("Le nom du chantier est obligatoire."); return; }
    setBusy(true); setErreur("");
    try {
      const id = `${slug(nomPropre)}-${Date.now()}`;
      const r = await sauverChantiers([{ id, nom: nomPropre, couleur: operation.couleur || "#888888", statut, operation_id: operation.id }]);
      if (r?.erreurs?.length) throw new Error(`Création du chantier impossible : ${r.erreurs.join(" ; ")}`);
      // Phasage vide lié, comme dans Réglages → Chantiers.
      try {
        const { error } = await supabase.from("phasages").insert({ chantier_id: id, chantier_nom: nomPropre, ouvrages: [] });
        if (error) console.warn("Création phasage auto échouée :", error.message);
      } catch (e) {
        console.warn("Création phasage auto échouée :", e?.message || e);
      }
      if (setChantiers) setChantiers(await chargerChantiers());
      onCree?.(id);
    } catch (e) {
      setErreur(e?.message || String(e));
    }
    setBusy(false);
  };

  return (
    <Modale T={T} titre="Ajouter un chantier" onClose={onClose}
      sousTitre={`Le chantier est rattaché à l'opération « ${operation.nom} ». Il hérite de son client et de son chargé d'affaires.`}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <label style={s.lbl}>Nom du chantier *</label>
          <input autoFocus style={s.inp} value={nom} onChange={(e) => setNom(e.target.value)} placeholder={`Ex : ${String(operation.nom || "").toUpperCase()} 103`}
            onKeyDown={(e) => e.key === "Enter" && valider()}/>
        </div>
        <div>
          <label style={s.lbl}>Statut de départ</label>
          <select style={{ ...s.inp, cursor: "pointer" }} value={statut} onChange={(e) => setStatut(e.target.value)}>
            {STATUTS_CHOIX_MANUEL.map((st) => <option key={st} value={st}>{STATUTS_AFFICHAGE[st]?.label || st}</option>)}
          </select>
        </div>
      </div>
      {erreur && <div style={s.erreur}>{erreur}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
        <button type="button" style={s.btnSec} onClick={onClose}>Annuler</button>
        <button type="button" style={{ ...s.btn, opacity: busy ? 0.6 : 1 }} disabled={busy} onClick={valider}>
          <Icon as={Plus} size={14}/> {busy ? "Création…" : "Créer le chantier"}
        </button>
      </div>
    </Modale>
  );
}
