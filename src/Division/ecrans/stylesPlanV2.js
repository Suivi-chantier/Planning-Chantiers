// Division de bâtiments — styles communs des écrans « Plan v2 » (même
// apparence que les autres pages bureau, ex. Justificatifs entreprise).
import { FONT, RADIUS, SPACING } from "../../constants";
import { CARD_SHADOW } from "../../mobileUI";

export const ROUGE = "#e15a5a";

export function stylesPlanV2(T, acc) {
  return {
    page: { flex: 1, minHeight: 0, overflowY: "auto", background: T.bg, color: T.text, fontFamily: "inherit", padding: SPACING.lg, paddingBottom: 96, maxWidth: 1000, margin: "0 auto", boxSizing: "border-box", width: "100%" },
    card: { background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, padding: "14px 16px", marginBottom: SPACING.sm, boxShadow: CARD_SHADOW },
    titre: { fontSize: FONT.md.size, fontWeight: 800, marginBottom: 8, color: T.text },
    label: { display: "block", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, marginBottom: 6 },
    input: { width: "100%", boxSizing: "border-box", padding: "9px 11px", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: T.text, fontSize: 14, fontFamily: "inherit", outline: "none" },
    bouton: (actif = true) => ({ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 12px", minHeight: 38, borderRadius: RADIUS.md,
      border: `1px solid ${actif ? acc.border : T.border}`, background: actif ? acc.bg10 : "transparent", color: actif ? acc.accent : T.textMuted,
      fontWeight: 700, fontSize: 13, cursor: actif ? "pointer" : "default", fontFamily: "inherit" }),
    boutonDiscret: { border: `1px solid ${T.border}`, background: "transparent", color: T.textMuted, borderRadius: 8, padding: "4px 9px", minHeight: 32, cursor: "pointer", fontFamily: "inherit", fontSize: 12 },
    erreur: { fontSize: 13, color: ROUGE, fontWeight: 700 },
    vide: { fontSize: 13, color: T.textMuted, fontStyle: "italic" },
    inconnu: { color: T.textMuted, fontStyle: "italic" },
    th: { textAlign: "left", padding: "8px 10px", fontSize: FONT.xs.size, color: T.textMuted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, borderBottom: `1px solid ${T.border}` },
    td: { padding: "9px 10px", fontSize: 13.5, borderBottom: `1px solid ${T.border}`, verticalAlign: "top" },
    grille: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 },
  };
}
