// ─────────────────────────────────────────────────────────────────────────────
// « Budget Invest, devis et coût réel » (projet Passerelles Invest ↔
// Rénovation, lot 4). LECTURE SEULE.
//
// Un seul tableau (budget Invest transmis / devis signés / coût réel), trois
// endroits :
//   - fiche du bien (Stock de biens)         : BudgetDevisCoutBien ;
//   - fiche Opération (bloc Provenance Invest) : BudgetDevisCoutOperation ;
//   - page Finance Invest                     : BiensTransmisFinanceInvest ;
// plus l'encart du chiffrage (EncartBudgetInvestChiffrage).
// Interrupteur coupé (ou fermé pour cet utilisateur) : rien n'est monté et
// rien n'est lu (hors l'interrupteur lui-même).
//
// Chiffres : budgetDevisCout.mjs (aucune addition ici). Le coût réel est un
// TOTAL : jamais de main-d'œuvre, de matériaux, de frais généraux séparés, ni
// de marge (Q5). Il n'est lu que si tous les chantiers sont terminés.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useMemo } from "react";
import { usePasserellesActives } from "./passerellesDonnees.js";
import { useLiensInvestOperations } from "./transmissionDonnees.js";
import { useSuiviTravauxBien } from "./TravauxRenovationInvest.jsx";
import { useFinanceChantiers } from "./coutReelDonnees.js";
import { budgetInvest, bandeauBudget } from "./passerellesTransmission.js";
import { coutReelOperation, tableauBudgetDevisCout, encartBudgetChiffrage, tousTermines, LIBELLES_LOT4 } from "./budgetDevisCout.js";
import { eurFacturation } from "../Renovation/FacturationOperation.jsx";

const ORANGE = "#d97706", ROUGE = "#dc2626";
const VIDE = [];

const Cellule = ({ T, libelle, valeur, sous = [], titre, couleur }) => (
  <div title={titre} style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
    <div style={{ fontSize: 10.5, fontWeight: 700, color: T?.textMuted, textTransform: "uppercase", letterSpacing: 0.4 }}>{libelle}</div>
    <div style={{ fontSize: 13.5, fontWeight: 800, color: couleur || T?.text }}>{valeur}</div>
    {sous.filter((s) => s && s.texte).map((s, i) => <div key={i} style={{ fontSize: 11.5, color: s.couleur || T?.textMuted, fontWeight: s.gras ? 700 : 400 }}>{s.texte}</div>)}
  </div>
);

const ligneEcart = (e) => (e ? { texte: `écart : ${e.texte} du budget HT estimé`, couleur: e.depasse ? ORANGE : null, gras: e.depasse } : null);

/** Tableau à trois colonnes. `tableau` = tableauBudgetDevisCout(...). */
export function TableauBudgetDevisCout({ T, tableau, bandeau = null }) {
  if (!tableau) return null;
  const { budget, devis, cout } = tableau;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {bandeau && <div style={{ border: `1px solid ${ORANGE}55`, background: `${ORANGE}12`, borderRadius: 10, padding: "5px 9px", color: ORANGE, fontSize: 12.5, fontWeight: 700 }}>{bandeau.texte} (montants TTC)</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        <Cellule T={T} libelle={LIBELLES_LOT4.budget} titre={LIBELLES_LOT4.budgetExplication}
          valeur={budget.texteTTC} couleur={budget.renseigne ? null : ORANGE}
          sous={budget.renseigne ? [{ texte: budget.texteHT }, { texte: budget.mention }] : []} />
        <Cellule T={T} libelle={LIBELLES_LOT4.devisSignes} titre={LIBELLES_LOT4.devisExplication}
          valeur={devis.texte} couleur={devis.montant == null ? ORANGE : null}
          sous={[{ texte: devis.detail }, ligneEcart(tableau.ecartDevis)]} />
        <Cellule T={T} libelle={LIBELLES_LOT4.coutReel} titre={LIBELLES_LOT4.coutExplication}
          valeur={cout.texte} couleur={cout.disponible ? null : ORANGE}
          sous={[{ texte: cout.detail, couleur: cout.disponible && cout.detail ? ORANGE : null }, ligneEcart(tableau.ecartCout)]} />
      </div>
    </div>
  );
}

const Cadre = ({ T, titre, children }) => (
  <div className="inv-card">
    <div className="inv-card-hd blue"><span>{titre}</span></div>
    <div className="inv-card-bd">{children}</div>
  </div>
);

/** Coût réel d'une opération lu côté Invest : seulement si tous les chantiers sont terminés. */
function useCoutReelInvest(chantiers, actif) {
  const termine = actif && tousTermines(chantiers);
  const fin = useFinanceChantiers(chantiers, termine);
  return useMemo(() => coutReelOperation({ chantiers, finParChantier: fin.finParChantier, erreur: fin.erreur, eur: eurFacturation }), [chantiers, fin.finParChantier, fin.erreur]);
}

/** Fiche du bien : tableau du bien transmis. Rien si l'interrupteur est fermé ou le bien non transmis. */
export function BudgetDevisCoutBien({ T, bien, profil }) {
  const suivi = useSuiviTravauxBien(bien?.id || null, profil);
  const chantiers = suivi.donnees?.chantiers || VIDE;
  const cout = useCoutReelInvest(chantiers, suivi.lie);
  if (!suivi.lie || !suivi.vue) return null;
  const transmis = suivi.donnees.operation.invest_budget_transmis;
  const tableau = tableauBudgetDevisCout({ budgetTransmis: transmis, totaux: suivi.vue.totaux, cout, eur: eurFacturation });
  return (
    <Cadre T={T} titre="Budget Invest, devis et coût réel">
      <TableauBudgetDevisCout T={T} tableau={tableau} bandeau={bandeauBudget({ budgetTransmis: transmis, budgetActuel: budgetInvest(bien) })} />
    </Cadre>
  );
}

/**
 * Fiche Opération (bloc Provenance Invest) : le coût réel est celui que la page
 * Opérations vient de calculer (finParChantier de la page), devis signés du lot 3.
 */
export function BudgetDevisCoutOperation({ T, profil, lien, chantiersOp = [], finParChantier = null }) {
  const suivi = useSuiviTravauxBien(lien?.invest_bien_id || null, profil);
  const cout = coutReelOperation({ chantiers: chantiersOp, finParChantier, eur: eurFacturation });
  const tableau = tableauBudgetDevisCout({ budgetTransmis: lien?.invest_budget_transmis, totaux: suivi.vue?.totaux || null, cout, eur: eurFacturation });
  return (
    <div style={{ borderTop: `1px solid ${T?.border || "rgba(0,0,0,0.12)"}`, paddingTop: 8 }}>
      <div style={{ fontWeight: 800, fontSize: 13, color: T?.text, marginBottom: 6 }}>Budget Invest, devis et coût réel</div>
      <TableauBudgetDevisCout T={T} tableau={tableau} />
    </div>
  );
}

/**
 * Chiffrage : encart « Budget Invest de l'opération : X — devis de l'opération : Y »
 * sur un chantier dont l'opération vient d'Invest. Lecture seule, aucun blocage ;
 * orange au-delà du budget (comparaison en HT).
 */
export function EncartBudgetInvestChiffrage({ T, profil, chantierLie, chantiers = [], venteHT = 0 }) {
  const actif = usePasserellesActives(profil);
  const opId = chantierLie?.operation_id ? String(chantierLie.operation_id) : "";
  const liens = useLiensInvestOperations(actif && !!opId);
  const lien = opId ? liens.parOperation.get(opId) : null;
  const lie = actif && !!lien?.invest_bien_id;
  const autres = useMemo(() => (lie ? (chantiers || []).filter((c) => c && String(c.operation_id || "") === opId && c.id !== chantierLie.id) : VIDE), [lie, chantiers, opId, chantierLie?.id]);
  const fin = useFinanceChantiers(autres, lie && autres.length > 0);
  if (!lie) return null;
  const e = encartBudgetChiffrage({
    budgetTransmis: lien.invest_budget_transmis, venteHTChiffrage: venteHT, autresChantiers: autres,
    finAutres: autres.length ? fin.finParChantier : {}, erreur: fin.erreur, eur: eurFacturation,
  });
  const c = e.orange ? ORANGE : (T?.textSub || T?.textMuted);
  return (
    <div style={{ marginTop: 10, padding: "9px 12px", borderRadius: 10, border: `1px solid ${e.orange ? `${ORANGE}88` : (T?.border || "rgba(0,0,0,0.12)")}`, background: e.orange ? `${ORANGE}14` : "transparent", fontSize: 12.5, color: c, display: "flex", flexDirection: "column", gap: 3 }}>
      <div>
        Budget Invest de l'opération : <strong style={{ color: e.orange ? ORANGE : T?.text }}>{e.budget.renseigne ? `${e.budget.texteTTC} (${e.budget.texteHT})` : e.budget.texte}</strong>
        {" — "}devis de l'opération : <strong style={{ color: e.orange ? ORANGE : T?.text }}>{e.devis.texte}</strong>
        {e.ecart && <span style={{ fontWeight: e.orange ? 800 : 400 }}> · écart {e.ecart.texte}{e.orange ? " : au-delà du budget Invest" : ""}</span>}
      </div>
      <div style={{ fontSize: 11.5, color: T?.textMuted }}>
        {e.budget.renseigne ? `${e.budget.mention} ; budget figé à la transmission. ` : ""}{e.devis.detail}
      </div>
    </div>
  );
}

/** Une ligne de la page Finance Invest. */
function LigneBienTransmis({ T, profil, lien, bien }) {
  const suivi = useSuiviTravauxBien(lien.invest_bien_id, profil);
  const chantiers = suivi.donnees?.chantiers || VIDE;
  const cout = useCoutReelInvest(chantiers, suivi.lie);
  const tableau = tableauBudgetDevisCout({ budgetTransmis: lien.invest_budget_transmis, totaux: suivi.vue?.totaux || null, cout, eur: eurFacturation });
  const libelle = bien ? [bien.adresse, bien.ville].filter(Boolean).join(", ") || "bien sans adresse" : "bien Invest";
  return (
    <div style={{ border: `1px solid ${T?.border || "rgba(0,0,0,0.12)"}`, borderRadius: 10, padding: "9px 11px", display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontSize: 13 }}>
        <strong style={{ color: T?.text }}>{libelle}</strong>
        <span style={{ color: T?.textMuted }}>Opération « {lien.nom || "sans nom"} »</span>
      </div>
      {suivi.donnees?.erreur && <div style={{ color: ROUGE, fontSize: 12 }}>Lecture incomplète : {suivi.donnees.erreur}</div>}
      <TableauBudgetDevisCout T={T} tableau={tableau} />
    </div>
  );
}

/**
 * Page Finance Invest (admin et direction, accès inchangé) : biens transmis
 * avec budget, devis signés, coût réel et écarts. Base pour caler les futurs
 * budgets Invest.
 */
export function BiensTransmisFinanceInvest({ T, profil, biens = [] }) {
  const actif = usePasserellesActives(profil);
  const liens = useLiensInvestOperations(actif);
  if (!actif) return null;
  const transmis = [...liens.parOperation.values()].filter((l) => l?.invest_bien_id && !l.archive_le);
  const parId = new Map((biens || []).map((b) => [String(b.id), b]));
  return (
    <div style={{ marginTop: 16, padding: 16, borderRadius: 14, border: `1px solid ${T?.border || "rgba(0,0,0,0.12)"}`, background: T?.surface, display: "flex", flexDirection: "column", gap: 10 }}>
      <div>
        <div style={{ fontWeight: 800, fontSize: 15, color: T?.text }}>Biens transmis à la Rénovation : budget, devis et coût réel</div>
        <div style={{ fontSize: 12, color: T?.textMuted }}>Budget Invest figé à la transmission (TTC, et HT estimé), devis signés et coût réel de la Rénovation (HT) ; écarts calculés en HT. Le coût réel s'affiche quand tous les chantiers sont terminés.</div>
      </div>
      {liens.erreur ? <div style={{ color: ROUGE, fontSize: 12.5 }}>Biens transmis illisibles : {liens.erreur}</div>
        : !liens.charge ? <div style={{ color: T?.textMuted, fontSize: 12.5 }}>Lecture des biens transmis…</div>
          : transmis.length === 0 ? <div style={{ color: T?.textMuted, fontSize: 12.5 }}>Aucun bien transmis à la Rénovation pour l'instant.</div>
            : transmis.map((l) => <LigneBienTransmis key={l.id} T={T} profil={profil} lien={l} bien={parId.get(String(l.invest_bien_id)) || null} />)}
    </div>
  );
}
