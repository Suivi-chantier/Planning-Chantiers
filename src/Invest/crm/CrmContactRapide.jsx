// src/Invest/crm/CrmContactRapide.jsx — Appeler / SMS / E-mail en une touche sur une ligne de client, téléphone
// seulement (projet invest-mobile, tâche 4b). Aucune écriture ici : après un contact, « Noter l'échange » ouvre la fiche
// du client sur la saisie de note existante (SaisieNote, invest_notes) — le même chemin que « ＋ Note ».
// Sans numéro : « Pas de numéro » affiché à la place des boutons Appeler et SMS (jamais un bouton qui n'appelle personne).
import React, { useState } from "react";
import { contactClient, propositionApresContact, TEXTE_SANS_NUMERO, TEXTE_SANS_EMAIL } from "./crmTelephone.mjs";

const BOUTON = { minHeight: 44, flex: "1 1 0", justifyContent: "center", textDecoration: "none", minWidth: 0, padding: "0 6px" };

export default function CrmContactRapide({ T, client, onNoter }) {
  const [fait, setFait] = useState(null);
  const liens = contactClient(client);
  const proposition = propositionApresContact(fait);
  const stop = (e) => e.stopPropagation();
  const inactif = { ...BOUTON, display: "inline-flex", alignItems: "center", fontSize: 12.5, fontWeight: 700, color: T.textMuted, border: `1px dashed ${T.border}`, borderRadius: 10 };
  const lien = (moyen, href, libelle) => (
    <a className="inv-btn inv-btn-out" data-contact-client={moyen} href={href} style={BOUTON} aria-label={`${libelle} ${client.nom || "le client"}`}
      onClick={(e) => { e.stopPropagation(); setFait(moyen); }}>{libelle}</a>
  );
  return (
    <div data-contact-rapide="oui" onClick={stop} onKeyDown={stop} role="group" aria-label="Contacter le client" style={{ minWidth: 0, marginTop: 6 }}>
      <div style={{ display: "flex", gap: 6 }}>
        {liens.appel
          ? <>{lien("appel", liens.appel, "Appeler")}{lien("sms", liens.sms, "SMS")}</>
          : <span data-contact-client="sans-numero" style={{ ...inactif, flex: "2 1 0" }}>{TEXTE_SANS_NUMERO}</span>}
        {liens.email ? lien("email", liens.email, "E-mail") : <span data-contact-client="sans-email" style={inactif}>{TEXTE_SANS_EMAIL}</span>}
      </div>
      {proposition && (
        <div data-contact-noter="oui" role="status" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 6, padding: "6px 8px", borderRadius: 10, background: T.accentBg, fontSize: 13, color: T.text }}>
          <span style={{ flex: "1 1 140px", fontWeight: 700 }}>{proposition.phrase}</span>
          <button type="button" className="inv-btn inv-btn-gold inv-btn-sm" style={{ minHeight: 40 }} onClick={() => { setFait(null); onNoter?.(client.id, proposition.typeNote); }}>Noter l'échange</button>
          <button type="button" className="inv-btn inv-btn-sm" style={{ minHeight: 40 }} onClick={() => setFait(null)}>Plus tard</button>
        </div>
      )}
    </div>
  );
}
