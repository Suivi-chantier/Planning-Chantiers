// ════════════════════════════════════════════════════════════════════════════
// KIT UI MOBILE — langage visuel premium (référence figée le 2026-06-30)
//
// Optimisé pour le THÈME CLAIR (cartes blanches surélevées sur fond #f7f7f7),
// fonctionne aussi en sombre. À réutiliser sur TOUTES les pages mobiles pour une
// finition cohérente. Patterns :
//   - MobileHero    : bandeau dégradé sombre + halos colorés, titre + chips
//   - MobileStat    : carte KPI surélevée, icône pleine à ombre colorée, chiffre
//   - MobileSection : carte accordéon (accent gauche coloré, métrique en pastille,
//                     ouverture animée)
//   - MobileCard    : carte générique surélevée (accent gauche optionnel)
//   - HeroTuile / HeroPastille : case et pastille communes des bandeaux
//
// Présentation (demande de François du 05/12/2026, tâche 14) : même langage
// que Banque, Validation… avec un contraste relevé dans tous les bandeaux
// (couleurs et ratios dans src/contrasteHero.mjs).
// ════════════════════════════════════════════════════════════════════════════
import React, { useState } from "react";
import { Icon } from "./ui";
import { ChevronDown } from "lucide-react";
import { HERO, HALO_ACCENT_ALPHA_HEX, HALO_BLEU, couleurTonHero, couleurLisibleBandeau } from "./contrasteHero.js";

export { HERO, couleurTonHero, couleurLisibleBandeau };

// Ombre douce en couches : donne la profondeur "appli pro" sur fond clair.
export const CARD_SHADOW = "0 1px 2px rgba(16,24,40,0.04), 0 6px 18px rgba(16,24,40,0.06)";

// ─── HERO ─────────────────────────────────────────────────────────────────────
// eyebrow : petite ligne au-dessus (date, contexte) ; title : titre principal ;
// right : élément à droite (météo, action…) ; chips : [{icon,value,label,color}] ;
// children : contenu facultatif sous le titre (ex. sélecteur de chantier).
// Contraste (demande de François du 05/12/2026, tâche 14) : halos atténués,
// textes secondaires relevés, cases plus sombres que le fond — couleurs dans
// src/contrasteHero.mjs, ratios vérifiés par scripts/verif-contraste-bandeau.mjs.
const STYLE_HERO = `
  .hero-tuile{transition:background .15s, border-color .15s}
  .hero-tuile.hero-cliquable:hover{background:${HERO.caseFondSurvol}!important;border-color:rgba(255,255,255,0.28)!important}
  .hero-tuile.hero-cliquable:focus-visible{outline:2px solid #fff;outline-offset:2px}
`;
export function MobileHero({ eyebrow, title, right, chips, accent = "#FFC200", logo, children }) {
  return (
    <div style={{
      borderRadius: 18, padding: "17px 18px 18px", position: "relative", overflow: "hidden",
      background: "linear-gradient(135deg, #1c2536 0%, #2f3a52 60%, #3a3050 100%)",
      boxShadow: "0 12px 30px rgba(16,24,40,0.22)",
    }}>
      <style>{STYLE_HERO}</style>
      <div style={{ position: "absolute", top: -50, right: -40, width: 170, height: 170, borderRadius: "50%", background: `radial-gradient(circle, ${accent}${HALO_ACCENT_ALPHA_HEX}, transparent 70%)`, pointerEvents: "none" }}/>
      <div style={{ position: "absolute", bottom: -60, left: -30, width: 140, height: 140, borderRadius: "50%", background: `radial-gradient(circle, ${HALO_BLEU}, transparent 70%)`, pointerEvents: "none" }}/>
      <div style={{ position: "relative" }}>
        {logo && <img src={logo} alt="" style={{ height: 26, objectFit: "contain", objectPosition: "left", display: "block", marginBottom: 10 }}/>}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            {eyebrow && <div className="mui-hero-surtitre" style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: 0.3, color: HERO.eyebrow, textTransform: "capitalize" }}>{eyebrow}</div>}
            <div style={{ fontSize: 27, fontWeight: 800, letterSpacing: -0.4, color: "#fff", marginTop: 3, overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
          </div>
          {right}
        </div>
        {chips && chips.length > 0 && (
          <div style={{ marginTop: 14, display: "flex", gap: 8, flexWrap: "wrap" }}>
            {chips.map((c, i) => (
              <HeroPastille key={i} icone={c.icon} couleurIcone={c.color || accent} valeur={c.value} texte={c.label}/>
            ))}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

// ─── CASE DE BANDEAU (commune à toutes les pages à MobileHero) ─────────────────
// icone / couleurIcone : petite icône (couleur vive conservée) ;
// libelle : titre de la case (majuscules) ; valeur : chiffre principal ;
// sous : petit texte (chaîne, élément, ou tableau de lignes) ;
// tonSous / tonValeur : "neutre" | "vert" | "orange" | "rouge" | "bleu" ;
// couleurValeur / couleurSousTexte : couleur explicite du chiffre / du petit
// texte (une ancienne couleur vive est éclaircie automatiquement) ;
// libelleEnBas : le libellé passe sous le chiffre (compteurs) ;
// barre : pourcentage 0-100 (barre fine sous le chiffre), couleurBarre ;
// actif / onClick : case cliquable (bouton, aria-pressed) ; accent : couleur
// du contour quand la case est active. Tout autre attribut (data-*, aria-*,
// title, className) est transmis tel quel.
export function HeroTuile({
  icone, couleurIcone, libelle, valeur, sous, tonSous, tonValeur, couleurValeur, couleurSousTexte,
  barre, couleurBarre, actif, onClick, accent, valeurStyle, libelleStyle, style, className,
  libelleEnBas = false, as, children, ...rest
}) {
  const Tag = as || (onClick ? "button" : "div");
  const estBouton = Tag === "button";
  const couleurChiffre = couleurValeur ? couleurLisibleBandeau(couleurValeur) : tonValeur ? couleurTonHero(tonValeur) : HERO.valeur;
  const couleurSous = couleurSousTexte ? couleurLisibleBandeau(couleurSousTexte) : tonSous ? couleurTonHero(tonSous) : HERO.sous;
  const sousEnGras = !!couleurSousTexte || (tonSous && tonSous !== "neutre");
  const lignes = sous == null || sous === "" ? [] : Array.isArray(sous) ? sous : [sous];
  const contour = actif ? (accent || couleurIcone || "#fff") : HERO.caseBordure;
  const enTete = (icone || libelle != null) ? (
    <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
      {icone && <Icon as={icone} size={14} style={{ color: couleurIcone || HERO.libelle, flexShrink: 0 }}/>}
      {libelle != null && (
        <span style={{
          fontSize: HERO.taillesMin.libelle, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase",
          color: actif ? "#fff" : HERO.libelle, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", ...libelleStyle,
        }}>{libelle}</span>
      )}
    </span>
  ) : null;
  return (
    <Tag
      type={estBouton ? "button" : undefined}
      onClick={onClick}
      aria-pressed={estBouton && onClick && actif !== undefined ? !!actif : undefined}
      className={["hero-tuile", onClick ? "hero-cliquable" : "", className || ""].join(" ").trim()}
      {...rest}
      style={{
        display: "flex", flexDirection: "column", gap: 5, minWidth: 0, textAlign: "left", fontFamily: "inherit",
        background: actif ? HERO.caseFondActif : HERO.caseFond,
        border: `1px solid ${contour}`, borderRadius: 13, padding: "10px 12px",
        boxShadow: actif ? `0 0 0 1px ${contour}` : "none",
        cursor: onClick ? "pointer" : rest.title ? "help" : "default", color: "#fff",
        ...style,
      }}>
      {!libelleEnBas && enTete}
      {valeur != null && (
        <span style={{ fontSize: 20, fontWeight: 800, color: couleurChiffre, letterSpacing: -0.4, lineHeight: 1.15, ...valeurStyle }}>{valeur}</span>
      )}
      {libelleEnBas && enTete}
      {barre != null && Number.isFinite(Number(barre)) && (
        <span style={{ display: "block", height: 5, borderRadius: 999, background: "rgba(255,255,255,0.16)", overflow: "hidden" }}>
          <span style={{ display: "block", height: "100%", width: `${Math.max(0, Math.min(100, Number(barre)))}%`, background: couleurBarre || couleurIcone || "#fff", borderRadius: 999 }}/>
        </span>
      )}
      {lignes.map((l, i) => (
        <span key={i} style={{ display: "block", fontSize: HERO.taillesMin.sous, color: couleurSous, lineHeight: 1.35, fontWeight: sousEnGras ? 700 : 500 }}>{l}</span>
      ))}
      {children}
    </Tag>
  );
}

// ─── PASTILLE DE BANDEAU ──────────────────────────────────────────────────────
// Petite pastille horizontale : icône, valeur en gras, texte. Même fond que
// les cases. Cliquable si onClick (aria-pressed = actif).
export function HeroPastille({ icone, couleurIcone, valeur, texte, tonTexte, actif, onClick, accent, style, className, children, ...rest }) {
  const Tag = onClick ? "button" : "div";
  const contour = actif ? (accent || couleurIcone || "#fff") : HERO.caseBordure;
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-pressed={onClick && actif !== undefined ? !!actif : undefined}
      className={["hero-tuile", onClick ? "hero-cliquable" : "", className || ""].join(" ").trim()}
      {...rest}
      style={{
        display: "flex", alignItems: "center", gap: 7, minWidth: 0, textAlign: "left", fontFamily: "inherit",
        background: actif ? HERO.caseFondActif : HERO.caseFond, border: `1px solid ${contour}`,
        borderRadius: 11, padding: "7px 11px", cursor: onClick ? "pointer" : "default", color: "#fff",
        ...style,
      }}>
      {icone && <Icon as={icone} size={14} style={{ color: couleurIcone || HERO.libelle, flexShrink: 0 }}/>}
      {valeur != null && valeur !== "" && <span style={{ color: "#fff", fontWeight: 800, fontSize: 14 }}>{valeur}</span>}
      {texte != null && texte !== "" && <span style={{ color: tonTexte ? couleurTonHero(tonTexte) : HERO.sous, fontSize: HERO.taillesMin.sous, lineHeight: 1.3 }}>{texte}</span>}
      {children}
    </Tag>
  );
}

// ─── KPI ────────────────────────────────────────────────────────────────────
export function MobileStat({ icon: IconComp, label, value, sub, bar, color, T }) {
  return (
    <div style={{
      background: `linear-gradient(155deg, ${color}14, ${T.surface} 58%)`,
      borderRadius: 16, border: `1px solid ${T.border}`,
      boxShadow: CARD_SHADOW, padding: "14px 14px 13px",
      display: "flex", flexDirection: "column", gap: 9, position: "relative", overflow: "hidden",
    }}>
      <div style={{
        width: 38, height: 38, borderRadius: 12,
        background: `linear-gradient(135deg, ${color}, ${color}c0)`, color: "#fff",
        display: "flex", alignItems: "center", justifyContent: "center",
        boxShadow: `0 5px 14px ${color}55`,
      }}><Icon as={IconComp} size={19} strokeWidth={2.3}/></div>
      <div style={{ fontSize: 28, fontWeight: 800, color: T.text, letterSpacing: -0.6, lineHeight: 1 }}>{value}</div>
      <div className="mui-stat-libelle" style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: T.textMuted }}>{label}</div>
      {bar != null && (
        <div style={{ height: 5, borderRadius: 3, background: T.card, overflow: "hidden", marginTop: 1 }}>
          <div style={{ height: "100%", width: `${Math.max(3, bar)}%`, background: `linear-gradient(90deg, ${color}, ${color}cc)`, borderRadius: 3, transition: "width .4s" }}/>
        </div>
      )}
      {sub && <div className="mui-stat-sous" style={{ fontSize: 11, color: T.textSub, fontWeight: 600 }}>{sub}</div>}
    </div>
  );
}

// ─── SECTION ACCORDÉON ────────────────────────────────────────────────────────
export function MobileSection({ title, icon: IconComp, summary, summaryTone, defaultOpen = false, T, accent = "#FFC200", children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{
      background: T.surface, border: `1px solid ${T.border}`, borderLeft: `3px solid ${accent}`,
      borderRadius: 16, overflow: "hidden", boxShadow: CARD_SHADOW,
    }}>
      <button className="mui-section-entete" onClick={() => setOpen(o => !o)} style={{
        width: "100%", display: "flex", alignItems: "center", gap: 12,
        padding: "14px 15px", background: "transparent", border: "none",
        cursor: "pointer", fontFamily: "inherit", color: T.text, textAlign: "left",
      }}>
        {IconComp && (
          <div style={{
            width: 34, height: 34, borderRadius: 10, flexShrink: 0,
            background: `linear-gradient(135deg, ${accent}2e, ${accent}14)`, color: accent,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}><Icon as={IconComp} size={17} strokeWidth={2.2}/></div>
        )}
        <span className="mui-section-titre" style={{ fontWeight: 700, fontSize: 16, letterSpacing: -0.2 }}>{title}</span>
        <span className="mui-section-droite" style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
          {summary != null && summary !== "" && (
            <span className="mui-section-resume" style={{
              fontSize: 13, fontWeight: 800, lineHeight: 1,
              color: summaryTone || T.textSub,
              background: summaryTone ? `${summaryTone}1f` : T.card,
              padding: "5px 10px", borderRadius: 999,
            }}>{summary}</span>
          )}
          <Icon as={ChevronDown} size={18} style={{ color: T.textMuted, transform: open ? "rotate(180deg)" : "none", transition: "transform .25s ease" }}/>
        </span>
      </button>
      <div style={{ display: "grid", gridTemplateRows: open ? "1fr" : "0fr", transition: "grid-template-rows .28s ease" }}>
        <div style={{ overflow: "hidden" }}>
          <div style={{ padding: "0 15px 15px" }}>{children}</div>
        </div>
      </div>
    </div>
  );
}

// ─── CARTE GÉNÉRIQUE ──────────────────────────────────────────────────────────
// Carte surélevée non repliable (accent gauche optionnel).
export function MobileCard({ accent, T, style, children }) {
  return (
    <div style={{
      background: T.surface, border: `1px solid ${T.border}`,
      ...(accent ? { borderLeft: `3px solid ${accent}` } : {}),
      borderRadius: 16, boxShadow: CARD_SHADOW, ...style,
    }}>
      {children}
    </div>
  );
}

// ─── PILL (badge) ─────────────────────────────────────────────────────────────
export function Pill({ children, color = "#5b8af5", solid = false, style }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      fontSize: 12, fontWeight: 800, lineHeight: 1, whiteSpace: "nowrap",
      padding: "5px 10px", borderRadius: 999,
      color: solid ? "#fff" : color,
      background: solid ? color : `${color}1f`,
      ...(solid ? {} : { border: `1px solid ${color}33` }),
      ...style,
    }}>{children}</span>
  );
}

// ─── PASTILLE DE STATUT ───────────────────────────────────────────────────────
export function StatusDot({ color = "#22c55e", size = 8 }) {
  return <span style={{ width: size, height: size, borderRadius: "50%", background: color, flexShrink: 0, boxShadow: `0 0 0 3px ${color}22` }}/>;
}

// ─── SÉLECTEUR SEGMENTÉ (onglets) ─────────────────────────────────────────────
// tabs : [{ id, label, icon, count }]
export function MobileTabs({ tabs, value, onChange, accent = "#FFC200", onAccent = "#fff", T }) {
  return (
    <div style={{ display: "flex", gap: 6, overflowX: "auto", WebkitOverflowScrolling: "touch", paddingBottom: 2 }}>
      {tabs.map(t => {
        const sel = t.id === value;
        return (
          <button key={t.id} className="mui-onglet" onClick={() => onChange(t.id)} style={{
            flex: "0 0 auto", display: "inline-flex", alignItems: "center", gap: 6,
            padding: "9px 14px", borderRadius: 12, cursor: "pointer", fontFamily: "inherit",
            fontSize: 13, fontWeight: 700, transition: "all .15s", whiteSpace: "nowrap",
            background: sel ? `linear-gradient(135deg, ${accent}, ${accent}cc)` : T.surface,
            color: sel ? onAccent : T.textSub,
            border: `1px solid ${sel ? "transparent" : T.border}`,
            boxShadow: sel ? `0 5px 14px ${accent}55` : CARD_SHADOW,
          }}>
            {t.icon && <Icon as={t.icon} size={15}/>}
            {t.label}
            {t.count != null && <span className="mui-onglet-compteur" style={{ fontSize: 11, fontWeight: 800, opacity: 0.85 }}>· {t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ─── ÉLÉMENT DE LISTE SURÉLEVÉ ────────────────────────────────────────────────
export function MobileListItem({ accent, icon: IconComp, title, subtitle, right, onClick, T, children }) {
  const c = accent || "#5b8af5";
  return (
    <div onClick={onClick} style={{
      background: T.surface, border: `1px solid ${T.border}`,
      ...(accent ? { borderLeft: `4px solid ${accent}` } : {}),
      borderRadius: 14, boxShadow: CARD_SHADOW, padding: "12px 14px",
      display: "flex", alignItems: "center", gap: 12, cursor: onClick ? "pointer" : "default",
    }}>
      {IconComp && (
        <div style={{
          width: 36, height: 36, borderRadius: 11, flexShrink: 0,
          background: `linear-gradient(135deg, ${c}, ${c}c0)`, color: "#fff",
          display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 4px 12px ${c}44`,
        }}><Icon as={IconComp} size={18}/></div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</div>
        {subtitle && <div style={{ fontSize: 12.5, color: T.textSub, marginTop: 2 }}>{subtitle}</div>}
        {children}
      </div>
      {right}
    </div>
  );
}

// ─── ÉTAT VIDE ────────────────────────────────────────────────────────────────
export function MobileEmptyState({ icon: IconComp, title, hint, T }) {
  return (
    <div style={{ textAlign: "center", padding: "36px 24px", color: T.textMuted }}>
      {IconComp && (
        <div style={{ width: 56, height: 56, borderRadius: 16, margin: "0 auto 14px", background: T.card, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon as={IconComp} size={26} style={{ opacity: 0.5 }}/>
        </div>
      )}
      <div style={{ fontSize: 15, fontWeight: 700, color: T.textSub }}>{title}</div>
      {hint && <div style={{ fontSize: 13, marginTop: 6, lineHeight: 1.5, maxWidth: 280, margin: "6px auto 0" }}>{hint}</div>}
    </div>
  );
}

// ─── BANDEAU DE CHIFFRES CLÉS (pages-outils) ──────────────────────────────────
// items : [{ label, value, color, icon }]
export function SummaryBar({ items, T }) {
  return (
    <div style={{ display: "flex", gap: 10, overflowX: "auto", WebkitOverflowScrolling: "touch", paddingBottom: 2 }}>
      {items.map((it, i) => {
        const c = it.color || "#5b8af5";
        return (
          <div key={i} style={{
            flex: "1 0 auto", minWidth: 0,
            background: `linear-gradient(155deg, ${c}14, ${T.surface} 60%)`,
            border: `1px solid ${T.border}`, borderRadius: 14, boxShadow: CARD_SHADOW,
            padding: "10px 14px", display: "flex", flexDirection: "column", gap: 3,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {it.icon && <Icon as={it.icon} size={14} style={{ color: c }}/>}
              <span style={{ fontSize: 21, fontWeight: 800, color: T.text, letterSpacing: -0.4, lineHeight: 1 }}>{it.value}</span>
            </div>
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: T.textMuted }}>{it.label}</span>
          </div>
        );
      })}
    </div>
  );
}
