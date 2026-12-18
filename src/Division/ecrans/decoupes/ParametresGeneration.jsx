// Écran « Découpes » (mode A) — paramètres de la recherche (onglet
// « Paramètres » de CutsInspector). Visibles : type de découpe, nombre de
// logements (« Exploration » de 2 à N, proposée pour une nouvelle recherche,
// ou nombre exact), gamme de travaux. Repliés dans « Réglages avancés »
// (projet design, tâche 7) : typologies, seuils de confort, circulation
// automatique, numéro de tirage. Le lancement est refusé tant que la
// préparation est bloquée (comme l'original). Mode B (redécoupage) : mêmes
// paramètres, plus l'explication et les réglages des gabarits de l'écran mode B.
import React from "react";
import { GAMMES } from "./decoupes.js";
import { Alerte } from "./elements.jsx";
import ReglagesAvances, { Champ } from "./ReglagesAvances.jsx";
import { MODES_DECOUPE } from "../vocabulaire.js";

function Segments({ T, valeur, options, onChange, libelle }) {
  return (
    <div role="radiogroup" aria-label={libelle} style={{ display: "inline-flex", border: `1px solid ${T.border}`, borderRadius: 8, overflow: "hidden" }}>
      {options.map((o) => (
        <button key={o.valeur} type="button" role="radio" aria-checked={valeur === o.valeur} disabled={o.inactif} title={o.titre}
          onClick={() => onChange(o.valeur)}
          style={{ padding: "4px 8px", fontSize: 12, fontFamily: "inherit", border: "none", cursor: o.inactif ? "default" : "pointer",
            background: valeur === o.valeur ? T.text : "transparent", color: valeur === o.valeur ? T.surface : o.inactif ? T.textMuted : T.text, fontWeight: 700 }}>
          {o.libelle}
        </button>
      ))}
    </div>
  );
}

export default function ParametresGeneration({ T, s, saisie, onSaisie, peutLancer, enCours, lectureSeule, onLancer, genMode = "A", onGenMode, modeB = null }) {
  const maj = (k, v) => onSaisie({ ...saisie, [k]: v });
  const court = { ...s.input, width: 80, padding: "8px 8px" };
  const typos = saisie.typologies;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }} data-plan-v2-parametres="">
      <Champ T={T} libelle="Type de découpe">
        <Segments T={T} libelle="Type de découpe" valeur={genMode} onChange={(v) => onGenMode?.(v)} options={[
          { valeur: "A", libelle: MODES_DECOUPE.A.libelle, titre: MODES_DECOUPE.A.aide },
          { valeur: "B", libelle: MODES_DECOUPE.B.libelle, titre: MODES_DECOUPE.B.aide, inactif: !modeB }]}/>
      </Champ>
      {genMode === "B" && modeB?.info}
      <Champ T={T} libelle="Nombre de logements" aide={saisie.mode === "auto" ? "Le générateur propose les meilleures découpes pour chaque nombre de logements possible." : null}>
        <Segments T={T} libelle="Exploration ou nombre exact de logements" valeur={saisie.mode} onChange={(v) => maj("mode", v)}
          options={[{ valeur: "auto", libelle: "Exploration" }, { valeur: "exact", libelle: "Nombre exact" }]}/>
      </Champ>
      {saisie.mode === "exact"
        ? <Champ T={T} libelle="Logements"><input style={court} aria-label="Nombre de logements" value={saisie.n} onChange={(e) => maj("n", e.target.value)}/></Champ>
        : <Champ T={T} libelle="De 2 à"><input style={court} aria-label="Nombre maximal de logements" value={saisie.nMax} onChange={(e) => maj("nMax", e.target.value)}/></Champ>}
      <Champ T={T} libelle="Gamme de travaux">
        <select style={{ ...s.input, padding: "8px 8px" }} aria-label="Gamme de travaux" value={saisie.gamme} onChange={(e) => maj("gamme", e.target.value)}>
          {GAMMES.map((g) => <option key={g.valeur} value={g.valeur}>{g.libelle}</option>)}
        </select>
      </Champ>
      <ReglagesAvances T={T} s={s} saisie={saisie} maj={maj}/>
      {!typos.length && <Alerte genre="bloquant">Aucune typologie cochée : ouvrez « Réglages avancés » et cochez-en au moins une.</Alerte>}
      {genMode === "B" && modeB?.gabarits}
      {lectureSeule
        ? <Alerte genre="info">Étude archivée : consultation seule, aucune recherche ne peut être lancée.</Alerte>
        : genMode === "B" && modeB ? (
          <button type="button" data-plan-v2-lancer-b="" data-plan-cible-action="lancer-recherche" disabled={!typos.length || !modeB.peutLancer || modeB.enCours} onClick={modeB.onLancer}
            style={{ ...s.boutonPrincipal(!!typos.length && modeB.peutLancer && !modeB.enCours), justifyContent: "center", width: "100%" }}>
            {modeB.enCours ? "Redécoupage en cours… (la page reste utilisable)" : "Lancer le redécoupage"}
          </button>
        ) : (
          <button type="button" data-plan-v2-lancer="" data-plan-cible-action="lancer-recherche" disabled={!typos.length || !peutLancer || enCours} onClick={() => onLancer()}
            style={{ ...s.boutonPrincipal(!!typos.length && peutLancer && !enCours), justifyContent: "center", width: "100%" }}>
            {enCours ? "Recherche en cours… (la page reste utilisable)" : "Lancer la recherche"}
          </button>
        )}
    </div>
  );
}
