// Écran « Découpes » (mode A) — carte d'un scénario (ScenarioCard) :
// statut, miniature issue des géométries réelles, surfaces, score et
// critères, réserves et points bloquants, affichage sur le plan, case
// « Comparer », « Retenir pour édition » (sélection enregistrée) et
// « Modifier la distribution » (copie de travail en mode B).
import React, { useMemo } from "react";
import { carteScenario, miniature, superpositionScenario } from "./decoupes.js";
import { Alerte, Pastille, Repli } from "./elements.jsx";
import { DESSIN } from "../couleursPlan.js";
import { traduireTexte } from "../vocabulaire.js";

/** Miniature (Thumb) : dessin SVG des lots, circulations et pièces non affectées du scénario. */
export function Miniature({ sc, objets, hauteur = 120 }) {
  const m = useMemo(() => miniature(superpositionScenario(sc, objets)), [sc, objets]);
  if (!m) return null;
  return (
    <svg viewBox={m.viewBox} preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: hauteur, background: DESSIN.fondApercu, borderRadius: 8 }}
      role="img" aria-label={`Miniature : ${sc.units.map((u) => u.label).join(", ")}`} data-plan-v2-miniature="">
      {m.formes.map((f) => <path key={f.cle} d={f.d} fill={f.remplissage} fillOpacity={f.opacite} stroke={f.trait} strokeWidth={m.epaisseur} strokeDasharray={f.tirets}/>)}
    </svg>
  );
}

function Constats({ T, titre, liste, genre }) {
  if (!liste.length) return null;
  return (
    <Repli T={T} titre={`${titre} (${liste.length})`} ouvert={genre === "bloquant"}>
      {liste.map((r, i) => (
        <Alerte key={`${r.code}-${i}`} genre={r.severity === "BLOCKING" ? "bloquant" : r.severity === "CONDITIONAL" ? "conditionnel" : "inconnu"}>
          {traduireTexte(r.message)}{r.required_validation ? <div style={{ fontSize: 11, marginTop: 2 }}>À valider : {r.required_validation}</div> : null}
        </Alerte>
      ))}
    </Repli>
  );
}

export default function CarteScenario({ T, s, sc, objets, affiche, onAfficher, compare, compareDesactive, onComparer, retenu, onRetenir, onModifier, modifierOccupe = false, lectureSeule }) {
  const c = carteScenario(sc);
  return (
    <article data-plan-v2-scenario={sc.rank} aria-label={sc.label}
      style={{ border: `1px solid ${affiche ? s.accent.texte : T.border}`, boxShadow: affiche ? `0 0 0 2px ${s.accent.fond20}` : "none", borderRadius: 12, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <b style={{ fontSize: 13.5 }}>{c.titre}</b>
        <span style={{ display: "flex", gap: 4 }}>
          <Pastille genre={c.statut.genre}>{c.statut.texte}</Pastille>{c.provisoire && <Pastille genre="inconnu">provisoire</Pastille>}
        </span>
      </div>
      <Miniature sc={sc} objets={objets}/>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
        {c.mesures.map(([k, v]) => (
          <div key={k} style={{ fontSize: 11, color: T.textMuted }}>{k}<div style={{ fontSize: 13, fontWeight: 800, color: T.text }} data-plan-v2-mesure={k}>{v}</div></div>
        ))}
      </div>
      <div style={{ fontSize: 11.5, color: T.textSub }} data-plan-v2-lots="">{c.lots}</div>
      <Repli T={T} titre="Critères du score">
        {c.criteres.map(([k, v]) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}><span>{k}</span><span style={v.startsWith("inconnu") ? s.inconnu : null}>{v}</span></div>
        ))}
        <div style={{ fontSize: 11, color: T.textMuted }}>Le score classe des propositions : il ne certifie ni la faisabilité ni la conformité.</div>
      </Repli>
      <Constats T={T} titre="Points bloquants" liste={sc.blocking} genre="bloquant"/>
      <Constats T={T} titre="Réserves" liste={sc.reserves} genre="reserve"/>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" onClick={onAfficher} style={s.choix(affiche)} aria-pressed={affiche} data-plan-v2-afficher={sc.rank}>{affiche ? "Masquer" : "Afficher sur le plan"}</button>
        <label style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 12 }}>
          <input type="checkbox" checked={compare} disabled={!compare && compareDesactive} onChange={(e) => onComparer(e.target.checked)} data-plan-v2-comparer={sc.rank}/> Comparer
        </label>
        {!lectureSeule && sc.id && (
          <button type="button" onClick={onRetenir} disabled={retenu} style={retenu ? { ...s.choix(true), cursor: "default" } : s.boutonPrincipal()} data-plan-v2-retenir={sc.rank}>
            {retenu ? "✓ Retenu pour édition" : "Retenir pour édition"}
          </button>
        )}
        {!lectureSeule && onModifier && (
          <button type="button" onClick={onModifier} disabled={!sc.id || modifierOccupe} style={s.bouton(!!sc.id && !modifierOccupe)} data-plan-v2-modifier-distribution={sc.rank}
            title={sc.id ? "Copie de travail modifiable (redécoupage) ; le scénario reste inchangé" : "Scénario non enregistré : copie de travail impossible"}>
            Modifier la distribution
          </button>
        )}
        {lectureSeule && retenu && <span style={{ fontSize: 12, fontWeight: 700 }}>✓ Retenu pour édition</span>}
      </div>
    </article>
  );
}
