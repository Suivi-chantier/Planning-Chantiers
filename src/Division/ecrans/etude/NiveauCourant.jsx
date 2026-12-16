// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — en tête des onglets qui dépendent d'un niveau (tâche 3 du
// projet design-profero-plan) :
//   - SelecteurNiveau : niveau courant, mémorisé d'un onglet à l'autre ;
//   - AFaire : ce qu'il faut faire d'abord (aucun niveau, aucun plan), avec un
//     bouton qui mène à l'onglet où le faire — jamais un onglet vide muet.
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { ArrowRight, Info } from "lucide-react";
import { Icon } from "../../../ui";
import { libelleNiveau } from "./ongletsEtude.js";

export function SelecteurNiveau({ T, s, niveaux, batiments = [], plans, niveauId = null, onChoisir }) {
  const etatPlan = (id) => (!plans?.charge || plans.erreur ? "" : plans.parNiveau[id] ? ` — plan version ${plans.parNiveau[id].version}` : " — aucun plan");
  return (
    <div data-plan-etude-niveau="" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
      <label htmlFor="plan-etude-niveau" style={{ ...s.label, marginBottom: 0 }}>Niveau</label>
      <select id="plan-etude-niveau" value={niveauId ?? ""} onChange={(e) => onChoisir(niveaux.find((n) => String(n.id) === e.target.value) || null)}
        style={{ ...s.input, width: "auto", maxWidth: "100%", minWidth: 0, padding: "6px 10px", fontSize: 13.5 }}>
        {niveauId == null && <option value="">— Choisir un niveau —</option>}
        {niveaux.map((n) => <option key={n.id} value={n.id}>{libelleNiveau(n, batiments)}{etatPlan(n.id)}</option>)}
      </select>
      {plans?.charge && plans.erreur && <span style={{ ...s.inconnu, fontSize: 12 }}>état des plans inconnu</span>}
    </div>
  );
}

export function AFaire({ T, s, aide, onAller }) {
  return (
    <div data-plan-etude-a-faire={aide.cle} style={{ ...s.card, display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
      <Icon as={Info} size={16} style={{ marginTop: 2, flexShrink: 0, color: T.textSub }}/>
      <div style={{ flex: 1, minWidth: 200, fontSize: 13.5, color: T.text, fontWeight: 600 }}>{aide.texte}</div>
      {aide.vers && onAller && (
        <button type="button" onClick={() => onAller(aide.vers)} style={s.boutonPrincipal()} data-plan-etude-aller={aide.vers}>
          {aide.bouton} <Icon as={ArrowRight} size={14}/>
        </button>
      )}
    </div>
  );
}
