// ─────────────────────────────────────────────────────────────────────────────
// « Travaux Profero Rénovation » côté Invest (projet Passerelles Invest ↔
// Rénovation, lot 3). LECTURE SEULE de la Rénovation.
//
// Un seul calcul, deux endroits :
//   - fiche du bien (Stock de biens) : TravauxRenovationBien ;
//   - onglet Travaux d'un dossier (MissionTravaux.jsx) : useSuiviTravauxBien +
//     BlocTravauxRenovation, quand l'acquisition a un bien transmis.
// Interrupteur coupé (ou fermé pour cet utilisateur) : rien n'est monté et
// rien n'est lu (hors l'interrupteur lui-même). Bien non transmis : rien.
//
// Chiffres : travauxRenovation.mjs (fonctions Rénovation existantes, aucune
// addition propre) ; facturation lue par useFacturationOperation, le hook de
// l'onglet Facturation de l'opération ; montants mis en forme par la même
// fonction (eurFacturation). Jamais d'heures, de main-d'œuvre, d'achats, de
// marge ni de coût réel. Aucune date de fin prévue (Q9).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useMemo } from "react";
import { usePasserellesActives } from "./passerellesDonnees.js";
import { useTravauxDuBien } from "../Invest/travauxRenovationDonnees.js";
import { assemblerTravaux, destinataireInvest, historiqueNotifications, LIBELLES } from "../Invest/travauxRenovation.js";
import { useFacturationOperation, eurFacturation } from "../Renovation/FacturationOperation.jsx";
import { ouvrirOperationRenovation } from "./TransmissionBienRenovation.jsx";

const ORANGE = "#d97706", ROUGE = "#dc2626";
const VIDE = [];

/**
 * Données et vue assemblée du bloc pour un bien. `bienId` vide ou
 * interrupteur fermé → aucune lecture, `lie` faux.
 * → { actif, charge, lie, donnees, vue }
 */
export function useSuiviTravauxBien(bienId, profil = null) {
  const actif = usePasserellesActives(profil);
  const { charge, donnees } = useTravauxDuBien(bienId, actif && !!bienId);
  const chantiers = donnees?.chantiers || VIDE;
  const phasages = donnees?.phasages || VIDE;
  const fact = useFacturationOperation({ chantiersOp: chantiers, tousPhasages: phasages, phasagesCharges: charge, actif: charge && chantiers.length > 0 });
  const lie = actif && charge && !!donnees?.operation;
  const vue = useMemo(() => (lie ? assemblerTravaux({
    operation: donnees.operation, chantiers, phasages, lignesCycleVie: donnees.lignesCycleVie,
    facturation: chantiers.length ? fact.resultat : { pris: [], exclus: [], incomplet: [], total: null, aucunLogement: true },
    erreurFacturation: fact.erreur, eur: eurFacturation,
  }) : null), [lie, donnees, chantiers, phasages, fact.resultat, fact.erreur]);
  return { actif, charge, lie, donnees, vue };
}

/** Bloc de la fiche du bien : rien si l'interrupteur est fermé ou le bien non transmis. */
export default function TravauxRenovationBien({ T, bienId, profil }) {
  const suivi = useSuiviTravauxBien(bienId, profil);
  if (!suivi.actif || !suivi.charge) return null;
  if (!suivi.lie && !suivi.donnees?.erreur) return null;
  return (
    <div className="inv-card">
      <div className="inv-card-hd blue"><span>Travaux Profero Rénovation</span></div>
      <div className="inv-card-bd"><BlocTravauxRenovation T={T} suivi={suivi} /></div>
    </div>
  );
}

const Cellule = ({ T, libelle, valeur, titre, couleur }) => (
  <div title={titre} style={{ minWidth: 0 }}>
    <div style={{ fontSize: 10.5, fontWeight: 700, color: T?.textMuted, textTransform: "uppercase", letterSpacing: 0.4 }}>{libelle}</div>
    <div style={{ fontSize: 13, fontWeight: 800, color: couleur || T?.text }}>{valeur}</div>
  </div>
);

/** Contenu du bloc (sans cadre) : statut, chargé d'affaires, avancement, montants par chantier et total. */
export function BlocTravauxRenovation({ T, suivi, lienOperation = false }) {
  const d = suivi?.donnees;
  const v = suivi?.vue;
  const muted = { color: T?.textMuted, fontSize: 12 };
  if (d?.erreur && !v) return <div style={{ color: ROUGE, fontSize: 12.5 }}>Travaux Rénovation illisibles : {d.erreur}</div>;
  if (!v) return null;
  const dest = destinataireInvest({ bien: d.bien, acquereur: d.acquereur, utilisateurs: null, position: "tous" });
  const histo = d.notifications === null ? null : historiqueNotifications(d.notifications);
  const t = v.totaux;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13, color: T?.text }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontWeight: 800 }}>Opération « {v.operation.nom} »</span>
        <span title={v.statut.raison} style={{ padding: "2px 8px", borderRadius: 999, background: v.statut.bg, color: v.statut.color, fontWeight: 800, fontSize: 11.5 }}>{v.statut.label}</span>
      </div>
      {d.erreur && <div style={{ color: ROUGE, fontSize: 12 }}>Lecture incomplète : {d.erreur}</div>}
      <div style={muted}>Chargé d'affaires : <b style={{ color: T?.text }}>{v.chargeAffaires || "non renseigné"}</b></div>
      <div style={muted}>Avancement de l'opération <span>(pondéré par le vendu HT de chaque logement)</span> : <b style={{ color: v.avancement.calculable ? T?.text : ORANGE }}>{v.avancement.texte}</b></div>

      {v.aucunChantier ? (
        <div style={muted}>Aucun chantier dans cette opération pour l'instant.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {v.chantiers.map((c) => (
            <div key={c.id} style={{ border: `1px solid ${T?.border || "rgba(0,0,0,0.12)"}`, borderRadius: 10, padding: "8px 10px", display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis" }}>{c.nom}</span>
                <span style={{ padding: "1px 7px", borderRadius: 999, background: c.statut.bg, color: c.statut.color, fontWeight: 800, fontSize: 11 }}>{c.statut.label}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(95px, 1fr))", gap: 6 }}>
                <Cellule T={T} libelle={LIBELLES.devisSigne} valeur={c.devis.texte} titre={LIBELLES.devisSigneExplication} couleur={c.devis.montant == null ? ORANGE : null} />
                <Cellule T={T} libelle={LIBELLES.facture} valeur={c.facture.texte} titre={LIBELLES.factureExplication} couleur={c.facture.montant == null ? ORANGE : "#4db8ff"} />
                <Cellule T={T} libelle={LIBELLES.encaisse} valeur={c.encaisse.texte} titre={LIBELLES.factureExplication} couleur={c.encaisse.montant == null ? ORANGE : "#22c55e"} />
                <Cellule T={T} libelle="Avancement" valeur={c.avancement.texte} titre={c.avancement.raison || "Même chiffre que « Par logement » sur la page Opération"} couleur={c.avancement.calculable ? null : ORANGE} />
              </div>
              {c.chargeAffaires && c.chargeAffaires !== v.chargeAffaires && <div style={muted}>Chargé d'affaires : {c.chargeAffaires}</div>}
            </div>
          ))}
          <div style={{ borderTop: `1px solid ${T?.border || "rgba(0,0,0,0.12)"}`, paddingTop: 8 }}>
            <div style={{ fontWeight: 800, marginBottom: 4 }}>Total de l'opération (HT)</div>
            {!t.pret ? <div style={muted}>Chargement…</div> : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 6 }}>
                <Cellule T={T} libelle={LIBELLES.devisSigne} valeur={t.devis.texte} titre={`${LIBELLES.devisSigneExplication}${t.devis.detail ? ` — ${t.devis.detail}` : ""}`} couleur={t.devis.montant == null ? ORANGE : null} />
                <Cellule T={T} libelle={LIBELLES.facture} valeur={t.facture.texte} titre={t.facture.detail || LIBELLES.factureExplication} couleur={t.facture.montant == null ? ORANGE : "#4db8ff"} />
                <Cellule T={T} libelle={LIBELLES.encaisse} valeur={t.encaisse.texte} titre={t.encaisse.detail || LIBELLES.factureExplication} couleur={t.encaisse.montant == null ? ORANGE : "#22c55e"} />
              </div>
            )}
            {t.pret && t.devis?.detail && <div style={{ ...muted, marginTop: 4 }}>{t.devis.detail}.</div>}
            {t.pret && (t.facture?.detail) && <div style={{ ...muted, marginTop: 2, color: ORANGE }}>Total incomplet : {t.facture.detail}.</div>}
          </div>
        </div>
      )}

      <div style={{ ...muted, color: dest.ok ? T?.textMuted : ORANGE, fontWeight: dest.ok ? 400 : 700 }}>{dest.message}</div>
      {histo === null ? <div style={muted}>Notifications déjà envoyées : illisibles.</div>
        : histo.length > 0 && <div style={muted}>Déjà notifié : {histo.map((h) => `${h.titre.replace("Travaux Rénovation : ", "")} (${h.destinataire}${h.le ? `, ${h.le}` : ""})`).join(" · ")}</div>}
      {lienOperation && v.operation.id && (
        <button className="inv-btn inv-btn-blue inv-btn-sm" style={{ width: "100%", justifyContent: "center" }} onClick={() => ouvrirOperationRenovation(v.operation.id)}>Voir l'opération</button>
      )}
    </div>
  );
}
