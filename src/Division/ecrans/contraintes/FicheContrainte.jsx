// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes : fiche d'une contrainte (ConstraintPanel
// de PropertiesPanel.tsx, Profero Plan) : valeurs du référentiel (un champ vide
// reste « inconnu », aucune valeur supposée), confirmation, existant / projeté,
// position d'un élément ponctuel (x, y en m), suppression (annulable).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useState } from "react";
import { BY_TYPE, CATEGORIES } from "../../regles/catalogue.js";
import { libelleEquipement, symboleEquipement } from "../vocabulaire.js";
import {
  LIBELLE_CONFIRMATION, LIBELLE_EXISTENCE, STYLE_CATEGORIE, opConfirmation, opDeplacer, opExistence, opSupprimer, opValeurs, saisieInvalide, texteSaisie,
} from "../../contraintes/outilsSaisie.js";
import { Champ, Ligne, Pastille, Section, champStyle, lienStyle } from "./uiContraintes.jsx";

const GENRE_CONF = { CONFIRMED: "validated", OBSERVED: "conditional", PROPOSED: "conditional", UNKNOWN: "unknown" };
const LIB_OPTION = (o) => (o === "true" ? "oui" : o === "false" ? "non" : o);

function Position({ T, s, c, ro, onOps }) {
  const g = c.geometry;
  const [x, setX] = useState("");
  const [y, setY] = useState("");
  useEffect(() => { if (g?.type === "Point") { setX(String(g.coordinates[0])); setY(String(g.coordinates[1])); } }, [c]); // eslint-disable-line react-hooks/exhaustive-deps
  if (g?.type !== "Point") return null;
  const nx = Number(x.replace(",", ".")), ny = Number(y.replace(",", "."));
  const inchange = nx === g.coordinates[0] && ny === g.coordinates[1];
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }} data-plan-v2-position={c.id}>
      <Champ T={T} libelle="x (m)"><input aria-label="Position x" value={x} disabled={ro} onChange={(e) => setX(e.target.value)} style={{ ...champStyle(T), width: 90 }}/></Champ>
      <Champ T={T} libelle="y (m)"><input aria-label="Position y" value={y} disabled={ro} onChange={(e) => setY(e.target.value)} style={{ ...champStyle(T), width: 90 }}/></Champ>
      <button type="button" disabled={ro || !Number.isFinite(nx) || !Number.isFinite(ny) || inchange} onClick={() => onOps([opDeplacer(c.id, x, y)])}
        style={{ ...s.boutonDiscret, marginBottom: 8 }}>Déplacer</button>
    </div>
  );
}

export default function FicheContrainte({ T, s, c, lectureSeule, onOps, onSelection }) {
  const t = BY_TYPE[c.type];
  const champs = t?.fields ?? [];
  const [saisie, setSaisie] = useState({});
  useEffect(() => { setSaisie(Object.fromEntries(champs.map((f) => [f.name, texteSaisie(c.values?.[f.name])]))); }, [c]); // eslint-disable-line react-hooks/exhaustive-deps
  const ro = lectureSeule || c.locked;
  const st = STYLE_CATEGORIE[c.category] || STYLE_CATEGORIE.GEOMETRY;
  const invalide = saisieInvalide(c.type, saisie);
  return (
    <div data-plan-v2-fiche-contrainte={c.id}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800, fontSize: 15 }}>
          <span style={{ color: st.couleur, border: `1px solid ${st.couleur}`, borderRadius: 4, padding: "0 4px", fontSize: 12, marginRight: 8 }}>{symboleEquipement(c.type)}</span>{libelleEquipement(c.type) ?? c.type}
        </div>
        <Pastille genre={GENRE_CONF[c.confirmation]}>{LIBELLE_CONFIRMATION[c.confirmation]}</Pastille>
      </div>
      <div style={{ fontSize: 12, color: T.textSub, margin: "4px 0" }}>{CATEGORIES[c.category] ?? c.category}{t?.notes ? ` · ${t.notes}` : ""}</div>
      {c.target_stable_id && <div style={{ fontSize: 13 }}>Rattachée à <button type="button" style={lienStyle} onClick={() => onSelection(c.target_stable_id)}>l'objet cible</button></div>}
      <Position T={T} s={s} c={c} ro={ro} onOps={onOps}/>
      <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: "8px 0" }}>
        {champs.map((f) => (
          <Champ key={f.name} T={T} libelle={`${f.label}${f.unit ? ` (${f.unit})` : ""}`}>
            {f.kind === "enum" || f.kind === "bool" ? (
              <select aria-label={f.label} value={saisie[f.name] ?? ""} onChange={(e) => setSaisie({ ...saisie, [f.name]: e.target.value })} style={champStyle(T)}>
                <option value="">inconnu</option>
                {(f.kind === "bool" ? ["true", "false"] : f.options).map((o) => <option key={o} value={o}>{LIB_OPTION(o)}</option>)}
              </select>
            ) : (
              <input aria-label={f.label} inputMode={f.kind === "number" ? "decimal" : "text"} placeholder="inconnu" value={saisie[f.name] ?? ""}
                onChange={(e) => setSaisie({ ...saisie, [f.name]: e.target.value })} style={champStyle(T)}/>
            )}
          </Champ>
        ))}
        {champs.length > 0 && (
          <button type="button" disabled={ro || invalide} onClick={() => onOps([opValeurs(c.id, c.type, saisie)])} style={s.boutonPrincipal(!ro && !invalide)}>Enregistrer les valeurs</button>
        )}
        {invalide && <div style={{ ...s.erreur, fontSize: 12 }}>Valeur numérique invalide.</div>}
        <div style={{ fontSize: 12, color: T.textSub, margin: "4px 0 8px" }}>Un champ vide reste « inconnu » : aucune valeur n'est supposée.</div>
        <Champ T={T} libelle="Confirmation">
          <select aria-label="Confirmation" value={c.confirmation} onChange={(e) => onOps([opConfirmation(c.id, e.target.value)])} style={champStyle(T)}>
            {Object.entries(LIBELLE_CONFIRMATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Champ>
        {t?.has_existence && (
          <Champ T={T} libelle="Existant / projeté">
            <select aria-label="Existant ou projeté" value={c.existence} onChange={(e) => onOps([opExistence(c.id, e.target.value)])} style={champStyle(T)}>
              {Object.entries(LIBELLE_EXISTENCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Champ>
        )}
        <button type="button" onClick={() => window.confirm("Supprimer cette contrainte ? (annulable)") && onOps([opSupprimer(c.id)])}
          style={{ ...s.boutonDiscret, color: s.etats.bloquant.texte, borderColor: s.etats.bloquant.bord }}>Supprimer la contrainte</button>
      </fieldset>
      <Section T={T} titre="Informations avancées" ouverte={false}>
        <Ligne T={T} libelle="Identifiant stable"><code>{c.id}</code></Ligne>
        <Ligne T={T} libelle="Type"><code>{c.type}</code></Ligne>
        <Ligne T={T} libelle="Origine">{c.origin}</Ligne>
        <Ligne T={T} libelle="Géométrie">{c.geometry?.type ?? "rattachée à un objet"}</Ligne>
      </Section>
    </div>
  );
}
