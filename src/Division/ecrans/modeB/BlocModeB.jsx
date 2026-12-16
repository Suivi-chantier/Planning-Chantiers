// Écran « Découpes » — partie mode B (CutsInspector + VariantCard +
// VariantComparator de Profero Plan) : explication du redécoupage, réglages
// des gabarits (largeur des couloirs, cellules par couloir), résultats du
// lot (cartes des variantes, « Ouvrir et modifier », comparateur avec
// l'écart de cloisons) et variantes enregistrées du niveau.
import React, { useMemo, useState } from "react";
import { miniature } from "../decoupes/decoupes.js";
import { Alerte, Pastille, Repli } from "../decoupes/elements.jsx";
import { carteVariante, lignesComparateurVariantes, superpositionVariante } from "./modeB.js";
import { OMBRE_MODALE, VAR, VOILE_MODALE } from "../couleursPlan.js";
import { traduireTexte } from "../vocabulaire.js";
import DetailsTechniques from "../DetailsTechniques.jsx";

/** Explication affichée quand « Redécouper avec de nouvelles cloisons » est choisi (base du redécoupage). */
export function InfoRedecoupage({ scenario }) {
  return (
    <Alerte genre="info" titre="Redécoupage" data-plan-v2-info-redecoupage="">
      Base : <b>{scenario ? scenario.label : "plan source sans affectation"}</b>. Les plus grands espaces sont découpés (cloison + porte, ou couloir
      commun + cellules) ; seules les variantes admissibles sont proposées (jamais complétées artificiellement). Toute cloison créée reste à
      étudier (hauteur, acoustique, sécurité).
    </Alerte>
  );
}

/** Réglages « Redécoupage : gabarits ». */
export function ReglagesGabarits({ T, s, saisieB, onSaisieB }) {
  const cel = saisieB.cellules;
  return (
    <Repli T={T} titre="Redécoupage : gabarits">
      <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12.5 }}>
        <span style={{ fontWeight: 700, color: T.textSub }}>Largeur des couloirs créés (m)</span>
        <input style={{ ...s.input, width: 80, padding: "6px 8px" }} aria-label="Largeur des couloirs" value={saisieB.largeur}
          onChange={(e) => onSaisieB({ ...saisieB, largeur: e.target.value })}/>
        <span style={{ fontSize: 11, color: T.textMuted }}>Hypothèse : largeur réglementaire non vérifiée (réserve).</span>
      </label>
      <div style={{ fontSize: 12.5 }}>
        <div style={{ fontWeight: 700, color: T.textSub, marginBottom: 3 }}>Cellules par couloir</div>
        <div style={{ display: "flex", gap: 12 }}>
          {[2, 3, 4].map((k) => (
            <label key={k} style={{ display: "flex", gap: 4, alignItems: "center" }}>
              <input type="checkbox" aria-label={`${k} cellules par couloir`} checked={cel.includes(k)}
                onChange={(e) => onSaisieB({ ...saisieB, cellules: e.target.checked ? [...cel, k].sort() : cel.filter((x) => x !== k) })}/> {k}
            </label>
          ))}
        </div>
      </div>
    </Repli>
  );
}

/** Miniature d'une variante (VariantThumb), dessinée depuis l'état et l'évaluation du moteur. */
export function MiniatureVariante({ v, hauteur = 120 }) {
  const m = useMemo(() => miniature(superpositionVariante(v.state, v.evaluation)), [v]);
  if (!m) return null;
  return (
    <svg viewBox={m.viewBox} preserveAspectRatio="xMidYMid meet" style={{ width: "100%", height: hauteur, background: VAR.plan.apercu, filter: VAR.plan.filtre, borderRadius: 8 }}
      role="img" aria-label={`Miniature : ${v.label}`} data-plan-v2-miniature-variante="">
      {m.formes.map((f) => <path key={f.cle} d={f.d} fill={f.remplissage} fillOpacity={f.opacite} stroke={f.trait} strokeWidth={m.epaisseur} strokeDasharray={f.tirets}/>)}
    </svg>
  );
}

function CarteVariante({ T, s, v, compare, compareDesactive, onComparer, onOuvrir }) {
  const c = carteVariante(v);
  return (
    <article data-plan-v2-carte-variante={v.rank ?? v.id} aria-label={v.label} style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <b style={{ fontSize: 13.5 }}>{c.titre}</b><Pastille genre={c.statut.genre}>{c.statut.texte}</Pastille>
      </div>
      <MiniatureVariante v={v}/>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
        {c.mesures.map(([k, x]) => (
          <div key={k} style={{ fontSize: 11, color: T.textMuted }}>{k}<div style={{ fontSize: 13, fontWeight: 800, color: T.text }} data-plan-v2-mesure-variante={k}>{x}</div></div>
        ))}
      </div>
      <div style={{ fontSize: 11.5, color: T.textSub }}>{c.lots}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" disabled={!v.id} onClick={onOuvrir} style={s.bouton(!!v.id)} data-plan-v2-ouvrir-variante={v.rank ?? ""}
          title={v.id ? undefined : "Variante non enregistrée : elle ne peut pas être modifiée"}>Ouvrir et modifier</button>
        <label style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 12 }}>
          <input type="checkbox" checked={compare} disabled={!compare && compareDesactive} onChange={(e) => onComparer(e.target.checked)} data-plan-v2-comparer-variante={v.rank ?? ""}/> Comparer
        </label>
      </div>
    </article>
  );
}

/** Comparateur de 2 ou 3 variantes, avec l'écart de cloisons par rapport à la première. */
export function ComparateurVariantes({ T, s, liste, onFermer }) {
  const lignes = lignesComparateurVariantes(liste);
  const cel = { ...s.td, fontSize: 12.5 };
  return (
    <div role="dialog" aria-modal="true" aria-label={`Comparer ${liste.length} variantes`} data-plan-v2-comparateur-variantes={liste.length}
      style={{ position: "fixed", inset: 0, background: VOILE_MODALE, zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: 24, overflowY: "auto" }}
      onClick={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div style={{ background: T.surface, color: T.text, borderRadius: 14, padding: 16, maxWidth: 980, width: "100%", boxShadow: OMBRE_MODALE }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={s.titre}>Comparer {liste.length} variantes</div>
          <button type="button" onClick={onFermer} style={s.boutonDiscret}>Fermer</button>
        </div>
        <p style={{ fontSize: 12, color: T.textSub, margin: "0 0 10px" }}>
          Le score classe des propositions ; il ne masque jamais un blocage et ne certifie ni la faisabilité ni la conformité. Surfaces calculées
          par le moteur. Aucun coût n’est calculé.
        </p>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead><tr><th style={s.th}/>{liste.map((v, i) => <th key={i} style={s.th}>{v.label}</th>)}</tr></thead>
            <tbody>
              <tr><td style={cel}>Plan</td>{liste.map((v, i) => <td key={i} style={cel}><MiniatureVariante v={v} hauteur={140}/></td>)}</tr>
              {lignes.map((l) => (
                <tr key={l.libelle} data-plan-v2-ligne-comparateur-variantes={l.libelle}>
                  <td style={cel}>{l.libelle}</td>
                  {l.valeurs.map((x, i) => <td key={i} style={{ ...cel, fontWeight: l.libelle.startsWith("Score") || l.libelle.startsWith("Écart") ? 800 : 400 }}>{x}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/** Résultats du dernier redécoupage (lot de variantes). */
export function ResultatsLot({ T, s, lot, onOuvrir }) {
  const [compare, setCompare] = useState([]);
  const [ouvert, setOuvert] = useState(false);
  if (!lot) return null;
  const d = lot.diagnostics || {};
  const cle = (v) => v.rank;
  const liste = lot.variantes.filter((v) => compare.includes(cle(v)));
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 8 }} data-plan-v2-lot-variantes={lot.status}>
      <b>Redécoupage</b>
      <div style={{ fontSize: 11.5, color: T.textMuted }} data-plan-v2-resume-lot="">
        {lot.variantes.length} variante(s) admissible(s) sur {String(d.admissible ?? "inconnu")} · {String(d.transformations_valid ?? "inconnu")} transformation(s)
        géométrique(s) valide(s)
        <DetailsTechniques T={T}><div>Générateur : version {lot.generator_version}</div></DetailsTechniques>
      </div>
      {lot.status === "NO_SOLUTION" && (
        <Alerte genre="conditionnel" titre="Aucune variante redécoupée admissible" data-plan-v2-aucune-variante="">
          <ul style={{ margin: 0, paddingLeft: 16 }}>{(d.rejected || []).slice(0, 6).map((r, i) => <li key={i} title={r.code}>{traduireTexte(r.reason)}</li>)}</ul>
          {!(d.targets || []).length && <div>Aucun espace assez grand pour être divisé (deux fois le seuil de confort T1).</div>}
        </Alerte>
      )}
      {lot.variantes.length > 1 && (
        <button type="button" disabled={liste.length < 2} onClick={() => setOuvert(true)} style={s.bouton(liste.length >= 2)} data-plan-v2-ouvrir-comparateur-variantes="">
          Comparer ({liste.length}/3)
        </button>
      )}
      {lot.variantes.map((v) => (
        <CarteVariante key={cle(v)} T={T} s={s} v={v} compare={compare.includes(cle(v))} compareDesactive={compare.length >= 3}
          onComparer={(c) => setCompare(c ? [...compare, cle(v)] : compare.filter((x) => x !== cle(v)))} onOuvrir={() => onOuvrir(v.id)}/>
      ))}
      {ouvert && liste.length >= 2 && <ComparateurVariantes T={T} s={s} liste={liste} onFermer={() => setOuvert(false)}/>}
    </section>
  );
}

/** Variantes enregistrées du niveau (copies de travail et redécoupages), chargées à la demande. */
export function VariantesEnregistrees({ T, s, liste, onAfficher, onOuvrir, occupe }) {
  return (
    <Repli T={T} titre="Variantes enregistrées du niveau">
      {!liste && <button type="button" onClick={onAfficher} style={s.boutonDiscret} data-plan-v2-afficher-variantes="">Afficher</button>}
      {liste && !liste.length && <div style={s.vide}>Aucune variante.</div>}
      {liste && liste.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 4 }} data-plan-v2-variantes-enregistrees="">
          {liste.map((v) => (
            <li key={v.id} style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center", fontSize: 12.5 }}>
              <span>{v.libelle} · r{v.revision_courante}{v.revision_enregistree ? " · enregistrée" : ""}</span>
              <button type="button" disabled={occupe} onClick={() => onOuvrir(v.id)} style={s.boutonDiscret}>Ouvrir</button>
            </li>
          ))}
        </ul>
      )}
    </Repli>
  );
}
