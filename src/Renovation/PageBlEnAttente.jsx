import React, { useState, useEffect, useMemo } from "react";
import { FONT, RADIUS, SPACING, SEMANTIC, getBranchAccent } from "../constants";
import { Icon } from "../ui";
import { Hourglass, Loader2, ChevronDown, ChevronRight, AlertTriangle } from "lucide-react";
import { chargerBlEnAttente } from "./blEnAttenteDonnees";
import { blEnAttenteParFournisseur, ETATS, SEUIL_RECLAMATION_JOURS } from "./blEnAttente.js";
import { cssMobileAchatsFinance } from "./mobileAchatsFinance.js";

// « BL en attente de facture » (projet rapprochement-factures, tâche 15) :
// BL et tickets qu'aucune facture n'a encore rattachés, par fournisseur, avec
// leur ancienneté. Au-delà de 45 jours : à réclamer au fournisseur ou à annuler.
// Lecture : blEnAttenteDonnees.js ; calcul : blEnAttente.mjs (module pur).

const eur = (n) => (Number(n) || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateFR = (iso) => { const d = iso ? new Date(iso + "T00:00:00") : null; return d && !isNaN(d.getTime()) ? d.toLocaleDateString("fr-FR") : ""; };
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

export default function PageBlEnAttente({ T, branch = "renovation" }) {
  const acc = getBranchAccent(branch);
  const [loading, setLoading] = useState(true);
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [essai, setEssai] = useState(0);
  const [fFilter, setFFilter] = useState("all");
  const [seulementAReclamer, setSeulementAReclamer] = useState(false);
  const [ouverts, setOuverts] = useState({});
  const [sansDateOuverts, setSansDateOuverts] = useState({});

  useEffect(() => {
    (async () => {
      setLoading(true); setErreur(null);
      let d;
      try { d = await chargerBlEnAttente(); } catch (e) { d = { erreur: e?.message || String(e) }; }
      if (d?.erreur) { setDonnees(null); setErreur(d.erreur); } else setDonnees(d);
      setLoading(false);
    })();
  }, [essai]);

  // La date du jour est donnée au module (il n'a pas d'horloge).
  const aujourdhui = new Date().toLocaleDateString("sv-SE");
  const resultat = useMemo(() => (donnees ? blEnAttenteParFournisseur({ ...donnees, aujourdhui }) : null), [donnees, aujourdhui]);

  const page = {
    flex: 1, minHeight: 0, overflowY: "auto", background: T.bg, color: T.text,
    fontFamily: "inherit", padding: SPACING.lg, paddingBottom: 96, maxWidth: 860, margin: "0 auto", boxSizing: "border-box",
  };
  const card = { background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg, marginBottom: SPACING.sm };
  const labelStyle = { display: "block", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, marginBottom: 6 };
  const inputStyle = { width: "100%", boxSizing: "border-box", padding: "10px 12px", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: T.text, fontSize: 15, fontFamily: "inherit", outline: "none" };
  const danger = SEMANTIC.danger || SEMANTIC.warning;
  // Téléphone (tâche 13d) : marges réduites, textes ≥ 12 px, cibles ≥ 40 px,
  // case à cocher agrandie. Sans effet sur ordinateur.
  const styleMobile = (
    <style>{cssMobileAchatsFinance("bl-attente-page") + `
      @media (max-width: 767px) {
        .bl-attente-page{padding:14px 12px 96px!important}
        .bl-attente-page .bl-attente-detail{padding:6px 12px 10px 16px!important}
      }`}</style>
  );

  const entete = (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: SPACING.lg }}>
      <div style={{ width: 36, height: 36, borderRadius: RADIUS.md, background: acc.bg10, color: acc.accent, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon as={Hourglass} size={20} strokeWidth={2} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h1 style={{ margin: 0, fontSize: FONT.xl.size, fontWeight: 800, color: T.text }}>BL en attente de facture</h1>
        <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted }}>
          BL et tickets saisis qu'aucune facture n'a encore rattachés. Au-delà de {SEUIL_RECLAMATION_JOURS} jours : à réclamer au fournisseur ou à annuler.
        </div>
      </div>
    </div>
  );

  if (!loading && erreur) {
    return (
      <div className="bl-attente-page" style={page}>
        {styleMobile}
        {entete}
        <div role="alert" data-bl-attente-erreur style={{ ...card, padding: "18px 20px", borderColor: danger.border || T.border }}>
          <div style={{ fontWeight: 800, color: danger.color || T.text, marginBottom: 6 }}>La liste des BL en attente n'a pas pu être lue.</div>
          <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginBottom: 12 }}>
            Rien n'est affiché tant que la lecture n'a pas réussi, pour ne pas laisser croire qu'aucun BL n'attend sa facture. Détail : {erreur}
          </div>
          <button onClick={() => setEssai(n => n + 1)} style={{
            background: "transparent", border: `1px solid ${T.border}`, borderRadius: RADIUS.md,
            padding: "8px 14px", color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
          }}>Réessayer</button>
        </div>
      </div>
    );
  }

  if (loading || !resultat) {
    return (
      <div className="bl-attente-page" style={page}>
        {styleMobile}
        {entete}
        <div style={{ textAlign: "center", padding: 40, color: T.textSub }}><Icon as={Loader2} size={24} className="spin" /> Chargement…</div>
        <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
      </div>
    );
  }

  const { total } = resultat;
  const groupes = resultat.fournisseurs
    .filter(g => fFilter === "all" || g.cle === fFilter)
    .filter(g => !seulementAReclamer || g.nbAReclamer > 0);

  const badge = (d) => {
    const couleurs = {
      [ETATS.A_RECLAMER]: { color: danger.color, bg: danger.bg, border: danger.border },
      [ETATS.RECENT]: { color: T.textSub, bg: "transparent", border: T.border },
      [ETATS.DATE_INCONNUE]: { color: SEMANTIC.warning.color, bg: "transparent", border: SEMANTIC.warning.border },
      [ETATS.DATE_FUTURE]: { color: SEMANTIC.warning.color, bg: "transparent", border: SEMANTIC.warning.border },
    }[d.etat];
    return (
      <span data-etat={d.etat} style={{
        fontSize: 11, fontWeight: 800, whiteSpace: "nowrap", padding: "1px 7px", borderRadius: 999,
        color: couleurs.color, background: couleurs.bg, border: `1px solid ${couleurs.border}`,
      }}>
        {d.etat === ETATS.A_RECLAMER && <Icon as={AlertTriangle} size={11} style={{ marginRight: 3, verticalAlign: -1 }} />}
        {d.texteAnciennete}{d.etat === ETATS.A_RECLAMER ? " · à réclamer" : ""}
      </span>
    );
  };

  const ligneDoc = (d) => (
    <div key={d.id} data-bl-attente-doc style={{ padding: "6px 0", borderBottom: `1px dashed ${T.border}` }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.text }}>
          {d.libelleType}{d.numero ? ` n° ${d.numero}` : " sans n°"}
        </span>
        <span style={{ fontSize: FONT.xs.size, color: T.textMuted }}>{d.date ? `du ${dateFR(d.date)}` : "date inconnue"}</span>
        {badge(d)}
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: FONT.sm.size, fontWeight: 700, fontFamily: "'DM Mono', monospace", color: d.montant == null ? SEMANTIC.warning.color : T.text }}>
          {d.montant == null ? "montant inconnu" : `${eur(d.montant)} €`}
        </span>
      </div>
      <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 1 }}>
        {d.chantiers.join(" · ")}{d.ancienneSaisie ? " · ancienne saisie (reprise de l'ancien outil)" : ""}
      </div>
    </div>
  );

  return (
    <div className="bl-attente-page" style={page}>
        {styleMobile}
      {entete}

      <div style={{ display: "flex", gap: SPACING.sm, marginBottom: SPACING.md, flexWrap: "wrap" }}>
        <div style={{ ...card, flex: 1, minWidth: 150, marginBottom: 0, padding: "12px 14px" }}>
          <div style={labelStyle}>En attente de facture</div>
          <div style={{ fontSize: FONT.lg.size, fontWeight: 800, color: T.text }}>{eur(total.total)} €</div>
          <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>
            {pluriel(total.nb, "document")}{total.nbMontantInconnu ? `, dont ${total.nbMontantInconnu} sans montant` : ""}
          </div>
        </div>
        <div style={{ ...card, flex: 1, minWidth: 150, marginBottom: 0, padding: "12px 14px", borderColor: total.nbAReclamer ? danger.border : T.border }}>
          <div style={labelStyle}>Plus de {SEUIL_RECLAMATION_JOURS} jours</div>
          <div style={{ fontSize: FONT.lg.size, fontWeight: 800, color: total.nbAReclamer ? danger.color : T.textMuted }}>{eur(total.totalAReclamer)} €</div>
          <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>{pluriel(total.nbAReclamer, "document")} à réclamer ou annuler</div>
        </div>
        <div style={{ ...card, flex: 1, minWidth: 150, marginBottom: 0, padding: "12px 14px", borderColor: total.nbDateInconnue ? SEMANTIC.warning.border : T.border }}>
          <div style={labelStyle}>Date inconnue</div>
          <div style={{ fontSize: FONT.lg.size, fontWeight: 800, color: total.nbDateInconnue ? SEMANTIC.warning.color : T.textMuted }}>{pluriel(total.nbDateInconnue, "document")}</div>
          <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>ancienneté impossible à calculer</div>
        </div>
      </div>

      <div style={{ display: "flex", gap: SPACING.sm, alignItems: "flex-end", flexWrap: "wrap", marginBottom: SPACING.md }}>
        <div style={{ flex: "1 1 220px" }}>
          <label style={labelStyle}>Fournisseur</label>
          <select value={fFilter} onChange={e => setFFilter(e.target.value)} style={inputStyle}>
            <option value="all">Tous les fournisseurs</option>
            {resultat.fournisseurs.map(g => <option key={g.cle} value={g.cle}>{g.nom}</option>)}
          </select>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: FONT.sm.size, color: T.text, padding: "10px 0", cursor: "pointer" }}>
          <input type="checkbox" checked={seulementAReclamer} onChange={e => setSeulementAReclamer(e.target.checked)} />
          Seulement les fournisseurs avec des BL de plus de {SEUIL_RECLAMATION_JOURS} jours
        </label>
      </div>

      {total.nb === 0 ? (
        <div style={{ ...card, textAlign: "center", color: T.textSub, padding: 30 }}>Aucun BL ni ticket n'attend sa facture.</div>
      ) : groupes.length === 0 ? (
        <div style={{ ...card, textAlign: "center", color: T.textSub, padding: 30 }}>Aucun fournisseur ne correspond à ce filtre.</div>
      ) : groupes.map(g => {
        const ouvert = ouverts[g.cle] ?? (fFilter !== "all");
        const avecDate = g.docs.filter(d => d.etat !== ETATS.DATE_INCONNUE);
        const sansDate = g.docs.filter(d => d.etat === ETATS.DATE_INCONNUE);
        const docsVisibles = seulementAReclamer ? avecDate.filter(d => d.etat === ETATS.A_RECLAMER) : avecDate;
        const details = [pluriel(g.nb, "document")];
        if (g.nbAReclamer) details.push(`${g.nbAReclamer} de plus de ${SEUIL_RECLAMATION_JOURS} j (${eur(g.totalAReclamer)} €)`);
        if (g.nbDateInconnue) details.push(`${g.nbDateInconnue} sans date`);
        if (g.nbMontantInconnu) details.push(`${g.nbMontantInconnu} sans montant`);
        return (
          <div key={g.cle} data-bl-attente-fournisseur style={card}>
            <button onClick={() => setOuverts(o => ({ ...o, [g.cle]: !ouvert }))} style={{
              width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "14px 16px",
              background: "transparent", border: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left",
            }}>
              <Icon as={ouvert ? ChevronDown : ChevronRight} size={16} color={T.textSub} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text }}>{g.nom}</div>
                <div style={{ fontSize: FONT.xs.size + 1, color: g.nbAReclamer ? danger.color : T.textSub }}>{details.join("  ·  ")}</div>
              </div>
              <div style={{ textAlign: "right", minWidth: 96 }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub }}>Total</div>
                <div style={{ fontSize: FONT.md.size, fontWeight: 800, whiteSpace: "nowrap", fontFamily: "'DM Mono', monospace", color: T.text }}>{eur(g.total)} €</div>
              </div>
            </button>
            {ouvert && (
              <div className="bl-attente-detail" style={{ borderTop: `1px solid ${T.border}`, padding: "6px 16px 10px 40px" }}>
                {docsVisibles.map(ligneDoc)}
                {avecDate.length === 0 && sansDate.length > 0 && (
                  <div style={{ fontSize: FONT.xs.size, color: T.textSub, padding: "6px 0" }}>Aucun document daté.</div>
                )}
                {sansDate.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    <button onClick={() => setSansDateOuverts(o => ({ ...o, [g.cle]: !o[g.cle] }))} style={{
                      display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: "none", padding: "4px 0",
                      color: SEMANTIC.warning.color, fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, cursor: "pointer",
                    }}>
                      <Icon as={sansDateOuverts[g.cle] ? ChevronDown : ChevronRight} size={14} />
                      {pluriel(sansDate.length, "document")} sans date : ancienneté inconnue
                    </button>
                    {sansDateOuverts[g.cle] && sansDate.map(ligneDoc)}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
    </div>
  );
}
