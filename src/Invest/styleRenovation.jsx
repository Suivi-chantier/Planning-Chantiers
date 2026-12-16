// src/Invest/styleRenovation.jsx — Socle commun « style Rénovation » de la
// partie Invest (projet refonte-invest-audit, tâche 1). Composants réutilisables
// par les pages Invest ; aucune page ne les utilise encore. Reprend les valeurs
// du tableau de bord Rénovation (src/Renovation/Dashboard.jsx : StatCard,
// WidgetCard) et le thème Invest THEMES_INV (prop T).
import React from "react";
import { Icon } from "../ui";
import { FONT, RADIUS, SPACING, MARQUE } from "../constants";
import {
  TEXTE_NON_DISPONIBLE, couleurDuTon, estNonDisponible, etiquetteDuType, ligneTeintee, tonDeLUrgence,
} from "./styleRenovation.mjs";

const OMBRE_CARTE = "0 1px 3px rgba(0,0,0,0.18)";

/**
 * Tuile de chiffre : icône colorée arrondie, libellé en capitales, valeur.
 * `valeur` absente / vide / non numérique -> « non disponible » (jamais 0).
 * `ton` : rouge, orange, bleu, vert, violet, gris.
 */
export function TuileChiffre({ T, libelle, valeur, ton = "bleu", icone, sous, explication, texteIndisponible, onClick }) {
  const c = couleurDuTon(ton);
  const indisponible = estNonDisponible(valeur);
  return (
    <div
      className="inv-tuile"
      data-tuile-chiffre={ton}
      data-non-disponible={indisponible ? "oui" : undefined}
      onClick={onClick}
      style={{
        background: `linear-gradient(155deg, ${c}12, ${T.card || T.surface} 60%)`,
        border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE_CARTE,
        padding: "16px 18px", display: "flex", alignItems: "center", gap: 14,
        cursor: onClick ? "pointer" : "default", minWidth: 0,
      }}
    >
      {icone && (
        <div className="inv-tuile-icone" style={{
          width: 46, height: 46, borderRadius: 13, flexShrink: 0,
          background: `linear-gradient(135deg, ${c}, ${c}c0)`, color: "#fff",
          display: "flex", alignItems: "center", justifyContent: "center",
          boxShadow: `0 5px 14px ${c}55`,
        }}>
          <Icon as={icone} size={23} strokeWidth={2.2} />
        </div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="inv-tuile-libelle" style={{ fontSize: FONT.xs.size, color: T.textMuted, textTransform: "uppercase", letterSpacing: 1, fontWeight: 700, marginBottom: 3 }}>
          {libelle}
        </div>
        {indisponible ? (
          <div className="inv-tuile-indisponible" style={{ fontSize: FONT.md.size, fontWeight: 700, color: T.textMuted, fontStyle: "italic", lineHeight: 1.2 }}>
            {texteIndisponible || TEXTE_NON_DISPONIBLE}
          </div>
        ) : (
          <div className="inv-tuile-valeur" style={{ fontSize: 24, fontWeight: 800, color: T.text, lineHeight: 1.1, letterSpacing: -0.4 }}>
            {valeur}
            {sous && <span style={{ fontSize: 13, color: T.textMuted, fontWeight: 600, marginLeft: 5 }}>{sous}</span>}
          </div>
        )}
        {explication && (
          <div className="inv-tuile-explication" data-tuile-explication="oui" style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 5, lineHeight: 1.35, fontWeight: 500 }}>
            {explication}
          </div>
        )}
      </div>
    </div>
  );
}

/** Bloc : carte avec titre en capitales + icône à gauche, zone d'actions à droite. */
export function BlocCarte({ T, titre, icone, ton = "bleu", actions, children, padding = "16px 20px" }) {
  const c = couleurDuTon(ton);
  return (
    <div style={{
      background: T.card || T.surface, border: `1px solid ${T.border}`, borderRadius: 16,
      boxShadow: OMBRE_CARTE, overflow: "hidden", display: "flex", flexDirection: "column", minWidth: 0,
    }}>
      <div style={{
        padding: "14px 20px 12px", display: "flex", alignItems: "center", justifyContent: "space-between",
        borderBottom: `1px solid ${T.rowBorder || T.border}`, gap: SPACING.md, flexWrap: "wrap",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          {icone && (
            <div style={{
              width: 28, height: 28, borderRadius: RADIUS.md, background: c + "1a", color: c,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              <Icon as={icone} size={16} strokeWidth={2} />
            </div>
          )}
          <div style={{ fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: T.textSub }}>
            {titre}
          </div>
        </div>
        {actions && <div style={{ display: "flex", alignItems: "center", gap: SPACING.sm, flexWrap: "wrap" }}>{actions}</div>}
      </div>
      <div style={{ padding, flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}

/** Bandeau d'accueil bleu nuit (« Bonjour … »), texte crème, accent or. */
export function BandeauAccueil({ titre, sous, icone, actions }) {
  return (
    <div style={{
      background: `linear-gradient(135deg, ${MARQUE.marine800}, ${MARQUE.marine900})`,
      border: `1px solid rgba(214,168,76,0.22)`, borderRadius: 16, boxShadow: OMBRE_CARTE,
      padding: "18px 22px", display: "flex", alignItems: "center", justifyContent: "space-between",
      gap: SPACING.lg, flexWrap: "wrap", color: MARQUE.creme,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
        {icone && (
          <div style={{
            width: 44, height: 44, borderRadius: 13, flexShrink: 0, background: "rgba(214,168,76,0.16)", color: MARQUE.or500,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <Icon as={icone} size={22} strokeWidth={2} />
          </div>
        )}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: FONT.xl.size, fontWeight: 800, letterSpacing: -0.2, lineHeight: 1.2 }}>{titre}</div>
          {sous && <div style={{ fontSize: FONT.sm.size + 1, color: "rgba(247,241,229,0.74)", marginTop: 3 }}>{sous}</div>}
        </div>
      </div>
      {actions && <div style={{ display: "flex", alignItems: "center", gap: SPACING.sm, flexWrap: "wrap" }}>{actions}</div>}
    </div>
  );
}

/**
 * Tableau contrasté : en-tête bleu nuit, une ligne sur deux teintée, trait de
 * couleur à gauche selon l'urgence ou la catégorie.
 * colonnes : [{ cle, titre, align?, largeur?, rendu?(ligne) }]
 * Chaque ligne peut porter `urgence` ("retard" | "aujourdhui" | "normal") ou `ton`.
 */
export function TableauContraste({ T, colonnes, lignes, cleLigne = (l, i) => l.id ?? i, onLigne, vide = "Aucun élément" }) {
  if (!lignes || lignes.length === 0) {
    return <div style={{ padding: 16, color: T.textMuted, fontSize: FONT.sm.size + 1 }}>{vide}</div>;
  }
  return (
    <div style={{ overflowX: "auto", borderRadius: RADIUS.lg, border: `1px solid ${T.border}` }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size + 1, color: T.text }}>
        <thead>
          <tr style={{ background: MARQUE.marine800, color: MARQUE.creme }}>
            {colonnes.map((col) => (
              <th key={col.cle} style={{
                textAlign: col.align || "left", padding: "10px 14px", width: col.largeur,
                fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", whiteSpace: "nowrap",
                borderLeft: "3px solid transparent",
              }}>{col.titre}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l, i) => {
            const c = couleurDuTon(l.ton || tonDeLUrgence(l.urgence));
            return (
              <tr key={cleLigne(l, i)} data-ligne-teintee={ligneTeintee(i) ? "oui" : undefined}
                onClick={onLigne ? () => onLigne(l) : undefined}
                style={{ background: ligneTeintee(i) ? T.sectionHd : "transparent", cursor: onLigne ? "pointer" : "default" }}>
                {colonnes.map((col, k) => (
                  <td key={col.cle} style={{
                    textAlign: col.align || "left", padding: "10px 14px", verticalAlign: "middle",
                    borderTop: `1px solid ${T.rowBorder || T.border}`,
                    borderLeft: k === 0 ? `3px solid ${c}` : undefined,
                  }}>{col.rendu ? col.rendu(l) : l[col.cle]}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Étiquette colorée par type : client bleu, bien vert, prospect violet, équipe gris. */
export function EtiquetteType({ type, libelle }) {
  const { label, ton } = etiquetteDuType(type);
  const c = couleurDuTon(ton);
  return (
    <span data-etiquette-type={type} style={{
      display: "inline-block", padding: "2px 9px", borderRadius: RADIUS.pill, background: c + "22", color: c,
      border: `1px solid ${c}55`, fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.4, whiteSpace: "nowrap",
    }}>{libelle || label}</span>
  );
}
