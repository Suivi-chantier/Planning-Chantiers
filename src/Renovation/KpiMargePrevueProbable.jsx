// Carte « Marge prévue → marge probable » — partagée par la page Phasage
// (tâche 9) et l'onglet Financier de la page Opération (tâche 4) du projet
// « Refonte de la page Opération et de la fiche chantier ».
//
// Affichage seul : les deux valeurs sont reçues telles qu'elles sont déjà
// affichées ailleurs (mêmes textes, mêmes clics). Seul l'écart est affiché en
// plus : différence des deux valeurs déjà calculées (phasageKpi.ecartMarges),
// « Écart non calculable » si l'une des deux marges manque — jamais 0.
//
// marge = { valeur: number, renseigne: bool, texte: string,
//           donnee?: Donnee (infobulle d'origine), onClick?: () => void }
import React from "react";
import { TrendingUp, TrendingDown } from "lucide-react";
import { FONT } from "../constants";
import { Icon } from "../ui";
import { eur } from "../chantierFinance";
import { Donnee } from "./chantierFinanceUI";
import { ecartMarges, santeEcartMarges } from "./phasageKpi";

export const COULEUR_SANTE_ECART = { bon: "#22c55e", attention: "#f59e0b", alerte: "#e15a5a" };

export default function KpiMargePrevueProbable({ T, dateRef, couleurIcone, prevue, probable }) {
  const ecart = ecartMarges({
    margePrev: prevue.valeur, margePrevRenseigne: prevue.renseigne !== false,
    margeProbable: probable.valeur, margeProbableRenseigne: probable.renseigne !== false,
  });
  const sante = santeEcartMarges(ecart, probable.valeur);
  const couleurEcart = COULEUR_SANTE_ECART[sante] || T.textMuted;
  const moitie = (titre, m, couleurValeur) => (
    <div onClick={m.onClick} className={m.onClick ? "p2-kpi-clic" : undefined}
      style={{ flex: 1, minWidth: 0, cursor: m.onClick ? "pointer" : "default", display: "flex", flexDirection: "column", gap: 2 }}>
      <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: .5, textTransform: "uppercase", color: T.textMuted,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titre}</div>
      <div style={{ fontSize: FONT.md.size + 1, fontWeight: 800, color: couleurValeur || T.text, letterSpacing: -.3,
        lineHeight: 1.1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {m.donnee
          ? <Donnee donnee={m.donnee} T={T} dateRef={dateRef}>{m.texte}</Donnee>
          : m.texte}
      </div>
    </div>
  );
  return (
    <div style={{
      background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14,
      boxShadow: "0 1px 2px rgba(16,24,40,0.04), 0 6px 18px rgba(16,24,40,0.06)",
      padding: "11px 13px", display: "flex", flexDirection: "column", gap: 6, minWidth: 0,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 9, fontWeight: 800,
        letterSpacing: .8, textTransform: "uppercase", color: T.textMuted }}>
        <span style={{
          width: 18, height: 18, borderRadius: 5, flexShrink: 0,
          background: `color-mix(in srgb, ${couleurIcone || T.textMuted} 18%, transparent)`, color: couleurIcone || T.textMuted,
          display: "inline-flex", alignItems: "center", justifyContent: "center",
        }}>
          <Icon as={probable.valeur >= 0 ? TrendingUp : TrendingDown} size={11} strokeWidth={2.4}/>
        </span>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Marge prévue → probable</span>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 6, minWidth: 0 }}>
        {moitie("Au devis", prevue, null)}
        <span style={{ color: T.textMuted, fontSize: FONT.sm.size, paddingBottom: 2, flexShrink: 0 }}>→</span>
        {moitie("Probable", probable, probable.valeur < 0 ? "#e15a5a" : null)}
      </div>
      <div style={{ fontSize: FONT.xs.size, color: couleurEcart, fontWeight: 700,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
        title={ecart == null ? "Écart non calculable (une des deux marges manque)" : undefined}>
        {ecart == null
          ? "Écart non calculable (une des deux marges manque)"
          : `Écart ${ecart >= -0.5 ? "+" : "−"}${eur(Math.abs(ecart))} (probable − prévue)`}
      </div>
    </div>
  );
}
