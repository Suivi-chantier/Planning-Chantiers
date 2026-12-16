// Écran « Usages » — génération des affectations (jusqu'à 5) et cartes des propositions (Proposals de
// UsagePanel.tsx). Le calcul tourne dans un Web Worker ; chaque proposition est enregistrée comme une
// NOUVELLE variante (origine USAGES) : la découpe de départ et le plan source ne changent pas.
import React from "react";
import { Alerte } from "../decoupes/elements.jsx";
import CarteAffectation from "./CarteAffectation.jsx";
import { traduireTexte } from "../vocabulaire.js";
import DetailsTechniques from "../DetailsTechniques.jsx";

const TYPOS = ["T1", "T2", "T3", "T4+"];

export default function PropositionsUsages({ T, s, typos, onTypos, lot, enCours, occupe, lectureSeule, estProposition, onGenerer, onOuvrir }) {
  if (estProposition) {
    return <div style={{ fontSize: 12.5, color: T.textSub }}>Proposition ouverte. Choisissez la découpe d’origine pour en générer d’autres.</div>;
  }
  const res = lot?.resultat;
  return (
    <div data-plan-v2-propositions-usages="" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ fontSize: 12.5, fontWeight: 700 }}>Typologies souhaitées</div>
      <div style={{ display: "flex", gap: 10 }}>{TYPOS.map((t) => (
        <label key={t} style={{ fontSize: 12.5, display: "flex", gap: 4, alignItems: "center" }}>
          <input type="checkbox" aria-label={`Typologie souhaitée ${t}`} checked={typos.includes(t)} disabled={enCours}
            onChange={(e) => onTypos(e.target.checked ? TYPOS.filter((x) => x === t || typos.includes(x)) : typos.filter((x) => x !== t))}/> {t}
        </label>))}
      </div>
      <button type="button" data-plan-v2-generer-usages="" disabled={!typos.length || enCours || occupe || lectureSeule} onClick={onGenerer} style={s.boutonPrincipal(!!typos.length && !enCours && !occupe && !lectureSeule)}>
        {enCours ? "Génération…" : "Générer les affectations"}</button>
      {lot?.erreur && <Alerte genre="bloquant">{lot.erreur}</Alerte>}
      {res && res.status === "NO_SOLUTION" && (
        <Alerte genre="conditionnel" titre="Aucune affectation complète">
          {Object.entries(res.diagnostics.lots).filter(([, d]) => d.reason).map(([l, d]) => <div key={l}>Lot {l} : {traduireTexte(d.reason)}</div>)}
        </Alerte>
      )}
      {res && res.variants.length > 0 && (<>
        <div style={{ fontSize: 12, color: T.textSub }} data-plan-v2-nb-propositions={res.variants.length}>
          {res.variants.length} proposition(s) · aucune cloison, porte, fenêtre ni réseau créé · notes provisoires
          {lot.dureeMs != null && <DetailsTechniques T={T}><div>Durée du calcul : {Math.round(lot.dureeMs)} ms</div></DetailsTechniques>}
        </div>
        {res.variants.map((p, i) => (
          <CarteAffectation key={p.rank} T={T} s={s} p={p} enregistree={!!lot.ids?.[i]} onOuvrir={() => onOuvrir(lot.ids[i])}/>
        ))}
      </>)}
    </div>
  );
}
