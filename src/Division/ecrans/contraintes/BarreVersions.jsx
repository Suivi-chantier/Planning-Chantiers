// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes : versions du plan (barre d'en-tête et
// HistoryPanel de Profero Plan). Annuler, rétablir, jalon nommé, historique
// (le plus récent d'abord), consultation d'une ancienne version en lecture
// seule et comparaison avec la version courante. Les actions passent par
// l'écran (onAction → executerActionPlan) ; ici : affichage seulement.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { Flag, History, Redo2, Undo2 } from "lucide-react";
import { Icon } from "../../../ui";
import { champStyle, lienStyle } from "./uiContraintes.jsx";
import { VAR } from "../couleursPlan.js";

const ORIGINE = { IMPORT: "import du relevé", USER_EDIT: "modification", UNDO: "annulation", REDO: "rétablissement", CHECKPOINT: "jalon" };

function Difference({ T, d }) {
  if (!d) return null;
  const n = (x) => (x ? Object.values(x).reduce((a, l) => a + (Array.isArray(l) ? l.length : 0), 0) : 0);
  const ligne = (lib, x) => (
    <li>{lib} : {x ? ["added", "removed", "changed"].map((k) => `${(x[k] || []).length} ${{ added: "ajouté(s)", removed: "supprimé(s)", changed: "modifié(s)" }[k]}`).join(", ") : "inconnu"}</li>
  );
  return (
    <div data-plan-v2-difference={`${d.from_version}-${d.to_version}`} style={{ fontSize: 12, color: T.textSub, marginTop: 4 }}>
      Différences version {d.from_version} → {d.to_version ? `version ${d.to_version}` : "courante"} ({n(d.objects) + n(d.constraints)}) :
      <ul style={{ margin: "2px 0 0", paddingLeft: 16 }}>{ligne("Objets", d.objects)}{ligne("Contraintes", d.constraints)}</ul>
    </div>
  );
}

export default function BarreVersions({ T, s, version, peutAnnuler, peutRetablir, enCours, lectureSeule, onAction,
  historique, consultee, onConsulter, difference, onComparer }) {
  const [jalon, setJalon] = useState("");
  const [ouvert, setOuvert] = useState(false);
  const bloque = lectureSeule || enCours || !!consultee;
  return (
    <div data-plan-v2-versions={version} style={{ marginBottom: 8 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ fontSize: 12.5, fontWeight: 800 }}>Version {version}{consultee ? ` · consultation de la v${consultee}` : ""}</span>
        <button type="button" title="Annuler (Ctrl+Z)" disabled={bloque || !peutAnnuler} onClick={() => onAction("annuler")} style={s.bouton(!bloque && peutAnnuler)}>
          <Icon as={Undo2} size={13}/> Annuler</button>
        <button type="button" title="Rétablir (Ctrl+Maj+Z)" disabled={bloque || !peutRetablir} onClick={() => onAction("retablir")} style={s.bouton(!bloque && peutRetablir)}>
          <Icon as={Redo2} size={13}/> Rétablir</button>
        <input aria-label="Nom du jalon" value={jalon} onChange={(e) => setJalon(e.target.value)} placeholder="Nom du jalon" disabled={bloque}
          style={{ ...champStyle(T), width: 150 }}/>
        <button type="button" disabled={bloque || !jalon.trim()} onClick={() => { onAction("jalon", jalon.trim()); setJalon(""); }} style={s.bouton(!bloque && !!jalon.trim())}>
          <Icon as={Flag} size={13}/> Jalon</button>
        <button type="button" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)} style={s.boutonDiscret}><Icon as={History} size={13}/> Historique</button>
      </div>
      {consultee && (
        <div style={{ fontSize: 12.5, marginTop: 4, padding: "4px 8px", borderRadius: 8, background: VAR.accent.fond10 }}>
          Consultation de la version {consultee} en lecture seule.{" "}
          <button type="button" style={lienStyle} onClick={() => onConsulter(null)}>Revenir à la version courante</button>
        </div>
      )}
      {ouvert && (
        <div data-plan-v2-historique={historique.length} style={{ marginTop: 6, maxHeight: 220, overflow: "auto", border: `1px solid ${T.border}`, borderRadius: 8, padding: 6 }}>
          {!historique.length && <div style={{ fontSize: 12, color: T.textMuted }}>Historique inconnu.</div>}
          {historique.map((h) => (
            <div key={h.version} style={{ display: "flex", gap: 8, alignItems: "baseline", fontSize: 12.5, padding: "2px 0", fontWeight: h.courante ? 800 : 400 }}>
              <span>Version {h.version}</span><span>{ORIGINE[h.origine] || h.origine}{h.libelle ? ` « ${h.libelle} »` : ""}{h.courante ? " (courante)" : ""}</span>
              {!h.courante && <span style={{ marginLeft: "auto", display: "inline-flex", gap: 8 }}>
                <button type="button" style={lienStyle} onClick={() => onConsulter(h.version)}>Consulter</button>
                <button type="button" style={lienStyle} onClick={() => onComparer(h.version)}>Comparer</button></span>}
            </div>
          ))}
          <Difference T={T} d={difference}/>
        </div>
      )}
    </div>
  );
}
