// ─────────────────────────────────────────────────────────────────────────────
// Fiche chantier et avenants (projet « Avenants rattachés à leur chantier
// initial », tâches 4 et 5, docs/projets/avenants-en-branche.md).
//
// AFFICHAGE SEULEMENT :
//   - MentionAvenantFiche : en haut de la fiche d'un avenant, « Avenant n de
//     <chantier initial> », cliquable (ouvre la fiche du chantier initial), ou
//     l'état explicite si le chantier initial est archivé / introuvable
//     (lienAvenantVersInitial, avenants.mjs) ;
//   - BlocAvenantsFiche : sur un chantier initial, la liste de ses avenants
//     (nom, statut, lien vers chaque fiche ; listeAvenantsFiche) et ses
//     chiffres « avenants compris » (agregerAvenantsCompris,
//     avenantsChiffres.mjs : SOMME des chiffres déjà affichés par la fiche de
//     chaque chantier, aucun recalcul ; « incomplet » quand l'un manque).
// Les chiffres propres du chantier initial (bandeau) ne changent pas.
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { GitBranch, ExternalLink } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS } from "../constants";
import { texteAvenantsCompris } from "./avenantsChiffres.js";

const ORANGE = "#f5a623";

/** Mention en haut de la fiche d'un avenant (sur le bandeau sombre). */
export function MentionAvenantFiche({ mention, onOuvrir = null }) {
  if (!mention) return null;
  const cliquable = mention.lien && onOuvrir && mention.parentId;
  if (cliquable) {
    return (
      <button type="button" data-mention-avenant-fiche="avenant" onClick={() => onOuvrir(mention.parentId)}
        title="Ouvrir la fiche du chantier initial"
        style={{
          display: "inline-flex", alignItems: "center", gap: 5, background: "rgba(255,255,255,0.10)",
          border: "1px solid rgba(255,255,255,0.28)", borderRadius: RADIUS.pill, padding: "2px 10px",
          color: "#fff", fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, cursor: "pointer",
          textDecoration: "underline", textUnderlineOffset: 2,
        }}>
        <Icon as={GitBranch} size={12}/> {mention.texte}
      </button>
    );
  }
  return (
    <span data-mention-avenant-fiche="orphelin" title={mention.raison || undefined}
      style={{
        display: "inline-flex", alignItems: "center", gap: 5, border: `1px solid ${ORANGE}`, borderRadius: RADIUS.pill,
        padding: "2px 10px", color: ORANGE, fontSize: FONT.xs.size + 1, fontWeight: 700,
      }}>
      <Icon as={GitBranch} size={12}/> {mention.texte}
      {mention.raison && <span style={{ fontWeight: 500 }}> — {mention.raison}</span>}
    </span>
  );
}

const LIBELLES = [
  { cle: "vendu", libelle: "Vendu HT" },
  { cle: "facture", libelle: "Facturé", avec: "resteAFacturer" },
  { cle: "margePrevue", libelle: "Marge prévue → probable", avec: "margeProbable" },
  { cle: "avancement", libelle: "Avancement", pct: true },
];

/**
 * Bloc d'un chantier initial : ses avenants et ses chiffres avenants compris.
 * @param avenants      listeAvenantsFiche(...)
 * @param chiffres      agregerAvenantsCompris(...) (null : pas de bloc chiffres)
 * @param statutDe      (chantier) => élément du statut (badge de la fiche)
 * @param onOuvrir      (id) => ouvre la fiche d'un chantier
 * @param eur           mise en forme des montants de la fiche
 */
export function BlocAvenantsFiche({ avenants = [], chiffres = null, statutDe = null, onOuvrir = null, eur = String, T, acc, carte, titre }) {
  if (!avenants.length) return null;
  const textMuted = T?.textMuted || "#5b6a8a";
  const textSub = T?.textSub || "#9aa5c0";
  const text = T?.text || "#f0f0f0";
  const border = T?.border || "rgba(255,255,255,0.07)";
  const pct = (n) => `${n}%`;

  const cellule = (cle, fmt) => texteAvenantsCompris(chiffres?.[cle], fmt);
  const tuile = ({ cle, libelle, avec, pct: enPct }) => {
    const a = cellule(cle, enPct ? pct : eur);
    let valeur = a.valeur;
    let detail = a.detail;
    if (avec) {
      const b = cellule(avec, eur);
      if (cle === "facture") {
        detail = [a.detail, b.detail ? `reste à facturer : ${b.valeur} — ${b.detail}` : `reste à facturer ${b.valeur}`].filter(Boolean).join(" · ");
      } else {
        valeur = `${a.valeur} → ${b.valeur}`;
        detail = [a.detail && `prévue : ${a.detail}`, b.detail && `probable : ${b.detail}`].filter(Boolean).join(" · ") || null;
      }
    }
    const incomplet = [chiffres?.[cle]?.etat, avec && chiffres?.[avec]?.etat].includes("incomplet");
    return (
      <div key={cle} data-avenants-compris={cle} style={{ border: `1px solid ${border}`, borderRadius: 12, padding: "10px 12px", minWidth: 0 }}>
        <div style={{ fontSize: FONT.xs.size, fontWeight: 700, color: textMuted, textTransform: "uppercase", letterSpacing: .6 }}>{libelle}</div>
        <div style={{ fontSize: FONT.sm.size + 2, fontWeight: 800, color: incomplet ? ORANGE : text, marginTop: 3, overflowWrap: "anywhere" }}>{valeur}</div>
        {detail && <div style={{ fontSize: FONT.xs.size, color: incomplet ? ORANGE : textSub, marginTop: 3 }}>{detail}</div>}
      </div>
    );
  };

  const lien = { background: "transparent", border: "none", padding: 0, color: acc?.accent, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, textDecoration: "underline", display: "inline-flex", alignItems: "center", gap: 4, textAlign: "left" };

  return (
    <div style={carte} data-bloc-avenants-fiche>
      <div style={titre}>
        <Icon as={GitBranch} size={13}/> Avenants ({avenants.length})
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {avenants.map((a) => (
          <div key={a.id} data-avenant-fiche={a.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "6px 0", borderBottom: `1px solid ${border}` }}>
            <span style={{ fontSize: FONT.xs.size, fontWeight: 700, color: textSub, border: `1px solid ${border}`, borderRadius: RADIUS.pill, padding: "0 7px" }}>Avenant {a.numero}</span>
            {a.lien && onOuvrir ? (
              <button type="button" style={lien} onClick={() => onOuvrir(a.id)} title="Ouvrir la fiche de cet avenant">
                {a.nom} <Icon as={ExternalLink} size={11}/>
              </button>
            ) : (
              <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: text }}>{a.nom}</span>
            )}
            {a.archive
              ? <span style={{ fontSize: FONT.xs.size, fontWeight: 700, color: ORANGE }}>archivé — sa fiche ne s'ouvre plus d'ici</span>
              : statutDe ? statutDe(a.chantier) : null}
          </div>
        ))}
      </div>

      {chiffres && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: FONT.xs.size, fontWeight: 700, color: textMuted, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 4 }}>
            Chiffres avenants compris
          </div>
          <div style={{ fontSize: FONT.xs.size + 1, color: textSub, marginBottom: 10 }}>
            {chiffres.explication}. Chaque chiffre est la somme de ceux affichés sur la fiche de chaque chantier ; les chiffres du bandeau
            ci-dessus restent ceux de ce chantier seul.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
            {LIBELLES.map(tuile)}
          </div>
          <div style={{ fontSize: FONT.xs.size, color: textMuted, marginTop: 6 }}>
            Avancement : moyenne des avancements pondérée par le vendu de chaque chantier.
          </div>
        </div>
      )}
    </div>
  );
}
