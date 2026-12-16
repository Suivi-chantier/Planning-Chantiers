// src/Invest/NotificationsInvest.jsx — notifications sur téléphone dans la
// partie Invest (projet crm-rigueur-commerciaux, tâche 5b).
//
// Les commerciaux n'ont accès qu'à Invest : le bouton d'activation n'existait
// que dans « Mon profil » côté Rénovation. On RÉUTILISE ce mécanisme tel quel :
//  - PanneauNotificationsInvest affiche le même bloc BlocNotificationsTelephone
//    (Renovation/ProfilNotifications.jsx), avec un texte d'explication propre
//    à Invest (rappel du matin) ;
//  - BanniereNotificationsInvest (« Ma journée ») s'appuie sur le même état
//    et les mêmes actions (useNotificationsAppareil) : la demande
//    d'autorisation ne part qu'au clic, jamais au chargement.
// Aucune nouvelle fonction Edge, aucun accès direct à la base : tout passe par
// push-abonnement / send-push, comme côté Rénovation. Ce n'est pas une page :
// rien n'est enregistré dans src/access.js.
// Ce qu'on montre (textes, cas) : module pur notificationsInvest.mjs.

import React, { useEffect, useState } from "react";
import { X, BellRing, Smartphone } from "lucide-react";
import { Icon } from "../ui";
import { BlocNotificationsTelephone, useNotificationsAppareil, TONS } from "../Renovation/ProfilNotifications";
import {
  banniereNotifications, introNotificationsInvest, boutonNotificationsVisible, CLE_BANNIERE_MASQUEE,
} from "./notificationsInvest.js";

function lireMasquee() {
  try { return localStorage.getItem(CLE_BANNIERE_MASQUEE) === "1"; } catch { return false; }
}

/** Panneau « Notifications sur ce téléphone » (accès permanent, menu Invest). */
export function PanneauNotificationsInvest({ role, T, onClose }) {
  useEffect(() => {
    const echap = (ev) => { if (ev.key === "Escape") onClose?.(); };
    document.addEventListener("keydown", echap);
    return () => document.removeEventListener("keydown", echap);
  }, [onClose]);

  if (!boutonNotificationsVisible(role)) return null;

  return (
    <div className="inv-fenetre-fond" role="dialog" aria-modal="true" aria-label="Notifications sur ce téléphone" onClick={onClose} style={{
      position: "fixed", inset: 0, zIndex: 10050, background: "rgba(0,0,0,0.55)",
      display: "flex", alignItems: "flex-start", justifyContent: "center",
      padding: "max(16px, env(safe-area-inset-top)) 12px 16px", overflowY: "auto",
    }}>
      <div className="inv-fenetre" onClick={(ev) => ev.stopPropagation()} style={{
        width: "100%", maxWidth: 520, background: T.card || T.surface, color: T.text,
        border: `1px solid ${T.border}`, borderRadius: 14, padding: 18, boxSizing: "border-box",
        display: "flex", flexDirection: "column", gap: 14, marginTop: 24,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ flex: 1, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase", color: T.textMuted, fontWeight: 700 }}>Mon téléphone</div>
          <button type="button" onClick={onClose} title="Fermer" aria-label="Fermer" style={{
            background: "transparent", border: "none", cursor: "pointer", padding: 6, color: T.textSub, display: "flex",
          }}>
            <Icon as={X} size={20}/>
          </button>
        </div>
        <BlocNotificationsTelephone role={role} T={T} introduction={introNotificationsInvest(role)}/>
      </div>
    </div>
  );
}

/** Bouton du menu Invest qui ouvre le panneau (icône téléphone). */
export function BoutonNotificationsInvest({ role, style, onOuvrir }) {
  if (!boutonNotificationsVisible(role)) return null;
  return (
    <button type="button" onClick={onOuvrir} title="Notifications sur ce téléphone" aria-label="Notifications sur ce téléphone" style={style}>
      <Icon as={Smartphone} size={16}/>
    </button>
  );
}

/**
 * Bannière de « Ma journée » : invite un commercial à activer les
 * notifications sur cet appareil pour recevoir son rappel du matin, ou dit
 * clairement pourquoi ce n'est pas possible ici.
 */
export function BanniereNotificationsInvest({ role, T, autrePersonne = false }) {
  const { e, occupe, message, activer } = useNotificationsAppareil(role);
  const [masquee, setMasquee] = useState(lireMasquee);
  const banniere = banniereNotifications({ role, etat: e, masquee, autrePersonne });

  const tonMessage = message ? (TONS[message.ton] || TONS.neutre) : null;
  // Le résultat d'une activation reste lisible même quand la bannière disparaît
  // (appareil désormais enregistré).
  if (!banniere) {
    if (!message || masquee || autrePersonne) return null;
    return (
      <div role="status" data-banniere-notifications="resultat" style={{
        borderLeft: `3px solid ${tonMessage.couleur}`, padding: "8px 12px", borderRadius: 6,
        fontSize: 13, lineHeight: 1.5, color: T.text, background: tonMessage.fond,
      }}>{message.texte}</div>
    );
  }

  const ton = TONS[banniere.ton] || TONS.neutre;
  const masquer = () => {
    try { localStorage.setItem(CLE_BANNIERE_MASQUEE, "1"); } catch { /* navigation privée : masquée pour la session */ }
    setMasquee(true);
  };

  return (
    <div role="status" data-banniere-notifications={banniere.code} style={{
      border: `1px solid ${ton.bord}`, background: ton.fond, borderRadius: 10, padding: "10px 12px",
      display: "grid", gap: 8,
    }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
        <Icon as={BellRing} size={18} color={ton.couleur}/>
        <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 4 }}>
          <span style={{ fontSize: 13.5, fontWeight: 800, color: T.text }}>{banniere.titre}</span>
          <span style={{ fontSize: 12.5, lineHeight: 1.5, color: T.textSub }}>{banniere.detail}</span>
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        {banniere.activer && (
          <button type="button" className="inv-btn inv-btn-accent" onClick={activer} disabled={occupe} style={{ minHeight: 40 }}>
            {occupe ? "Activation…" : "Activer les notifications"}
          </button>
        )}
        <button type="button" onClick={masquer} style={{
          background: "transparent", border: "none", cursor: "pointer", fontFamily: "inherit",
          fontSize: 12, color: T.textMuted, textDecoration: "underline", padding: "6px 4px",
        }}>
          Ne plus afficher sur cet appareil
        </button>
      </div>
      {banniere.masquable && (
        <div style={{ fontSize: 11.5, color: T.textMuted }}>
          Tu peux aussi les gérer à tout moment avec le bouton téléphone du menu Invest, à côté de la cloche.
        </div>
      )}
      {message && (
        <div role="alert" style={{
          borderLeft: `3px solid ${tonMessage.couleur}`, padding: "6px 10px",
          fontSize: 13, lineHeight: 1.5, color: T.text, background: tonMessage.fond, borderRadius: 4,
        }}>{message.texte}</div>
      )}
    </div>
  );
}
