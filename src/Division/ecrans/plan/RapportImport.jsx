// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — rapport d'import (repris de features/import/ImportReport
// de Profero Plan) : fichier, unité, plans détectés, avertissements (regroupés
// par sorte), éléments ignorés (non reconnus, écartés, absorbés), calques,
// journal. Affichage du rapport écrit par le moteur, tel quel.
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { texteErreur, nomImapper } from "./importPlan.js";
import { texteSurface } from "./affichagePlan.js";
import { libelleCode } from "../vocabulaire.js";
import DetailsTechniques from "../DetailsTechniques.jsx";

const LIBELLE_AVERTISSEMENT = {
  CONTOUR_INCOMPLETE: "Contours ouverts (jamais refermés automatiquement)",
  MULTIPLE_PLANS: "Plusieurs plans dans le fichier",
  UNITS_ASSUMED: "Unité supposée",
};
const LIBELLE_STATUT = { NEEDS_CONFIRMATION: "géométrie à confirmer", OK: "lu sans réserve" };
const nombre = (v, d = 2) => (v === null || v === undefined ? null : Number(v).toLocaleString("fr-FR", { maximumFractionDigits: d }));

/** Tableau des plans détectés ; `onChoisir(label)` affiche un bouton par plan. */
export function TablePlans({ s, T, groupes, choisi = null, onChoisir = null, enCours = false }) {
  if (!groupes?.length) return null;
  const plusGros = groupes.reduce((a, g) => (g.elements > (a?.elements ?? -1) ? g : a), null)?.label;
  return (
    <div style={{ overflowX: "auto" }}>
      <table data-plan-v2-plans={groupes.length} style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
        <thead><tr>
          <th style={s.th}>Plan</th><th style={s.th}>Nom iMapper*</th><th style={s.th}>Éléments</th><th style={s.th}>Pièces</th>
          <th style={s.th} title="Murs reconstruits à partir de traits parallèles (comptage du rapport de Profero Plan)">Murs déduits**</th><th style={s.th}>Ouv. prop.</th><th style={s.th}>Enveloppe</th><th style={s.th}>Emprise</th>{onChoisir && <th style={s.th}></th>}
        </tr></thead>
        <tbody>{groupes.map((g) => (
          <tr key={g.label}>
            <td style={{ ...s.td, fontWeight: 800 }}>{g.label}{g.label === choisi ? " (importé)" : ""}{g.label === plusGros && groupes.length > 1 ? <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 600 }}>le plus d'éléments</div> : null}</td>
            <td style={s.td}>{nomImapper(g) ?? "—"}</td>
            <td style={s.td}>{g.elements ?? <span style={s.inconnu}>inconnu</span>}</td>
            <td style={s.td}>{g.rooms} {g.rooms ? `(${texteSurface(g.rooms_area_m2)})` : ""}</td>
            <td style={s.td}>{g.walls_proposed}</td>
            <td style={s.td}>{g.openings_proposed ?? 0}</td>
            <td style={s.td}>{texteSurface(g.envelope_area_m2) ?? <span style={s.inconnu}>non détectée</span>}</td>
            <td style={s.td}>{g.bbox ? `${nombre(g.bbox[2] - g.bbox[0])} × ${nombre(g.bbox[3] - g.bbox[1])} m` : "—"}</td>
            {onChoisir && <td style={{ ...s.td, textAlign: "right" }}>
              <button disabled={enCours} onClick={() => onChoisir(g.label)} style={s.bouton(!enCours)} data-plan-v2-choisir={g.label}>Importer seulement {g.label}</button>
            </td>}
          </tr>))}
        </tbody>
      </table>
      <div style={{ fontSize: 11, color: T.textMuted, marginTop: 4 }}>* Déduit du nom de calque « …Plan_n » du fichier. G1, G2… : numérotation par position dans le fichier. Un niveau ne doit contenir qu'un plan pour que sa géométrie puisse être validée. ** Murs reconstruits à partir de deux traits parallèles ; les murs dessinés directement sur un calque de murs n'y sont pas comptés (même comptage que Profero Plan).</div>
    </div>
  );
}

function Details({ titre, ouvert = false, children, T }) {
  return (
    <details open={ouvert} style={{ marginTop: 6 }}>
      <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 13, color: T.text }}>{titre}</summary>
      <div style={{ marginTop: 4, fontSize: 12.5 }}>{children}</div>
    </details>
  );
}

/** importLigne : ligne division_imports (ou équivalent local) ; fichier : ligne division_fichiers_sources. */
export default function RapportImport({ s, T, importLigne, fichier }) {
  if (!importLigne) return <div style={s.vide}>Aucun rapport d'import pour ce plan.</div>;
  const rep = importLigne.rapport || {};
  const avert = rep.warnings || [];
  const parCode = {};
  for (const w of avert) (parCode[w.code] = parCode[w.code] || []).push(w);
  const nonReconnus = rep.unrecognized || [];
  const ecartes = rep.discarded || [];
  const absorbes = Object.values(rep.absorbed || {}).reduce((t, c) => t + Object.values(c).reduce((a, b) => a + b, 0), 0);
  const classes = rep.elements_by_classification || {};
  return (
    <div data-plan-v2-rapport="" style={{ fontSize: 12.5 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 6 }}>
        <div>Fichier : <b>{fichier?.nom_origine ?? <span style={s.inconnu}>inconnu</span>}</b>{fichier?.sha256 ? <div style={{ fontSize: 11, color: T.textMuted }}>empreinte {fichier.sha256.slice(0, 12)}…</div> : null}</div>
        <div>Import : <b>{importLigne.statut === "SUCCEEDED" ? "réussi" : "en échec"}</b></div>
        <div>Unité du fichier : <b>{importLigne.unites_origine ?? <span style={s.inconnu}>inconnue</span>}</b>{importLigne.facteur_echelle != null ? ` (× ${nombre(importLigne.facteur_echelle, 6)} vers m)` : ""}</div>
        <div>Lecture : <b>{LIBELLE_STATUT[importLigne.statut_lecture] || importLigne.statut_lecture || <span style={s.inconnu}>inconnue</span>}</b></div>
      </div>
      {importLigne.erreur && <div style={{ ...s.erreur, marginTop: 6 }}>{texteErreur(importLigne.erreur)}</div>}
      {Object.keys(classes).length > 0 && (
        <div style={{ marginTop: 6 }}>Classement : identifiés {classes.IDENTIFIED ?? 0} · proposés {classes.PROPOSED ?? 0} · inconnus {classes.UNKNOWN ?? 0}
</div>
      )}
      {rep.plan_groups?.length > 0 && (
        <Details T={T} titre={`Plans détectés (${rep.plan_groups.length})${rep.selected_plan_group ? ` — importé : ${rep.selected_plan_group}` : ""}`} ouvert={rep.plan_groups.length > 1}>
          <TablePlans s={s} T={T} groupes={rep.plan_groups} choisi={rep.selected_plan_group}/>
        </Details>
      )}
      <Details T={T} titre={`Avertissements (${avert.length})`} ouvert={avert.length > 0 && avert.length <= 5}>
        {avert.length === 0 ? <div style={s.vide}>Aucun avertissement.</div> : Object.entries(parCode).map(([code, liste]) => (
          <div key={code} style={{ marginBottom: 6 }} data-plan-v2-avertissement={code}>
            <b>{LIBELLE_AVERTISSEMENT[code] || code}</b> : {liste.length}
            <ul style={{ margin: "2px 0 0 18px", padding: 0 }}>
              {liste.slice(0, 5).map((w, i) => <li key={i}>{w.message}{w.layer ? ` (calque ${w.layer})` : ""}</li>)}
              {liste.length > 5 && <li style={{ color: T.textMuted }}>… et {liste.length - 5} autre(s).</li>}
            </ul>
          </div>
        ))}
      </Details>
      <Details T={T} titre={`Éléments ignorés : ${nonReconnus.length}${rep.unrecognized_truncated ? "+" : ""} non reconnus, ${ecartes.length} écartés, ${absorbes} absorbés`}>
        <div style={{ color: T.textMuted, marginBottom: 4 }}>Absorbés : traits des marqueurs de relevé regroupés en points. Écartés : entités sans géométrie utilisable. Non reconnus : types d'entités non lus (conservés dans le rapport).</div>
        {nonReconnus.slice(0, 50).map((u, i) => <div key={`u${i}`}>{u.entity_type} · calque {u.layer} · #{u.handle} — {u.reason}</div>)}
        {ecartes.slice(0, 50).map((u, i) => <div key={`d${i}`}>{u.entity_type} · calque {u.layer} · #{u.handle} — {u.reason}</div>)}
        {nonReconnus.length + ecartes.length > 100 && <div style={s.vide}>Liste tronquée à l'écran.</div>}
      </Details>
      <Details T={T} titre={`Calques du fichier (${rep.layers?.length ?? 0})`}>
        {(rep.layers || []).map((l) => <div key={l.layer}><code>{l.layer}</code> — {Object.entries(l.classifications || {}).map(([k, v]) => `${libelleCode(k)} × ${v}`).join(", ")}</div>)}
      </Details>
      {rep.classifier_version ? <DetailsTechniques T={T}><div>Version du classement automatique : {rep.classifier_version}</div></DetailsTechniques> : null}
      <Details T={T} titre="Journal de l'import">
        {(rep.log || []).map((l, i) => <div key={i}>{l}</div>)}
      </Details>
    </div>
  );
}
