// src/Invest/opportunites/RenduIaPanneau.jsx — essai « Générer un rendu après
// travaux (essai IA) » sur une photo réelle d'une opportunité (projet
// « Opportunités — réseaux sociaux », tâche P3). Réservé à l'administrateur :
// le bouton n'est proposé que si `renduProposable` l'accepte, et le serveur
// refuse de toute façon tout autre rôle.
//
// Étapes : choix (confirmation obligatoire, style, consigne, coût affiché) →
// envoi (photo réduite à 1600 px, envoyée au serveur, qui seul détient la clé
// Gemini) → aperçu (garder ou jeter). Gardé : enregistré comme un import de
// « Visuel de projection » (mention incrustée ; photo principale possible, tâche P2b).
import React, { useState } from "react";
import {
  STYLES_RENDU_IA, LIBELLE_CONFIRMATION_RENDU, CONSIGNE_MAX, LIBELLE_BOUTON_RENDU_IA, texteCoutRendu, verifierDemandeRendu,
} from "./renduIa.js";
import { MENTION_PROJECTION } from "./natureVisuel.js";
import { preparerImageEnvoi, demanderRendu, garderRendu } from "./renduIaSupabase.js";

const ROUGE = "#dc2626", VIOLET = "#6d28d9";
const dateDuJour = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default function RenduIaPanneau({ T, opp, bien, photo, url, modifiable, auteurId, onFermer, onGarde }) {
  const [confirmation, setConfirmation] = useState(false);
  const [style, setStyle] = useState(STYLES_RENDU_IA[0].valeur);
  const [consigne, setConsigne] = useState("");
  const [etape, setEtape] = useState("choix"); // choix | envoi | apercu | enregistrement
  const [resultat, setResultat] = useState(null);
  const [erreur, setErreur] = useState("");
  const verif = verifierDemandeRendu({ style, consigne, confirmation });

  const envoyer = async () => {
    setErreur("");
    if (!verif.ok) { setErreur(verif.erreurs.join(" ")); return; }
    if (!url) { setErreur("Photo pas encore chargée : réessayez dans un instant."); return; }
    setEtape("envoi");
    try {
      const imageBase64 = await preparerImageEnvoi(url);
      const r = await demanderRendu({ opportuniteId: opp.id, chemin: photo.chemin, style: verif.valeurs.style, consigne: verif.valeurs.consigne, confirmation: true, imageBase64 });
      if (!r.ok) { setErreur(r.message); setEtape("choix"); return; }
      setResultat(r); setEtape("apercu");
    } catch (e) {
      setErreur(`Préparation de la photo impossible : ${e?.message || "erreur inconnue"}.`); setEtape("choix");
    }
  };

  const garder = async () => {
    setEtape("enregistrement"); setErreur("");
    const r = await garderRendu({ opp, bien, modifiable, auteurId, imageBase64: resultat.imageBase64, style: resultat.style, modele: resultat.modele, le: dateDuJour(), maintenant: Date.now() });
    if (!r.ajoutees) { setErreur(r.erreurs.join(" ") || "Rendu non enregistré."); setEtape("apercu"); return; }
    onGarde?.(`Rendu IA gardé comme visuel de projection (dossier « projections » du bien), avec la mention « ${MENTION_PROJECTION} ». Pensez à cocher ses droits et son origine.`);
  };
  const jeter = () => { setResultat(null); setEtape("choix"); };

  const libelleStyle = STYLES_RENDU_IA.find((s) => s.valeur === (resultat?.style || style))?.libelle;
  return (
    <div data-rendu-ia="panneau" style={{ border: `2px solid ${VIOLET}`, borderRadius: 10, padding: "10px 12px", marginTop: 8, background: `${VIOLET}0d`, display: "grid", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: T.text }}>{LIBELLE_BOUTON_RENDU_IA}</div>
        <button className="inv-btn inv-btn-out inv-btn-sm" disabled={etape === "envoi" || etape === "enregistrement"} onClick={onFermer}>Fermer</button>
      </div>
      {erreur && <div role="alert" style={{ color: ROUGE, fontSize: 12.5 }}>{erreur}</div>}

      {(etape === "choix" || etape === "envoi") && (
        <>
          <div style={{ fontSize: 12, color: T.textMuted }}>La photo est réduite à 1600 px et envoyée à Google Gemini, qui renvoie la même pièce rénovée (même cadrage, mêmes fenêtres, portes et murs). Aucune photo extérieure ne doit être envoyée.</div>
          <label style={{ fontSize: 12.5, color: T.text, display: "flex", gap: 6, alignItems: "flex-start", fontWeight: 700 }}>
            <input type="checkbox" data-rendu-ia="confirmation" checked={confirmation} disabled={etape === "envoi"} onChange={(e) => setConfirmation(e.target.checked)} />
            {LIBELLE_CONFIRMATION_RENDU} (obligatoire)
          </label>
          <fieldset style={{ border: `1px solid ${T.border}`, borderRadius: 8, padding: "4px 10px", display: "flex", gap: 12, flexWrap: "wrap" }} disabled={etape === "envoi"}>
            <legend style={{ fontSize: 12, fontWeight: 700, color: T.text, padding: "0 4px" }}>Style</legend>
            {STYLES_RENDU_IA.map((s) => (
              <label key={s.valeur} style={{ fontSize: 12.5, color: T.text, display: "flex", gap: 6, alignItems: "center" }}>
                <input type="radio" name={`style-rendu-${photo.chemin}`} value={s.valeur} checked={style === s.valeur} onChange={() => setStyle(s.valeur)} />
                {s.libelle}
              </label>
            ))}
          </fieldset>
          <label style={{ fontSize: 12, color: T.textMuted, display: "grid", gap: 4 }}>
            Consigne courte (facultative)
            <textarea className="inv-textarea" rows={2} maxLength={CONSIGNE_MAX} value={consigne} disabled={etape === "envoi"} onChange={(e) => setConsigne(e.target.value)} placeholder="Ex. : cuisine ouverte blanche, parquet clair" style={{ resize: "vertical", fontSize: 12.5 }} />
            <span style={{ fontSize: 11 }}>{consigne.length} / {CONSIGNE_MAX}</span>
          </label>
          <div data-rendu-ia="cout" style={{ fontSize: 12.5, fontWeight: 700, color: T.text, background: T.input, borderRadius: 8, padding: "6px 10px" }}>{texteCoutRendu()}</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button className="inv-btn inv-btn-gold" data-rendu-ia="envoyer" disabled={!verif.ok || etape === "envoi"} title={verif.ok ? undefined : verif.erreurs.join(" ")} onClick={envoyer}>
              {etape === "envoi" ? "Génération en cours…" : "Envoyer à Gemini"}
            </button>
            {etape === "envoi" && <span style={{ fontSize: 12, color: T.textMuted }}>Jusqu'à une minute. Ne fermez pas la fenêtre.</span>}
            {!confirmation && etape === "choix" && <span style={{ fontSize: 12, color: ROUGE }}>Cochez la confirmation pour envoyer.</span>}
          </div>
        </>
      )}

      {(etape === "apercu" || etape === "enregistrement") && resultat && (
        <>
          <div style={{ fontSize: 12, color: T.textMuted }}>Aperçu du rendu (style « {libelleStyle} », modèle {resultat.modele}). Rien n'est enregistré tant que vous ne le gardez pas.</div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
            {url && <figure style={{ margin: 0 }}><img src={url} alt="Photo d'origine" style={{ width: 220, maxWidth: "100%", borderRadius: 8, display: "block" }} /><figcaption style={{ fontSize: 11, color: T.textMuted }}>Photo réelle (avant)</figcaption></figure>}
            <figure style={{ margin: 0, position: "relative" }}>
              <img data-rendu-ia="apercu" src={`data:${resultat.mimeType || "image/jpeg"};base64,${resultat.imageBase64}`} alt="Rendu après travaux généré" style={{ width: 320, maxWidth: "100%", borderRadius: 8, display: "block", outline: `2px solid ${VIOLET}` }} />
              <b style={{ position: "absolute", right: 6, bottom: 24, background: "rgba(7,20,38,.84)", color: "#fff", fontSize: 11, padding: "2px 7px", borderRadius: 4, border: "1px solid rgba(214,168,76,.75)" }}>{MENTION_PROJECTION}</b>
              <figcaption style={{ fontSize: 11, color: T.textMuted }}>Rendu IA (après travaux) — la mention sera incrustée dans le fichier</figcaption>
            </figure>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="inv-btn inv-btn-gold" data-rendu-ia="garder" disabled={etape === "enregistrement"} onClick={garder}>{etape === "enregistrement" ? "Enregistrement…" : "Garder comme visuel de projection"}</button>
            <button className="inv-btn inv-btn-out" data-rendu-ia="jeter" disabled={etape === "enregistrement"} onClick={jeter}>Jeter</button>
          </div>
        </>
      )}
    </div>
  );
}
