// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes : fiche d'un objet du plan (ObjectPanel
// de PropertiesPanel.tsx, Profero Plan) : classement, surface (moteur), nature
// structurelle d'un mur (porteur / non porteur / inconnu, cloison modifiable),
// confirmation d'un élément proposé, reclassement, contraintes rattachées
// (dont la hauteur sous plafond d'une pièce). « Porteur » n'est jamais déduit.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { BY_TYPE } from "../../regles/catalogue.js";
import { contraintesDe, statutMur } from "../../etat/operations.js";
import { texteSurface } from "../plan/affichagePlan.js";
import {
  LIBELLE_CONFIRMATION, LIBELLE_MUR, LIBELLE_OBJET, opCloisonModifiable, opConfirmerObjet, opNatureMur, opRattacher, opReclasser, typesRattachables,
} from "../../contraintes/outilsSaisie.js";
import { Champ, Ligne, Pastille, Section, champStyle, lienStyle } from "./uiContraintes.jsx";
import { VAR } from "../couleursPlan.js";

const CLASSEMENT = { IDENTIFIED: ["validated", "Confirmé"], PROPOSED: ["conditional", "Proposé — à confirmer"], UNKNOWN: ["unknown", "Inconnu"] };
const nombre = (v, d = 2) => (v === null || v === undefined ? null : Number(v).toFixed(d).replace(".", ","));

export default function FicheObjet({ T, s, etat, o, lectureSeule, onOps, onSelection, niveau }) {
  const [ajout, setAjout] = useState("");
  const p = o.properties || {};
  const ro = lectureSeule || o.locked;
  const rattachees = contraintesDe(etat, o.id).map(([id, c]) => ({ id, ...c }));
  const structure = rattachees.find((c) => c.type === "WALL_STRUCTURE");
  const statut = structure?.values?.status ?? "UNKNOWN";
  const modifiable = structure?.values?.modifiable;
  const ajoutables = typesRattachables(o, rattachees);
  const inconnu = (t = "inconnue") => <span style={s.inconnu}>{t}</span>;
  const [genre, texte] = CLASSEMENT[o.classification] || CLASSEMENT.UNKNOWN;
  const nom = o.element_type ? LIBELLE_OBJET[o.element_type] : p.role === "ENVELOPE" ? "Enveloppe" : "Élément non classé";
  const hsp = rattachees.find((c) => c.type === "CEILING_HEIGHT");
  return (
    <div data-plan-v2-fiche-objet={o.id}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800, fontSize: 15 }}>{nom} <span style={{ color: T.textMuted, fontSize: 11.5, fontWeight: 600 }}>· {o.id}</span></div>
        <span style={{ display: "inline-flex", gap: 4 }}><Pastille genre={genre}>{texte}</Pastille>{o.locked && <Pastille>🔒 verrouillé</Pastille>}</span>
      </div>
      <div style={{ margin: "6px 0" }}>
        {o.area_m2 != null && <Ligne T={T} libelle="Surface au sol"><b>{texteSurface(o.area_m2)}</b> <span style={{ color: T.textMuted }}>(calcul moteur)</span></Ligne>}
        {niveau?.libelle && <Ligne T={T} libelle="Niveau">{niveau.libelle}</Ligne>}
        {o.element_type === "WALL" && (<>
          <Ligne T={T} libelle="Nature structurelle"><Pastille genre={statutMur(etat, o.id) === "UNKNOWN" ? "unknown" : "info"}>{LIBELLE_MUR[statutMur(etat, o.id)]}</Pastille></Ligne>
          <Ligne T={T} libelle="Épaisseur">{nombre(p.thickness_m, 3) ? `${nombre(p.thickness_m, 3)} m` : inconnu()}</Ligne>
          <Ligne T={T} libelle="Cloison modifiable">{modifiable == null ? inconnu("inconnu") : modifiable ? "oui" : "non"}</Ligne>
        </>)}
        {o.element_type === "OPENING" && (<>
          <Ligne T={T} libelle="Largeur">{nombre(p.width_m) ? `${nombre(p.width_m)} m` : inconnu()}</Ligne>
          <Ligne T={T} libelle="Nature">porte ou fenêtre : {inconnu()}</Ligne>
        </>)}
        {o.element_type === "ROOM" && (<>
          <Ligne T={T} libelle="Hauteur sous plafond">{hsp?.values?.height_m != null ? `${nombre(hsp.values.height_m)} m` : inconnu()}
            {hsp && hsp.confirmation !== "CONFIRMED" ? ` (${LIBELLE_CONFIRMATION[hsp.confirmation].toLowerCase()})` : ""}</Ligne>
          <Ligne T={T} libelle="Contraintes associées">{rattachees.length || "aucune"}</Ligne>
        </>)}
        {p.geometry_error && <Ligne T={T} libelle="Erreur"><span style={{ color: VAR.etat.bloquant.texte, fontWeight: 700 }}>{p.geometry_error.message || p.geometry_error.code}</span></Ligne>}
      </div>

      {o.element_type === "WALL" && (
        <fieldset disabled={ro} data-plan-v2-nature-mur={o.id} style={{ border: `1px solid ${T.border}`, borderRadius: 10, padding: "6px 10px", margin: "6px 0" }}>
          <legend style={{ fontSize: 12, fontWeight: 800 }}>Nature structurelle</legend>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
            {["BEARING", "NON_BEARING", "UNKNOWN"].map((k) => (
              <label key={k} style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                <input type="radio" name={`mur-${o.id}`} checked={statut === k} onChange={() => onOps([opNatureMur(o.id, k)])}/> {LIBELLE_MUR[k]}
              </label>
            ))}
          </div>
          <Champ T={T} libelle="Cloison modifiable">
            <select aria-label="Cloison modifiable" value={modifiable == null ? "" : String(modifiable)} style={champStyle(T)}
              onChange={(e) => onOps([opCloisonModifiable(o.id, e.target.value, statut)])}>
              <option value="">inconnu</option><option value="true">oui</option><option value="false">non</option>
            </select>
          </Champ>
          <div style={{ fontSize: 11, color: T.textMuted }}>« Porteur » n'est jamais déduit : seule votre saisie ou une étude le qualifie.</div>
        </fieldset>
      )}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "6px 0" }}>
        {o.classification === "PROPOSED" && o.element_type && (
          <button type="button" disabled={ro} onClick={() => onOps([opConfirmerObjet(o.id)])} style={s.boutonPrincipal(!ro)}>Confirmer « {LIBELLE_OBJET[o.element_type]} »</button>
        )}
        <select aria-label="Reclasser" value="" disabled={ro} style={{ ...champStyle(T), width: "auto" }}
          onChange={(e) => e.target.value && onOps([opReclasser(o.id, e.target.value)])}>
          <option value="">Reclasser…</option>
          {Object.entries(LIBELLE_OBJET).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          <option value="NONE">Aucun de ces types</option>
        </select>
      </div>

      {(rattachees.length > 0 || ajoutables.length > 0) && (
        <Section T={T} titre="Contraintes rattachées" compte={<span style={{ fontSize: 11, color: T.textMuted }}>{rattachees.length}</span>}>
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12.5 }}>
            {rattachees.map((c) => (
              <li key={c.id}><button type="button" style={lienStyle} onClick={() => onSelection(c.id)}>{BY_TYPE[c.type]?.label ?? c.type}</button> — {LIBELLE_CONFIRMATION[c.confirmation]}</li>
            ))}
          </ul>
          {ajoutables.length > 0 && (
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
              <select aria-label="Ajouter une contrainte rattachée" value={ajout} disabled={ro} onChange={(e) => setAjout(e.target.value)} style={champStyle(T)}>
                <option value="">Ajouter…</option>
                {ajoutables.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
              </select>
              <button type="button" disabled={ro || !ajout} onClick={() => { onOps([opRattacher(o.id, ajout)]); setAjout(""); }} style={s.bouton(!ro && !!ajout)}>Ajouter</button>
            </div>
          )}
        </Section>
      )}
      <Section T={T} titre="Informations avancées" ouverte={false}>
        <Ligne T={T} libelle="Identifiant stable"><code>{o.id}</code></Ligne>
        <Ligne T={T} libelle="Calque DXF"><code>{o.layer}</code></Ligne>
        <Ligne T={T} libelle="Primitive">{o.kind}</Ligne>
        <Ligne T={T} libelle="Origine du classement">{o.classification_source}</Ligne>
        {p.plan_group && <Ligne T={T} libelle="Plan (import)">{p.plan_group}</Ligne>}
      </Section>
    </div>
  );
}
