// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — bloc « Hauteurs par pièce » de l'onglet Plan › Contraintes
// (demande de François du 17/12/2026). Une ligne par pièce du niveau : nom,
// surface (moteur), hauteur (propre, « hauteur du niveau (2,50 m) » ou « non
// mesurée »), état de la hauteur propre, hauteur prise par la découpe.
// Saisie dans la ligne : mêmes opérations que la fiche de la pièce, écrites par
// l'écran Contraintes (versions, Annuler / Ctrl+Z) — règles dans le module pur
// hauteursPieces.mjs. Consultation seule (étude archivée, ancienne version
// affichée), pièce ou hauteur verrouillée : pas de saisie.
// Sur ordinateur : lignes denses ; sur téléphone (≤ 600 px) les lignes passent
// à la ligne d'elles-mêmes et les champs font 44 px (feuille telephone.mjs).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useRef, useState } from "react";
import {
  AIDE_CONFIRMATION, AIDE_RAMPANT, AIDE_VIDER, ANCRE_HAUTEURS, LIBELLE_CONFIRMATION, TITRE_HAUTEURS,
  lignesHauteurs, operationsConfirmation, operationsSaisie, resumeHauteurs, saisieMetres,
} from "./hauteursPieces.js";
import { Pastille, champStyle } from "./uiContraintes.jsx";
import { useNomsPdf } from "../plan/pdfPlanContexte.js";

// Demande de défilement jusqu'au bloc (lien « Réglez-les dans l'onglet Plan » du formulaire de niveau).
let defilementDemande = false;
export const demanderDefilementHauteurs = () => { defilementDemande = true; };
const nouvelIdentifiant = () => globalThis.crypto.randomUUID();

function LigneHauteur({ T, s, l, ro, occupe, onExecuter }) {
  const initial = saisieMetres(l.propre?.valeur);
  const [texte, setTexte] = useState(initial);
  const [retour, setRetour] = useState(null);
  useEffect(() => { setTexte(initial); }, [initial, l.propre?.id]);
  const bloque = ro || l.verrouillee;
  const envoyer = async (r) => {
    if (r.refus) { setRetour({ refus: true, texte: r.refus }); return; }
    if (!r.ops.length) { setRetour(null); return; }
    const res = await onExecuter(r.ops, r.nouvelId);
    if (!res || res.erreur) setRetour({ refus: true, texte: res?.erreur || "Rien n'a été enregistré : le plan est en consultation seule ou occupé." });
    else setRetour({ refus: false, texte: `Enregistré (version ${res.version.version}). Annulable avec « Annuler » en haut de l'onglet.` });
  };
  const enregistrer = () => envoyer(operationsSaisie(l, texte, { lectureSeule: bloque, nouvelId: l.propre ? null : nouvelIdentifiant() }));
  const modifie = texte.trim() !== initial;
  return (
    <div data-plan-hauteur-piece={l.id} data-source={l.source}
      style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", padding: "8px 0", borderTop: `1px solid ${T.border}`, fontSize: 13 }}>
      <div style={{ flex: "1 1 160px", minWidth: 0 }}>
        <div style={{ fontWeight: 700 }}>{l.nom}</div>
        <div style={{ fontSize: 12, color: T.textSub }}>{l.surface ?? <span style={s.inconnu}>surface inconnue</span>}{l.verrouillee ? " · verrouillée" : ""}</div>
      </div>
      <div style={{ flex: "1 1 200px", minWidth: 0 }} data-plan-hauteur-texte={l.source}>
        {l.source === "non_mesuree" ? <span style={s.inconnu}>{l.texte}</span> : l.source === "niveau" ? <span style={{ color: T.textSub }}>{l.texte}</span> : <b>{l.texte}</b>}
        {l.propre && <> <Pastille genre={l.aConfirmer ? "conditional" : "validated"}>{l.etat}</Pastille></>}
        {l.aConfirmer && <div style={{ fontSize: 12, color: T.textSub }} data-plan-hauteur-a-confirmer="">À confirmer : non utilisée par la découpe (elle prend {l.decoupe}).</div>}
      </div>
      {!bloque && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input aria-label={`Hauteur sous plafond, ${l.nom} (m)`} inputMode="decimal" placeholder="ex. 2,62" value={texte} disabled={occupe}
            onChange={(e) => { setTexte(e.target.value); setRetour(null); }} onKeyDown={(e) => { if (e.key === "Enter") enregistrer(); }}
            style={{ ...champStyle(T), width: 96 }} data-plan-hauteur-champ={l.id}/>
          <button type="button" disabled={occupe || !modifie} onClick={enregistrer} style={s.bouton(!occupe && modifie)} data-plan-hauteur-enregistrer={l.id}>Enregistrer</button>
          {l.propre && (
            <select aria-label={`Confirmation, ${l.nom}`} value={l.propre.confirmation} disabled={occupe} style={{ ...champStyle(T), width: "auto" }}
              onChange={(e) => envoyer(operationsConfirmation(l, e.target.value, { lectureSeule: bloque }))} data-plan-hauteur-confirmation={l.id}>
              {Object.entries(LIBELLE_CONFIRMATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
        </div>
      )}
      {retour && <div role={retour.refus ? "alert" : "status"} style={{ width: "100%", fontSize: 12, ...(retour.refus ? s.erreur : { color: T.textSub }) }}>{retour.texte}</div>}
    </div>
  );
}

export default function BlocHauteursPieces({ T, s, etat, niveau, lectureSeule = false, occupe = false, onExecuter }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!defilementDemande) return;
    defilementDemande = false;
    ref.current?.scrollIntoView?.({ block: "start" });
  }, []);
  const noms = useNomsPdf();
  const lignes = lignesHauteurs(etat, niveau, { noms });
  return (
    <section ref={ref} id={ANCRE_HAUTEURS} style={s.sectionTitre} data-plan-hauteurs-pieces={niveau.id}>
      <div style={{ ...s.titre, fontSize: 14 }}>{TITRE_HAUTEURS}</div>
      <div style={{ fontSize: 13, color: T.textSub, marginBottom: 4 }}>
        {lignes.length ? resumeHauteurs(lignes) : "Aucune pièce sur le plan de ce niveau."}
        {lectureSeule && " · consultation seule"}
      </div>
      {!lectureSeule && lignes.length > 0 && (
        <div style={{ fontSize: 12, color: T.textSub, marginBottom: 8 }} data-plan-hauteurs-aide="">
          Une pièce sans hauteur propre prend la hauteur du niveau. {AIDE_CONFIRMATION} {AIDE_VIDER}
        </div>
      )}
      {lignes.map((l) => <LigneHauteur key={l.id} T={T} s={s} l={l} ro={lectureSeule} occupe={occupe} onExecuter={onExecuter}/>)}
      <div style={{ fontSize: 12, color: T.textSub, marginTop: 8 }} data-plan-hauteurs-rampant="">{AIDE_RAMPANT}</div>
    </section>
  );
}
