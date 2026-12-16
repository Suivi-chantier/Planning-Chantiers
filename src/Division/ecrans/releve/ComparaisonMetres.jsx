// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — comparaison des pièces du plan aux métrés d'iMapper
// (rapport PDF « pour les devis », ou fichier JSON de référence de Profero
// Plan). Association par la géométrie seule (périmètre et longueurs des
// côtés), jamais par la surface ; aucune valeur n'est ajustée.
// Calcul : src/Division/releve/comparaison.mjs (via ecranReleve.mjs).
// Affichage seulement : rien n'est enregistré.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useMemo, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Icon } from "../../../ui";
import { comparerAuxMetres, referenceDepuisPdf } from "./ecranReleve.js";
import { lireMetres } from "./lireMetresPdf.js";
import { Pastille } from "./BilanReleve.jsx";

const m2 = (x, d = 2) => (x == null ? "inconnue" : x.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const signe = (x, d) => `${x >= 0 ? "+" : "−"}${m2(Math.abs(x), d)}`;

export default function ComparaisonMetres({ T, s, etat, lecturesInitiales = null }) {
  const [lectures, setLectures] = useState(lecturesInitiales ? { lectures: lecturesInitiales, illisibles: [] } : null);
  const [lecture, setLecture] = useState(false);
  const [noms, setNoms] = useState([]);
  const entree = useRef(null);
  const ref = useMemo(() => (lectures ? referenceDepuisPdf(lectures.lectures) : null), [lectures]);
  const cmp = useMemo(() => (ref ? comparerAuxMetres(etat, ref.reference) : null), [ref, etat]);
  const charger = async (fichiers) => { if (!fichiers?.length) return; setNoms([...fichiers].map((f) => f.name)); setLecture(true); setLectures(await lireMetres(fichiers)); setLecture(false); };
  const r = cmp?.resultat;
  const th = { ...s.th, padding: "5px 6px" };
  const td = { ...s.td, padding: "5px 6px", fontSize: 12.5 };
  return (
    <div data-releve-comparaison="" style={{ fontSize: 12.5 }}>
      <div style={{ color: T.textSub, marginBottom: 6 }}>Déposez le ou les PDF iMapper « pour les devis » (ou le fichier JSON de référence) :
        chaque pièce du plan est associée à une pièce du rapport par son périmètre et ses côtés, puis les surfaces sont comparées.</div>
      {/* Sélecteur natif masqué (il s'affiche en anglais, « Choose Files ») : bouton en français, comme l'import du relevé DXF. */}
      <input ref={entree} type="file" accept=".pdf,.json" multiple disabled={lecture} style={{ display: "none" }}
        onChange={(e) => { charger(e.target.files); e.target.value = ""; }} aria-label="Métrés de référence"/>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" data-releve-choisir-metres="" onClick={() => entree.current?.click()} disabled={lecture} style={s.bouton(!lecture)}>
          <Icon as={Upload} size={14}/> {noms.length ? "Choisir d'autres métrés (PDF ou JSON)" : "Choisir les métrés (PDF ou JSON)"}</button>
        <span style={{ color: T.textMuted }}>{noms.length ? noms.join(", ") : "Aucun fichier choisi"}</span>
      </div>
      {lecture && <div style={s.vide}>Lecture des métrés…</div>}
      {lectures?.illisibles.length > 0 && <div style={s.erreur}>Illisible(s) : {lectures.illisibles.join(", ")}.</div>}
      {ref?.ignores.length > 0 && <div style={{ color: T.textMuted }}>Pièces incomplètes ignorées : {ref.ignores.join(", ")}.</div>}
      {cmp?.erreur && <div style={s.erreur}>{cmp.erreur}</div>}
      {r && (
        <div style={{ marginTop: 8, overflowX: "auto" }}>
          <table data-releve-comparaison-lignes={r.rows.length} style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead><tr>{["Pièce du rapport", "Pièce du plan", "Rapport (m²)", "Plan (m²)", "Écart (m²)", "Périmètre Δ (mm)", "Côtés", "Δ max côté (mm)", "Statut"]
              .map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>{r.rows.map((x) => (
              <tr key={`${x.plan}-${x.room}`}>
                <td style={td}>#{x.room}{x.plan !== "non indiqué" ? ` (plan ${x.plan})` : ""}</td><td style={td}>{x.profero_ref}</td>
                <td style={td}>{m2(x.area_ref_m2)}</td><td style={td}>{m2(x.area_profero_m2, 4)}</td><td style={td}>{signe(x.area_diff_m2, 4)}</td>
                <td style={td}>{signe(x.perimeter_diff_mm, 1)}</td><td style={td}>{x.edges_profero}/{x.edges_ref}</td><td style={td}>{m2(x.edge_max_diff_mm, 1)}</td>
                <td style={td}><Pastille couleur={x.status === "VALIDÉ" ? "#15803d" : "#e15a5a"}>{x.status === "VALIDÉ" ? "conforme" : "écart"}</Pastille></td>
              </tr>))}
              <tr><td style={{ ...td, fontWeight: 800 }} colSpan={2}>Total ({r.rows.length} pièces associées)</td>
                <td style={{ ...td, fontWeight: 800 }}>{m2(r.total.area_ref_m2)}</td><td style={{ ...td, fontWeight: 800 }}>{m2(r.total.area_profero_m2, 4)}</td>
                <td style={{ ...td, fontWeight: 800 }} data-releve-ecart-total={r.total.diff_m2}>{signe(r.total.diff_m2, 4)}</td><td style={td} colSpan={4}/></tr>
            </tbody>
          </table>
          <div style={{ color: T.textSub, marginTop: 6 }}>
            Tolérances : {m2(r.criteria.area_room_m2)} m² par pièce, {m2(r.criteria.area_total_m2)} m² au total, {m2(r.criteria.length_mm, 0)} mm par longueur.
            {r.unmatched_profero.length > 0 && <> Pièces du plan sans correspondant : {r.unmatched_profero.join(", ")}.</>}
            {r.unmatched_reference.length > 0 && <> Pièces du rapport sans correspondant : {r.unmatched_reference.map(([p, n]) => `#${n}`).join(", ")}.</>}
            {r.plan_issues.length > 0 && <> {r.plan_issues.join(" ; ")}.</>}
          </div>
        </div>)}
    </div>
  );
}
