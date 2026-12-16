// Écran « Découpe » — bloc « Réglages avancés » des paramètres de la recherche,
// replié par défaut (projet design, tâche 7) : typologies, surfaces minimales
// de confort, circulations, numéro de tirage. Mêmes champs et mêmes valeurs
// qu'avant : seule leur place change. Le générateur n'est pas touché.
import React from "react";
import { TYPOLOGIES } from "./decoupes.js";
import { Repli } from "./elements.jsx";

export function Champ({ T, libelle, aide, children }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12.5 }}>
      <span style={{ fontWeight: 700, color: T.textSub }}>{libelle}</span>
      {children}
      {aide && <span style={{ fontSize: 11, color: T.textMuted }}>{aide}</span>}
    </label>
  );
}

const Sous = ({ T, children }) => <div style={{ fontSize: 12, fontWeight: 800, color: T.text, marginTop: 4 }}>{children}</div>;

export default function ReglagesAvances({ T, s, saisie, maj }) {
  const court = { ...s.input, width: 64, padding: "6px 8px" };
  const typos = saisie.typologies;
  return (
    <div data-plan-v2-reglages-avances="">
      <Repli T={T} titre="Réglages avancés (typologies, surfaces de confort, circulations, numéro de tirage)">
        <Champ T={T} libelle="Typologies">
          <div style={{ display: "flex", gap: 12 }}>
            {TYPOLOGIES.map((t) => (
              <label key={t} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                <input type="checkbox" aria-label={`Typologie ${t}`} checked={typos.includes(t)}
                  onChange={(e) => maj("typologies", e.target.checked ? TYPOLOGIES.filter((x) => x === t || typos.includes(x)) : typos.filter((x) => x !== t))}/> {t}
              </label>
            ))}
          </div>
        </Champ>
        <Sous T={T}>Surfaces minimales de confort</Sous>
        <div style={{ fontSize: 11, color: T.textMuted }}>Préférences du projet, pas des minima légaux. Le minimum légal présumé (14 m², à valider) s’applique toujours.</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {["T1", "T2", "T3", "T4+", "principal_room_m2"].map((k) => (
            <Champ key={k} T={T} libelle={k === "principal_room_m2" ? "Pièce principale" : k}>
              <input style={court} aria-label={`Confort ${k}`} value={saisie.confort[k]}
                onChange={(e) => maj("confort", { ...saisie.confort, [k]: e.target.value })}/>
            </Champ>
          ))}
        </div>
        <Sous T={T}>Circulations</Sous>
        <label style={{ display: "flex", gap: 6, fontSize: 12.5 }}>
          <input type="checkbox" checked={saisie.circulationAuto} onChange={(e) => maj("circulationAuto", e.target.checked)}/>
          Autoriser la transformation d’une pièce desservie en circulation commune (avec réserve)
        </label>
        <Champ T={T} libelle="Numéro de tirage" aide="Mêmes données + mêmes paramètres + même numéro = mêmes résultats.">
          <input style={{ ...court, width: 80 }} aria-label="Graine" value={saisie.graine} onChange={(e) => maj("graine", e.target.value)}/>
        </Champ>
      </Repli>
    </div>
  );
}
