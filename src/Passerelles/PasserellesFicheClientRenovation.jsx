// ─────────────────────────────────────────────────────────────────────────────
// Fiche client Rénovation (FicheClientModal) — partie « Invest » du projet
// Passerelles Invest ↔ Rénovation, lot 1. Montée UNIQUEMENT quand
// l'interrupteur des Réglages est actif et que la fiche existe déjà.
//
//   - lien posé : « Investisseur suivi par [conseiller] », avec lien vers la
//     fiche Invest. Un utilisateur sans page Invest (ex. comptable) ne peut
//     pas lire invest_clients : mention simple « Investisseur suivi par
//     Profero Invest », sans lien et sans erreur ;
//   - pas de lien : bouton « Proposer à Invest », visible seulement si
//     l'utilisateur peut créer un prospect Invest. Crée un prospect sans
//     responsable (colonne « À attribuer »), source « Client Rénovation »,
//     après recherche de doublons parmi les prospects ET les clients Invest.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useState } from "react";
import { FONT, RADIUS } from "../constants";
import { chargerLienInvestClient } from "../Renovation/clientsDonnees.js";
import { lireClientInvestLie, peutCreerProspectInvest, verifierAvantProposition, creerProspectDepuisClient } from "./passerellesDonnees.js";

export default function PasserellesFicheClientRenovation({ T, client, profil = null }) {
  const c = { text: T?.text || "#f0f0f0", textSub: T?.textSub || "#9aa5c0", textMuted: T?.textMuted || "#5b6a8a", border: T?.border || "rgba(255,255,255,0.1)" };
  const [lien, setLien] = useState({ charge: false, investClientId: null, erreur: null });
  const [invest, setInvest] = useState(null);         // { lisible, client }
  const [peutProposer, setPeutProposer] = useState(false);
  const [etape, setEtape] = useState(null);           // null | "verif" | { doublon, message, payload } | "cree"
  const [erreur, setErreur] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let vivant = true;
    chargerLienInvestClient(client?.id).then((r) => {
      if (!vivant) return;
      setLien({ charge: true, investClientId: r.investClientId, erreur: r.erreur });
      if (r.investClientId) lireClientInvestLie(r.investClientId).then((x) => { if (vivant) setInvest(x); });
      else if (!r.erreur) peutCreerProspectInvest().then((ok) => { if (vivant) setPeutProposer(ok); }).catch(() => {});
    });
    return () => { vivant = false; };
  }, [client?.id]);

  const auteur = profil?.email || profil?.nom || "";
  const verifier = async () => {
    setErreur(""); setBusy(true); setEtape("verif");
    const r = await verifierAvantProposition(client, { auteur });
    setBusy(false);
    if (r.erreur) { setEtape(null); setErreur(`Impossible de vérifier les doublons (${r.erreur}) : rien n'a été créé.`); return; }
    if (r.dejaPropose) { setEtape(null); setErreur(r.message); return; }
    if (r.doublon?.fort) { setEtape(null); setErreur(`${r.message} On ne crée pas de doublon : rien n'a été créé.`); return; }
    setEtape({ doublon: r.doublon || null, message: r.message, payload: r.payload });
  };
  const creer = async () => {
    if (!etape?.payload) return;
    setBusy(true);
    const r = await creerProspectDepuisClient(etape.payload);
    setBusy(false);
    if (!r.ok) { setErreur(`Prospect non créé : ${r.erreur}`); return; }
    setEtape("cree");
  };

  const btn = { background: "transparent", color: c.textSub, border: `1px solid ${c.border}`, borderRadius: 7, padding: "6px 12px", fontFamily: "inherit", fontSize: 12, cursor: "pointer", fontWeight: 700 };
  const cadre = { border: `1px solid ${c.border}`, borderRadius: RADIUS.md, padding: "8px 10px", fontSize: FONT.xs.size + 1, color: c.textSub, display: "flex", flexDirection: "column", gap: 6 };

  if (!lien.charge) return <div style={{ fontSize: FONT.xs.size + 1, color: c.textMuted }}>Lien Invest : lecture…</div>;
  if (lien.erreur) return <div style={{ fontSize: FONT.xs.size + 1, color: "#f5a623", fontWeight: 600 }}>Lien Invest illisible ({lien.erreur}).</div>;

  if (lien.investClientId) {
    if (!invest) return <div style={{ fontSize: FONT.xs.size + 1, color: c.textMuted }}>Investisseur Profero Invest : lecture…</div>;
    if (!invest.lisible) return <div style={cadre}>Investisseur suivi par Profero Invest.</div>;
    const conseiller = String(invest.client?.conseiller || "").trim();
    return (
      <div style={cadre}>
        <span>
          {conseiller ? <>Investisseur suivi par <strong style={{ color: c.text }}>{conseiller}</strong></> : <>Investisseur Profero Invest <em>(conseiller non renseigné)</em></>}
          {" · "}
          <a href={`/?client_id=${encodeURIComponent(lien.investClientId)}`} target="_blank" rel="noreferrer" style={{ color: "#4db8ff", fontWeight: 700 }}
            title="Ouvre la fiche dans Profero Invest (nouvel onglet ; choisir Profero Invest si l'application le demande)">Ouvrir la fiche Invest</a>
        </span>
      </div>
    );
  }

  if (!peutProposer) return null;
  return (
    <div style={cadre}>
      {etape === "cree" ? (
        <span style={{ color: "#15803d", fontWeight: 700 }}>Prospect créé dans Invest → Prospection, colonne « À attribuer » (source « Client Rénovation »).</span>
      ) : etape && etape !== "verif" ? (
        <>
          <span>
            Créer un prospect Invest pour <strong style={{ color: c.text }}>{[etape.payload.societe, etape.payload.prenom, etape.payload.nom].filter(Boolean).join(" ") || "cette fiche"}</strong>
            {" "}(sans conseiller : il arrivera dans la colonne « À attribuer »).
          </span>
          {etape.doublon && <span style={{ color: "#f5a623", fontWeight: 700 }}>{etape.message} C'est peut-être un homonyme : vérifier avant de créer.</span>}
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" style={btn} disabled={busy} onClick={() => setEtape(null)}>Annuler</button>
            <button type="button" style={{ ...btn, background: "#FFC300", color: "#000", border: "none" }} disabled={busy} onClick={creer}>
              {busy ? "Création…" : etape.doublon ? "Créer quand même" : "Créer le prospect"}
            </button>
          </div>
        </>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span>Ce client pourrait investir ?</span>
          <button type="button" style={btn} disabled={busy} onClick={verifier}>{busy ? "Vérification…" : "Proposer à Invest"}</button>
        </div>
      )}
      {erreur && <span style={{ color: "#e15a5a", fontWeight: 700 }}>{erreur}</span>}
    </div>
  );
}
