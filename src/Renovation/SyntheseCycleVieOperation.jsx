// ─────────────────────────────────────────────────────────────────────────────
// Synthèse du cycle de vie des chantiers d'une opération (Refonte Opérations,
// lot 3). LECTURE SEULE : l'opération n'a pas de cycle de vie à elle ; on
// compte, chantier par chantier, les étapes enregistrées (table
// chantier_cycle_vie + ancien cycle du phasage repris à la lecture).
// Calcul : syntheseCycleVieOperation / resumeCycleVieChantier (cycleVie.mjs).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useState } from "react";
import { FONT, RADIUS } from "../constants";
import {
  etatsCycleVie, autorisationPartagee, resumeCycleVieChantier, syntheseCycleVieOperation,
} from "./cycleVie.js";
import { chargerCycleVie } from "./cycleVieDonnees.js";
import { estChantierPerdu, statutAffiche } from "./statutsChantier.js";
import { BadgeStatut } from "./ComposantsCommerciaux.jsx";
import { VoyantQCDLogement } from "./QCDOperation.jsx";
import { CARD_SHADOW } from "../mobileUI";
import { useIsMobile } from "../hooks";
import { ListChecks } from "lucide-react";

// Lot 5 : ce bloc est aussi LA liste des chantiers de la fiche Opération
// (porte d'entrée) : chaque chantier, son statut, sa mini-frise ; un clic
// ouvre la fiche chantier (onOpenChantier). La liste s'affiche même si les
// étapes ne se chargent pas (la frise dit alors pourquoi elle manque).
// Projet refonte-page-operation-fiche-chantier (tâche 2) : c'est LA liste des
// logements du Tableau de bord. `infosParChantier` (facultatif) ajoute à
// chaque ligne l'avancement (le même chiffre que le tableau de l'onglet
// Financier) et le voyant QCD du logement (le même que sa fiche chantier) :
//   { [id]: { avancement: number|null, avancementAbsent: texte, qcd: info } }
// Tâche 10 (présentation, 05/12/2026) : carte surélevée comme les autres
// pages refaites ; sur téléphone, chaque logement devient une petite carte
// (nom et statut, puis la frise, puis avancement et voyants). Mêmes données.
// 12/12/2026 : la page Phasage n'est plus dans le menu ; chaque logement a ici
// son bouton « Phasage » (onOuvrirPhasage, absent si le rôle n'a pas la page).
export default function SyntheseCycleVieOperation({ T, chantiersOp = [], phasagesParChantier = {}, onOpenChantier = null, onOuvrirPhasage = null, infosParChantier = null }) {
  const [lignes, setLignes] = useState({ charge: false, liste: [], erreur: null });
  const isMobile = useIsMobile();
  const ids = chantiersOp.map((c) => c.id).join("|");
  useEffect(() => {
    let actif = true;
    setLignes({ charge: false, liste: [], erreur: null });
    chargerCycleVie(ids ? ids.split("|") : []).then((r) => { if (actif) setLignes({ charge: true, liste: r.lignes, erreur: r.erreur }); });
    return () => { actif = false; };
  }, [ids]);

  const { synthese, parChantier } = useMemo(() => {
    const etatsPar = {};
    chantiersOp.forEach((c) => {
      const meta = phasagesParChantier?.[c.id]?.plan_travaux?.meta || null;
      etatsPar[c.id] = etatsCycleVie({ meta, lignes: lignes.liste.filter((l) => l.chantier_id === c.id) }).etats;
    });
    const parChantier = chantiersOp.map((c) => {
      const autorisation = autorisationPartagee({
        chantierId: c.id, etatPropre: etatsPar[c.id]?.autorisation_recue || null,
        autres: chantiersOp.filter((x) => x.id !== c.id).map((x) => ({ chantierId: x.id, chantierNom: x.nom, etat: etatsPar[x.id]?.autorisation_recue || null })),
      });
      return { id: c.id, nom: c.nom, couleur: c.couleur, statut: statutAffiche(c), perdu: estChantierPerdu(c), resume: resumeCycleVieChantier({ etats: etatsPar[c.id], autorisation }) };
    });
    return { synthese: syntheseCycleVieOperation(parChantier), parChantier };
  }, [chantiersOp, phasagesParChantier, lignes.liste]);

  if (!chantiersOp.length) return null;
  const border = T.border, text = T.text, textMuted = T.textMuted, textSub = T.textSub;
  return (
    <div style={{ border: `1px solid ${border}`, borderRadius: 16, padding: "14px 16px", marginBottom: 16, background: T.surface || "transparent", boxShadow: CARD_SHADOW }}>
      <div style={{ fontSize: FONT.xs.size, fontWeight: 700, color: textMuted, letterSpacing: 1, textTransform: "uppercase", marginBottom: 8 }}>
        {infosParChantier ? "Logements et cycle de vie" : "Chantiers et cycle de vie"} <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 500 }}>— synthèse en lecture seule (les étapes se valident sur chaque fiche chantier{onOpenChantier ? " : cliquez sur un chantier pour l'ouvrir" : ""}{onOuvrirPhasage ? ", sur « Phasage » pour ouvrir son phasage" : ""})</span>
      </div>
      {!lignes.charge ? (
        <div style={{ fontSize: FONT.sm.size, color: textMuted, fontStyle: "italic" }}>Chargement…</div>
      ) : lignes.erreur ? (
        <div style={{ fontSize: FONT.sm.size, color: "#e15a5a", fontWeight: 600 }}>
          Synthèse indisponible : étapes du cycle de vie illisibles ({lignes.erreur}).
        </div>
      ) : null}
      {lignes.charge && !lignes.erreur && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {synthese.lignes.map((l) => (
              <span key={l.id} style={{
                fontSize: FONT.sm.size, fontWeight: 700, color: l.faits === l.total && l.total > 0 ? "#22c55e" : text,
                border: `1px solid ${border}`, borderRadius: RADIUS.pill, padding: "3px 11px",
              }}>{l.texte}</span>
            ))}
          </div>
      )}
      {lignes.charge && !lignes.erreur && synthese.perdus > 0 && (
        <div style={{ fontSize: FONT.xs.size + 1, color: textMuted, marginTop: 6 }}>
          {synthese.perdus} chantier{synthese.perdus > 1 ? "s" : ""} perdu{synthese.perdus > 1 ? "s" : ""}, non compté{synthese.perdus > 1 ? "s" : ""}.
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: isMobile ? 8 : 2, marginTop: 8 }}>
        {parChantier.map((c) => (
          <div key={c.id}
            role={onOpenChantier ? "button" : undefined} tabIndex={onOpenChantier ? 0 : undefined}
            onClick={onOpenChantier ? () => onOpenChantier(c.id) : undefined}
            onKeyDown={onOpenChantier ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpenChantier(c.id); } } : undefined}
            title={onOpenChantier ? `Ouvrir la fiche du chantier ${c.nom}` : undefined}
            className={onOpenChantier ? "pops-row-clic" : undefined}
            style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: FONT.xs.size + 1,
              cursor: onOpenChantier ? "pointer" : "default",
              ...(isMobile
                ? { padding: "10px 12px", borderRadius: 12, border: `1px solid ${border}`, borderLeft: `3px solid ${c.couleur || "#888"}` }
                : { padding: "4px 6px", borderRadius: 8 }) }}>
            {!isMobile && <span style={{ width: 9, height: 9, borderRadius: 3, background: c.couleur || "#888", flexShrink: 0 }}/>}
            <span style={{ color: onOpenChantier ? text : textSub, fontWeight: 700, minWidth: isMobile ? 0 : 140, flex: isMobile ? 1 : undefined, textDecoration: onOpenChantier ? "underline" : "none", textDecorationColor: border }}>{c.nom}</span>
            <BadgeStatut statut={c.statut}/>
            {onOuvrirPhasage && (
              <button type="button"
                onClick={(e) => { e.stopPropagation(); onOuvrirPhasage(c.id); }}
                onKeyDown={(e) => e.stopPropagation()}
                title={`Ouvrir le phasage du chantier ${c.nom}`}
                style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT.xs.size, fontWeight: 700,
                  color: text, background: "transparent", border: `1px solid ${border}`, borderRadius: RADIUS.pill,
                  padding: "2px 10px", cursor: "pointer", fontFamily: "inherit" }}>
                <ListChecks size={12}/> Phasage
              </button>
            )}
            {isMobile && <span style={{ flexBasis: "100%", height: 0 }}/>}
            {!lignes.charge ? null
              : lignes.erreur ? <span style={{ color: "#e15a5a" }}>frise indisponible</span>
              : c.resume.jalons.map((j) => (
                <span key={j.id} title={j.via ? `Validée via le chantier ${j.via.chantierNom}` : ""} style={{
                  color: j.fait ? "#22c55e" : textMuted, fontWeight: j.fait ? 700 : 500,
                }}>{j.fait ? "●" : "○"} {j.court}</span>
              ))}
            {infosParChantier && (() => {
              const info = infosParChantier[c.id] || null;
              return (
                <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap", ...(isMobile ? { flexBasis: "100%", justifyContent: "space-between", paddingTop: 4, borderTop: `1px dashed ${border}` } : {}) }}>
                  {info?.avancement != null ? (
                    <span title="Avancement du logement (le même que dans l'onglet Financier)" style={{ fontWeight: 800, color: text, minWidth: 38, textAlign: "right" }}>{info.avancement}%</span>
                  ) : (
                    <span style={{ fontStyle: "italic", color: textMuted }}>{info?.avancementAbsent || "avancement inconnu"}</span>
                  )}
                  <VoyantQCDLogement info={info?.qcd} T={T}/>
                </span>
              );
            })()}
          </div>
        ))}
      </div>
    </div>
  );
}
