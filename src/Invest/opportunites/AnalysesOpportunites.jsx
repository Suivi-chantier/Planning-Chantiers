// src/Invest/opportunites/AnalysesOpportunites.jsx — analyses du tableau de bord (tâche 20) :
// par consultant, opportunité, stratégie, canal de diffusion et période. Tableau triable +
// barres simples en HTML (aucune dépendance). Tous les chiffres viennent du module pur
// tableauBordOpportunites.mjs, avec les mêmes sources et la même période que les indicateurs.
import React, { useMemo, useState } from "react";
import { Carte, Discret } from "../crm/ui";
import { trierOpportunites } from "./listeOpportunites.js";
import { DIMENSIONS, analyser, texteCellule, donneesBarres, colonnesBarres, TEXTE_NON_DISPONIBLE } from "./tableauBordOpportunites.js";

const OR = "#d6a84c";

function Barres({ T, lignes, colonne }) {
  const barres = useMemo(() => donneesBarres(lignes, colonne), [lignes, colonne]);
  return (
    <div role="list" aria-label={`Barres : ${colonne.libelle}`} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {barres.map((b) => (
        <div key={b.cle} role="listitem" style={{ display: "grid", gridTemplateColumns: "minmax(110px, 200px) 1fr minmax(70px, auto)", gap: 10, alignItems: "center", fontSize: 13 }}>
          <span style={{ color: T.text, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={b.libelle}>{b.libelle}</span>
          <div style={{ background: T.rowBorder || "#8882", borderRadius: 6, height: 12, overflow: "hidden" }}>
            {b.part !== null && <div style={{ width: `${Math.max(b.part * 100, b.valeur > 0 ? 2 : 0)}%`, height: "100%", background: OR, borderRadius: 6 }} />}
          </div>
          <span style={{ color: b.part === null ? T.textMuted : T.text, fontStyle: b.part === null ? "italic" : "normal", fontWeight: 800, textAlign: "right", whiteSpace: "nowrap" }}>{b.texte}</span>
        </div>
      ))}
    </div>
  );
}

export default function AnalysesOpportunites({ T, sources, periode, aujourdhui }) {
  const [dimension, setDimension] = useState("consultant");
  const [tri, setTri] = useState({ colonne: "libelle", sens: "asc" });
  const [metrique, setMetrique] = useState("interesses");

  const analyse = useMemo(() => analyser({ ...sources, dimension, periode, aujourdhui }), [sources, dimension, periode, aujourdhui]);
  const lignes = useMemo(() => trierOpportunites(analyse.lignes, tri.colonne, tri.sens), [analyse, tri]);
  const choixBarres = colonnesBarres(analyse.colonnes);
  const colonneBarres = choixBarres.find((c) => c.cle === metrique) || choixBarres[0];

  const surTri = (colonne) => setTri((t) => (t.colonne === colonne ? { colonne, sens: t.sens === "asc" ? "desc" : "asc" } : { colonne, sens: colonne === "libelle" ? "asc" : "desc" }));
  // Tri initial : mois du plus récent ; réseaux dans l'ordre fixe (rang) ; sinon alphabétique.
  const triInitial = (d) => (d === "periode" ? { colonne: "cle", sens: "desc" } : d === "canal" ? { colonne: "rang", sens: "asc" } : { colonne: "libelle", sens: "asc" });
  const choisir = (d) => { setDimension(d); setTri(triInitial(d)); };
  const bouton = (actif) => ({ border: `1px solid ${actif ? T.accent : T.border}`, background: actif ? T.accentBg : "transparent", color: actif ? T.accent : T.textSub, borderRadius: 8, padding: "7px 14px", fontWeight: 800, fontSize: 13, cursor: "pointer" });
  const th = { textAlign: "left", padding: "10px 12px", fontSize: 12, fontWeight: 800, color: T.textSub, whiteSpace: "nowrap", cursor: "pointer", userSelect: "none", borderBottom: `1px solid ${T.border}` };
  const td = { padding: "10px 12px", fontSize: 13.5, color: T.text, whiteSpace: "nowrap", borderBottom: `1px solid ${T.rowBorder}` };
  const entetes = [{ cle: "libelle", libelle: DIMENSIONS[dimension] }, ...analyse.colonnes];

  return (
    <section aria-label="Analyses" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: T.textSub }}>Analyses · {analyse.libellePeriode}</div>
      <div role="group" aria-label="Analyser par" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {Object.entries(DIMENSIONS).map(([k, lib]) => <button key={k} style={bouton(dimension === k)} aria-pressed={dimension === k} onClick={() => choisir(k)}>{lib}</button>)}
      </div>

      {lignes.length === 0 ? (
        <Discret T={T}>Aucune ligne à analyser pour cette période.</Discret>
      ) : (
        <>
          <Carte T={T}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: T.textSub, display: "flex", gap: 8, alignItems: "center" }}>
                Barres
                <select value={colonneBarres.cle} onChange={(e) => setMetrique(e.target.value)} style={{ background: T.input, border: `1px solid ${T.inputBorder}`, color: T.text, borderRadius: 8, padding: "6px 8px", fontSize: 13 }}>
                  {choixBarres.map((c) => <option key={c.cle} value={c.cle}>{c.libelle}</option>)}
                </select>
              </label>
            </div>
            <Barres T={T} lignes={lignes} colonne={colonneBarres} />
          </Carte>

          <div style={{ overflowX: "auto", background: T.surface || T.card, borderRadius: 14, boxShadow: T.shadowSm }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
              <thead><tr>
                {entetes.map((c) => (
                  <th key={c.cle} style={th} onClick={() => surTri(c.cle === "libelle" && dimension === "periode" ? "cle" : c.cle)}
                    aria-sort={tri.colonne === (c.cle === "libelle" && dimension === "periode" ? "cle" : c.cle) ? (tri.sens === "asc" ? "ascending" : "descending") : "none"}>
                    {c.libelle}{tri.colonne === (c.cle === "libelle" && dimension === "periode" ? "cle" : c.cle) ? (tri.sens === "asc" ? " ▲" : " ▼") : ""}
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {lignes.map((l) => (
                  <tr key={l.cle}>
                    <td style={{ ...td, fontWeight: 800 }}>{l.libelle}</td>
                    {analyse.colonnes.map((c) => {
                      const t = texteCellule(l, c);
                      const absent = l[c.cle] === null || l[c.cle] === undefined;
                      return <td key={c.cle} style={{ ...td, color: absent ? T.textMuted : T.text, fontStyle: absent ? "italic" : "normal" }}>{t}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Discret T={T}>
        « — » : donnée non lue ou non calculable ; « {TEXTE_NON_DISPONIBLE} » : la donnée n'existe pas pour cette analyse. Ce n'est jamais un zéro.
        {analyse.notes.map((n) => <div key={n} style={{ marginTop: 4 }}>{n}</div>)}
      </Discret>
    </section>
  );
}
