// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — fiche de l'élément sélectionné sur le plan (affichage ;
// une donnée absente s'écrit « inconnu »). Projet plan-decoupe-premiers-retours,
// tâche 1 : nom lisible (« Pièce à définir 2 », « Mur 27 » : nomsPieces.mjs) ;
// calque et identifiant seulement dans « Détails techniques ». Onglet Plan : la
// fiche s'affiche en haut de la colonne de droite (ResumePlan.jsx) ; ailleurs
// (Découpe, Usages, Relevé technique) sous le plan, comme avant.
// `onRetirerPiece(id)` (facultatif) : bouton « Ce n'est pas une pièce » — même
// opération que « Reclasser… › Aucun de ces types » de la fiche des Contraintes
// (classify, annulable avec « Annuler »).
// Tâche 4 : `recouvrements` ([{ autre, nom, texte, a, b }]) : pièces que celle-ci
// recouvre, chacune avec « Corriger le recouvrement » (`onCorrigerRecouvrement`) ;
// contour corrigé ou pièce créée dans l'application : dit tel quel.
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { X } from "lucide-react";
import { Icon } from "../../../ui";
import { texteSurface } from "./affichagePlan.js";
import DetailsTechniques from "../DetailsTechniques.jsx";
import { VAR } from "../couleursPlan.js";
import { CLASSEMENTS, NATURES_MUR } from "../vocabulaire.js";
import { AIDE_RETIRER_PIECE } from "../nomsPieces.js";
import { texteCorrectionContour } from "./correctionsRecouvrement.js";


export default function FicheElement({ T, o, nom, onFermer = null, onRetirerPiece = null, occupe = false, haut = false, recouvrements = [], onCorrigerRecouvrement = null }) {
  if (!o) return null;
  const p = o.properties || {};
  const ligne = (k, v) => (<div style={{ display: "flex", gap: 8 }}><span style={{ color: T.textSub, minWidth: 120 }}>{k}</span><span>{v}</span></div>);
  const inconnu = <span style={{ color: T.textSub, fontStyle: "italic" }}>inconnu</span>;
  const piece = o.element_type === "ROOM";
  const correction = texteCorrectionContour(o);
  return (
    <div data-plan-v2-fiche={o.id} data-plan-v2-fiche-haut={haut ? "" : undefined}
      style={{ fontSize: 13, padding: "8px 8px", border: `1px solid ${VAR.accent.texte}`, borderRadius: 10, marginTop: haut ? 0 : 8, marginBottom: haut ? 8 : 0 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-start", marginBottom: 4 }}>
        <div style={{ fontWeight: 800, fontSize: 14, flex: 1 }} data-plan-v2-fiche-nom="">{nom}</div>
        {onFermer && <button type="button" onClick={onFermer} aria-label="Fermer la fiche" title="Fermer la fiche"
          style={{ border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, borderRadius: 8, minHeight: 32, minWidth: 32, cursor: "pointer" }}><Icon as={X} size={13}/></button>}
      </div>
      {ligne("Classement", CLASSEMENTS[o.classification] || inconnu)}
      {o.kind === "POLYGON" && ligne("Surface (moteur)", texteSurface(o.area_m2) ?? inconnu)}
      {o.element_type === "WALL" && ligne("Épaisseur", p.thickness_m != null ? `${String(p.thickness_m).replace(".", ",")} m` : inconnu)}
      {o.element_type === "WALL" && ligne("Nature du mur", p.structural_status && p.structural_status !== "UNKNOWN" ? (NATURES_MUR[p.structural_status] ?? p.structural_status) : inconnu)}
      {correction && ligne("Contour", <span data-plan-v2-fiche-correction="">{correction}</span>)}
      {piece && recouvrements.map((r) => (
        <div key={r.autre} data-plan-v2-fiche-recouvrement={r.autre} style={{ marginTop: 4, color: VAR.etat.bloquant.texte }}>
          <b>Recouvre {r.nom} sur {r.texte}.</b>
          {onCorrigerRecouvrement && <button type="button" onClick={() => onCorrigerRecouvrement(r)} style={{ marginLeft: 8, border: `1px solid ${T.border}`, background: "transparent",
            color: T.text, borderRadius: 8, minHeight: 32, padding: "4px 8px", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700 }}>Corriger le recouvrement</button>}
        </div>
      ))}
      {p.plan_group && ligne("Plan", p.plan_group)}
      {p.text && ligne("Texte", p.text)}
      {p.geometry_error && ligne("Contour", <span style={{ color: VAR.etat.bloquant.texte, fontWeight: 700 }}>invalide — {p.geometry_error.message || p.geometry_error.code}</span>)}
      {piece && onRetirerPiece && (
        <div style={{ marginTop: 8 }}>
          <button type="button" disabled={occupe} onClick={() => onRetirerPiece(o.id)} data-plan-v2-retirer-piece={o.id}
            style={{ border: `1px solid ${T.border}`, background: "transparent", color: T.text, borderRadius: 8, minHeight: 32, padding: "4px 8px",
              cursor: occupe ? "wait" : "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700 }}>Ce n'est pas une pièce</button>
          <div style={{ fontSize: 12, color: T.textSub, marginTop: 4 }}>{AIDE_RETIRER_PIECE}</div>
        </div>
      )}
      <DetailsTechniques T={T}>
        <span>Identifiant : {o.id}</span>
        <span>Calque du fichier : {o.layer || (p.correction_contour?.creee ? "aucun (pièce créée dans l'application)" : "inconnu")}</span>
      </DetailsTechniques>
    </div>
  );
}
