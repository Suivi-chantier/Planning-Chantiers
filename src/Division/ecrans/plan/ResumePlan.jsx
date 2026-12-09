// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — résumé à côté du plan : surfaces par pièce et totale
// (moteur, jamais recalculées), enveloppe, contours non reconnus, contrôle de
// la géométrie et revue calculés par analyserPlan. Affichage seulement : la
// validation de la géométrie par l'utilisateur arrive à l'étape suivante.
// Une donnée absente s'affiche « inconnue ».
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { texteSurface } from "./affichagePlan.js";

function Ligne({ T, libelle, valeur, fort }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "3px 0", fontSize: 12.5, fontWeight: fort ? 800 : 400 }}>
      <span style={{ color: fort ? T.text : T.textSub }}>{libelle}</span><span style={{ textAlign: "right" }}>{valeur}</span>
    </div>
  );
}

function Titre({ T, children }) {
  return <div style={{ fontSize: 11, fontWeight: 800, color: T.textMuted, textTransform: "uppercase", letterSpacing: 0.5, margin: "12px 0 4px" }}>{children}</div>;
}

export default function ResumePlan({ T, s, resume, niveau }) {
  const inconnue = <span style={s.inconnu}>inconnue</span>;
  const surf = (v) => texteSurface(v) ?? inconnue;
  const r = resume;
  const rv = r.revue;
  const hsp = niveau?.hsp_m;
  return (
    <div data-plan-v2-resume="" style={{ fontSize: 12.5 }}>
      <Titre T={T}>Pièces ({r.pieces.length})</Titre>
      {r.pieces.length === 0 ? (
        <div style={{ ...s.vide, fontSize: 12.5 }}>Aucune pièce reconnue par l'import. Les contours fermés non reconnus sont listés plus bas.</div>
      ) : r.pieces.map((p) => <Ligne key={p.id} T={T} libelle={p.nom} valeur={<span data-plan-v2-surface={p.id}>{surf(p.surface)}</span>}/>)}
      <Ligne T={T} fort libelle="Surface totale des pièces"
        valeur={r.pieces.length === 0 ? <span style={s.inconnu}>aucune pièce</span>
          : r.surfaceTotale === null ? <span style={s.inconnu}>inconnue ({r.piecesSansSurface} pièce(s) sans surface)</span>
          : <span data-plan-v2-surface-totale="">{texteSurface(r.surfaceTotale)}</span>}/>
      <div style={{ fontSize: 11, color: T.textMuted }}>Surfaces au sol calculées par le moteur d'import.</div>
      {r.doublons.length > 0 && (
        <div data-plan-v2-doublons={r.doublons.length} style={{ color: "#b45309", fontWeight: 700, fontSize: 12, marginTop: 4 }}>
          {r.doublons.length} pièce(s) en double (même contour sur deux calques) : la surface totale les compte deux fois.
          Réimportez en ne déclarant qu'un seul de ces calques comme pièce.
        </div>
      )}

      <Titre T={T}>Enveloppe</Titre>
      {r.enveloppes.length === 0 ? <div style={s.inconnu}>non détectée</div>
        : r.enveloppes.map((e) => <Ligne key={e.id} T={T} libelle={`Emprise extérieure${e.groupe ? ` (${e.groupe})` : ""}`} valeur={surf(e.surface)}/>)}

      {r.contours.length > 0 && (<>
        <Titre T={T}>Contours fermés non reconnus ({r.contours.length})</Titre>
        <div style={{ fontSize: 11, color: T.textMuted, marginBottom: 2 }}>Classement inconnu : ce ne sont pas encore des pièces.</div>
        {r.contours.slice(0, 20).map((c) => <Ligne key={c.id} T={T} libelle={`${c.calque} · ${c.id}`} valeur={surf(c.surface)}/>)}
        {r.contours.length > 20 && <div style={s.vide}>… et {r.contours.length - 20} autre(s).</div>}
      </>)}

      <Titre T={T}>Éléments</Titre>
      <Ligne T={T} libelle="Murs (dont proposés)" valeur={`${r.murs} (${r.mursProposes})`}/>
      <Ligne T={T} libelle="Ouvertures (dont proposées)" valeur={`${r.ouvertures} (${r.ouverturesProposees})`}/>
      <Ligne T={T} libelle="Éléments de classement inconnu" valeur={r.inconnus}/>
      <Ligne T={T} libelle="Hauteur sous plafond du niveau" valeur={hsp === null || hsp === undefined ? inconnue : `${String(hsp).replace(".", ",")} m`}/>

      <Titre T={T}>Contrôle de la géométrie</Titre>
      {r.blocages === null ? <div style={s.inconnu}>inconnu (analyse indisponible)</div> : r.blocages.length === 0 ? (
        <div style={{ color: "#15803d", fontWeight: 700 }}>Aucun blocage détecté : la géométrie pourra être validée.</div>
      ) : (
        <div data-plan-v2-blocages={r.blocages.length}>
          <div style={{ color: "#b45309", fontWeight: 700 }}>Validation impossible en l'état ({r.blocages.length} blocage{r.blocages.length > 1 ? "s" : ""}) :</div>
          <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>{r.blocages.map((b) => <li key={b.code}>{b.message}</li>)}</ul>
        </div>
      )}
      <div style={{ fontSize: 11, color: T.textMuted, marginTop: 4 }}>Statut de la géométrie : <b>non validée</b>. La validation par l'utilisateur arrive à l'étape suivante.</div>

      <Titre T={T}>Revue (à confirmer)</Titre>
      {!rv ? <div style={s.inconnu}>inconnue (analyse indisponible)</div> : (<>
        <Ligne T={T} libelle="Éléments proposés à confirmer" valeur={rv.unconfirmed_count}/>
        <Ligne T={T} libelle="Murs de nature inconnue" valeur={`${rv.walls_structure_unknown.length} / ${rv.walls_total}`}/>
        <Ligne T={T} libelle="Ouvertures de type inconnu" valeur={rv.openings_type_unknown.length}/>
        <Ligne T={T} libelle="Pièces sans hauteur sous plafond" valeur={rv.rooms_without_ceiling_height.length}/>
        {r.inconnuesParametriques !== null && <Ligne T={T} libelle="Dimensions inconnues (préparation 3D)" valeur={r.inconnuesParametriques}/>}
      </>)}
    </div>
  );
}
