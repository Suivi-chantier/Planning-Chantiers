// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes : fiche d'un objet du plan (ObjectPanel
// de PropertiesPanel.tsx, Profero Plan) : classement, surface (moteur), nature
// structurelle d'un mur (porteur / non porteur / inconnu, cloison modifiable),
// confirmation d'un élément proposé, reclassement, contraintes rattachées
// (dont la hauteur sous plafond d'une pièce). « Porteur » n'est jamais déduit.
// Tâche 1 du projet plan-decoupe-premiers-retours : nom lisible (nomsPieces.mjs) ;
// « Ce n'est pas une pièce » : la même opération que « Reclasser… › Aucun de ces
// types » (classify), en un geste, avec confirmation ; annulable (« Annuler »).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { libelleEquipement } from "../vocabulaire.js";
import { contraintesDe, statutMur } from "../../etat/operations.js";
import { texteSurface } from "../plan/affichagePlan.js";
import {
  LIBELLE_CONFIRMATION, LIBELLE_MUR, LIBELLE_OBJET, opCloisonModifiable, opConfirmerObjet, opNatureMur, opRattacher, opReclasser, typesRattachables,
} from "../../contraintes/outilsSaisie.js";
import { Champ, Ligne, Pastille, Section, champStyle, lienStyle } from "./uiContraintes.jsx";
import { VAR } from "../couleursPlan.js";
import { AIDE_RETIRER_PIECE, nomElement } from "../nomsPieces.js";
import { useNomsPdf } from "../plan/pdfPlanContexte.js";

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
  const noms = useNomsPdf();
  const nom = o.element_type ? nomElement(etat, o.id, { noms }) || LIBELLE_OBJET[o.element_type] : p.role === "ENVELOPE" ? "Enveloppe" : "Élément non classé";
  const retirer = () => window.confirm(`« ${nom} » n'est pas une pièce ?\nElle sort de la liste des pièces. Annulable avec « Annuler ».`) && onOps([opReclasser(o.id, "NONE")]);
  const hsp = rattachees.find((c) => c.type === "CEILING_HEIGHT");
  return (
    <div data-plan-v2-fiche-objet={o.id}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ fontWeight: 800, fontSize: 15 }}>{nom}</div>
        <span style={{ display: "inline-flex", gap: 4 }}><Pastille genre={genre}>{texte}</Pastille>{o.locked && <Pastille>🔒 verrouillé</Pastille>}</span>
      </div>
      <div style={{ margin: "8px 0" }}>
        {o.area_m2 != null && <Ligne T={T} libelle="Surface au sol"><b>{texteSurface(o.area_m2)}</b> <span style={{ color: T.textSub }}>(calcul moteur)</span></Ligne>}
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
        <fieldset disabled={ro} data-plan-v2-nature-mur={o.id} style={{ border: `1px solid ${T.border}`, borderRadius: 10, padding: "8px 8px", margin: "8px 0" }}>
          <legend style={{ fontSize: 12, fontWeight: 800 }}>Nature structurelle</legend>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 13 }}>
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
          <div style={{ fontSize: 12, color: T.textSub }}>« Porteur » n'est jamais déduit : seule votre saisie ou une étude le qualifie.</div>
        </fieldset>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0" }}>
        {o.classification === "PROPOSED" && o.element_type && (
          <button type="button" disabled={ro} onClick={() => onOps([opConfirmerObjet(o.id)])} style={s.boutonPrincipal(!ro)}>Confirmer « {LIBELLE_OBJET[o.element_type]} »</button>
        )}
        {o.element_type === "ROOM" && (
          <button type="button" disabled={ro} onClick={retirer} data-plan-v2-retirer-piece={o.id} title={AIDE_RETIRER_PIECE} style={s.bouton(!ro)}>Ce n'est pas une pièce</button>
        )}
        <select aria-label="Reclasser" value="" disabled={ro} style={{ ...champStyle(T), width: "auto" }}
          onChange={(e) => e.target.value && onOps([opReclasser(o.id, e.target.value)])}>
          <option value="">Reclasser…</option>
          {Object.entries(LIBELLE_OBJET).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          <option value="NONE">Aucun de ces types</option>
        </select>
      </div>

      {(rattachees.length > 0 || ajoutables.length > 0) && (
        <Section T={T} titre="Contraintes rattachées" compte={<span style={{ fontSize: 12, color: T.textSub }}>{rattachees.length}</span>}>
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 13 }}>
            {rattachees.map((c) => (
              <li key={c.id}><button type="button" style={lienStyle} onClick={() => onSelection(c.id)}>{libelleEquipement(c.type) ?? c.type}</button> — {LIBELLE_CONFIRMATION[c.confirmation]}</li>
            ))}
          </ul>
          {ajoutables.length > 0 && (
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <select aria-label="Ajouter une contrainte rattachée" value={ajout} disabled={ro} onChange={(e) => setAjout(e.target.value)} style={champStyle(T)}>
                <option value="">Ajouter…</option>
                {ajoutables.map((t) => <option key={t.type} value={t.type}>{libelleEquipement(t.type) ?? t.label}</option>)}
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
