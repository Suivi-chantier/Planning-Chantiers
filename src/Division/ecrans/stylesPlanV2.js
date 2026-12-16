// Division de bâtiments — styles communs des écrans « Plan v2 » (même
// apparence que les autres pages bureau, ex. Justificatifs entreprise).
//
// Boutons (projet design-profero-plan, tâche 2) — un seul bouton principal par
// zone, l'action attendue :
//   - boutonPrincipal(actif) : fond plein gris de Profero Plan, texte blanc en
//     clair ; gris clair et texte foncé en sombre (couleursPlan.mjs) ;
//   - bouton(actif) : secondaire, contour gris et texte normal ;
//   - choix(selectionne) : bouton à bascule (outil, vue, « Afficher sur le
//     plan ») ; l'option retenue est surlignée ;
//   - onglet(actif) : l'onglet actif est souligné et surligné, comme dans
//     Rénovation.
// Un bouton désactivé (actif = false) n'a ni fond ni contour plein : contour en
// tirets, texte grisé, curseur « interdit » — jamais confondu avec un bouton actif.
// Les couleurs viennent toutes de couleursPlan.mjs (un seul endroit).
import { FONT, RADIUS, SPACING } from "../../constants";
import { CARD_SHADOW } from "../../mobileUI";
import { accentPlan, couleursEtat, variablesCss, LIEN } from "./couleursPlan.js";

export function stylesPlanV2(T, acc) { // eslint-disable-line no-unused-vars
  const a = accentPlan(T);
  const e = couleursEtat(T);
  const baseBouton = { display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 12px", minHeight: 38, borderRadius: RADIUS.md,
    fontWeight: 700, fontSize: 13, fontFamily: "inherit" };
  const desactive = { ...baseBouton, border: `1px dashed ${T.border}`, background: "transparent", color: T.textMuted, cursor: "not-allowed" };
  return {
    accent: a,
    etats: e,
    page: { ...variablesCss(T), flex: 1, minHeight: 0, overflowY: "auto", background: T.bg, color: T.text, fontFamily: "inherit", padding: SPACING.lg, paddingBottom: 96, maxWidth: 1000, margin: "0 auto", boxSizing: "border-box", width: "100%" },
    card: { background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, padding: "16px 16px", marginBottom: SPACING.sm, boxShadow: CARD_SHADOW },
    // Lisibilité (tâche 9) : au plus 2 niveaux d'encadrés. Le contenu d'un onglet n'est pas
    // encadré (la barre d'onglets le délimite) ; une sous-partie d'un encadré est une section
    // séparée par un trait et titrée, jamais un encadré de plus.
    contenuOnglet: { marginBottom: SPACING.sm },
    sectionTitre: { borderTop: `1px solid ${T.border}`, paddingTop: SPACING.md, marginTop: SPACING.md },
    titre: { fontSize: FONT.md.size, fontWeight: 800, marginBottom: 8, color: T.text },
    label: { display: "block", fontSize: FONT.sm.size, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, marginBottom: 8 },
    input: { width: "100%", boxSizing: "border-box", padding: "8px 12px", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: T.text, fontSize: 14, fontFamily: "inherit", outline: "none" },
    boutonPrincipal: (actif = true) => (actif
      ? { ...baseBouton, border: `1px solid ${a.principalFond}`, background: a.principalFond, color: a.principalTexte, cursor: "pointer" }
      : desactive),
    bouton: (actif = true) => (actif
      ? { ...baseBouton, border: `1px solid ${a.bord}`, background: "transparent", color: T.text, cursor: "pointer" }
      : desactive),
    choix: (selectionne = false, actif = true) => (!actif ? desactive : selectionne
      ? { ...baseBouton, border: `1px solid ${a.texte}`, background: a.fond20, color: T.text, fontWeight: 800, cursor: "pointer", boxShadow: `inset 0 -2px 0 ${a.texte}` }
      : { ...baseBouton, border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, cursor: "pointer" }),
    barreOnglets: { display: "flex", gap: 2, flexWrap: "wrap", borderBottom: `1px solid ${T.border}`, marginBottom: 8 },
    onglet: (actif = false) => ({ display: "inline-flex", alignItems: "center", gap: 8, padding: "8px 12px", marginBottom: -1, border: "none",
      borderBottom: `2px solid ${actif ? a.texte : "transparent"}`, borderRadius: `${RADIUS.md}px ${RADIUS.md}px 0 0`,
      background: actif ? a.fond10 : "transparent", color: actif ? T.text : T.textSub, fontWeight: actif ? 800 : 600, fontSize: 13,
      cursor: "pointer", fontFamily: "inherit" }),
    lien: LIEN,
    boutonDiscret: { border: `1px solid ${T.border}`, background: "transparent", color: T.textSub, borderRadius: 8, padding: "4px 8px", minHeight: 32, cursor: "pointer", fontFamily: "inherit", fontSize: 12 },
    // Petit bouton à bascule (affichage, mode, orientation) : l'option retenue est surlignée.
    choixDiscret: (selectionne = false) => ({ border: `1px solid ${selectionne ? a.texte : T.border}`, background: selectionne ? a.fond20 : "transparent",
      color: selectionne ? T.text : T.textSub, fontWeight: selectionne ? 800 : 500, borderRadius: 8, padding: "4px 8px", minHeight: 32, cursor: "pointer",
      fontFamily: "inherit", fontSize: 12 }),
    erreur: { fontSize: 13, color: e.bloquant.texte, fontWeight: 700 },
    succes: { fontSize: 13, color: e.succes.texte, fontWeight: 700 },
    reserve: { fontSize: 13, color: e.reserve.texte, fontWeight: 700 },
    vide: { fontSize: 13, color: T.textSub, fontStyle: "italic" },
    inconnu: { color: T.textSub, fontStyle: "italic" },
    th: { textAlign: "left", padding: "8px 8px", fontSize: FONT.sm.size, color: T.textSub, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, borderBottom: `1px solid ${T.border}` },
    td: { padding: "8px 8px", fontSize: 14, borderBottom: `1px solid ${T.border}`, verticalAlign: "top" },
    grille: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 },
  };
}
