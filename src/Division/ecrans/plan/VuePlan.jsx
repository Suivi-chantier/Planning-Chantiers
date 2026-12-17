// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — vue d'un plan : dessin (PlanKonva) et résumé à côté
// (ResumePlan). Analyse par le moteur (analyserPlan) sur l'état du plan ;
// aucun accès à la base : utilisable avec un état enregistré ou fraîchement
// importé. `panneau({ analyse, mesure })` (facultatif) : ce qui s'affiche sous
// le plan avec la même analyse et la dernière mesure (BlocNiveauPlan), plus les
// contours invalides à corriger et `localiser(id)` (sélection + zoom sur le plan).
// Projet plan-decoupe-premiers-retours, tâche 1 : sélection partagée entre le
// plan et la colonne de droite (ligne surlignée, fiche en haut de la colonne) ;
// `demande` (barre d'avancement, « Voir les pièces qui se recouvrent ») :
// { type: "localiser", ids, message, aide, n } met en évidence les pièces en
// cause et cadre le plan dessus ; `onRetirerPiece(id)` : « Ce n'est pas une pièce ».
// Tâche 2 : PDF iMapper du niveau (PdfPlanContexte, fourni par PanneauPlan) :
// pièces nommées « Pièce N », photos de la pièce choisie sous sa fiche.
// Tâche 4 : pièces qui se recouvrent signalées dès l'import (bandeau au-dessus
// du plan, même bouton que la barre d'avancement) ; « Voir les pièces qui se
// recouvrent » ou la fiche d'une des pièces ouvre les corrections
// (CorrectionRecouvrement.jsx) en haut de la colonne ; aperçu dessiné sur le
// plan ; `onCorriger(option)` (PanneauPlan) enregistre la correction choisie.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useRef, useState } from "react";
import { analyserPlan } from "../../import/importDxf.js";
import { niveauMoteur } from "./importPlan.js";
import { resumePlan, calqueDe } from "./affichagePlan.js";
import PlanKonva from "./PlanKonva.jsx";
import ResumePlan from "./ResumePlan.jsx";
import FicheElement from "./FicheElement.jsx";
import { contoursInvalides } from "../../niveaux/niveaux.js";
import { nomElement } from "../nomsPieces.js";
import { VAR } from "../couleursPlan.js";
import { useEcranEtroit } from "../useEcranEtroit.js";
import { prendreDemande } from "../etude/demandesEtude.js";
import { useRapprochementPdf } from "./pdfPlanContexte.js";
import { photosPiecePlan } from "./pdfImapperPlan.js";
import PhotosPiece from "./PhotosPiece.jsx";
import CorrectionRecouvrement from "./CorrectionRecouvrement.jsx";
import CoucheCorrection from "./CoucheCorrection.jsx";
import { environ, pairesRecouvrement, recouvrementsPiece } from "./correctionsRecouvrement.js";
import { ACTION_CHEVAUCHEMENT } from "../etude/blocagesActions.js";

/** Clés des lignes de la colonne de droite à surligner pour une sélection (mur → « murs », ouverture → « ouvertures »). */
function lignesActives(etat, ids) {
  const out = new Set();
  for (const id of ids) {
    const o = etat?.objects?.[id];
    if (!o) continue;
    const c = calqueDe(o);
    out.add(c === "murs" || c === "ouvertures" ? c : id);
  }
  return out;
}

/** Vue du plan (affichage + résumé) : utilisable hors base (page de démonstration, tests). */
export default function VuePlan({ T, s, etat, niveau, version = 1, cleCadrage = "", panneau = null, demande = null, onRetirerPiece = null, occupe = false,
  onCorriger = null }) {
  const [mesure, setMesure] = useState(null);
  const [focus, setFocus] = useState(null);
  const [selection, setSelection] = useState({ id: null, source: null });
  const [surlignes, setSurlignes] = useState(null); // { ids, message, aide } : pièces mises en évidence (blocage)
  const [correction, setCorrection] = useState(null); // { a, b, surface_m2 } : paire en cours de correction
  const [apercu, setApercu] = useState(null); // pièces de l'aperçu de la correction choisie (dessinées sur le plan)
  const etroit = useEcranEtroit(); // téléphone : la colonne passe sous le plan, la fiche suit le plan (pas de défilement automatique)
  const refPlan = useRef(null); // « Voir les pièces qui se recouvrent » : le plan est amené en vue
  const analyse = useMemo(() => {
    try { return analyserPlan(etat, niveauMoteur(niveau, version)); } catch (e) { return null; }
  }, [etat, niveau, version]);
  const pdf = useRapprochementPdf();
  const noms = pdf?.avecPdf ? pdf.noms : null;
  const resume = useMemo(() => resumePlan(etat, analyse, { noms }), [etat, analyse, noms]);
  const contours = useMemo(() => contoursInvalides(etat), [etat]);
  const paires = useMemo(() => pairesRecouvrement(etat), [etat]);
  const nom = (id) => nomElement(etat, id, { noms });
  const localiser = (id) => { setSelection({ id, source: "liste" }); setFocus({ id, n: Date.now() }); };
  const objets = useMemo(() => Object.entries(etat?.objects || {}).map(([id, o]) => ({ id, ...o })), [etat]);
  useEffect(() => {
    if (demande?.type !== "localiser" || !prendreDemande(demande)) return;
    const ids = (demande.ids || []).filter((id) => etat?.objects?.[id]);
    setSurlignes(ids.length ? { ids, message: demande.message, aide: demande.aide } : null);
    setCorrection(paires.find((p) => ids.includes(p.a) && ids.includes(p.b)) || null);
    setSelection({ id: ids[0] ?? null, source: "liste" });
    if (ids.length) setFocus({ ids, n: Date.now() });
    refPlan.current?.scrollIntoView?.({ block: "center" });
  }, [demande?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // paire corrigée ou plan changé : la correction ouverte se ferme
    if (correction && !paires.some((p) => p.a === correction.a && p.b === correction.b)) { setCorrection(null); setApercu(null); }
  }, [paires]); // eslint-disable-line react-hooks/exhaustive-deps
  const ouvrirCorrection = (p) => {
    setCorrection(p);
    setSurlignes({ ids: [p.a, p.b], message: `${nom(p.a)} et ${nom(p.b)} se recouvrent sur ${environ(p.surface_m2)}`, aide: ACTION_CHEVAUCHEMENT.aide });
    setFocus({ ids: [p.a, p.b], n: Date.now() });
  };
  const confirmer = async (option) => {
    if (await onCorriger?.(option)) { setCorrection(null); setApercu(null); setSurlignes(null); }
  };
  const idsSurlignes = useMemo(() => (surlignes ? surlignes.ids.filter((id) => etat?.objects?.[id]) : null), [surlignes, etat]);
  const actives = useMemo(() => lignesActives(etat, [selection.id, ...(idsSurlignes || [])].filter(Boolean)), [etat, selection.id, idsSurlignes]);
  const choisi = selection.id && etat?.objects?.[selection.id] ? { id: selection.id, ...etat.objects[selection.id] } : null;
  const nomChoisi = choisi ? nomElement(etat, choisi.id, { noms }) : null;
  const fiche = choisi && (<>
    <FicheElement T={T} o={choisi} nom={nomChoisi} haut onFermer={() => setSelection({ id: null, source: null })}
      onRetirerPiece={onRetirerPiece} occupe={occupe}
      recouvrements={recouvrementsPiece(paires, choisi.id).map((r) => ({ ...r, nom: nom(r.autre), texte: environ(r.surface_m2) }))}
      onCorrigerRecouvrement={(r) => ouvrirCorrection({ a: r.a, b: r.b, surface_m2: r.surface_m2 })}/>
    {pdf?.avecPdf && choisi.element_type === "ROOM" && (
      <PhotosPiece key={choisi.id} T={T} s={s} titre={nomChoisi} photos={photosPiecePlan(pdf, choisi.id)}
        vide={`Pas de photo : ${nomChoisi} n'a pas été retrouvée dans le PDF iMapper (voir le bloc « PDF iMapper » sous l'import).`}/>
    )}
  </>);
  const panneauCorrection = correction && (
    <CorrectionRecouvrement key={`${correction.a},${correction.b}`} T={T} s={s} etat={etat} paire={correction} noms={noms} niveauId={niveau?.id ?? null}
      lectureSeule={!onCorriger} occupe={occupe} onApercu={setApercu} onConfirmer={confirmer}
      onFermer={() => { setCorrection(null); setApercu(null); }}/>
  );
  const signalement = !idsSurlignes?.length && paires.length > 0 ? (
    <div data-plan-v2-recouvrements={paires.length} role="status"
      style={{ fontSize: 13, padding: "8px 8px", marginBottom: 8, borderRadius: 10, border: `1px solid ${VAR.etat.bloquant.bord}`, background: VAR.etat.bloquant.fond, color: T.text }}>
      <b>{paires.length} paire{paires.length > 1 ? "s" : ""} de pièces se recouvre{paires.length > 1 ? "nt" : ""} : la découpe est bloquée tant que ce n'est pas corrigé.</b>
      {paires.map((p) => (
        <div key={`${p.a},${p.b}`} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
          <span style={{ flex: "1 1 200px" }}>{nom(p.a)} et {nom(p.b)} se recouvrent sur {environ(p.surface_m2)}.</span>
          <button type="button" data-plan-v2-voir-recouvrement={`${p.a},${p.b}`} onClick={() => ouvrirCorrection(p)} style={s.bouton()}>{ACTION_CHEVAUCHEMENT.libelle}</button>
        </div>
      ))}
    </div>
  ) : null;
  const bandeau = idsSurlignes?.length ? (
    <div data-plan-v2-surlignes={idsSurlignes.join(",")} role="status"
      style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap", fontSize: 13, padding: "8px 8px", marginBottom: 8, borderRadius: 10,
        border: `1px solid ${VAR.etat.bloquant.bord}`, background: VAR.etat.bloquant.fond, color: T.text }}>
      <div style={{ flex: "1 1 240px" }}><b>{surlignes.message}</b>{surlignes.aide ? <div style={{ color: T.textSub, marginTop: 2 }}>{surlignes.aide}</div> : null}</div>
      <button type="button" onClick={() => setSurlignes(null)} style={s.boutonDiscret}>Ne plus mettre en évidence</button>
    </div>
  ) : null;
  return (
    <>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div ref={refPlan} style={{ flex: "3 1 420px", minWidth: 0 }}>
          <PlanKonva T={T} objets={objets} cleCadrage={cleCadrage} onMesure={setMesure} focus={focus} bandeau={bandeau || signalement}
            dessinSaisie={apercu ? (vue) => <CoucheCorrection vue={vue} pieces={apercu}/> : null}
            selection={selection.id} onSelection={(id) => setSelection({ id, source: "plan" })} surlignes={idsSurlignes}/>
        </div>
        <div style={{ flex: "1 1 240px", minWidth: 220 }}>
          <ResumePlan T={T} s={s} resume={resume} niveau={niveau} etat={etat} actives={actives} defiler={selection.source === "plan" && !etroit}
            onChoisir={localiser} fiche={<>{panneauCorrection}{fiche}</>}/>
        </div>
      </div>
      {panneau?.({ analyse, mesure, contours, localiser })}
    </>
  );
}
