// src/Invest/crm/ui.jsx — Éléments d'interface sobres du CRM V2 et de la fiche Client V2.
//
// Principe : peu de bordures, de l'espace, une hiérarchie typographique nette
// (information principale → action → synthèse → détail).
import React from "react";
import { BlocCarte } from "../styleRenovation.jsx";

export const ROUGE = "#dc2626", ORANGE = "#d97706", BLEU = "#3f6fd1", VERT = "#16a34a", GRIS = "#64748b";

export const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
export const dateCourte = (ts) => { if (!ts) return ""; const d = new Date(ts); return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }); };
export const eur = (v) => (v == null || v === "" ? "—" : `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Number(v))} €`);
export const aujourdhuiIso = () => new Date().toISOString().slice(0, 10);

/** Fil d'Ariane : répond à « où suis-je ? ». */
export function FilAriane({ T, elements }) {
  return (
    <nav aria-label="Fil d'Ariane" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, color: T.textMuted, marginBottom: 14 }}>
      {elements.map((e, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span aria-hidden>›</span>}
          {e.onClick
            ? <button onClick={e.onClick} style={{ border: 0, background: "none", padding: 0, cursor: "pointer", color: T.textSub, fontWeight: 700, fontSize: 12.5 }}>{e.libelle}</button>
            : <span style={{ color: T.text, fontWeight: 800 }}>{e.libelle}</span>}
        </React.Fragment>
      ))}
    </nav>
  );
}

/** Onglets en soulignement, sans cadre. */
export function Onglets({ T, onglets, actif, onChange, compteurs = {}, compact = false }) {
  return (
    <div role="tablist" style={{ display: "flex", gap: 22, borderBottom: `1px solid ${T.border}`, marginBottom: compact ? 14 : 22, overflowX: "auto" }}>
      {onglets.map((o) => {
        const on = o.cle === actif;
        return (
          <button key={o.cle} role="tab" aria-selected={on} onClick={() => onChange(o.cle)}
            style={{ border: 0, background: "none", cursor: "pointer", padding: "10px 0", marginBottom: -1, whiteSpace: "nowrap",
              borderBottom: `2px solid ${on ? T.accent : "transparent"}`, color: on ? T.text : T.textSub, fontWeight: on ? 900 : 700, fontSize: 14 }}>
            {o.libelle}{compteurs[o.cle] != null && <span style={{ marginLeft: 6, fontSize: 12, color: T.textMuted, fontWeight: 700 }}>{compteurs[o.cle]}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Titre de section : texte seul, pas de bandeau. */
export function Section({ T, titre, action, children, style, compact = false }) {
  return (
    <section style={{ marginBottom: compact ? 16 : 30, minWidth: 0, ...style }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, marginBottom: compact ? 8 : 12 }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 900, color: T.text }}>{titre}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Bloc de la fiche client, style Rénovation (titre en capitales, zone d'actions à droite). Même API que Section. */
export function SectionBloc({ T, titre, action, children, style, ton = "bleu" }) {
  return (
    <div style={{ marginBottom: 16, minWidth: 0, ...style }}>
      <BlocCarte T={T} titre={titre} ton={ton} actions={action} padding="14px 18px">{children}</BlocCarte>
    </div>
  );
}

/** Carte simple : fond léger, pas de sous-blocs bordés. */
export function Carte({ T, children, onClick, accent, style }) {
  return (
    <div onClick={onClick} role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === "Enter") onClick(); } : undefined}
      style={{ background: T.surface || T.card, borderRadius: 14, padding: "16px 18px", boxShadow: T.shadowSm, minWidth: 0,
        borderLeft: accent ? `3px solid ${accent}` : undefined, cursor: onClick ? "pointer" : "default", ...style }}>
      {children}
    </div>
  );
}

export const Pastille = ({ couleur, children, titre }) => (
  <span title={titre} style={{ fontSize: 11, fontWeight: 800, color: couleur, background: `${couleur}14`, borderRadius: 999, padding: "2px 9px", whiteSpace: "nowrap" }}>{children}</span>
);

/** Compteur cliquable (haut de « À traiter »). */
export function Compteur({ T, libelle, valeur, couleur, actif, onClick }) {
  return (
    <button onClick={onClick} aria-pressed={actif}
      style={{ textAlign: "left", cursor: "pointer", border: `1.5px solid ${actif ? couleur : "transparent"}`, background: T.surface || T.card, borderRadius: 14,
        padding: "14px 16px", boxShadow: T.shadowSm, minWidth: 0 }}>
      <div style={{ fontSize: 28, fontWeight: 900, color: valeur ? couleur : T.textMuted, lineHeight: 1 }}>{valeur}</div>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: T.textSub, marginTop: 6 }}>{libelle}</div>
    </button>
  );
}

export const Discret = ({ T, children, style }) => <div style={{ fontSize: 12.5, color: T.textMuted, ...style }}>{children}</div>;

export function Chiffre({ T, libelle, valeur, fort }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 700 }}>{libelle}</div>
      <div style={{ fontSize: fort ? 20 : 16, fontWeight: 900, color: T.text, marginTop: 2 }}>{valeur}</div>
    </div>
  );
}

export function Vide({ T, titre, texte, action, compact = false }) {
  if (compact) return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "9px 12px", borderRadius: 10, border: `1px dashed ${T.border}` }}>
      <div style={{ minWidth: 0 }}><span style={{ fontSize: 13, fontWeight: 800, color: T.text }}>{titre}</span>{texte && <span style={{ fontSize: 12, color: T.textMuted }}> — {texte}</span>}</div>
      {action}
    </div>
  );
  return (
    <div style={{ padding: "26px 20px", textAlign: "center", borderRadius: 14, border: `1px dashed ${T.border}` }}>
      <div style={{ fontSize: 14.5, fontWeight: 900, color: T.text }}>{titre}</div>
      {texte && <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 6, maxWidth: 560, marginInline: "auto" }}>{texte}</div>}
      {action && <div style={{ marginTop: 12 }}>{action}</div>}
    </div>
  );
}

/**
 * Panneau latéral (tiroir) qui s'ouvre sur place, à droite, au-dessus de la page : même présentation que le panneau
 * d'une étape (PanneauEtape, dossiers/DossierInvestCard.jsx) — fond voilé, volet blanc, bouton « Fermer » en tête.
 * Fermeture : bouton « Fermer », clic sur le fond voilé, touche Échap. Aucune donnée ici : le contenu arrive en enfant.
 * `sousTitre` et `actions` (facultatifs, projet crm-frise-cartes tâche 2) : ligne sous le titre et boutons placés avant « Fermer ».
 */
export function PanneauLateral({ T, titre, onFermer, children, largeur = 760, sousTitre = null, actions = null }) {
  React.useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const touche = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [onFermer]);
  return (
    <div className="inv-fenetre-fond inv-fenetre-sur-barre" role="dialog" aria-modal="true" aria-label={titre} style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", justifyContent: "flex-end", background: "rgba(15,23,42,.25)" }} onClick={onFermer}>
      <div className="inv-fenetre" onClick={(e) => e.stopPropagation()} style={{ width: `min(${largeur}px,100%)`, height: "100%", overflowY: "auto", overflowX: "hidden", boxSizing: "border-box", background: T.bg || T.surface || "#fff", color: T.text,
        borderLeft: `1px solid ${T.border}`, padding: 16, display: "flex", flexDirection: "column", gap: 10, boxShadow: "-12px 0 32px rgba(15,23,42,.15)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 900, overflowWrap: "anywhere" }}>{titre}</div>
            {sousTitre && <div style={{ fontSize: 12, color: T.textMuted, overflowWrap: "anywhere" }}>{sousTitre}</div>}
          </div>
          <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
            {actions}
            <button className="inv-btn inv-btn-sm" onClick={onFermer}>Fermer</button>
          </div>
        </div>
        <div style={{ minWidth: 0 }}>{children}</div>
      </div>
    </div>
  );
}
