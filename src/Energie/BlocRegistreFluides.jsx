// src/Energie/BlocRegistreFluides.jsx — section « Registre annuel des
// fluides » de la page Stock fluides (projet Pôle Énergie, tâche 3.5).
//
// Pour l'année civile choisie, par fluide : kg achetés, chargés, récupérés,
// rendus au fournisseur et en stock au 31/12, tirés des pesées des bouteilles
// (registreFluides.mjs, qui reprend le bilan de stockBouteilles.mjs). Un
// cumul incomplet s'affiche « au moins … — partiel » ou « non calculable »
// avec la liste des bouteilles en cause, jamais 0. Export CSV (Excel) pour
// l'organisme agréé.
//
// Les données arrivent de la page (aucune lecture propre) : si les bouteilles
// ou les mouvements sont illisibles, le registre n'est pas affiché.
import React, { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS } from "../constants";
import { QUANTITES_REGISTRE, SOURCE_REGISTRE, registreAnnuel, registreVersCsv, anneesDisponibles, nomFichierRegistre } from "./registreFluides.js";
import { dateFr } from "./parcEquipements.js";

const bouton = (T) => ({ display: "inline-flex", alignItems: "center", gap: 4, padding: "6px 10px", borderRadius: RADIUS.md,
  border: `1px solid ${T?.border}`, background: "transparent", color: T?.text, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.xs.size });
const cel = (T) => ({ padding: "6px 8px", borderTop: `1px solid ${T?.border}`, textAlign: "left", verticalAlign: "top" });

export default function BlocRegistreFluides({ T, bouteilles, mouvements, interventions = [], equipements = [], chantiers = [], aujourdhui = "" }) {
  const anneeCourante = Number(String(aujourdhui || "").slice(0, 4)) || null;
  const annees = useMemo(() => anneesDisponibles(bouteilles || [], mouvements || [], anneeCourante), [bouteilles, mouvements, anneeCourante]);
  const [annee, setAnnee] = useState(anneeCourante);
  const lisible = Array.isArray(bouteilles) && Array.isArray(mouvements);
  const reg = useMemo(() => (lisible && annee ? registreAnnuel(annee, { bouteilles, mouvements, interventions, equipements, chantiers }) : null),
    [lisible, annee, bouteilles, mouvements, interventions, equipements, chantiers]);
  const provisoire = !!reg && anneeCourante !== null && reg.annee >= anneeCourante;

  const exporter = () => {
    if (!reg) return;
    const csv = "\uFEFF" + registreVersCsv(reg, { etabliLe: aujourdhui, provisoire });
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = nomFichierRegistre(reg.annee); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div data-registre-fluides style={{ padding: 14, border: `1px solid ${T?.border}`, borderRadius: RADIUS.md, marginBottom: 16, fontSize: FONT.sm.size }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
        <b>Registre annuel des fluides</b>
        <select data-registre-annee value={annee || ""} onChange={(e) => setAnnee(Number(e.target.value))}
          style={{ padding: "5px 8px", borderRadius: RADIUS.md, border: `1px solid ${T?.border}`, background: T?.inputBg || T?.card || "transparent", color: T?.text, fontFamily: "inherit" }}>
          {annees.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        {reg && <button type="button" data-registre-export style={bouton(T)} onClick={exporter}><Icon as={Download} size={13} /> Exporter (CSV pour Excel)</button>}
      </div>
      <p style={{ color: T?.textSub, margin: "6px 0 10px", fontSize: FONT.xs.size }}>{SOURCE_REGISTRE}</p>

      {!lisible && <p style={{ color: "#ef4444" }}>Registre non affiché : les bouteilles ou leurs mouvements n'ont pas pu être lus.</p>}
      {reg && provisoire && <p style={{ color: "#b45309", margin: "0 0 8px" }}>Année {reg.annee} non terminée : chiffres provisoires (le stock « au 31/12 » est le stock pesé à ce jour).</p>}
      {reg && reg.fluides.length === 0 && <p style={{ color: T?.textMuted }}>Aucune bouteille de fluide enregistrée pour {reg.annee}.</p>}

      {reg && reg.fluides.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={cel(T)}>Fluide</th>
                {QUANTITES_REGISTRE.map((q) => <th key={q.id} style={cel(T)} title={q.aide}>{q.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {reg.fluides.map((f) => (
                <tr key={f.fluide} data-registre-fluide={f.fluide}>
                  <td style={{ ...cel(T), fontWeight: 700 }}>{f.fluide}</td>
                  {QUANTITES_REGISTRE.map((q) => (
                    <td key={q.id} style={{ ...cel(T), color: f[q.id].partiel ? "#b45309" : undefined }}>{f[q.id].texte}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {reg && reg.enCause.length > 0 && (
        <div data-registre-en-cause style={{ marginTop: 10, color: "#b45309" }}>
          <b>Registre partiel — données manquantes</b>
          {reg.enCause.map((c, k) => (
            <div key={k}>{c.fluide} — bouteille {c.bouteille} — {QUANTITES_REGISTRE.find((q) => q.id === c.quantite)?.label} : {c.raison}</div>
          ))}
        </div>
      )}
      {reg && reg.aRapprocher.length > 0 && (
        <div data-registre-a-rapprocher style={{ marginTop: 10 }}>
          <b>Interventions à rapprocher</b> <span style={{ color: T?.textSub }}>(kg déclarés sans sortie de bouteille rattachée : non comptés dans le registre)</span>
          {reg.aRapprocher.map((i) => <div key={i.id}>{i.texte}</div>)}
        </div>
      )}
      {reg && reg.operations.length > 0 && (
        <details style={{ marginTop: 10 }}>
          <summary style={{ cursor: "pointer" }}>Détail des opérations ({reg.operations.length})</summary>
          {reg.operations.map((o, k) => (
            <div key={k} style={{ paddingLeft: 10, borderLeft: `2px solid ${T?.border}`, marginTop: 4 }}>
              {dateFr(o.date)} — {o.fluide} — bouteille {o.bouteille} — {o.libelle} — {o.texte}{o.destination ? ` — ${o.destination}` : ""}
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
