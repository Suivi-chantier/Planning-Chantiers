// Écran « Découpes » (mode A) — paramètres de la recherche (onglet
// « Paramètres » de CutsInspector) : nombre exact de logements ou
// exploration, typologies, gamme de travaux, seuils de confort, circulation
// automatique, graine. Le lancement est refusé tant que la préparation est
// bloquée (comme l'original). Mode B (redécoupage) : mêmes paramètres, plus
// l'explication et les réglages des gabarits fournis par l'écran mode B.
import React from "react";
import { GAMMES, TYPOLOGIES } from "./decoupes.js";
import { Alerte, Repli } from "./elements.jsx";
import { MODES_DECOUPE } from "../vocabulaire.js";

function Champ({ T, libelle, aide, children }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12.5 }}>
      <span style={{ fontWeight: 700, color: T.textSub }}>{libelle}</span>
      {children}
      {aide && <span style={{ fontSize: 11, color: T.textMuted }}>{aide}</span>}
    </label>
  );
}

function Segments({ T, valeur, options, onChange, libelle }) {
  return (
    <div role="radiogroup" aria-label={libelle} style={{ display: "inline-flex", border: `1px solid ${T.border}`, borderRadius: 8, overflow: "hidden" }}>
      {options.map((o) => (
        <button key={o.valeur} type="button" role="radio" aria-checked={valeur === o.valeur} disabled={o.inactif} title={o.titre}
          onClick={() => onChange(o.valeur)}
          style={{ padding: "5px 10px", fontSize: 12, fontFamily: "inherit", border: "none", cursor: o.inactif ? "default" : "pointer",
            background: valeur === o.valeur ? T.text : "transparent", color: valeur === o.valeur ? T.surface : o.inactif ? T.textMuted : T.text, fontWeight: 700 }}>
          {o.libelle}
        </button>
      ))}
    </div>
  );
}

export default function ParametresGeneration({ T, s, saisie, onSaisie, peutLancer, enCours, lectureSeule, onLancer, genMode = "A", onGenMode, modeB = null }) {
  const maj = (k, v) => onSaisie({ ...saisie, [k]: v });
  const court = { ...s.input, width: 80, padding: "6px 8px" };
  const typos = saisie.typologies;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }} data-plan-v2-parametres="">
      <Champ T={T} libelle="Type de découpe">
        <Segments T={T} libelle="Type de découpe" valeur={genMode} onChange={(v) => onGenMode?.(v)} options={[
          { valeur: "A", libelle: MODES_DECOUPE.A.libelle, titre: MODES_DECOUPE.A.aide },
          { valeur: "B", libelle: MODES_DECOUPE.B.libelle, titre: MODES_DECOUPE.B.aide, inactif: !modeB }]}/>
      </Champ>
      {genMode === "B" && modeB?.info}
      <Champ T={T} libelle="Nombre de logements : mode">
        <Segments T={T} libelle="Mode du nombre de logements" valeur={saisie.mode} onChange={(v) => maj("mode", v)}
          options={[{ valeur: "exact", libelle: "Nombre exact" }, { valeur: "auto", libelle: "Exploration" }]}/>
      </Champ>
      {saisie.mode === "exact"
        ? <Champ T={T} libelle="Logements"><input style={court} aria-label="Nombre de logements" value={saisie.n} onChange={(e) => maj("n", e.target.value)}/></Champ>
        : <Champ T={T} libelle="De 2 à"><input style={court} aria-label="Nombre maximal de logements" value={saisie.nMax} onChange={(e) => maj("nMax", e.target.value)}/></Champ>}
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
      <Champ T={T} libelle="Gamme de travaux">
        <select style={{ ...s.input, padding: "6px 8px" }} aria-label="Gamme de travaux" value={saisie.gamme} onChange={(e) => maj("gamme", e.target.value)}>
          {GAMMES.map((g) => <option key={g.valeur} value={g.valeur}>{g.libelle}</option>)}
        </select>
      </Champ>
      <Repli T={T} titre="Surfaces minimales de confort">
        <div style={{ fontSize: 11, color: T.textMuted }}>Préférences du projet, pas des minima légaux. Le minimum légal présumé (14 m², à valider) s’applique toujours.</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {["T1", "T2", "T3", "T4+", "principal_room_m2"].map((k) => (
            <Champ key={k} T={T} libelle={k === "principal_room_m2" ? "Pièce principale" : k}>
              <input style={{ ...court, width: 64 }} aria-label={`Confort ${k}`} value={saisie.confort[k]}
                onChange={(e) => maj("confort", { ...saisie.confort, [k]: e.target.value })}/>
            </Champ>
          ))}
        </div>
      </Repli>
      <Repli T={T} titre="Circulations">
        <label style={{ display: "flex", gap: 6, fontSize: 12.5 }}>
          <input type="checkbox" checked={saisie.circulationAuto} onChange={(e) => maj("circulationAuto", e.target.checked)}/>
          Autoriser la transformation d’une pièce desservie en circulation commune (avec réserve)
        </label>
      </Repli>
      <Repli T={T} titre="Paramètres avancés">
        <Champ T={T} libelle="Numéro de tirage" aide="Mêmes données + mêmes paramètres + même numéro = mêmes résultats.">
          <input style={court} aria-label="Graine" value={saisie.graine} onChange={(e) => maj("graine", e.target.value)}/>
        </Champ>
      </Repli>
      {genMode === "B" && modeB?.gabarits}
      {lectureSeule
        ? <Alerte genre="info">Étude archivée : consultation seule, aucune recherche ne peut être lancée.</Alerte>
        : genMode === "B" && modeB ? (
          <button type="button" data-plan-v2-lancer-b="" disabled={!typos.length || !modeB.peutLancer || modeB.enCours} onClick={modeB.onLancer}
            style={{ ...s.boutonPrincipal(!!typos.length && modeB.peutLancer && !modeB.enCours), justifyContent: "center", width: "100%" }}>
            {modeB.enCours ? "Redécoupage en cours… (la page reste utilisable)" : "Lancer le redécoupage"}
          </button>
        ) : (
          <button type="button" data-plan-v2-lancer="" disabled={!typos.length || !peutLancer || enCours} onClick={onLancer}
            style={{ ...s.boutonPrincipal(!!typos.length && peutLancer && !enCours), justifyContent: "center", width: "100%" }}>
            {enCours ? "Recherche en cours… (la page reste utilisable)" : "Lancer la recherche"}
          </button>
        )}
    </div>
  );
}
