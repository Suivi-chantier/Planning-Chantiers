// src/Invest/AccueilJournee.jsx — « À faire aujourd'hui » en tête du Tableau de
// bord, sur téléphone seulement (projet invest-mobile, tâche 3).
//
// Affichage seul : les lignes viennent de journeeAccueil (accueilJournee.mjs),
// qui réunit « Ma journée » de Prospection et « Actions & planning » du CRM.
// Rien n'est écrit ni recalculé ici. Un toucher sur une ligne ouvre la fiche ;
// « Appeler » compose le numéro, « Pas de numéro » le dit quand il manque.
import React from "react";
import { Phone, CheckCircle2, AlertTriangle, CalendarClock } from "lucide-react";
import { Icon } from "../ui";
import { DA, WA, SU } from "./_shared";
import { TEXTE_SANS_NUMERO } from "./prospectionTelephone.mjs";
import { texteEcheance, TEXTE_RIEN_A_FAIRE, TEXTE_CHARGEMENT } from "./accueilJournee.mjs";

const TITRES = { retard: "En retard", aujourdhui: "Aujourd'hui" };
const COULEURS = { retard: DA, aujourdhui: WA };

function Ligne({ l, T, onOuvrir }) {
  const couleur = COULEURS[l.bloc];
  return (
    <li data-accueil-ligne={l.genre} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8, alignItems: "center", padding: "8px 0", borderTop: `1px solid ${T.border}` }}>
      <button type="button" onClick={() => onOuvrir?.(l)} aria-label={`Ouvrir la fiche de ${l.nom}`}
        style={{ all: "unset", cursor: "pointer", display: "block", minWidth: 0, minHeight: 44, boxSizing: "border-box" }}>
        <span style={{ display: "block", fontWeight: 900, fontSize: 15, color: T.text, overflowWrap: "anywhere" }}>
          {l.nom}
        </span>
        <span style={{ display: "block", fontSize: 13.5, color: T.textSub, overflowWrap: "anywhere" }}>{l.action}</span>
        <span style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: couleur, overflowWrap: "anywhere" }}>
          {texteEcheance(l)}
          <span style={{ fontWeight: 600, color: T.textMuted }}> · {l.genre === "prospect" ? "Prospect" : "Client"}{l.etiquette ? ` · ${l.etiquette}` : ""}</span>
        </span>
      </button>
      {l.contact.appel
        ? <a className="inv-btn inv-btn-gold" data-accueil-appel="oui" href={l.contact.appel} aria-label={`Appeler ${l.nom}`}
            style={{ minHeight: 44, minWidth: 44, justifyContent: "center", textDecoration: "none" }}><Icon as={Phone} size={15} />Appeler</a>
        : <span data-accueil-sans-numero="oui" style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, maxWidth: 76, textAlign: "right" }}>{TEXTE_SANS_NUMERO}</span>}
    </li>
  );
}

export default function AccueilJournee({ T, journee, onOuvrir }) {
  const j = journee;
  const manquantes = j.sources.filter((s) => !s.disponible);
  return (
    <section data-accueil-journee="oui" data-etat={j.etat} aria-label="À faire aujourd'hui"
      style={{ margin: "12px 0", padding: "12px 14px", border: `1px solid ${T.border}`, borderRadius: 16, background: T.card }}>
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: T.text, display: "flex", alignItems: "center", gap: 8 }}>
        <Icon as={CalendarClock} size={16} />À faire aujourd'hui
        {j.etat === "ok" && <span style={{ color: T.textMuted, fontWeight: 800 }}>{j.total}</span>}
      </h2>
      {j.etat === "en_attente" && <p data-accueil-message="chargement" style={{ margin: "8px 0 0", fontSize: 14, color: T.textMuted }}>{TEXTE_CHARGEMENT}</p>}
      {manquantes.map((s) => (
        <p key={s.cle} role="alert" data-accueil-message="indisponible" style={{ margin: "8px 0 0", fontSize: 13.5, fontWeight: 800, color: DA, overflowWrap: "anywhere" }}>
          <Icon as={AlertTriangle} size={14} /> {s.libelle} : non disponible ({s.raison}). Cette partie de ta journée n'est pas affichée.
        </p>
      ))}
      {j.etat === "vide" && (
        <p data-accueil-message="rien" style={{ margin: "8px 0 0", fontSize: 14, fontWeight: 800, color: SU }}>
          <Icon as={CheckCircle2} size={14} /> {TEXTE_RIEN_A_FAIRE}
        </p>
      )}
      {j.etat === "incomplet" && (
        <p data-accueil-message="incomplet" style={{ margin: "8px 0 0", fontSize: 13.5, color: T.textSub }}>Rien dans la partie qui a pu être lue. Touche « Actualiser » pour réessayer.</p>
      )}
      {["retard", "aujourdhui"].map((bloc) => j.blocs[bloc].length > 0 && (
        <div key={bloc} data-accueil-bloc={bloc} style={{ marginTop: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: ".06em", textTransform: "uppercase", color: COULEURS[bloc], marginBottom: 2 }}>{TITRES[bloc]} · {j.blocs[bloc].length}</div>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{j.blocs[bloc].map((l) => <Ligne key={l.cle} l={l} T={T} onOuvrir={onOuvrir} />)}</ul>
        </div>
      ))}
      {j.crmAMonNom > 0 && (
        <p data-accueil-message="crm" style={{ margin: "8px 0 0", fontSize: 12.5, color: T.textMuted }}>
          {j.crmAMonNom} fiche{j.crmAMonNom > 1 ? "s" : ""} prospect du CRM Clients à ton nom {j.crmAMonNom > 1 ? "ont" : "a"} aussi une suite prévue : à voir dans le CRM.
        </p>
      )}
    </section>
  );
}
