// src/Invest/quotidien/FileValidationEcran.jsx — affichage de la file « Brouillons à valider » (tâche 16). AUCUN accès
// à la base ni à l'horloge : l'état arrive de etatFileValidation() (module pur quotidienBrouillons.mjs). États
// distincts (attribut data-file-validation) : chargement, base_pas_a_jour, erreur, vide, brouillons. Chaque brouillon
// montre sa rubrique, qui doit le valider, le titre, le chapô, le corps, « Ce que ça change pour un investisseur », ses
// sources (lien, date) et la mention obligatoire ; les chiffres absents des éléments collectés sont signalés « à
// vérifier ». Boutons « Valider » et « Refuser » (motif obligatoire) grisés avec la raison quand la règle l'interdit.
import React, { useState } from "react";
import { TEXTES_FILE, TEXTES_DECISION, MENTION_ARTICLE, dateFr } from "./quotidienBrouillons.mjs";

const ROUGE = "#dc2626", ORANGE = "#b45309", VERT = "#15803d", OR = "#d6a84c";

function Brouillon({ T, a, enCours, retour, onDecider, carte }) {
  const [motif, setMotif] = useState("");
  const [refus, setRefus] = useState(false);
  const occupe = enCours === a.id;
  const bouton = (couleur, plein) => ({ minHeight: 44, padding: "10px 16px", borderRadius: 10, border: `1px solid ${couleur}`, fontWeight: 700, fontSize: 14,
    background: plein ? couleur : "transparent", color: plein ? "#fff" : couleur, cursor: a.decision.ok && !occupe ? "pointer" : "not-allowed", opacity: a.decision.ok && !occupe ? 1 : 0.55 });
  return (
    <li data-brouillon={a.sujet} data-valideur={a.valideur_requis} style={{ ...carte, borderLeft: `4px solid ${OR}` }}>
      <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 6, display: "flex", flexWrap: "wrap", gap: "4px 10px" }}>
        <span>{a.libelleSujet}</span><span>Édition du {a.edition_fr}</span>
        <strong data-libelle-valideur style={{ color: a.valideur_requis === "matthieu" ? ORANGE : T.text }}>{a.libelleValideur}</strong>
      </div>
      {a.chiffres.length > 0 && <div role="alert" data-chiffres-a-verifier style={{ color: ORANGE, fontSize: 13, fontWeight: 700, marginBottom: 6 }}>{TEXTES_FILE.chiffres} {a.chiffres.join(", ")}</div>}
      <h3 style={{ fontSize: 17, margin: "0 0 6px" }}>{a.titre}</h3>
      <p style={{ fontWeight: 600, margin: "0 0 8px", whiteSpace: "pre-line" }}>{a.chapo}</p>
      <div style={{ whiteSpace: "pre-line", marginBottom: 8 }}>{a.corps}</div>
      <div style={{ fontWeight: 700, marginTop: 6 }}>Ce que ça change pour un investisseur</div>
      <div style={{ whiteSpace: "pre-line", marginBottom: 8 }}>{a.impact}</div>
      <ul data-sources style={{ margin: "0 0 6px", paddingLeft: 18, fontSize: 13 }}>
        {(a.sources || []).map((s, i) => (
          <li key={i}><a href={s.lien} target="_blank" rel="noopener noreferrer" style={{ color: T.accent || "#133477" }}>{s.nom}</a> — {s.date_publication ? `publié le ${dateFr(s.date_publication)}` : "date de publication non indiquée par la source"}</li>
        ))}
      </ul>
      <div style={{ fontSize: 12, color: T.textMuted, fontStyle: "italic" }}>{a.mention || MENTION_ARTICLE}</div>
      {!a.decision.ok && <div data-decision-impossible style={{ fontSize: 13, color: T.textMuted, marginTop: 8 }}>{a.decision.motif}</div>}
      {refus && (
        <textarea value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={500} placeholder="Pourquoi cet article est-il refusé ?"
          style={{ width: "100%", minHeight: 70, marginTop: 10, padding: 8, borderRadius: 8, border: `1px solid ${T.border}`, background: "transparent", color: T.text, fontSize: 14, boxSizing: "border-box" }} />
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
        <button type="button" data-valider disabled={!a.decision.ok || occupe} onClick={() => onDecider(a.id, "valide")} style={bouton(VERT, true)}>Valider</button>
        {!refus ? (
          <button type="button" data-refuser disabled={!a.decision.ok || occupe} onClick={() => setRefus(true)} style={bouton(ROUGE, false)}>Refuser</button>
        ) : (
          <button type="button" data-confirmer-refus disabled={!a.decision.ok || occupe || !motif.trim()} onClick={() => onDecider(a.id, "refuse", motif.trim())} style={bouton(ROUGE, false)}>
            {motif.trim() ? "Confirmer le refus" : TEXTES_DECISION.motifRequis}
          </button>
        )}
      </div>
      {retour && <div role={retour.ton === "erreur" ? "alert" : "status"} style={{ marginTop: 8, fontWeight: 700, color: retour.ton === "erreur" ? ROUGE : VERT }}>{retour.texte}</div>}
    </li>
  );
}

export default function FileValidationEcran({ T, etat, enCours = null, retours = {}, onDecider = () => {} }) {
  const e = etat || { etat: "chargement", brouillons: [] };
  const carte = { background: T.surface || T.card, border: `1px solid ${T.border}`, borderRadius: 12, padding: "12px 14px" };
  const message = { chargement: TEXTES_FILE.chargement, base_pas_a_jour: TEXTES_FILE.basePasAJour, erreur: TEXTES_FILE.erreur, vide: TEXTES_FILE.vide }[e.etat];
  return (
    <section data-file-validation={e.etat} style={{ marginBottom: 22 }}>
      <h2 style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: T.accent || OR, margin: "0 0 4px" }}>{TEXTES_FILE.titre}</h2>
      <div style={{ fontSize: 12, color: T.textMuted, fontStyle: "italic", marginBottom: 8 }}>{TEXTES_FILE.avertissement}</div>
      {message && <div role={e.etat === "erreur" ? "alert" : "status"} style={{ ...carte, color: e.etat === "erreur" ? ROUGE : T.text, borderLeft: `4px solid ${e.etat === "erreur" ? ROUGE : T.border}` }}>{message}</div>}
      {e.etat === "brouillons" && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
          {e.brouillons.map((a) => <Brouillon key={a.id} T={T} a={a} enCours={enCours} retour={retours[a.id]} onDecider={onDecider} carte={carte} />)}
        </ul>
      )}
    </section>
  );
}
