// ─────────────────────────────────────────────────────────────────────────────
// Réglages → Passerelles Invest (projet « Passerelles Invest ↔ Rénovation »,
// lot 1). Interrupteur à 3 positions (décision Q6 de François : livré coupé,
// ouvert aux admins pour les tests, puis à tout le monde). LIVRÉ COUPÉ : tant qu'il est coupé,
// l'application se comporte exactement comme avant (aucun bouton, aucun bloc,
// aucune requête sur le lien Invest). Administrateurs seulement (onglet admin
// de src/Renovation/Admin.jsx).
// Le « responsable des transmissions » (lot 2) est conservé tel quel ici.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useState } from "react";
import { FONT, RADIUS } from "../constants";
import { chargerInterrupteurPasserelles, enregistrerInterrupteurPasserelles } from "./passerellesDonnees.js";
import { MODES_PASSERELLES } from "./passerellesInvestRenovation.js";

export default function ReglagesPasserellesAdmin({ T, profil }) {
  const [etat, setEtat] = useState({ charge: false, mode: "coupe", responsable: null, erreur: null, brut: null });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    chargerInterrupteurPasserelles({ forcer: true }).then((r) => setEtat({ charge: true, mode: r.reglages.mode, responsable: r.reglages.responsableTransmissionsId, erreur: r.erreur, brut: r.brut }));
  }, []);
  const MESSAGES = {
    coupe: "Passerelles coupées : l'application se comporte comme avant. Les liens déjà posés sont conservés, simplement plus affichés.",
    admin: "Passerelles ouvertes aux administrateurs seulement (tests) : les autres utilisateurs ne voient rien de changé.",
    tous: "Passerelles ouvertes à tout le monde : les fiches clients Invest et Rénovation affichent les nouveaux blocs et boutons.",
  };
  const choisir = async (mode) => {
    setBusy(true);
    const r = await enregistrerInterrupteurPasserelles({ mode, responsableTransmissionsId: etat.responsable, auteur: profil?.nom || profil?.email || "" });
    setBusy(false);
    if (!r.ok) { setMsg({ ton: "err", texte: `Non enregistré : ${r.erreur}` }); return; }
    setEtat((s) => ({ ...s, mode: r.reglages.mode, brut: r.brut, erreur: null }));
    setMsg({ ton: "ok", texte: `${MESSAGES[r.reglages.mode]} (Pris en compte à la prochaine ouverture de la page.)` });
  };
  const carte = { border: `1px solid ${T.border}`, borderRadius: RADIUS.xl, padding: "16px 18px", background: T.card || "transparent", maxWidth: 720 };
  return (
    <div style={carte}>
      <div style={{ fontSize: FONT.base.size, fontWeight: 800, color: T.text, marginBottom: 6 }}>Passerelles Invest ↔ Rénovation</div>
      <div style={{ fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.6, marginBottom: 12 }}>
        Relie une même personne des deux côtés :
        <br/>• fiche client <strong>Invest</strong> : bloc « Rénovation » (ses clients Rénovation, leurs opérations et le statut des chantiers), boutons « Créer le client Rénovation » et « Lier un client Rénovation existant » ;
        <br/>• fiche client <strong>Rénovation</strong> : mention « Investisseur suivi par … » et bouton « Proposer à Invest » (crée un prospect « À attribuer »).
        <br/>Aucun rapprochement automatique : les ressemblances sont proposées, le lien n'est posé qu'après un clic.
      </div>
      {!etat.charge ? (
        <div style={{ color: T.textMuted, fontStyle: "italic" }}>Chargement…</div>
      ) : (
        <>
          {etat.erreur && <div style={{ color: "#e15a5a", fontWeight: 600, marginBottom: 8 }}>Réglage illisible ({etat.erreur}) : les passerelles sont considérées comme coupées.</div>}
          <div role="radiogroup" aria-label="Passerelles Invest ↔ Rénovation" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {MODES_PASSERELLES.map((m) => (
              <label key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, cursor: busy ? "default" : "pointer" }}>
                <input type="radio" name="passerelles-mode" value={m.id} checked={etat.mode === m.id} disabled={busy} onChange={() => choisir(m.id)}/>
                <span style={{ fontWeight: 800, color: etat.mode === m.id ? (m.id === "coupe" ? T.text : "#22c55e") : T.textSub }}>{m.label}</span>
              </label>
            ))}
          </div>
          {!etat.brut && <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, marginTop: 8 }}>Jamais réglé : coupé par défaut.</div>}
          {msg && <div style={{ marginTop: 10, fontWeight: 600, color: msg.ton === "ok" ? "#15803d" : "#e15a5a" }}>{msg.texte}</div>}
        </>
      )}
    </div>
  );
}
