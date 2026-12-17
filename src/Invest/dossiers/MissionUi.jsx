// src/Invest/dossiers/MissionUi.jsx — composants d'affichage partagés de la mission Offre 2 (aucun appel base).
// DA Profero : bleu marine pour la structure et la lecture, doré en accent rare (étape actuelle, bouton principal).
import React from "react";
import { MARQUE } from "../../constants";

export const MARINE = "#16233f";
export const COULEURS = { termine: "#16a34a", cours: "#2563eb", avenir: "#94a3b8", bloque: "#dc2626", na: "#cbd5e1", ok: "#16a34a", a_faire: "#d97706" };
export const eur = (v) => (v == null || v === "" ? null : `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Number(v))} €`);
export const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : null);
export const aujourdhuiIso = () => new Date().toISOString().slice(0, 10);

/** Carte compacte : titre en capitales discrètes, filet léger, pas de grand cadre. */
export function Bloc({ T, titre, action, children, style, id }) {
  return (
    <section id={id} style={{ background: T.surface || T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: "11px 14px", minWidth: 0, ...style }}>
      {(titre || action) && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8, paddingBottom: 6, borderBottom: `1px solid ${T.rowBorder || T.border}` }}>
          <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: 0.9, textTransform: "uppercase", color: T.textSub }}>{titre}</div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export const Pastille = ({ couleur, children, titre }) => (
  <span title={titre} style={{ fontSize: 10.5, fontWeight: 800, color: couleur, background: `${couleur}14`, border: `1px solid ${couleur}30`, borderRadius: 999, padding: "1px 8px", whiteSpace: "nowrap" }}>{children}</span>
);

/** Donnée : valeur ou « À compléter » (jamais 0 à la place d'une absence ; un vrai 0 s'affiche 0). */
export function Donnee({ T, libelle, valeur, type, fort, source }) {
  const absent = valeur === null || valeur === undefined || valeur === "";
  const texte = absent ? "À compléter" : type === "eur" ? eur(valeur) : type === "pct" ? `${String(valeur).replace(".", ",")} %` : String(valeur);
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 10.5, color: T.textMuted, fontWeight: 700 }}>{libelle}</div>
      <div style={{ fontSize: fort ? 14.5 : 12.5, fontWeight: absent ? 600 : fort ? 900 : 700, color: absent ? "#b45309" : T.text, overflowWrap: "anywhere" }}>{texte}</div>
      {source && <div style={{ fontSize: 10, color: T.textMuted, fontWeight: 500 }}>{source}</div>}
    </div>
  );
}
export const GrilleDonnees = ({ T, donnees, colonnes = 150 }) => (
  <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit,minmax(${colonnes}px,1fr))`, gap: "8px 14px" }}>
    {donnees.map((d) => <Donnee key={d.cle || d.libelle} T={T} {...d} />)}
  </div>
);

/** État vide intelligent : un titre, une phrase, une action. */
export function EtatVide({ T, titre, texte, action }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "9px 12px", borderRadius: 10, border: `1px dashed ${T.border}` }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: T.text }}>{titre}</div>
        {texte && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 1 }}>{texte}</div>}
      </div>
      {action}
    </div>
  );
}

/**
 * Chemin d'étapes (« path » façon Salesforce, projet simplification-crm tâche 4) : pastilles en chevrons, en tête de mission.
 * Faites en vert, étape en cours en couleur de la marque, bloquées en rouge, à venir en gris, non applicables barrées.
 * Composant d'affichage seul : les pastilles arrivent toutes faites (fiche.chemin ou frise de la mission Offre 2) ;
 * `onClic(pastille)` déplie l'étape juste sous le chemin (tâche 6 : plus de changement d'onglet ni de panneau latéral) ;
 * `ouverte` = clé de l'étape dépliée : sa pastille est soulignée d'un trait doré et annoncée « dépliée ».
 * Sur petit écran, le chemin défile horizontalement.
 * pastille : { cle, libelle, sous?, etat: fait|cours|avenir|bloque|na, courante, cliquable, titre }
 */
export function CheminEtapes({ T, pastilles = [], onClic, ouverte = null, libelle = "Chemin des étapes de la mission" }) {
  if (!pastilles.length) return <div style={{ fontSize: 12, color: T.textMuted }}>Aucune étape de parcours pour cette mission.</div>;
  return (
    <div data-chemin-etapes="oui" style={{ overflowX: "auto", WebkitOverflowScrolling: "touch", paddingBottom: 2 }}>
      <ol aria-label={libelle} style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", minWidth: "min-content", width: "100%" }}>
        {pastilles.map((p, i) => {
          const fond = p.etat === "bloque" ? COULEURS.bloque : p.courante ? MARQUE.bleu700 : p.etat === "fait" ? COULEURS.termine : p.etat === "cours" ? MARQUE.bleu100 : `${T.textMuted}22`;
          const texte = p.etat === "bloque" || p.courante || p.etat === "fait" ? "#fff" : p.etat === "cours" ? MARQUE.bleu700 : T.textSub;
          const premier = i === 0, dernier = i === pastilles.length - 1;
          const forme = `polygon(0 0, calc(100% - ${dernier ? 0 : 10}px) 0, 100% 50%, calc(100% - ${dernier ? 0 : 10}px) 100%, 0 100%, ${premier ? 0 : 10}px 50%)`;
          const statut = p.etat === "fait" ? "fait" : p.etat === "bloque" ? "bloquée" : p.courante ? "en cours" : p.etat === "cours" ? "entamée" : p.etat === "na" ? "non applicable" : "à venir";
          const estOuverte = !!ouverte && p.cle === ouverte;
          return (
            <li key={p.cle} aria-current={p.courante ? "step" : undefined} data-etape-ouverte={estOuverte ? "oui" : undefined}
              style={{ flex: p.courante ? "1.6 0 auto" : "1 0 auto", minWidth: p.courante ? 128 : 84, marginLeft: premier ? 0 : -6 }}>
              <button type="button" onClick={() => p.cliquable && onClic?.(p)} disabled={!p.cliquable} title={p.titre || `${p.libelle} — ${statut}`}
                aria-expanded={p.cliquable ? estOuverte : undefined} aria-controls={p.cliquable ? "etape-depliee" : undefined}
                aria-label={`${p.libelle} : ${statut}${p.cliquable ? (estOuverte ? " — refermer l'étape" : " — déplier l'étape") : ""}`}
                style={{ all: "unset", boxSizing: "border-box", display: "block", width: "100%", cursor: p.cliquable ? "pointer" : "default", clipPath: forme,
                  background: fond, color: texte, padding: `6px ${dernier ? 10 : 16}px 6px ${premier ? 10 : 16}px`, textAlign: "center", minHeight: 34,
                  opacity: p.etat === "na" ? 0.6 : 1 }}>
                <div style={{ fontSize: p.courante ? 12.5 : 11.5, fontWeight: p.courante || p.etat === "bloque" ? 900 : 700, whiteSpace: "nowrap", textDecoration: p.etat === "na" ? "line-through" : "none" }}>
                  {p.etat === "fait" ? "✓ " : p.etat === "bloque" ? "⛔ " : ""}{p.libelle}
                </div>
                {(p.sous || p.courante || p.etat === "bloque") && (
                  <div style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: 0.3, whiteSpace: "nowrap", opacity: 0.9 }}>{p.sous || (p.etat === "bloque" ? "Bloquée" : "En cours")}</div>
                )}
              </button>
              <div aria-hidden="true" style={{ height: 3, margin: "2px 12px 0", borderRadius: 2, background: estOuverte ? MARQUE.or500 : "transparent" }} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Étape dépliée (projet simplification-crm, tâche 6) : la sous-section qui s'ouvre JUSTE SOUS le chemin quand on clique
 * une étape — pleine largeur, sans changer d'onglet ni de page. En-tête : nom de l'étape, son statut, « Tout le détail »
 * (facultatif : ouvre le bloc complet sur la même page) et « Fermer ». Une seule à la fois (l'écran garde une seule clé).
 * À l'ouverture depuis le chemin, l'écran défile juste ce qu'il faut pour la montrer. Tâche 7 : ouverte depuis un bouton
 * plus bas (« À faire maintenant », Points d'attention, Analyse…), `demande` change à chaque demande et l'écran remonte
 * jusqu'au chemin (zone `data-zone-chemin`) : on voit l'étape ET sa place dans le chemin, sans changer d'onglet.
 */
export function EtapeDepliee({ T, cle, titre, statut, onFermer, onDetail, demande = null, children }) {
  const ref = React.useRef(null);
  React.useEffect(() => {
    const zone = demande ? ref.current?.closest?.("[data-zone-chemin]") : null;
    if (zone?.scrollIntoView) zone.scrollIntoView({ behavior: "smooth", block: "start" });
    else if (ref.current?.scrollIntoView) ref.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [cle, demande]);
  return (
    <section ref={ref} id="etape-depliee" data-etape-depliee={cle} role="region" aria-label={`Étape dépliée : ${titre}`}
      style={{ width: "100%", boxSizing: "border-box", marginTop: 6, padding: "10px 12px", borderRadius: 10, border: `1px solid ${T.border}`,
        borderTop: `3px solid ${MARQUE.or500}`, background: T.bg || T.surface || T.card, display: "flex", flexDirection: "column", gap: 10, minWidth: 0, scrollMarginTop: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <span style={{ fontSize: 14, fontWeight: 900, color: T.text }}>▾ {titre}</span>
          {statut && <span style={{ fontSize: 12, fontWeight: 700, color: T.textSub }}> · {statut}</span>}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {onDetail && <button type="button" className="inv-btn inv-btn-sm" onClick={onDetail} title="Ouvre le bloc complet plus bas, sur cette page">Tout le détail ↓</button>}
          <button type="button" className="inv-btn inv-btn-sm" onClick={onFermer} title="Replie l'étape ; le chemin reste affiché">Replier ▴</button>
        </div>
      </div>
      {children}
    </section>
  );
}

/** Bloc empilé dans un onglet regroupé : titre de section + ancre `mission-bloc-<cle>` (les anciens liens y font défiler l'écran). */
export function SectionEmpilee({ T, cle, libelle, children }) {
  return (
    <section id={`mission-bloc-${cle}`} data-bloc-mission={cle} style={{ scrollMarginTop: 12, display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
      <h3 style={{ margin: "4px 0 0", fontSize: 13, fontWeight: 900, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, borderLeft: `3px solid ${MARQUE.or500}`, paddingLeft: 8 }}>{libelle}</h3>
      {children}
    </section>
  );
}

/** Défile jusqu'au bloc visé par un ancien lien (ancre = { cle, n } ; n change à chaque demande pour rejouer le défilement). */
export function useDefilerVersBloc(ancre, onglet, pret = true) {
  React.useEffect(() => {
    if (!pret || !ancre?.cle || typeof document === "undefined") return;
    const el = document.getElementById(`mission-bloc-${ancre.cle}`);
    if (el?.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [ancre, onglet, pret]);
}

/** Pipeline horizontal générique (financement, acquisition). */
export function Pipeline({ T, etapes }) {
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: `repeat(${etapes.length}, minmax(0,1fr))`, gap: 4 }}>
      {etapes.map((e) => (
        <li key={e.libelle} style={{ minWidth: 0, textAlign: "center" }}>
          <div style={{ height: e.etat === "cours" ? 6 : 4, borderRadius: 3, marginBottom: 4, background: e.etat === "termine" ? MARINE : e.etat === "cours" ? T.accent : `${T.textMuted}40` }} />
          <div style={{ fontSize: 11, fontWeight: e.etat === "cours" ? 900 : 600, color: e.etat === "cours" ? T.text : e.etat === "termine" ? T.textSub : T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.etat === "termine" ? "✓ " : ""}{e.libelle}</div>
        </li>
      ))}
    </ol>
  );
}
