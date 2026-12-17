// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — résumé à côté du plan : surfaces par pièce et totale
// (moteur, jamais recalculées), enveloppe, contours non reconnus, contrôle de
// la géométrie et revue calculés par analyserPlan. Affichage seulement : la
// validation de la géométrie se fait sous le plan (BlocNiveauPlan.jsx).
// Une donnée absente s'affiche « inconnue ».
// Projet plan-decoupe-premiers-retours, tâche 1 :
//   - pièces nommées par nomsPieces.mjs (« Pièce à définir 2 ») ;
//   - fiche de l'élément sélectionné EN HAUT de la colonne (`fiche`) ;
//   - sélection synchronisée : la ligne de l'élément choisi sur le plan est
//     surlignée (`actives`) et amenée en vue ; cliquer une ligne (pièce,
//     contour, enveloppe, doublon) sélectionne et centre l'élément (`onChoisir`) ;
//     un mur ou une ouverture surligne sa catégorie ;
//   - relevé iMapper : contours des calques doublons (A-AREA…) regroupés dans
//     une ligne repliable « N doublons iMapper ignorés » ;
//   - hauteurs : « N pièces à la hauteur du niveau (2,67 m) » au lieu de
//     « Pièces sans hauteur sous plafond N » (compteHauteurs).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useRef } from "react";
import { texteSurface } from "./affichagePlan.js";
import { compteHauteurs } from "../contraintes/hauteursPieces.js";
import { nomElement } from "../nomsPieces.js";
import { useNomsPdf } from "./pdfPlanContexte.js";
import { VAR } from "../couleursPlan.js";

function Ligne({ T, libelle, valeur, fort, cle = null, active = false, onChoisir = null, refActive = null }) {
  const contenu = (<>
    <span style={{ color: fort || active ? T.text : T.textSub, fontWeight: active ? 800 : undefined, textAlign: "left" }}>{libelle}</span>
    <span style={{ textAlign: "right" }}>{valeur}</span>
  </>);
  const style = { display: "flex", justifyContent: "space-between", gap: 8, padding: "4px 4px", fontSize: 13, fontWeight: fort ? 800 : 400, width: "100%",
    borderRadius: 8, borderTop: 0, borderRight: 0, borderBottom: 0, borderLeft: `2px solid ${active ? VAR.accent.texte : "transparent"}`,
    background: active ? VAR.accent.fond20 : "transparent", boxSizing: "border-box" };
  const attrs = { "data-plan-v2-ligne": cle ?? undefined, "aria-current": active ? "true" : undefined, ref: active ? refActive : undefined };
  if (!onChoisir) return <div {...attrs} style={style}>{contenu}</div>;
  return (
    <button type="button" {...attrs} onClick={() => onChoisir(cle)} title="Sélectionner et centrer sur le plan"
      style={{ ...style, color: "inherit", fontFamily: "inherit", cursor: "pointer" }}>{contenu}</button>
  );
}

function Titre({ T, children }) {
  return <div style={{ fontSize: 12, fontWeight: 800, color: T.textSub, textTransform: "uppercase", letterSpacing: 0.5, margin: "12px 0 4px" }}>{children}</div>;
}

/**
 * actives : Set des clés de lignes à surligner (identifiants, « murs », « ouvertures ») ;
 * defiler : vrai si la sélection vient du plan (la ligne est amenée en vue) ; fiche : fiche de l'élément choisi.
 */
export default function ResumePlan({ T, s, resume, niveau, etat = null, actives = null, defiler = false, onChoisir = null, fiche = null }) {
  const inconnue = <span style={s.inconnu}>inconnue</span>;
  const surf = (v) => texteSurface(v) ?? inconnue;
  const r = resume;
  const rv = r.revue;
  const hsp = niveau?.hsp_m;
  const refActive = useRef(null);
  const est = (cle) => !!actives?.has(cle);
  const lien = { T, onChoisir, refActive };
  const doublonActif = (r.doublonsImapper || []).some((d) => est(d.id));
  useEffect(() => {
    if (defiler) refActive.current?.scrollIntoView?.({ block: "nearest" });
  }, [actives, defiler]);
  const noms = useNomsPdf();
  const nom = (id) => (etat ? nomElement(etat, id, { noms }) : id);
  return (
    <div data-plan-v2-resume="" style={{ fontSize: 13 }}>
      {fiche}
      <Titre T={T}>Pièces ({r.pieces.length})</Titre>
      {r.pieces.length === 0 ? (
        <div style={{ ...s.vide, fontSize: 13 }}>Aucune pièce reconnue par l'import. Les contours fermés non reconnus sont listés plus bas.</div>
      ) : r.pieces.map((p) => <Ligne key={p.id} {...lien} cle={p.id} active={est(p.id)} libelle={p.nom} valeur={<span data-plan-v2-surface={p.id}>{surf(p.surface)}</span>}/>)}
      <Ligne T={T} fort libelle="Surface totale des pièces"
        valeur={r.pieces.length === 0 ? <span style={s.inconnu}>aucune pièce</span>
          : r.surfaceTotale === null ? <span style={s.inconnu}>inconnue ({r.piecesSansSurface} pièce(s) sans surface)</span>
          : <span data-plan-v2-surface-totale="">{texteSurface(r.surfaceTotale)}</span>}/>
      <div style={{ fontSize: 12, color: T.textSub }}>Surfaces au sol calculées par le moteur d'import.</div>
      {r.doublons.length > 0 && (
        <div data-plan-v2-doublons={r.doublons.length} style={{ ...s.reserve, fontSize: 12, marginTop: 4 }}>
          {r.doublons.length} pièce(s) en double (même contour sur deux calques) : la surface totale les compte deux fois.
          Réimportez en ne déclarant qu'un seul de ces calques comme pièce.
        </div>
      )}
      {r.doublonsImapper?.length > 0 && (
        <details data-plan-v2-doublons-imapper={r.doublonsImapper.length} open={doublonActif || undefined} style={{ fontSize: 12, color: T.textSub, marginTop: 4 }}>
          <summary style={{ cursor: "pointer" }}>{r.doublonsImapper.length} doublon{r.doublonsImapper.length > 1 ? "s" : ""} iMapper ignoré{r.doublonsImapper.length > 1 ? "s" : ""}</summary>
          <div style={{ marginTop: 4 }}>iMapper exporte chaque pièce deux fois (calques {[...new Set(r.doublonsImapper.map((d) => d.calque))].join(", ")}) : ces contours ne sont ni des pièces, ni à reclasser.</div>
          {r.doublonsImapper.map((d) => (
            <Ligne key={d.id} {...lien} cle={d.id} active={est(d.id)} libelle={`${nom(d.id)}${d.piece ? ` — même contour que ${d.piece}` : ""}`} valeur={surf(d.surface)}/>
          ))}
        </details>
      )}

      <Titre T={T}>Enveloppe</Titre>
      {r.enveloppes.length === 0 ? <div style={s.inconnu}>non détectée</div>
        : r.enveloppes.map((e) => <Ligne key={e.id} {...lien} cle={e.id} active={est(e.id)} libelle={`Emprise extérieure${e.groupe ? ` (${e.groupe})` : ""}`} valeur={surf(e.surface)}/>)}

      {r.contours.length > 0 && (<>
        <Titre T={T}>Contours fermés non reconnus ({r.contours.length})</Titre>
        <div style={{ fontSize: 12, color: T.textSub, marginBottom: 2 }}>Classement inconnu : ce ne sont pas encore des pièces.</div>
        {r.contours.slice(0, 20).map((c) => <Ligne key={c.id} {...lien} cle={c.id} active={est(c.id)} libelle={nom(c.id)} valeur={surf(c.surface)}/>)}
        {r.contours.length > 20 && <div style={s.vide}>… et {r.contours.length - 20} autre(s).</div>}
      </>)}

      <Titre T={T}>Éléments</Titre>
      <Ligne T={T} cle="murs" active={est("murs")} refActive={refActive} libelle="Murs (dont proposés)" valeur={`${r.murs} (${r.mursProposes})`}/>
      <Ligne T={T} cle="ouvertures" active={est("ouvertures")} refActive={refActive} libelle="Ouvertures (dont proposées)" valeur={`${r.ouvertures} (${r.ouverturesProposees})`}/>
      <Ligne T={T} libelle="Éléments de classement inconnu" valeur={r.inconnus}/>
      <Ligne T={T} libelle="Hauteur sous plafond du niveau" valeur={hsp === null || hsp === undefined ? inconnue : `${String(hsp).replace(".", ",")} m`}/>

      <Titre T={T}>Contrôle de la géométrie</Titre>
      {r.blocages === null ? <div style={s.inconnu}>inconnu (analyse indisponible)</div> : r.blocages.length === 0 ? (
        <div style={{ ...s.succes, fontSize: "inherit" }}>Aucun blocage détecté : la géométrie pourra être validée.</div>
      ) : (
        <div data-plan-v2-blocages={r.blocages.length}>
          <div style={{ ...s.reserve, fontSize: "inherit" }}>Validation impossible en l'état ({r.blocages.length} blocage{r.blocages.length > 1 ? "s" : ""}) :</div>
          <ul style={{ margin: "4px 0 0 16px", padding: 0 }}>{r.blocages.map((b) => <li key={b.code}>{b.message}</li>)}</ul>
        </div>
      )}
      <div style={{ fontSize: 12, color: T.textSub, marginTop: 4 }}>Statut et validation : « Valider la géométrie », sous le plan.</div>

      <Titre T={T}>Revue (à confirmer)</Titre>
      {!rv ? <div style={s.inconnu}>inconnue (analyse indisponible)</div> : (<>
        <Ligne T={T} libelle="Éléments proposés à confirmer" valeur={rv.unconfirmed_count}/>
        <Ligne T={T} libelle="Murs de nature inconnue" valeur={`${rv.walls_structure_unknown.length} / ${rv.walls_total}`}/>
        <Ligne T={T} libelle="Ouvertures de type inconnu" valeur={rv.openings_type_unknown.length}/>
        {compteHauteurs({ nbPieces: r.pieces.length, sansHauteurPropre: rv.rooms_without_ceiling_height.length, niveau }).map((h) => (
          <div key={h.cle} data-plan-v2-hauteurs={h.cle} style={{ padding: "4px 4px", fontSize: 13, color: h.cle === "non_mesuree" ? T.textSub : T.text,
            fontStyle: h.cle === "non_mesuree" ? "italic" : undefined }}>Hauteurs : {h.texte}</div>
        ))}
        {r.inconnuesParametriques !== null && <Ligne T={T} libelle="Dimensions inconnues (préparation 3D)" valeur={r.inconnuesParametriques}/>}
      </>)}
    </div>
  );
}
