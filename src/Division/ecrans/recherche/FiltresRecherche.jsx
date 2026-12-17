// Profero Plan — filtres de l'écran de recherche « Bien ou opération » (tâche 3
// des premiers retours) : type, avis du bien, conseiller / chargé d'affaires,
// ville, « Avec une étude ». Chaque valeur montre son nombre (les autres
// filtres appliqués) ; « Non renseigné » est une valeur comme une autre.
// Téléphone : chaque ligne de puces défile sur elle-même (une ligne en 390 px).
import React from "react";

function Ligne({ s, etroit, titre, children }) {
  return (
    <div style={{ display: "flex", flexDirection: etroit ? "column" : "row", alignItems: etroit ? "stretch" : "center", gap: etroit ? 4 : 8, minWidth: 0 }}>
      <span style={{ ...s.label, marginBottom: 0, flex: etroit ? "none" : "0 0 168px" }}>{titre}</span>
      <div data-plan-recherche-puces="" style={{ display: "flex", gap: 8, minWidth: 0, overflowX: "auto", flexWrap: etroit ? "nowrap" : "wrap", paddingBottom: 2 }}>
        {children}
      </div>
    </div>
  );
}

const puce = (s, actif) => ({ ...s.choix(actif), whiteSpace: "nowrap", flexShrink: 0 });

export default function FiltresRecherche({ T, s, etroit, options, filtres, changer }) {
  const basculer = (cle, valeur) => changer({ [cle]: filtres[cle] === valeur ? null : valeur });
  return (
    <div data-plan-recherche-filtres="" style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
      <Ligne s={s} etroit={etroit} titre="Type">
        {options.types.map((t) => (
          <button key={t.cle} type="button" style={puce(s, filtres.type === t.cle)} onClick={() => changer({ type: t.cle })} data-plan-recherche-type={t.cle}>
            {t.libelle} ({t.nombre})
          </button>
        ))}
        <button type="button" style={puce(s, filtres.avecEtude)} onClick={() => changer({ avecEtude: !filtres.avecEtude })} data-plan-recherche-avec-etude="">
          Avec une étude ({options.avecEtude})
        </button>
      </Ligne>
      {filtres.type !== "operation" && (
        <Ligne s={s} etroit={etroit} titre="Avis du bien">
          {options.avis.map((a) => (
            <button key={a.valeur} type="button" style={puce(s, filtres.avis === a.valeur)} onClick={() => basculer("avis", a.valeur)}>{a.valeur} ({a.nombre})</button>
          ))}
        </Ligne>
      )}
      <Ligne s={s} etroit={etroit} titre="Conseiller / chargé d'affaires">
        {options.personnes.map((p) => (
          <button key={p.valeur} type="button" style={puce(s, filtres.personne === p.valeur)} onClick={() => basculer("personne", p.valeur)} data-plan-recherche-personne={p.valeur}>
            {p.valeur} ({p.nombre})
          </button>
        ))}
      </Ligne>
      <Ligne s={s} etroit={etroit} titre="Ville">
        <select value={filtres.ville || ""} onChange={(e) => changer({ ville: e.target.value || null })} data-plan-recherche-ville=""
          style={{ ...s.input, width: "auto", maxWidth: "100%", color: T.text }}>
          <option value="">Toutes les villes</option>
          {options.villes.map((v) => <option key={v.valeur} value={v.valeur}>{v.valeur} ({v.nombre})</option>)}
        </select>
      </Ligne>
    </div>
  );
}
