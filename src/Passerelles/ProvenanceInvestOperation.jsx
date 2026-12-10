// ─────────────────────────────────────────────────────────────────────────────
// Fiche Opération — bloc « Provenance Invest » (projet Passerelles Invest ↔
// Rénovation, lot 2). LECTURE SEULE. Monté par PageOperations seulement quand
// l'interrupteur est ouvert pour cet utilisateur ET que l'opération a été
// transmise par Invest.
//
//   - bien (adresse, photo, données de visite, annonce, Drive), budget
//     transmis (figé) + bandeau si le budget Invest actuel diffère (Q2) ;
//   - dates du suivi d'acquisition (« non renseignée » si inconnue) ;
//   - interlocuteurs (conseiller Invest, acquéreur) ;
//   - bien abandonné côté Invest (Q3) : bandeau + accès au bouton « Marquer
//     perdu » existant (onglet « Client et chargé d'affaires ») ; rien n'est
//     écrit, aucun statut ne bascule ;
//   - utilisateur sans page Invest (comptable…) : bloc dégradé, sans erreur.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useState } from "react";
import { chargerInterrupteurPasserelles } from "./passerellesDonnees.js";
import { chargerProvenanceInvest } from "./transmissionDonnees.js";
import { blocProvenance, afficherBadgeTransmis } from "./passerellesTransmission.js";
import { aucunDestinataireDesigne, MESSAGE_SANS_DESTINATAIRE } from "./passerellesNotifications.js";
import { peutMarquerPerdu } from "../Renovation/statutsChantier.js";
// Lot 4 : tableau budget Invest / devis signés / coût réel (coût réel = celui de la page Opérations).
import { BudgetDevisCoutOperation } from "./BudgetDevisCoutInvest.jsx";

const ORANGE = "#d97706", ROUGE = "#dc2626";

export function BadgeTransmisInvest({ style }) {
  return (
    <span title="Opération transmise par Profero Invest : chargé d'affaires à désigner" style={{
      fontSize: 10.5, fontWeight: 800, padding: "2px 8px", borderRadius: 999, whiteSpace: "nowrap",
      color: "#7c3aed", background: "rgba(124,58,237,.12)", border: "1px solid rgba(124,58,237,.35)", ...style,
    }}>Transmis par Invest</span>
  );
}

export default function ProvenanceInvestOperation({ T, op, lien, chantiersOp = [], onAllerMarquerPerdu, profil = null, finParChantier = null }) {
  const [donnees, setDonnees] = useState(null);
  const [reglage, setReglage] = useState(null);
  useEffect(() => {
    let v = true;
    setDonnees(null);
    chargerProvenanceInvest(lien).then((r) => { if (v) setDonnees(r); });
    chargerInterrupteurPasserelles().then((r) => { if (v) setReglage(r.brut || {}); });
    return () => { v = false; };
  }, [lien?.id, lien?.invest_bien_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const bloc = useMemo(() => (donnees ? blocProvenance({ lien, bien: donnees.bien, acquisition: donnees.acquisition, acquereur: donnees.acquereur, acquisitionLisible: donnees.acquisitionLisible }) : null), [donnees, lien]);
  const aMarquer = chantiersOp.filter((c) => peutMarquerPerdu(c).ok);
  const t = { text: T?.text, sub: T?.textSub, muted: T?.textMuted, border: T?.border || "rgba(0,0,0,0.12)", surface: T?.surface };
  const petit = { fontSize: 12.5, color: t.muted };
  const cadre = { background: t.surface, border: `1px solid ${t.border}`, borderRadius: 14, padding: 14, marginBottom: 14, display: "flex", flexDirection: "column", gap: 8 };
  const sansDest = reglage && aucunDestinataireDesigne({ operation: op, interrupteur: reglage });

  const entete = (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <strong style={{ color: t.text }}>Provenance Invest</strong>
      {afficherBadgeTransmis(op, lien) && <BadgeTransmisInvest />}
      {sansDest && <span style={{ fontSize: 12, color: ORANGE, fontWeight: 700 }}>{MESSAGE_SANS_DESTINATAIRE}</span>}
    </div>
  );
  if (!bloc) return <div style={cadre}>{entete}<div style={petit}>Lecture de la provenance Invest…</div></div>;
  if (!bloc.lisible) return <div style={cadre}>{entete}<div style={petit}>{bloc.texteDegrade}</div></div>;

  return (
    <div style={cadre}>
      {entete}
      <div style={petit}>{bloc.transmis}</div>

      {bloc.abandon && (
        <div style={{ border: `1px solid ${ROUGE}55`, background: `${ROUGE}10`, borderRadius: 10, padding: "8px 10px", color: ROUGE, fontSize: 13, fontWeight: 600, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ flex: 1, minWidth: 220 }}>{bloc.abandon.texte}</span>
          {aMarquer.length > 0 && onAllerMarquerPerdu
            ? <button type="button" onClick={onAllerMarquerPerdu} style={{ border: `1px solid ${ROUGE}`, background: "transparent", color: ROUGE, borderRadius: 8, padding: "4px 10px", fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>
                « Marquer perdu » ({aMarquer.length} chantier{aMarquer.length > 1 ? "s" : ""} à l'étude)
              </button>
            : <span style={{ fontSize: 12, color: t.muted }}>{chantiersOp.length ? "Aucun chantier « À l'étude » à marquer perdu." : "Aucun chantier dans cette opération."}</span>}
        </div>
      )}
      {bloc.budget.bandeau && (
        <div style={{ border: `1px solid ${ORANGE}55`, background: `${ORANGE}12`, borderRadius: 10, padding: "6px 10px", color: ORANGE, fontSize: 13, fontWeight: 700 }}>{bloc.budget.bandeau.texte}</div>
      )}

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {bloc.bien.photo
          ? <img src={bloc.bien.photo} alt="Photo principale du bien" style={{ width: 150, height: 105, objectFit: "cover", borderRadius: 8, border: `1px solid ${t.border}` }} />
          : <div style={{ width: 150, height: 105, borderRadius: 8, border: `1px dashed ${t.border}`, display: "flex", alignItems: "center", justifyContent: "center", ...petit }}>pas de photo</div>}
        <div style={{ flex: 1, minWidth: 220, display: "flex", flexDirection: "column", gap: 3, fontSize: 13 }}>
          <div style={{ color: t.text, fontWeight: 700 }}>{bloc.bien.libelle}</div>
          <div style={petit}>Statut Invest : {bloc.bien.statut}</div>
          {bloc.bien.visite.map(([l, v]) => <div key={l} style={petit}>{l} : <span style={{ color: t.text }}>{v}</span></div>)}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {bloc.bien.lienAnnonce ? <a href={bloc.bien.lienAnnonce} target="_blank" rel="noreferrer" style={{ fontWeight: 700 }}>Annonce</a> : <span style={petit}>annonce non renseignée</span>}
            {bloc.bien.lienDrive ? <a href={bloc.bien.lienDrive} target="_blank" rel="noreferrer" style={{ fontWeight: 700 }}>Drive</a> : <span style={petit}>Drive non renseigné</span>}
          </div>
        </div>
        <div style={{ minWidth: 200, display: "flex", flexDirection: "column", gap: 3, fontSize: 13 }}>
          <div style={petit}>Budget transmis : <strong style={{ color: t.text }}>{bloc.budget.transmis}</strong></div>
          <div style={petit}>Budget Invest actuel : <span style={{ color: t.text }}>{bloc.budget.actuel}</span></div>
          {bloc.interlocuteurs.map(([l, v]) => <div key={l} style={petit}>{l} : <span style={{ color: t.text }}>{v}</span></div>)}
        </div>
      </div>

      <div style={{ display: "flex", gap: "4px 16px", flexWrap: "wrap", fontSize: 12.5 }}>
        {bloc.dates.map((d) => (
          <span key={d.label} style={{ color: t.muted }}>{d.label} : <span style={{ color: /non /.test(d.valeur) ? t.muted : t.text, fontStyle: /non /.test(d.valeur) ? "italic" : "normal" }}>{d.valeur}</span></span>
        ))}
      </div>

      <BudgetDevisCoutOperation T={T} profil={profil} lien={lien} chantiersOp={chantiersOp} finParChantier={finParChantier} />
    </div>
  );
}
