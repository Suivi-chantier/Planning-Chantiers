// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — rattachement spatial d'un niveau à un niveau de référence
// (AlignmentEditor de Profero Plan) : décalage x / y et rotation. Aucun
// alignement n'est supposé : sans confirmation explicite, il reste « non
// confirmé », et toute modification annule la confirmation (calcul :
// src/Division/releve/rattachement.mjs, à l'enregistrement).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { lireNombre } from "./ecranReleve.js";
import { Pastille } from "./BilanReleve.jsx";

const CHAMPS = [["dx_m", "Décalage x (m)"], ["dy_m", "Décalage y (m)"], ["rotation_deg", "Rotation (°)"]];

export default function RattachementNiveau({ T, s, fiche, niveau, niveaux, onEnregistrer, desactive }) {
  const [d, setD] = useState({});
  const [texte, setTexte] = useState({});
  const al = fiche?.alignment;
  if (!al) return null;
  const autres = (niveaux || []).filter((n) => n.id !== niveau.id);
  if (!autres.length) return <div style={{ fontSize: 12, color: T.textMuted }}>Un seul niveau : aucun rattachement nécessaire.</div>;
  const v = { ...al, ...d };
  const modifie = Object.keys(d).length > 0;
  const envoyer = async (demande) => { if (await onEnregistrer(demande)) { setD({}); setTexte({}); } };
  return (
    <div data-releve-rattachement="" style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 12.5 }}>
      <label>Niveau de référence
        <select aria-label="Niveau de référence" value={v.reference_level_id ?? ""} disabled={desactive} style={{ ...s.input, padding: "6px 8px", fontSize: 13 }}
          onChange={(e) => setD({ ...d, reference_level_id: e.target.value || null })}>
          <option value="">ce niveau est la référence</option>{autres.map((n) => <option key={n.id} value={n.id}>{n.libelle}</option>)}
        </select>
      </label>
      {v.reference_level_id && (<>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{CHAMPS.map(([k, libelle]) => (
          <label key={k} style={{ width: 120 }}>{libelle}
            <input aria-label={k} disabled={desactive} inputMode="decimal" style={{ ...s.input, padding: "6px 8px", fontSize: 13 }}
              value={texte[k] ?? String(v[k]).replace(".", ",")}
              onChange={(e) => { const n = lireNombre(e.target.value); setTexte({ ...texte, [k]: e.target.value }); setD({ ...d, [k]: Number.isFinite(n) ? n : 0 }); }}/>
          </label>))}
        </div>
        <div><Pastille ton={al.confirmed ? "succes" : "inconnu"}>{al.confirmed ? "Alignement confirmé" : "Alignement non confirmé"}</Pastille></div>
        <div style={{ fontSize: 11.5, color: T.textMuted }}>Aucun alignement n'est supposé : sans confirmation explicite, la règle « Mutualisation verticale » (pièces humides superposées d’un niveau à l’autre) reste non évaluable.
          Toute modification du rattachement annule la confirmation.</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" disabled={!modifie || desactive} onClick={() => envoyer(d)} style={s.boutonPrincipal(modifie && !desactive)}>Enregistrer le rattachement</button>
          <button type="button" disabled={(al.confirmed && !modifie) || desactive} style={s.bouton(!(al.confirmed && !modifie) && !desactive)}
            onClick={() => { if (window.confirm("Confirmer que ce niveau est aligné sur le niveau de référence avec ces valeurs ?")) envoyer({ ...d, confirmed: true }); }}>
            Confirmer l'alignement</button>
        </div>
      </>)}
      {!v.reference_level_id && modifie && (
        <div><button type="button" disabled={desactive} onClick={() => envoyer(d)} style={s.boutonPrincipal(!desactive)}>Enregistrer le rattachement</button></div>)}
    </div>
  );
}
