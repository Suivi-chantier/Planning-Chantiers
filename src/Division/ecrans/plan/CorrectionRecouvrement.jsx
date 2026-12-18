// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — corriger deux pièces qui se recouvrent, dans l'application
// (projet plan-decoupe-premiers-retours, tâche 4). Onglet Plan, en haut de la
// colonne de droite (sous le plan sur téléphone) : corrections proposées
// (correctionsRecouvrement.mjs), aperçu de la correction choisie sur le plan
// (contours obtenus et surfaces du moteur), puis « Confirmer ». La correction
// est une nouvelle version du plan, annulable ; le DXF importé n'est pas modifié.
// Contours de l'aperçu dessinés par-dessus le plan : CoucheCorrection.jsx.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useState } from "react";
import { AIDE_CORRECTION, TITRE_CORRECTION, correctionsPaire, texteLigneApercu } from "./correctionsRecouvrement.js";
import { VAR } from "../couleursPlan.js";

/**
 * paire : { a, b, surface_m2 } ; onApercu(pieces | null) : contours à dessiner sur le plan ;
 * onConfirmer(option) → Promise<bool> ; onFermer().
 */
export default function CorrectionRecouvrement({ T, s, etat, paire, noms = null, niveauId = null, lectureSeule = false, occupe = false, onApercu, onConfirmer, onFermer }) {
  const corr = useMemo(() => correctionsPaire(etat, paire.a, paire.b, { noms, niveauId, surface_m2: paire.surface_m2 }), [etat, paire.a, paire.b, paire.surface_m2, noms, niveauId]);
  const [cle, setCle] = useState(null);
  const choisie = corr.options.find((o) => o.cle === cle) || null;
  useEffect(() => { onApercu?.(choisie?.apercu.ok ? choisie.apercu.pieces : null); }, [choisie]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onApercu?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const ap = choisie?.apercu;
  return (
    <div data-plan-v2-correction={`${paire.a},${paire.b}`} data-plan-cible-action="corriger-recouvrement" style={{ fontSize: 13, padding: 8, border: `1px solid ${VAR.etat.bloquant.bord}`, borderRadius: 10, marginBottom: 8 }}>
      <div style={{ fontWeight: 800, fontSize: 14 }}>{TITRE_CORRECTION}</div>
      <div style={{ fontWeight: 700, marginTop: 4 }} data-plan-v2-correction-titre="">{corr.titre}</div>
      <div style={{ color: T.textSub, marginTop: 4 }}>{AIDE_CORRECTION}</div>
      <div role="radiogroup" aria-label="Corrections proposées" style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8 }}>
        {corr.options.map((o) => (
          <button key={o.cle} type="button" role="radio" aria-checked={cle === o.cle} data-plan-v2-correction-option={o.cle} data-possible={o.apercu.ok ? "oui" : "non"}
            onClick={() => setCle(o.cle)}
            style={{ textAlign: "left", border: `1px solid ${cle === o.cle ? VAR.accent.texte : T.border}`, background: cle === o.cle ? VAR.accent.fond20 : "transparent",
              color: T.text, borderRadius: 8, minHeight: 36, padding: "4px 8px", cursor: "pointer", fontFamily: "inherit", fontSize: 13 }}>
            <b>{o.libelle}</b>{!o.apercu.ok && <span style={{ color: T.textSub }}> — impossible</span>}
            <div style={{ fontSize: 12, color: T.textSub }}>{o.detail}</div>
          </button>
        ))}
      </div>
      {choisie && (
        <div data-plan-v2-correction-apercu={choisie.cle} style={{ marginTop: 8, padding: 8, borderRadius: 8, background: ap.ok ? VAR.etat.info.fond : VAR.etat.bloquant.fond,
          border: `1px solid ${ap.ok ? VAR.etat.info.bord : VAR.etat.bloquant.bord}` }}>
          {ap.ok ? (<>
            <div style={{ fontWeight: 700 }}>Aperçu (surfaces calculées par le moteur) :</div>
            <ul style={{ margin: "4px 0 0", paddingLeft: 16 }}>
              {ap.pieces.map((p) => <li key={p.id} data-plan-v2-correction-piece={p.id} data-role={p.role}>{texteLigneApercu(p)}</li>)}
            </ul>
            {ap.texteEclats && <div data-plan-v2-correction-eclats="" style={{ marginTop: 4 }}>{ap.texteEclats}</div>}
            {ap.recouvrementsRestants.length > 0 && <div style={{ marginTop: 4 }}>D'autres recouvrements restent à corriger ensuite, paire par paire.</div>}
          </>) : <div data-plan-v2-correction-refus="" style={{ color: VAR.etat.bloquant.texte, fontWeight: 700 }}>{ap.message}</div>}
        </div>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        {!lectureSeule && (
          <button type="button" data-plan-v2-correction-confirmer="" disabled={!ap?.ok || occupe} onClick={() => onConfirmer(choisie)}
            style={{ ...s.boutonPrincipal(!!ap?.ok && !occupe), cursor: occupe ? "wait" : ap?.ok ? "pointer" : "not-allowed" }}>
            {occupe ? "Enregistrement…" : "Confirmer"}
          </button>
        )}
        <button type="button" onClick={onFermer} style={s.boutonDiscret}>Fermer</button>
      </div>
      {lectureSeule && <div style={{ color: T.textSub, marginTop: 4 }}>Étude archivée : consultation seule.</div>}
      <div style={{ color: T.textSub, fontSize: 12, marginTop: 4 }}>Légende de l'aperçu : vert = nouvelle pièce, bleu = agrandie, orange = réduite, pointillé = inchangée.</div>
    </div>
  );
}
